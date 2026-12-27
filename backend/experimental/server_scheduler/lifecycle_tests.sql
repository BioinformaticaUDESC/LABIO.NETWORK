BEGIN;
DO $$
DECLARE u uuid:=gen_random_uuid(); j uuid:=gen_random_uuid(); t uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); h text:=repeat('a',64);
BEGIN
 INSERT INTO users(id,email) VALUES(u,'lifecycle@example.invalid');
 INSERT INTO scientific_jobs(id,user_id,tool,total_tasks,queued_tasks) VALUES(j,u,'fastp',1,1);
 INSERT INTO job_tasks(id,scientific_job_id,sequence,tool,max_attempts) VALUES(t,j,1,'fastp',2);
 INSERT INTO server_nodes(server_id,device_id,owner_user_id,name,access_token_hash,status,last_seen,sharing_enabled,sharing_consent_at)
 VALUES('lifecycle-server','lifecycle-device',u,'Test',repeat('a',64),'online',clock_timestamp(),true,clock_timestamp());
 IF acquire_integrated_server_lease(a,t,'lifecycle-server',1,'{}') IS DISTINCT FROM a THEN RAISE EXCEPTION 'claim'; END IF;
 IF NOT EXISTS(SELECT 1 FROM scientific_jobs WHERE id=j AND running_tasks=1 AND queued_tasks=0) THEN RAISE EXCEPTION 'counts'; END IF;
 IF integrated_lease_action(a,'lifecycle-server',1,'COMPLETED',h) IS DISTINCT FROM false THEN RAISE EXCEPTION 'invalid completion'; END IF;
 IF integrated_lease_action(a,'lifecycle-server',1,'RUNNING') IS DISTINCT FROM true THEN RAISE EXCEPTION 'start'; END IF;
 UPDATE server_nodes SET sharing_enabled=false,sharing_revision=2 WHERE server_id='lifecycle-server';
 IF integrated_lease_action(a,'lifecycle-server',1,'RENEW') IS DISTINCT FROM false THEN RAISE EXCEPTION 'revoked renewal'; END IF;
 IF integrated_lease_action(a,'lifecycle-server',1,'REAP') IS DISTINCT FROM true THEN RAISE EXCEPTION 'reap'; END IF;
 IF NOT EXISTS(SELECT 1 FROM job_tasks WHERE id=t AND status='queued' AND active_server_lease_id IS NULL) THEN RAISE EXCEPTION 'requeue'; END IF;
 UPDATE server_nodes SET sharing_enabled=true WHERE server_id='lifecycle-server';
 IF acquire_integrated_server_lease(b,t,'lifecycle-server',2,'{}') IS DISTINCT FROM b THEN RAISE EXCEPTION 'retry'; END IF;
 IF integrated_lease_action(a,'lifecycle-server',1,'RUNNING') IS DISTINCT FROM false THEN RAISE EXCEPTION 'old lease'; END IF;
 IF integrated_lease_action(b,'lifecycle-server',2,'RUNNING') IS DISTINCT FROM true OR integrated_lease_action(b,'lifecycle-server',2,'UPLOADING') IS DISTINCT FROM true THEN RAISE EXCEPTION 'transition'; END IF;
 IF integrated_lease_action(b,'lifecycle-server',2,'COMPLETED',h) IS DISTINCT FROM true THEN RAISE EXCEPTION 'complete'; END IF;
 IF integrated_lease_action(b,'lifecycle-server',2,'COMPLETED',h) IS DISTINCT FROM true THEN RAISE EXCEPTION 'replay'; END IF;
 IF integrated_lease_action(b,'lifecycle-server',2,'COMPLETED',repeat('b',64)) IS DISTINCT FROM false THEN RAISE EXCEPTION 'digest conflict'; END IF;
 IF (SELECT count(*) FROM task_results WHERE task_id=t)<>1 THEN RAISE EXCEPTION 'duplicate result'; END IF;
 IF NOT EXISTS(SELECT 1 FROM scientific_jobs WHERE id=j AND status='completed' AND completed_tasks=1 AND running_tasks=0) THEN RAISE EXCEPTION 'final counts'; END IF;
 RAISE NOTICE 'LIFECYCLE_TESTS=PASS';
END; $$;
ROLLBACK;
