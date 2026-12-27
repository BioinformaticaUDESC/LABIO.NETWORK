BEGIN;
CREATE FUNCTION labio_settle_paid_execution(
    p_reservation UUID,
    p_lease UUID
) RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
DECLARE
    r labio_credit_reservations%ROWTYPE;
    l server_execution_leases%ROWTYPE;
    v labio_verified_execution%ROWTYPE;
    v_task UUID;
    v_job UUID;
    v_status TEXT;
    v_beneficiary UUID;
    v_refund NUMERIC(14,2);
BEGIN
    SELECT task_id INTO v_task
      FROM labio_credit_reservations
     WHERE reservation_id=p_reservation;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    SELECT scientific_job_id,status
      INTO v_job,v_status
      FROM job_tasks
     WHERE id=v_task
       FOR UPDATE;

    SELECT * INTO r
      FROM labio_credit_reservations
     WHERE reservation_id=p_reservation
       FOR UPDATE;

    IF NOT EXISTS (SELECT 1 FROM labio_paid_admissions WHERE lease_id=p_lease AND reservation_id=p_reservation) THEN RETURN FALSE; END IF;

    IF r.state='SETTLED' THEN
        RETURN r.lease_id IS NOT DISTINCT FROM p_lease;
    END IF;

    IF r.state<>'RESERVED'
       OR v_status<>'completed'
    THEN
        RETURN FALSE;
    END IF;

    SELECT * INTO l
      FROM server_execution_leases
     WHERE lease_id=p_lease
       FOR UPDATE;

    IF NOT FOUND
       OR l.task_id IS DISTINCT FROM v_task
       OR l.state<>'COMPLETED'
    THEN
        RETURN FALSE;
    END IF;

    SELECT * INTO v
      FROM labio_verified_execution
     WHERE lease_id=p_lease
       FOR UPDATE;

    IF NOT FOUND
       OR v.result_sha256 IS DISTINCT FROM l.result_sha256
       OR v.pricing_version IS DISTINCT FROM r.pricing_version
       OR v.verified_amount>r.reserved_amount
    THEN
        RETURN FALSE;
    END IF;

    IF NOT EXISTS (
        SELECT 1
          FROM task_results
         WHERE task_id=v_task
           AND attempt=l.attempt
           AND result_checksum=v.result_sha256
    ) THEN
        RETURN FALSE;
    END IF;

    SELECT beneficiary_id INTO v_beneficiary
      FROM labio_paid_admissions
     WHERE lease_id=p_lease AND reservation_id=p_reservation;

    IF EXISTS (SELECT 1 FROM credit_transactions
      WHERE (task_id=v_task OR scientific_job_id=v_job)
      AND transaction_type NOT IN ('server_compute_reserve','server_compute_refund','server_compute_reward')) THEN
        RETURN FALSE;
    END IF;

    IF v_beneficiary IS NULL THEN
        RETURN FALSE;
    END IF;

    -- Lock wallets in deterministic order.
    PERFORM id
      FROM users
     WHERE id IN (r.payer_id,v_beneficiary)
     ORDER BY id
       FOR UPDATE;

    v_refund := r.reserved_amount-v.verified_amount;

    IF v.verified_amount>0 THEN

        UPDATE users
           SET credits=credits+v.verified_amount
         WHERE id=v_beneficiary;

        INSERT INTO credit_transactions(
            user_id,task_id,scientific_job_id,
            amount,transaction_type,metadata
        ) VALUES (
            v_beneficiary,v_task,v_job,
            v.verified_amount,
            'server_compute_reward',
            jsonb_build_object(
                'reservation_id',p_reservation,
                'lease_id',p_lease,
                'pricing_version',v.pricing_version,
                'verification_reference',
                v.verification_reference
            )
        );

    END IF;

    IF v_refund>0 THEN

        UPDATE users
           SET credits=credits+v_refund
         WHERE id=r.payer_id;

        INSERT INTO credit_transactions(
            user_id,task_id,scientific_job_id,
            amount,transaction_type,metadata
        ) VALUES (
            r.payer_id,v_task,v_job,
            v_refund,
            'server_compute_refund',
            jsonb_build_object(
                'reservation_id',p_reservation,
                'lease_id',p_lease
            )
        );

    END IF;

    UPDATE labio_credit_reservations
       SET state='SETTLED',
           charged_amount=v.verified_amount,
           refunded_amount=v_refund,
           beneficiary_id=v_beneficiary,
           lease_id=p_lease,
           settled_at=clock_timestamp()
     WHERE reservation_id=p_reservation;

    RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION labio_settle_paid_execution(
    UUID,UUID
) FROM PUBLIC;

REVOKE ALL ON FUNCTION labio_settle_execution(UUID,UUID) FROM PUBLIC;
COMMIT;
