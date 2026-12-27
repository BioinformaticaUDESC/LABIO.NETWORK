BEGIN;

DO $$
DECLARE
    payer UUID := gen_random_uuid();
    stranger UUID := gen_random_uuid();
    job UUID := gen_random_uuid();
    task UUID := gen_random_uuid();
    task2 UUID := gen_random_uuid();
    reservation UUID := gen_random_uuid();
    pricing TEXT := 'experimental-2026.12-v1';
    balance NUMERIC;
    transactions INTEGER;
BEGIN
    INSERT INTO users(id,email,credits)
    VALUES
        (payer,'wallet-test@example.invalid',100),
        (stranger,'stranger-test@example.invalid',100);

    INSERT INTO scientific_jobs(id,user_id,tool)
    VALUES (job,payer,'fastp');

    INSERT INTO job_tasks(id,scientific_job_id,sequence,tool)
    VALUES
        (task,job,1,'fastp'),
        (task2,job,2,'fastp');

    IF labio_reserve_credits(
        reservation,task,stranger,10,pricing
    ) IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'Unauthorized payer accepted';
    END IF;

    RAISE NOTICE '01_UNAUTHORIZED_PAYER=PASS';

    IF labio_reserve_credits(
        reservation,task,payer,-10,pricing
    ) IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'Negative reservation accepted';
    END IF;

    RAISE NOTICE '02_NEGATIVE_AMOUNT=PASS';

    IF labio_reserve_credits(
        reservation,task,payer,10.001,pricing
    ) IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'Invalid precision accepted';
    END IF;

    RAISE NOTICE '03_DECIMAL_PRECISION=PASS';

    IF labio_reserve_credits(
        reservation,task,payer,101,pricing
    ) IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'Insufficient balance accepted';
    END IF;

    RAISE NOTICE '04_INSUFFICIENT_BALANCE=PASS';

    IF labio_reserve_credits(
        reservation,task,payer,10,'invalid-version'
    ) IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'Invalid pricing accepted';
    END IF;

    RAISE NOTICE '05_PRICING_VERSION=PASS';

    IF labio_reserve_credits(
        reservation,task,payer,10,pricing
    ) IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Reservation failed';
    END IF;

    SELECT credits INTO balance
    FROM users WHERE id=payer;

    IF balance IS DISTINCT FROM 90 THEN
        RAISE EXCEPTION 'Unexpected balance: %',balance;
    END IF;

    RAISE NOTICE '06_RESERVATION=PASS';

    IF labio_reserve_credits(
        reservation,task,payer,10,pricing
    ) IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Idempotent reservation failed';
    END IF;

    SELECT credits INTO balance
    FROM users WHERE id=payer;

    IF balance IS DISTINCT FROM 90 THEN
        RAISE EXCEPTION 'Duplicate charge detected';
    END IF;

    RAISE NOTICE '07_RESERVATION_IDEMPOTENCY=PASS';

    IF labio_reserve_credits(
        gen_random_uuid(),task,payer,10,pricing
    ) IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'Second reservation accepted';
    END IF;

    RAISE NOTICE '08_DUPLICATE_RESERVATION=PASS';

    IF labio_reserve_credits(
        gen_random_uuid(),task2,payer,91,pricing
    ) IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'Wallet overdraft accepted';
    END IF;

    RAISE NOTICE '09_OVERDRAFT_PROTECTION=PASS';

    IF labio_refund_reservation(
        reservation
    ) IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'Premature refund accepted';
    END IF;

    RAISE NOTICE '10_PREMATURE_REFUND_DENIED=PASS';

    UPDATE job_tasks SET status='failed'
    WHERE id=task;

    IF labio_refund_reservation(
        reservation
    ) IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Refund failed';
    END IF;

    SELECT credits INTO balance
    FROM users WHERE id=payer;

    IF balance IS DISTINCT FROM 100 THEN
        RAISE EXCEPTION 'Incorrect refund balance';
    END IF;

    RAISE NOTICE '11_FULL_REFUND=PASS';

    IF labio_refund_reservation(
        reservation
    ) IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Refund replay failed';
    END IF;

    SELECT credits INTO balance
    FROM users WHERE id=payer;

    IF balance IS DISTINCT FROM 100 THEN
        RAISE EXCEPTION 'Duplicate refund detected';
    END IF;

    RAISE NOTICE '12_REFUND_IDEMPOTENCY=PASS';

    SELECT count(*) INTO transactions
    FROM credit_transactions
    WHERE task_id=task
      AND transaction_type IN (
          'server_compute_reserve',
          'server_compute_refund'
      );

    IF transactions <> 2 THEN
        RAISE EXCEPTION 'Unexpected transaction count';
    END IF;

    RAISE NOTICE '13_TRANSACTION_LEDGER=PASS';

    IF (
        SELECT sum(amount)
        FROM credit_transactions
        WHERE task_id=task
          AND transaction_type IN (
              'server_compute_reserve',
              'server_compute_refund'
          )
    ) IS DISTINCT FROM 0 THEN
        RAISE EXCEPTION 'Credit conservation failed';
    END IF;

    RAISE NOTICE '14_CREDIT_CONSERVATION=PASS';

    RAISE NOTICE 'WALLET_TESTS=14_PASS';
END;
$$;

ROLLBACK;
