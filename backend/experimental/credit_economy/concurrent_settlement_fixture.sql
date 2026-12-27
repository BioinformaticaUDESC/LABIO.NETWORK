BEGIN;

DO $$
DECLARE
    payer UUID := gen_random_uuid();
    owner UUID := gen_random_uuid();
    new_owner UUID := gen_random_uuid();
    job UUID := gen_random_uuid();
    task UUID := gen_random_uuid();
    lease UUID := gen_random_uuid();
    reservation UUID := gen_random_uuid();
    digest TEXT := repeat('a',64);
    pricing TEXT := 'experimental-2026.12-v1';
    balance NUMERIC;
    total NUMERIC;
    entries INTEGER;
BEGIN
    INSERT INTO users(id,email,credits)
    VALUES
        (payer,'settlement-payer@example.invalid',100),
        (owner,'settlement-owner@example.invalid',20),
        (new_owner,'settlement-new-owner@example.invalid',0);

    INSERT INTO scientific_jobs(id,user_id,tool,credits_budget) VALUES (job,payer,'fastp',0);

    INSERT INTO job_tasks(
        id,scientific_job_id,sequence,tool,reward_credits
    ) VALUES (task,job,1,'fastp',0);

    INSERT INTO server_nodes(
        server_id,device_id,owner_user_id,
        name,access_token_hash,status,last_seen,
        sharing_enabled,sharing_scope,
        sharing_revision,sharing_consent_at
    ) VALUES (
        'settlement-test',
        'settlement-device',
        owner,
        'Settlement Test',
        repeat('b',64),
        'online',
        clock_timestamp(),
        true,
        'network',
        1,
        clock_timestamp()
    );

    IF labio_admit_paid_task(lease,task,'settlement-test',1,reservation,payer,'CPU_SERVER',25,'{}') IS DISTINCT FROM lease THEN
        RAISE EXCEPTION 'Paid admission failed';
    END IF;

    RAISE NOTICE '02_LEASE_ACQUISITION=PASS';

    IF labio_settle_paid_execution(
        reservation,lease
    ) IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'Premature payment accepted';
    END IF;

    RAISE NOTICE '03_PREMATURE_PAYMENT_DENIED=PASS';

    IF integrated_lease_action(
        lease,'settlement-test',1,'RUNNING'
    ) IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Start failed';
    END IF;

    IF integrated_lease_action(
        lease,'settlement-test',1,'UPLOADING'
    ) IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Upload transition failed';
    END IF;

    IF integrated_lease_action(
        lease,'settlement-test',1,'COMPLETED',digest
    ) IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Completion failed';
    END IF;

    RAISE NOTICE '04_EXECUTION_LIFECYCLE=PASS';
    UPDATE server_nodes SET owner_user_id=new_owner WHERE server_id='settlement-test';

    IF labio_settle_paid_execution(
        reservation,lease
    ) IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'Unverified result paid';
    END IF;

    RAISE NOTICE '05_UNVERIFIED_RESULT_DENIED=PASS';

    INSERT INTO labio_verified_execution(
        lease_id,result_sha256,verified_amount,
        pricing_version,verification_reference
    ) VALUES (
        lease,repeat('c',64),6.75,
        pricing,'synthetic-verification-test'
    );

    IF labio_settle_paid_execution(
        reservation,lease
    ) IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'Invalid digest accepted';
    END IF;

    RAISE NOTICE '06_DIGEST_MISMATCH_DENIED=PASS';

    UPDATE labio_verified_execution
       SET result_sha256=digest,
           verified_amount=11
     WHERE lease_id=lease;

    IF labio_settle_paid_execution(
        reservation,lease
    ) IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'Overcharge accepted';
    END IF;

    RAISE NOTICE '07_OVERCHARGE_DENIED=PASS';

    UPDATE labio_verified_execution
       SET verified_amount=6.75,
           pricing_version='invalid'
     WHERE lease_id=lease;

    IF labio_settle_paid_execution(
        reservation,lease
    ) IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'Invalid pricing accepted';
    END IF;

    RAISE NOTICE '08_PRICING_MISMATCH_DENIED=PASS';

    UPDATE labio_verified_execution
       SET pricing_version=pricing
     WHERE lease_id=lease;

    IF labio_settle_execution(reservation,lease) IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'Legacy settlement bypass accepted';
    END IF;
    RAISE NOTICE 'LEGACY_SETTLEMENT_BLOCKED=PASS';

END;
$$;
COMMIT;
