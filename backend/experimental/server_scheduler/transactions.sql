BEGIN;

CREATE OR REPLACE FUNCTION acquire_server_lease(
    p_lease UUID,
    p_task UUID,
    p_server TEXT,
    p_revision BIGINT,
    p_resources JSONB
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
    v_attempt INTEGER;
BEGIN
    PERFORM 1
    FROM job_tasks
    WHERE id = p_task
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM server_execution_leases
        WHERE task_id = p_task
        AND state IN (
            'LEASED', 'RUNNING',
            'UPLOADING', 'COMPLETED'
        )
    ) THEN
        RETURN NULL;
    END IF;

    SELECT COALESCE(MAX(attempt), 0) + 1
    INTO v_attempt
    FROM server_execution_leases
    WHERE task_id = p_task;

    IF v_attempt > 3 THEN
        RETURN NULL;
    END IF;

    INSERT INTO server_execution_leases (
        lease_id, task_id, server_id,
        attempt, state, policy_revision,
        resources, expires_at
    )
    VALUES (
        p_lease, p_task, p_server,
        v_attempt, 'LEASED', p_revision,
        p_resources,
        clock_timestamp() + INTERVAL '180 seconds'
    );

    INSERT INTO server_execution_events (
        lease_id, event_type, new_state
    )
    VALUES (
        p_lease, 'ACQUIRED', 'LEASED'
    );

    RETURN p_lease;
END;
$$;

CREATE OR REPLACE FUNCTION renew_server_lease(
    p_lease UUID,
    p_server TEXT,
    p_revision BIGINT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
BEGIN
    UPDATE server_execution_leases
    SET expires_at =
            clock_timestamp() + INTERVAL '180 seconds',
        updated_at = clock_timestamp()
    WHERE lease_id = p_lease
      AND server_id = p_server
      AND policy_revision = p_revision
      AND expires_at > clock_timestamp()
      AND state IN (
          'LEASED', 'RUNNING', 'UPLOADING'
      );

    RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION transition_server_lease(
    p_lease UUID,
    p_server TEXT,
    p_revision BIGINT,
    p_target TEXT,
    p_sha256 TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
DECLARE
    v_previous TEXT;
    v_digest TEXT;
BEGIN
    SELECT state, result_sha256
    INTO v_previous, v_digest
    FROM server_execution_leases
    WHERE lease_id = p_lease
      AND server_id = p_server
      AND policy_revision = p_revision
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    IF v_previous = 'COMPLETED'
       AND p_target = 'COMPLETED' THEN
        RETURN p_sha256 IS NOT NULL
           AND p_sha256 = v_digest;
    END IF;

    IF NOT (
        (v_previous = 'LEASED'
         AND p_target IN (
             'RUNNING', 'FAILED', 'CANCELLED'
         ))
        OR
        (v_previous = 'RUNNING'
         AND p_target IN (
             'UPLOADING', 'FAILED', 'CANCELLED'
         ))
        OR
        (v_previous = 'UPLOADING'
         AND p_target IN (
             'COMPLETED', 'FAILED', 'CANCELLED'
         ))
    ) THEN
        RETURN FALSE;
    END IF;

    IF p_target = 'COMPLETED'
       AND (
           p_sha256 IS NULL
           OR p_sha256 !~ '^[a-f0-9]{64}$'
       ) THEN
        RETURN FALSE;
    END IF;

    UPDATE server_execution_leases
    SET state = p_target,
        updated_at = clock_timestamp(),

        started_at = CASE
            WHEN p_target = 'RUNNING'
            THEN clock_timestamp()
            ELSE started_at
        END,

        finished_at = CASE
            WHEN p_target IN (
                'COMPLETED', 'FAILED', 'CANCELLED'
            )
            THEN clock_timestamp()
            ELSE finished_at
        END,

        result_sha256 = CASE
            WHEN p_target = 'COMPLETED'
            THEN p_sha256
            ELSE result_sha256
        END

    WHERE lease_id = p_lease
      AND expires_at > clock_timestamp();

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    INSERT INTO server_execution_events (
        lease_id, event_type,
        previous_state, new_state
    )
    VALUES (
        p_lease, 'TRANSITION',
        v_previous, p_target
    );

    RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION expire_server_leases()
RETURNS BIGINT
LANGUAGE plpgsql
AS $$
DECLARE
    v_count BIGINT;
BEGIN
    WITH candidates AS (
        SELECT lease_id, state
        FROM server_execution_leases
        WHERE expires_at <= clock_timestamp()
          AND state IN (
              'LEASED', 'RUNNING', 'UPLOADING'
          )
        FOR UPDATE SKIP LOCKED
    ),
    expired AS (
        UPDATE server_execution_leases AS l
        SET state = 'EXPIRED',
            updated_at = clock_timestamp(),
            finished_at = clock_timestamp()
        FROM candidates AS c
        WHERE l.lease_id = c.lease_id
        RETURNING l.lease_id, c.state
    ),
    events AS (
        INSERT INTO server_execution_events (
            lease_id, event_type,
            previous_state, new_state
        )
        SELECT lease_id, 'EXPIRATION',
               state, 'EXPIRED'
        FROM expired
        RETURNING event_id
    )
    SELECT COUNT(*) INTO v_count FROM events;

    RETURN v_count;
END;
$$;

COMMIT;
