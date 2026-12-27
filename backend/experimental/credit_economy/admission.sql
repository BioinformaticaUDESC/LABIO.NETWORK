BEGIN;
-- Experimental schema only. Install after lifecycle.sql and wallet.sql.
CREATE TABLE labio_paid_admissions (
 lease_id uuid PRIMARY KEY REFERENCES server_execution_leases(lease_id),
 reservation_id uuid NOT NULL REFERENCES labio_credit_reservations(reservation_id),
 beneficiary_id uuid NOT NULL REFERENCES users(id),
 resource_class text NOT NULL CHECK(resource_class IN ('CPU_SERVER','GPU_HPC','GPU_DEDICATED','NPU')),
 estimated_units numeric NOT NULL CHECK(estimated_units>0),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON labio_paid_admissions FROM PUBLIC;
CREATE FUNCTION labio_admit_paid_task(p_lease uuid,p_task uuid,p_server text,p_revision bigint,
 p_reservation uuid,p_payer uuid,p_class text,p_units numeric,p_resources jsonb)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE s server_nodes%ROWTYPE; t job_tasks%ROWTYPE; j scientific_jobs%ROWTYPE;
 r labio_credit_reservations%ROWTYPE; a labio_paid_admissions%ROWTYPE;
 amount numeric; weight numeric; acquired uuid;
BEGIN
 -- Inputs are supplied by a trusted scheduler, never directly by a client.
 weight:=CASE p_class WHEN 'CPU_SERVER' THEN 4 WHEN 'GPU_HPC' THEN 12
 WHEN 'GPU_DEDICATED' THEN 8 WHEN 'NPU' THEN 1 ELSE NULL END;
 IF weight IS NULL OR p_units IS NULL OR p_units<=0 OR p_units>1000000000
 OR p_units<>trunc(p_units,6) OR jsonb_typeof(p_resources) IS DISTINCT FROM 'object'
 OR p_lease IS NULL OR p_reservation IS NULL OR p_payer IS NULL THEN RETURN NULL; END IF;
 amount:=ceil(p_units*weight*10)/100;
 SELECT * INTO s FROM server_nodes WHERE server_id=p_server FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO t FROM job_tasks WHERE id=p_task FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO j FROM scientific_jobs WHERE id=t.scientific_job_id FOR UPDATE;
 IF NOT FOUND OR j.user_id IS DISTINCT FROM p_payer THEN RETURN NULL; END IF;
 -- Refuse legacy budget/reward paths; this is not a migration of existing jobs.
 IF j.credits_budget IS DISTINCT FROM 0 OR t.reward_credits IS DISTINCT FROM 0
 OR t.execution_job_id IS NOT NULL OR EXISTS (SELECT 1 FROM credit_transactions
 WHERE (task_id=p_task OR scientific_job_id=j.id) AND transaction_type NOT IN
 ('server_compute_reserve','server_compute_refund','server_compute_reward')) THEN RETURN NULL; END IF;
 SELECT * INTO a FROM labio_paid_admissions WHERE lease_id=p_lease;
 IF FOUND THEN
  IF a.reservation_id=p_reservation AND a.resource_class=p_class AND a.estimated_units=p_units
   AND EXISTS(SELECT 1 FROM server_execution_leases l JOIN labio_credit_reservations cr ON cr.reservation_id=a.reservation_id
    WHERE l.lease_id=p_lease AND l.task_id=p_task AND l.server_id=p_server AND l.policy_revision=p_revision
    AND l.resources=p_resources AND l.state IN ('LEASED','RUNNING','UPLOADING') AND l.expires_at>clock_timestamp()
    AND cr.payer_id=p_payer AND cr.state='RESERVED' AND s.sharing_enabled AND s.sharing_revision=p_revision
    AND s.status='online' AND s.last_seen>=clock_timestamp()-interval '90 seconds') THEN RETURN p_lease; END IF;
  RETURN NULL;
 END IF;
 IF j.status NOT IN ('queued','running') THEN RETURN NULL; END IF;
 -- A subtransaction rolls back both assignment and debit on business rejection.
 BEGIN
  acquired:=acquire_integrated_server_lease(p_lease,p_task,p_server,p_revision,p_resources);
  IF acquired IS NULL THEN RETURN NULL; END IF;
  IF labio_reserve_credits(p_reservation,p_task,p_payer,amount,'experimental-2026.12-v1') IS DISTINCT FROM TRUE THEN
   RAISE SQLSTATE 'L2901' USING MESSAGE='Reservation denied';
  END IF;
  INSERT INTO labio_paid_admissions(lease_id,reservation_id,beneficiary_id,resource_class,estimated_units)
  VALUES(p_lease,p_reservation,s.owner_user_id,p_class,p_units);
 EXCEPTION WHEN SQLSTATE 'L2901' THEN RETURN NULL;
 END;
 RETURN acquired;
END; $$;
REVOKE ALL ON FUNCTION labio_admit_paid_task(uuid,uuid,text,bigint,uuid,uuid,text,numeric,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION acquire_integrated_server_lease(uuid,uuid,text,bigint,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION acquire_integrated_server_lease_core(uuid,uuid,text,bigint,jsonb) FROM PUBLIC;
COMMIT;
