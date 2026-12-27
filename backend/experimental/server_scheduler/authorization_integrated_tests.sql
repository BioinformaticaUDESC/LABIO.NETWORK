BEGIN;

DO $$
DECLARE
    owner_id UUID := gen_random_uuid();
    researcher_id UUID := gen_random_uuid();

    owner_job UUID := gen_random_uuid();
    researcher_job UUID := gen_random_uuid();

    t_owner UUID := gen_random_uuid();
    t_network UUID := gen_random_uuid();
    t_denied UUID := gen_random_uuid();
    t_exhausted UUID := gen_random_uuid();
    t_mobile UUID := gen_random_uuid();

    result UUID;
    mobile_node UUID;

BEGIN
    IF EXISTS (SELECT 1 FROM users)
       OR EXISTS (SELECT 1 FROM server_nodes)
       OR EXISTS (SELECT 1 FROM job_tasks)
    THEN
        RAISE EXCEPTION 'Database is not empty';
    END IF;

    INSERT INTO users(id, email)
    VALUES
        (owner_id, 'owner@example.invalid'),
        (researcher_id, 'researcher@example.invalid');

    INSERT INTO scientific_jobs(id, user_id, tool)
    VALUES
        (owner_job, owner_id, 'fastp'),
        (researcher_job, researcher_id, 'fastp');

    INSERT INTO job_tasks(
        id, scientific_job_id, sequence, tool
    )
    VALUES
        (t_owner, owner_job, 1, 'fastp'),
        (t_network, researcher_job, 1, 'fastp'),
        (t_denied, researcher_job, 2, 'fastp'),
        (t_exhausted, researcher_job, 3, 'fastp'),
        (t_mobile, researcher_job, 4, 'fastp');

    INSERT INTO server_nodes(
        server_id,
        device_id,
        owner_user_id,
        name,
        access_token_hash,
        status,
        last_seen
    )
    VALUES (
        'test-server',
        'test-device',
        owner_id,
        'Synthetic Server',
        repeat('a', 64),
        'online',
        clock_timestamp()
    );

    -- 01: servidor inexistente

    IF acquire_integrated_server_lease(
        gen_random_uuid(), t_network,
        'unknown-server', 1, '{}'::jsonb
    ) IS NOT NULL THEN
        RAISE EXCEPTION 'Unknown server accepted';
    END IF;

    RAISE NOTICE '01_UNKNOWN_SERVER=PASS';

    -- 02: ausência de consentimento

    IF acquire_integrated_server_lease(
        gen_random_uuid(), t_network,
        'test-server', 1, '{}'::jsonb
    ) IS NOT NULL THEN
        RAISE EXCEPTION 'Server without consent accepted';
    END IF;

    RAISE NOTICE '02_NO_CONSENT=PASS';

    -- Autorizar compartilhamento

    UPDATE server_nodes
    SET sharing_enabled = TRUE,
        sharing_consent_at = clock_timestamp(),
        sharing_scope = 'network'
    WHERE server_id = 'test-server';

    -- 03: revisão incorreta

    IF acquire_integrated_server_lease(
        gen_random_uuid(), t_network,
        'test-server', 999, '{}'::jsonb
    ) IS NOT NULL THEN
        RAISE EXCEPTION 'Invalid revision accepted';
    END IF;

    RAISE NOTICE '03_STALE_REVISION=PASS';

    -- 04: servidor offline

    UPDATE server_nodes
    SET status = 'offline'
    WHERE server_id = 'test-server';

    IF acquire_integrated_server_lease(
        gen_random_uuid(), t_network,
        'test-server', 1, '{}'::jsonb
    ) IS NOT NULL THEN
        RAISE EXCEPTION 'Offline server accepted';
    END IF;

    RAISE NOTICE '04_OFFLINE=PASS';

    -- 05: heartbeat expirado

    UPDATE server_nodes
    SET status = 'online',
        last_seen = clock_timestamp() - interval '5 minutes'
    WHERE server_id = 'test-server';

    IF acquire_integrated_server_lease(
        gen_random_uuid(), t_network,
        'test-server', 1, '{}'::jsonb
    ) IS NOT NULL THEN
        RAISE EXCEPTION 'Stale heartbeat accepted';
    END IF;

    RAISE NOTICE '05_STALE_HEARTBEAT=PASS';

    UPDATE server_nodes
    SET last_seen = clock_timestamp(),
        sharing_scope = 'paused'
    WHERE server_id = 'test-server';

    -- 06: compartilhamento pausado

    IF acquire_integrated_server_lease(
        gen_random_uuid(), t_network,
        'test-server', 1, '{}'::jsonb
    ) IS NOT NULL THEN
        RAISE EXCEPTION 'Paused server accepted';
    END IF;

    RAISE NOTICE '06_PAUSED=PASS';

    -- 07: servidor privado, outro pesquisador

    UPDATE server_nodes
    SET sharing_scope = 'private'
    WHERE server_id = 'test-server';

    IF acquire_integrated_server_lease(
        gen_random_uuid(), t_denied,
        'test-server', 1, '{}'::jsonb
    ) IS NOT NULL THEN
        RAISE EXCEPTION 'Private server accepted stranger';
    END IF;

    RAISE NOTICE '07_PRIVATE_STRANGER_DENIED=PASS';

    -- 08: servidor privado, proprietário

    result := acquire_integrated_server_lease(
        gen_random_uuid(), t_owner,
        'test-server', 1, '{}'::jsonb
    );

    IF result IS NULL THEN
        RAISE EXCEPTION 'Private owner denied';
    END IF;

    RAISE NOTICE '08_PRIVATE_OWNER_ACCEPTED=PASS';

    -- 09: compartilhamento público autorizado

    UPDATE server_nodes
    SET sharing_scope = 'network'
    WHERE server_id = 'test-server';

    result := acquire_integrated_server_lease(
        gen_random_uuid(), t_network,
        'test-server', 1, '{}'::jsonb
    );

    IF result IS NULL THEN
        RAISE EXCEPTION 'Network researcher denied';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM job_tasks
        WHERE id = t_network
          AND status = 'assigned'
          AND executor_type = 'server'
          AND assigned_server_id = 'test-server'
          AND active_server_lease_id = result
          AND attempt = 1
    ) THEN
        RAISE EXCEPTION 'Task assignment inconsistent';
    END IF;

    RAISE NOTICE '09_NETWORK_ASSIGNMENT=PASS';

    -- 10: atribuição duplicada

    IF acquire_integrated_server_lease(
        gen_random_uuid(), t_network,
        'test-server', 1, '{}'::jsonb
    ) IS NOT NULL THEN
        RAISE EXCEPTION 'Duplicate assignment accepted';
    END IF;

    RAISE NOTICE '10_DUPLICATE_ASSIGNMENT=PASS';

    -- 11: tentativas esgotadas

    UPDATE job_tasks
    SET attempt = max_attempts
    WHERE id = t_exhausted;

    IF acquire_integrated_server_lease(
        gen_random_uuid(), t_exhausted,
        'test-server', 1, '{}'::jsonb
    ) IS NOT NULL THEN
        RAISE EXCEPTION 'Exhausted task accepted';
    END IF;

    RAISE NOTICE '11_MAX_ATTEMPTS=PASS';

    -- 12: tarefa atribuída ao Mobile

    INSERT INTO nodes DEFAULT VALUES
    RETURNING id INTO mobile_node;

    UPDATE job_tasks
    SET assigned_node_id = mobile_node,
        executor_type = 'mobile',
        status = 'assigned'
    WHERE id = t_mobile;

    IF acquire_integrated_server_lease(
        gen_random_uuid(), t_mobile,
        'test-server', 1, '{}'::jsonb
    ) IS NOT NULL THEN
        RAISE EXCEPTION 'Mobile task stolen';
    END IF;

    RAISE NOTICE '12_MOBILE_ASSIGNMENT_PROTECTED=PASS';

    -- 13: revogação de consentimento

    UPDATE server_nodes
    SET sharing_enabled = FALSE,
        sharing_revision = 2
    WHERE server_id = 'test-server';

    IF acquire_integrated_server_lease(
        gen_random_uuid(), t_denied,
        'test-server', 2, '{}'::jsonb
    ) IS NOT NULL THEN
        RAISE EXCEPTION 'Revoked server accepted';
    END IF;

    RAISE NOTICE '13_REVOKED_CONSENT=PASS';

    RAISE NOTICE 'AUTHORIZATION_TESTS=13_PASS';
END;
$$;

ROLLBACK;
