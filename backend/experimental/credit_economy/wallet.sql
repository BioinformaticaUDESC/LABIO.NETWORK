BEGIN;

CREATE TABLE labio_credit_reservations (
    reservation_id UUID PRIMARY KEY,
    task_id UUID NOT NULL UNIQUE REFERENCES job_tasks(id),
    payer_id UUID NOT NULL REFERENCES users(id),
    reserved_amount NUMERIC(14,2) NOT NULL
        CHECK (reserved_amount > 0),
    charged_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
    refunded_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
    beneficiary_id UUID REFERENCES users(id),
    lease_id UUID REFERENCES server_execution_leases(lease_id),
    pricing_version TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT 'RESERVED'
        CHECK (state IN ('RESERVED','SETTLED','REFUNDED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    settled_at TIMESTAMPTZ,
    CHECK (charged_amount >= 0),
    CHECK (refunded_amount >= 0),
    CHECK (charged_amount + refunded_amount <= reserved_amount)
);

CREATE FUNCTION labio_reserve_credits(
    p_reservation UUID,
    p_task UUID,
    p_payer UUID,
    p_amount NUMERIC,
    p_pricing TEXT
) RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
DECLARE
    existing labio_credit_reservations%ROWTYPE;
    v_owner UUID;
    v_job UUID;
BEGIN
    IF p_amount IS NULL
       OR p_amount <= 0
       OR p_amount > 999999999999.99
       OR p_amount <> trunc(p_amount,2)
       OR p_pricing IS DISTINCT FROM 'experimental-2026.12-v1'
    THEN
        RETURN FALSE;
    END IF;

    SELECT sj.user_id, jt.scientific_job_id
      INTO v_owner, v_job
      FROM job_tasks jt
      JOIN scientific_jobs sj ON sj.id=jt.scientific_job_id
     WHERE jt.id=p_task
       FOR UPDATE OF jt;

    IF NOT FOUND OR v_owner IS DISTINCT FROM p_payer THEN
        RETURN FALSE;
    END IF;

    SELECT * INTO existing
      FROM labio_credit_reservations
     WHERE task_id=p_task
       FOR UPDATE;

    IF FOUND THEN
        RETURN existing.reservation_id=p_reservation
           AND existing.payer_id=p_payer
           AND existing.reserved_amount=p_amount
           AND existing.pricing_version=p_pricing
           AND existing.state='RESERVED';
    END IF;

    UPDATE users
       SET credits=credits-p_amount
     WHERE id=p_payer
       AND credits>=p_amount;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    INSERT INTO labio_credit_reservations(
        reservation_id,task_id,payer_id,
        reserved_amount,pricing_version
    ) VALUES (
        p_reservation,p_task,p_payer,p_amount,p_pricing
    );

    INSERT INTO credit_transactions(
        user_id,task_id,scientific_job_id,
        amount,transaction_type,metadata
    ) VALUES (
        p_payer,p_task,v_job,-p_amount,
        'server_compute_reserve',
        jsonb_build_object(
            'reservation_id',p_reservation,
            'pricing_version',p_pricing
        )
    );

    RETURN TRUE;
END;
$$;

CREATE FUNCTION labio_refund_reservation(
    p_reservation UUID
) RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
DECLARE
    r labio_credit_reservations%ROWTYPE;
    v_task UUID;
    v_job UUID;
    v_status TEXT;
BEGIN
    SELECT task_id INTO v_task
      FROM labio_credit_reservations
     WHERE reservation_id=p_reservation;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    SELECT status,scientific_job_id
      INTO v_status,v_job
      FROM job_tasks
     WHERE id=v_task
       FOR UPDATE;

    SELECT * INTO r
      FROM labio_credit_reservations
     WHERE reservation_id=p_reservation
       FOR UPDATE;

    IF r.state='REFUNDED' THEN
        RETURN TRUE;
    END IF;

    IF r.state<>'RESERVED'
       OR v_status NOT IN ('failed','cancelled')
    THEN
        RETURN FALSE;
    END IF;

    IF EXISTS (
        SELECT 1 FROM server_execution_leases
         WHERE task_id=v_task
           AND state IN (
               'LEASED','RUNNING','UPLOADING','COMPLETED'
           )
    ) THEN
        RETURN FALSE;
    END IF;

    UPDATE users
       SET credits=credits+r.reserved_amount
     WHERE id=r.payer_id;

    INSERT INTO credit_transactions(
        user_id,task_id,scientific_job_id,
        amount,transaction_type,metadata
    ) VALUES (
        r.payer_id,v_task,v_job,r.reserved_amount,
        'server_compute_refund',
        jsonb_build_object(
            'reservation_id',p_reservation
        )
    );

    UPDATE labio_credit_reservations
       SET state='REFUNDED',
           refunded_amount=reserved_amount,
           settled_at=clock_timestamp()
     WHERE reservation_id=p_reservation;

    RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION labio_reserve_credits(
    UUID,UUID,UUID,NUMERIC,TEXT
) FROM PUBLIC;

REVOKE ALL ON FUNCTION labio_refund_reservation(
    UUID
) FROM PUBLIC;

REVOKE ALL ON TABLE labio_credit_reservations FROM PUBLIC;

COMMIT;
