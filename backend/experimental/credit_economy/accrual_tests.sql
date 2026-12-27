BEGIN;

DO $$
DECLARE
    owner UUID := gen_random_uuid();
    e1 UUID := gen_random_uuid();
    e2 UUID := gen_random_uuid();
    e3 UUID := gen_random_uuid();
    e4 UUID := gen_random_uuid();
    e5 UUID := gen_random_uuid();
    e6 UUID := gen_random_uuid();
    base_time TIMESTAMPTZ :=
        clock_timestamp()-interval '2 days';
    pricing TEXT := 'experimental-2026.12-v1';
    balance NUMERIC;
    pending NUMERIC;
    accrued NUMERIC;
    paid NUMERIC;
    entries INTEGER;
BEGIN
    INSERT INTO users(id,email,credits)
    VALUES (owner,'accrual-test@example.invalid',20);

    INSERT INTO server_nodes(
        server_id,device_id,owner_user_id,
        name,access_token_hash,status,last_seen,
        sharing_enabled,sharing_scope,
        sharing_revision,sharing_consent_at
    ) VALUES (
        'accrual-test',
        'accrual-device',
        owner,
        'Accrual Test',
        repeat('d',64),
        'online',
        clock_timestamp(),
        true,
        'network',
        1,
        clock_timestamp()
    );

    IF labio_apply_verified_accrual(
        gen_random_uuid()
    ) IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'Unknown event accepted';
    END IF;

    RAISE NOTICE '01_UNKNOWN_EVENT_DENIED=PASS';

    INSERT INTO labio_credit_metering_events(
        event_id,server_id,beneficiary_id,category,
        interval_start,interval_end,
        pricing_version,amount,verification_reference
    ) VALUES
    (
        e1,'accrual-test',owner,'storage_usage',
        base_time,base_time+interval '1 hour',
        pricing,0.004,'accrual-test-1'
    ),
    (
        e2,'accrual-test',owner,'storage_usage',
        base_time+interval '1 hour',
        base_time+interval '2 hours',
        pricing,0.004,'accrual-test-2'
    ),
    (
        e3,'accrual-test',owner,'storage_usage',
        base_time+interval '2 hours',
        base_time+interval '3 hours',
        pricing,0.004,'accrual-test-3'
    ),
    (
        e4,'accrual-test',owner,'compute_availability',
        base_time,base_time+interval '1 hour',
        pricing,0.009,'accrual-test-4'
    ),
    (
        e5,'accrual-test',owner,'storage_usage',
        base_time+interval '3 hours',
        base_time+interval '4 hours',
        'invalid-version',0.10,'accrual-test-5'
    ),
    (
        e6,'accrual-test',owner,'storage_usage',
        clock_timestamp()+interval '1 day',
        clock_timestamp()+interval '25 hours',
        pricing,0.10,'accrual-test-6'
    );

    IF labio_apply_verified_accrual(e1)
       IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'First accrual failed';
    END IF;

    SELECT credits INTO balance
    FROM users WHERE id=owner;

    IF balance IS DISTINCT FROM 20 THEN
        RAISE EXCEPTION 'Premature wallet posting';
    END IF;

    RAISE NOTICE '02_SUBCENT_PRESERVED=PASS';

    IF labio_apply_verified_accrual(e2)
       IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Second accrual failed';
    END IF;

    SELECT pending_amount INTO pending
    FROM labio_credit_accruals
    WHERE beneficiary_id=owner
      AND category='storage_usage';

    IF pending IS DISTINCT FROM 0.008 THEN
        RAISE EXCEPTION 'Incorrect accumulation';
    END IF;

    RAISE NOTICE '03_ACCUMULATION=PASS';

    IF labio_apply_verified_accrual(e3)
       IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Third accrual failed';
    END IF;

    SELECT credits INTO balance
    FROM users WHERE id=owner;

    IF balance IS DISTINCT FROM 20.01 THEN
        RAISE EXCEPTION 'Incorrect wallet posting';
    END IF;

    RAISE NOTICE '04_WALLET_POSTING=PASS';

    SELECT pending_amount,lifetime_accrued,lifetime_paid
      INTO pending,accrued,paid
      FROM labio_credit_accruals
     WHERE beneficiary_id=owner
       AND category='storage_usage';

    IF pending IS DISTINCT FROM 0.002
       OR accrued IS DISTINCT FROM 0.012
       OR paid IS DISTINCT FROM 0.01 THEN
        RAISE EXCEPTION 'Fractional conservation failed';
    END IF;

    RAISE NOTICE '05_FRACTIONAL_CONSERVATION=PASS';

    IF labio_apply_verified_accrual(e3)
       IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Replay failed';
    END IF;

    IF (
        SELECT credits FROM users WHERE id=owner
    ) IS DISTINCT FROM 20.01 THEN
        RAISE EXCEPTION 'Duplicate posting';
    END IF;

    RAISE NOTICE '06_EVENT_IDEMPOTENCY=PASS';

    IF labio_apply_verified_accrual(e4)
       IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Category accrual failed';
    END IF;

    IF (
        SELECT credits FROM users WHERE id=owner
    ) IS DISTINCT FROM 20.01 THEN
        RAISE EXCEPTION 'Categories incorrectly merged';
    END IF;

    RAISE NOTICE '07_CATEGORY_ISOLATION=PASS';

    IF labio_apply_verified_accrual(e5)
       IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'Invalid pricing accepted';
    END IF;

    RAISE NOTICE '08_INVALID_PRICING_DENIED=PASS';

    IF labio_apply_verified_accrual(e6)
       IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'Future event accepted';
    END IF;

    RAISE NOTICE '09_FUTURE_EVENT_DENIED=PASS';

    BEGIN
        INSERT INTO labio_credit_metering_events(
            event_id,server_id,beneficiary_id,category,
            interval_start,interval_end,
            pricing_version,amount,verification_reference
        ) VALUES (
            gen_random_uuid(),'accrual-test',owner,
            'storage_usage',
            base_time+interval '30 minutes',
            base_time+interval '90 minutes',
            pricing,0.01,'overlapping-event'
        );

        RAISE EXCEPTION 'Overlapping interval accepted';

    EXCEPTION WHEN exclusion_violation THEN
        NULL;
    END;

    RAISE NOTICE '10_OVERLAP_DENIED=PASS';

    SELECT count(*) INTO entries
    FROM credit_transactions
    WHERE user_id=owner
      AND transaction_type='server_storage_usage';

    IF entries<>1 THEN
        RAISE EXCEPTION 'Incorrect ledger count';
    END IF;

    RAISE NOTICE '11_LEDGER_CONSISTENCY=PASS';

    SELECT count(*) INTO entries
    FROM labio_credit_accrual_postings
    WHERE beneficiary_id=owner;

    IF entries<>4 THEN
        RAISE EXCEPTION 'Incorrect event posting count';
    END IF;

    RAISE NOTICE '12_POSTING_CONSISTENCY=PASS';

    RAISE NOTICE 'ACCRUAL_TESTS=12_PASS';
END;
$$;

ROLLBACK;
