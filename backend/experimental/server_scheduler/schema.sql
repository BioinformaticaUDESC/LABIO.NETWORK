BEGIN;

CREATE TABLE IF NOT EXISTS server_execution_leases (
    lease_id UUID PRIMARY KEY,
    task_id UUID NOT NULL REFERENCES job_tasks(id),
    server_id TEXT NOT NULL REFERENCES server_nodes(server_id),

    attempt INTEGER NOT NULL CHECK (attempt > 0),

    state TEXT NOT NULL CHECK (
        state IN (
            'LEASED',
            'RUNNING',
            'UPLOADING',
            'COMPLETED',
            'FAILED',
            'EXPIRED',
            'CANCELLED'
        )
    ),

    policy_revision BIGINT NOT NULL CHECK (
        policy_revision > 0
    ),

    resources JSONB NOT NULL DEFAULT '{}'::jsonb,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,

    started_at TIMESTAMPTZ,
    finished_at TIMESTAMPTZ,

    result_sha256 TEXT CHECK (
        result_sha256 IS NULL OR
        result_sha256 ~ '^[a-f0-9]{64}$'
    ),

    UNIQUE (task_id, attempt),

    CHECK (expires_at > created_at)
);

CREATE UNIQUE INDEX IF NOT EXISTS
    server_execution_one_active_lease
ON server_execution_leases(task_id)
WHERE state IN ('LEASED', 'RUNNING', 'UPLOADING');

CREATE INDEX IF NOT EXISTS
    server_execution_expiration_idx
ON server_execution_leases(expires_at)
WHERE state IN ('LEASED', 'RUNNING', 'UPLOADING');

CREATE INDEX IF NOT EXISTS
    server_execution_node_idx
ON server_execution_leases(server_id, state);

CREATE TABLE IF NOT EXISTS server_execution_events (
    event_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    lease_id UUID NOT NULL
        REFERENCES server_execution_leases(lease_id),

    event_type TEXT NOT NULL,
    previous_state TEXT,
    new_state TEXT,

    details JSONB NOT NULL DEFAULT '{}'::jsonb,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS
    server_execution_events_lease_idx
ON server_execution_events(lease_id, event_id);

COMMIT;
