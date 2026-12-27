BEGIN;
-- Experimental only. Install after acquisition.sql; no production dispatch.
CREATE OR REPLACE FUNCTION refresh_server_job_counts(p_job uuid)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    PERFORM 1 FROM scientific_jobs WHERE id=p_job FOR UPDATE;
    WITH c AS (SELECT count(*) AS total,
      count(*) FILTER (WHERE status='queued') AS q,
      count(*) FILTER (WHERE status IN ('assigned','claimed','running')) AS r,
      count(*) FILTER (WHERE status='completed') AS d,
      count(*) FILTER (WHERE status='failed') AS f
      FROM job_tasks WHERE scientific_job_id=p_job)
    UPDATE scientific_jobs j SET total_tasks=c.total, queued_tasks=c.q,
      running_tasks=c.r, completed_tasks=c.d, failed_tasks=c.f,
      progress=CASE WHEN c.total>0 THEN round(100*c.d::numeric/c.total,3) ELSE 0 END,
      status=CASE WHEN j.status NOT IN ('queued','running') THEN j.status
        WHEN c.total>0 AND c.d=c.total THEN 'completed'
        WHEN c.r+c.q>0 THEN 'running' WHEN c.f>0 THEN 'failed' ELSE j.status END,
      started_at=COALESCE(j.started_at,clock_timestamp()),
      completed_at=CASE WHEN c.total>0 AND c.d=c.total THEN COALESCE(j.completed_at,clock_timestamp()) ELSE j.completed_at END
    FROM c WHERE j.id=p_job;
END; $$;

