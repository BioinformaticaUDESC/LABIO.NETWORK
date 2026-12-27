BEGIN;

CREATE OR REPLACE FUNCTION acquire_integrated_server_lease(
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
    v_task job_tasks%ROWTYPE;
    v_server server_nodes%ROWTYPE;
    v_owner UUID;
    v_attempt INTEGER;
BEGIN
    SELECT *
    INTO v_server
    FROM server_nodes
    WHERE server_id = p_server
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    IF NOT v_server.sharing_enabled
       OR v_server.sharing_consent_at IS NULL
       OR v_server.sharing_revision
          IS DISTINCT FROM p_revision
       OR v_server.status <> 'online'
       OR v_server.last_seen IS NULL
       OR v_server.last_seen <
          clock_timestamp() - INTERVAL '90 seconds'
       OR v_server.sharing_scope NOT IN (
           'network', 'private'
       )
    THEN
        RETURN NULL;
    END IF;

    SELECT *
    INTO v_task
    FROM job_tasks
    WHERE id = p_task
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    IF v_task.status <> 'queued'
       OR v_task.assigned_node_id IS NOT NULL
       OR v_task.assigned_server_id IS NOT NULL
       OR v_task.active_server_lease_id IS NOT NULL
       OR v_task.execution_job_id IS NOT NULL
       OR v_task.attempt >= v_task.max_attempts
       OR (
           v_task.executor_type IS NOT NULL
           AND v_task.executor_type <> 'server'
       )
    THEN
        RETURN NULL;
    END IF;

    SELECT user_id
    INTO v_owner
    FROM scientific_jobs
    WHERE id = v_task.scientific_job_id;

    IF NOT FOUND OR v_owner IS NULL THEN
        RETURN NULL;
    END IF;

    IF v_server.sharing_scope = 'private'
       AND v_owner IS DISTINCT FROM
           v_server.owner_user_id
    THEN
        RETURN NULL;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM server_execution_leases
        WHERE task_id = p_task
          AND state IN (
              'LEASED',
              'RUNNING',
              'UPLOADING',
              'COMPLETED'
          )
    ) THEN
        RETURN NULL;
    END IF;

    v_attempt := v_task.attempt + 1;

    INSERT INTO server_execution_leases (
        lease_id,
        task_id,
        server_id,
        attempt,
        state,
        policy_revision,
        resources,
        expires_at
    )
    VALUES (
        p_lease,
        p_task,
        p_server,
        v_attempt,
        'LEASED',
        p_revision,
        p_resources,
        clock_timestamp() + INTERVAL '180 seconds'
    );

    UPDATE job_tasks
    SET status = 'claimed',
        executor_type = 'server',
        assigned_server_id = p_server,
        active_server_lease_id = p_lease,
        scheduler_revision = scheduler_revision + 1,
        sharing_revision = p_revision,
        attempt = v_attempt,
        claimed_at = clock_timestamp(),
        heartbeat_at = clock_timestamp()
    WHERE id = p_task;

    INSERT INTO server_execution_events (
        lease_id,
        event_type,
        new_state
    )
    VALUES (
        p_lease,
        'ACQUIRED_INTEGRATED',
        'LEASED'
    );

    RETURN p_lease;
END;
$$;

COMMIT;
