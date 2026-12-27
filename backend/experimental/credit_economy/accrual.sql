BEGIN;

CREATE TABLE labio_credit_accruals (
    beneficiary_id UUID NOT NULL REFERENCES users(id),
    category TEXT NOT NULL CHECK (
        category IN (
            'compute_availability',
            'storage_availability',
            'storage_usage'
        )
    ),
    pending_amount NUMERIC(24,12) NOT NULL DEFAULT 0
        CHECK (pending_amount >= 0 AND pending_amount < 0.01),
    lifetime_accrued NUMERIC(24,12) NOT NULL DEFAULT 0,
    lifetime_paid NUMERIC(24,2) NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (beneficiary_id,category),
    CHECK (
        lifetime_accrued = lifetime_paid + pending_amount
    )
);

CREATE TABLE labio_credit_metering_events (
    event_id UUID PRIMARY KEY,
    server_id TEXT NOT NULL REFERENCES server_nodes(server_id),
    beneficiary_id UUID NOT NULL REFERENCES users(id),
    category TEXT NOT NULL CHECK (
        category IN (
            'compute_availability',
            'storage_availability',
            'storage_usage'
        )
    ),
    interval_start TIMESTAMPTZ NOT NULL,
    interval_end TIMESTAMPTZ NOT NULL,
    pricing_version TEXT NOT NULL,
    amount NUMERIC(24,12) NOT NULL
        CHECK (amount >= 0),
    verification_reference TEXT NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    CHECK (interval_end > interval_start),
    CHECK (
        interval_end <= interval_start + interval '24 hours'
    ),
    UNIQUE (server_id,category,interval_start,interval_end)
);

CREATE TABLE labio_credit_accrual_postings (
    event_id UUID PRIMARY KEY
        REFERENCES labio_credit_metering_events(event_id),
    beneficiary_id UUID NOT NULL REFERENCES users(id),
    posted_amount NUMERIC(14,2) NOT NULL
        CHECK (posted_amount >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE FUNCTION labio_apply_verified_accrual(
    p_event UUID
) RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
DECLARE
    e labio_credit_metering_events%ROWTYPE;
    a labio_credit_accruals%ROWTYPE;
    v_total NUMERIC;
    v_payable NUMERIC;
    v_remainder NUMERIC;
BEGIN
    SELECT * INTO e
      FROM labio_credit_metering_events
     WHERE event_id=p_event
       FOR UPDATE;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    IF e.pricing_version IS DISTINCT FROM
       'experimental-2026.12-v1'
       OR e.interval_end > clock_timestamp()
    THEN
        RETURN FALSE;
    END IF;

    IF EXISTS (
        SELECT 1 FROM labio_credit_accrual_postings
         WHERE event_id=p_event
    ) THEN
        RETURN TRUE;
    END IF;

    INSERT INTO labio_credit_accruals(
        beneficiary_id,category
    ) VALUES (
        e.beneficiary_id,e.category
    )
    ON CONFLICT DO NOTHING;

    SELECT * INTO a
      FROM labio_credit_accruals
     WHERE beneficiary_id=e.beneficiary_id
       AND category=e.category
       FOR UPDATE;

    v_total := a.pending_amount + e.amount;
    v_payable := trunc(v_total,2);
    v_remainder := v_total-v_payable;

    IF v_payable > 999999999999.99 THEN
        RETURN FALSE;
    END IF;

    IF v_payable > 0 THEN

        UPDATE users
           SET credits=credits+v_payable
         WHERE id=e.beneficiary_id;

        INSERT INTO credit_transactions(
            user_id,amount,transaction_type,metadata
        ) VALUES (
            e.beneficiary_id,
            v_payable,
            'server_' || e.category,
            jsonb_build_object(
                'event_id',p_event,
                'server_id',e.server_id,
                'pricing_version',e.pricing_version,
                'verification_reference',
                e.verification_reference
            )
        );

    END IF;

    UPDATE labio_credit_accruals
       SET pending_amount=v_remainder,
           lifetime_accrued=lifetime_accrued+e.amount,
           lifetime_paid=lifetime_paid+v_payable,
           updated_at=clock_timestamp()
     WHERE beneficiary_id=e.beneficiary_id
       AND category=e.category;

    INSERT INTO labio_credit_accrual_postings(
        event_id,beneficiary_id,posted_amount
    ) VALUES (
        p_event,e.beneficiary_id,v_payable
    );

    RETURN TRUE;
END;
$$;

REVOKE ALL ON TABLE labio_credit_accruals FROM PUBLIC;
REVOKE ALL ON TABLE labio_credit_metering_events FROM PUBLIC;
REVOKE ALL ON TABLE labio_credit_accrual_postings FROM PUBLIC;
REVOKE ALL ON FUNCTION labio_apply_verified_accrual(UUID)
FROM PUBLIC;

COMMIT;
