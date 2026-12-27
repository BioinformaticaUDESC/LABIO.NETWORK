BEGIN;
DO $$
DECLARE p uuid:=gen_random_uuid(); o uuid:=gen_random_uuid(); j uuid:=gen_random_uuid(); t uuid:=gen_random_uuid(); l uuid:=gen_random_uuid(); r uuid:=gen_random_uuid();
BEGIN
 INSERT INTO users(id,email,credits) VALUES(p,'dev29-p@example.invalid',10),(o,'dev29-o@example.invalid',0);
 INSERT INTO scientific_jobs(id,user_id,tool,credits_budget) VALUES(j,p,'fastp',0);
 INSERT INTO job_tasks(id,scientific_job_id,sequence,tool,reward_credits) VALUES(t,j,1,'fastp',0);
 INSERT INTO server_nodes(server_id,device_id,owner_user_id,name,access_token_hash,status,last_seen,sharing_enabled,sharing_consent_at)
 VALUES('dev29-test','dev29-device',o,'Test',repeat('b',64),'online',clock_timestamp(),true,clock_timestamp());
 IF labio_admit_paid_task(l,t,'dev29-test',1,r,p,'GPU_HPC',100,'{}') IS NOT NULL THEN RAISE EXCEPTION 'Insufficient funds accepted'; END IF;
 IF EXISTS(SELECT 1 FROM server_execution_leases WHERE lease_id=l) OR (SELECT status FROM job_tasks WHERE id=t)<>'queued' OR (SELECT credits FROM users WHERE id=p)<>10 THEN RAISE EXCEPTION 'Rollback failed'; END IF;
 RAISE NOTICE 'INSUFFICIENT_FUNDS_ROLLBACK=PASS';
 IF labio_admit_paid_task(l,t,'dev29-test',2,r,p,'CPU_SERVER',10,'{}') IS NOT NULL THEN RAISE EXCEPTION 'Stale revision accepted'; END IF;
 IF labio_admit_paid_task(l,t,'dev29-test',1,r,p,'CPU_SERVER',10,'{}') IS DISTINCT FROM l THEN RAISE EXCEPTION 'Admission failed'; END IF;
 IF (SELECT credits FROM users WHERE id=p)<>6 THEN RAISE EXCEPTION 'Incorrect debit'; END IF;
 IF labio_admit_paid_task(l,t,'dev29-test',1,r,p,'CPU_SERVER',10,'{}') IS DISTINCT FROM l THEN RAISE EXCEPTION 'Replay failed'; END IF;
 IF (SELECT credits FROM users WHERE id=p)<>6 OR (SELECT count(*) FROM credit_transactions WHERE task_id=t)<>1 THEN RAISE EXCEPTION 'Duplicate debit'; END IF;
 IF labio_admit_paid_task(gen_random_uuid(),t,'dev29-test',1,gen_random_uuid(),p,'CPU_SERVER',10,'{}') IS NOT NULL THEN RAISE EXCEPTION 'Duplicate lease'; END IF;
 IF (SELECT beneficiary_id FROM labio_paid_admissions WHERE lease_id=l) IS DISTINCT FROM o THEN RAISE EXCEPTION 'Missing owner snapshot'; END IF;
 RAISE NOTICE 'ADMISSION_REPLAY_AND_SNAPSHOT=PASS';
END $$;
ROLLBACK;
