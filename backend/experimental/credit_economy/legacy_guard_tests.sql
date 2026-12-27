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

    IF labio_settle_paid_execution(
        reservation,lease
    ) IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Settlement failed';
    END IF;

    RAISE NOTICE '09_SETTLEMENT=PASS';

    SELECT credits INTO balance
    FROM users WHERE id=payer;

    IF balance IS DISTINCT FROM 93.25 THEN
        RAISE EXCEPTION 'Invalid payer balance: %',balance;
    END IF;

    RAISE NOTICE '10_PAYER_BALANCE=PASS';

    SELECT credits INTO balance
    FROM users WHERE id=owner;

    IF balance IS DISTINCT FROM 26.75 THEN
        RAISE EXCEPTION 'Invalid owner balance: %',balance;
    END IF;

    IF (SELECT credits FROM users WHERE id=new_owner) IS DISTINCT FROM 0 THEN RAISE EXCEPTION 'Wrong beneficiary paid'; END IF;
    RAISE NOTICE '11_OWNER_SNAPSHOT=PASS';

    IF labio_settle_paid_execution(
        reservation,lease
    ) IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Idempotent replay failed';
    END IF;

    IF (
        SELECT credits FROM users WHERE id=owner
    ) IS DISTINCT FROM 26.75 THEN
        RAISE EXCEPTION 'Duplicate reward';
    END IF;

    RAISE NOTICE '12_SETTLEMENT_IDEMPOTENCY=PASS';

    IF labio_settle_paid_execution(
        reservation,gen_random_uuid()
    ) IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'Conflicting lease accepted';
    END IF;

    RAISE NOTICE '13_CONFLICTING_LEASE_DENIED=PASS';

    IF labio_refund_reservation(
        reservation
    ) IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'Settled reservation refunded';
    END IF;

    RAISE NOTICE '14_DOUBLE_REFUND_DENIED=PASS';

    SELECT sum(credits) INTO total
    FROM users WHERE id IN (payer,owner);

    IF total IS DISTINCT FROM 120 THEN
        RAISE EXCEPTION 'Credit conservation failed';
    END IF;

    RAISE NOTICE '15_CREDIT_CONSERVATION=PASS';

    SELECT count(*),sum(amount)
      INTO entries,total
      FROM credit_transactions
     WHERE task_id=task
       AND transaction_type IN (
           'server_compute_reserve',
           'server_compute_reward',
           'server_compute_refund'
       );

    IF entries<>3 OR total IS DISTINCT FROM 0 THEN
        RAISE EXCEPTION 'Financial ledger mismatch';
    END IF;

    RAISE NOTICE '16_LEDGER_CONSISTENCY=PASS';

    RAISE NOTICE 'PAID_SETTLEMENT_TESTS=PASS';
END;
$$;

ROLLBACK;