-- Lock order: server, task, lease, parent. Never call with a lease lock already held.
CREATE OR REPLACE FUNCTION integrated_lease_action(p_lease uuid,p_server text,p_revision bigint,
 p_action text,p_digest text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE s server_nodes%ROWTYPE; t job_tasks%ROWTYPE; l server_execution_leases%ROWTYPE;
 tid uuid; target text; allowed boolean; n timestamptz;
BEGIN
 IF p_action IS NULL OR p_action NOT IN ('RENEW','RUNNING','UPLOADING','COMPLETED','FAILED','REAP') THEN RETURN false; END IF;
 SELECT * INTO s FROM server_nodes WHERE server_id=p_server FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT task_id INTO tid FROM server_execution_leases WHERE lease_id=p_lease AND server_id=p_server;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO t FROM job_tasks WHERE id=tid FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO l FROM server_execution_leases WHERE lease_id=p_lease AND server_id=p_server FOR UPDATE;
 IF NOT FOUND OR l.policy_revision IS DISTINCT FROM p_revision THEN RETURN false; END IF;
 IF l.state='COMPLETED' AND p_action='COMPLETED' THEN RETURN p_digest IS NOT NULL AND p_digest=l.result_sha256; END IF;
 IF l.state NOT IN ('LEASED','RUNNING','UPLOADING') OR t.active_server_lease_id IS DISTINCT FROM p_lease
 OR t.assigned_server_id IS DISTINCT FROM p_server OR t.attempt<>l.attempt
 OR t.executor_type IS DISTINCT FROM 'server' OR t.sharing_revision IS DISTINCT FROM p_revision
 OR t.status NOT IN ('claimed','assigned','running') THEN RETURN false; END IF;
 n:=clock_timestamp();
 allowed:=s.sharing_enabled AND s.sharing_consent_at IS NOT NULL AND s.sharing_revision=p_revision
 AND s.status='online' AND s.last_seen>=n-interval '90 seconds'
 AND (s.sharing_scope='network' OR (s.sharing_scope='private' AND EXISTS
 (SELECT 1 FROM scientific_jobs WHERE id=t.scientific_job_id AND user_id=s.owner_user_id)));
 IF p_action='REAP' THEN
   IF l.expires_at>n AND allowed IS TRUE THEN RETURN false; END IF;
   target:=CASE WHEN l.expires_at<=n THEN 'EXPIRED' ELSE 'CANCELLED' END;
 ELSE
   IF allowed IS DISTINCT FROM true OR l.expires_at<=n THEN RETURN false; END IF;
   IF p_action='RENEW' THEN
     UPDATE server_execution_leases SET expires_at=n+interval '180 seconds',updated_at=n WHERE lease_id=p_lease;
     UPDATE job_tasks SET heartbeat_at=n WHERE id=tid;
     RETURN true;
   END IF;
   IF p_action=l.state AND p_action IN ('RUNNING','UPLOADING') THEN RETURN true; END IF;
   IF NOT ((l.state='LEASED' AND p_action='RUNNING') OR (l.state='RUNNING' AND p_action='UPLOADING')
      OR (l.state='UPLOADING' AND p_action='COMPLETED') OR p_action='FAILED') THEN RETURN false; END IF;
   IF p_action='COMPLETED' AND (p_digest IS NULL OR p_digest !~ '^[a-f0-9]{64}$') THEN RETURN false; END IF;
   target:=p_action;
 END IF;
 UPDATE server_execution_leases SET state=target,updated_at=n,
 started_at=CASE WHEN target='RUNNING' THEN COALESCE(started_at,n) ELSE started_at END,
 finished_at=CASE WHEN target IN ('COMPLETED','FAILED','EXPIRED','CANCELLED') THEN n ELSE finished_at END,
 result_sha256=CASE WHEN target='COMPLETED' THEN p_digest ELSE result_sha256 END WHERE lease_id=p_lease;
 IF target IN ('RUNNING','UPLOADING') THEN
   UPDATE job_tasks SET status='running',started_at=COALESCE(started_at,n),heartbeat_at=n WHERE id=tid;
 ELSIF target='COMPLETED' THEN
   -- Caller MUST verify persisted output before invoking completion. No credit issued here.
   INSERT INTO task_results(task_id,attempt,status,result_checksum,output_data)
   VALUES(tid,l.attempt,'completed',p_digest,jsonb_build_object('server_id',p_server,'lease_id',p_lease));
   UPDATE job_tasks SET status='completed',progress=100,completed_at=n,heartbeat_at=n,
     assigned_server_id=NULL,active_server_lease_id=NULL,sharing_revision=NULL WHERE id=tid;
 ELSE
   UPDATE job_tasks SET status=CASE WHEN attempt<max_attempts THEN 'queued' ELSE 'failed' END,
     assigned_server_id=NULL,active_server_lease_id=NULL,sharing_revision=NULL,executor_type=NULL,
     scheduler_revision=scheduler_revision+1,progress=0,claimed_at=NULL,started_at=NULL,heartbeat_at=NULL,
     completed_at=CASE WHEN attempt>=max_attempts THEN n ELSE NULL END WHERE id=tid;
 END IF;
 INSERT INTO server_execution_events(lease_id,event_type,previous_state,new_state)
 VALUES(p_lease,'INTEGRATED_ACTION',l.state,target);
 PERFORM refresh_server_job_counts(t.scientific_job_id);
 RETURN true;
END; $$;
-- Disable the original bypass functions in this integrated experimental schema.
DROP FUNCTION acquire_server_lease(uuid,uuid,text,bigint,jsonb);
DROP FUNCTION renew_server_lease(uuid,text,bigint);
DROP FUNCTION transition_server_lease(uuid,text,bigint,text,text);
DROP FUNCTION expire_server_leases();
COMMIT;
BEGIN;
ALTER FUNCTION acquire_integrated_server_lease(uuid,uuid,text,bigint,jsonb) RENAME TO acquire_integrated_server_lease_core;
CREATE FUNCTION acquire_integrated_server_lease(p_lease uuid,p_task uuid,p_server text,p_revision bigint,p_resources jsonb)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE r uuid; j uuid;
BEGIN
 r:=acquire_integrated_server_lease_core(p_lease,p_task,p_server,p_revision,p_resources);
 IF r IS NOT NULL THEN
   UPDATE job_tasks SET status='assigned' WHERE id=p_task RETURNING scientific_job_id INTO j;
   PERFORM refresh_server_job_counts(j);
 END IF;
 RETURN r;
END; $$;
COMMIT;
