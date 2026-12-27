BEGIN;
-- Trusted verifier only. No HTTP exposure. Evidence must already be independently verified.
CREATE FUNCTION labio_complete_verified_paid(p_lease uuid,p_server text,p_revision bigint)
RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE l server_execution_leases%ROWTYPE; v labio_verified_execution%ROWTYPE; rid uuid; tid uuid;
BEGIN
 PERFORM 1 FROM server_nodes WHERE server_id=p_server FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT task_id INTO tid FROM server_execution_leases WHERE lease_id=p_lease AND server_id=p_server;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM job_tasks WHERE id=tid FOR UPDATE;
 SELECT * INTO l FROM server_execution_leases WHERE lease_id=p_lease FOR UPDATE;
 IF l.policy_revision IS DISTINCT FROM p_revision THEN RETURN false; END IF;
 SELECT reservation_id INTO rid FROM labio_paid_admissions WHERE lease_id=p_lease;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO v FROM labio_verified_execution WHERE lease_id=p_lease FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 BEGIN
  IF integrated_lease_action(p_lease,p_server,p_revision,'COMPLETED',v.result_sha256) IS DISTINCT FROM true THEN RETURN false; END IF;
  IF labio_settle_paid_execution(rid,p_lease) IS DISTINCT FROM true THEN
   RAISE SQLSTATE 'L3401' USING MESSAGE='Settlement rejected';
  END IF;
 EXCEPTION WHEN SQLSTATE 'L3401' THEN RETURN false;
 END;
 RETURN true;
END; $$;
REVOKE ALL ON FUNCTION labio_complete_verified_paid(uuid,text,bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION integrated_lease_action(uuid,text,bigint,text,text) FROM PUBLIC;
COMMIT;
