BEGIN;

ALTER TABLE server_nodes
    ADD COLUMN IF NOT EXISTS sharing_enabled
        BOOLEAN NOT NULL DEFAULT FALSE,

    ADD COLUMN IF NOT EXISTS sharing_scope
        TEXT NOT NULL DEFAULT 'network',

    ADD COLUMN IF NOT EXISTS sharing_revision
        BIGINT NOT NULL DEFAULT 1,

    ADD COLUMN IF NOT EXISTS sharing_consent_at
        TIMESTAMPTZ,

    ADD COLUMN IF NOT EXISTS sharing_groups
        JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE server_nodes
    ADD CONSTRAINT server_sharing_scope_valid
    CHECK (
        sharing_scope IN (
            'network',
            'institutional',
            'groups',
            'private',
            'paused'
        )
    ),

    ADD CONSTRAINT server_sharing_revision_valid
    CHECK (sharing_revision > 0),

    ADD CONSTRAINT server_sharing_consent_required
    CHECK (
        NOT sharing_enabled
        OR sharing_consent_at IS NOT NULL
    ),

    ADD CONSTRAINT server_sharing_groups_valid
    CHECK (jsonb_typeof(sharing_groups) = 'array');

ALTER TABLE job_tasks
    ADD COLUMN IF NOT EXISTS executor_type TEXT,

    ADD COLUMN IF NOT EXISTS assigned_server_id TEXT
        REFERENCES server_nodes(server_id),

    ADD COLUMN IF NOT EXISTS active_server_lease_id UUID
        REFERENCES server_execution_leases(lease_id),

    ADD COLUMN IF NOT EXISTS scheduler_revision
        BIGINT NOT NULL DEFAULT 0,

    ADD COLUMN IF NOT EXISTS sharing_revision BIGINT;

ALTER TABLE job_tasks
    ADD CONSTRAINT job_tasks_executor_valid
    CHECK (
        executor_type IS NULL
        OR executor_type IN (
            'mobile', 'desktop', 'server'
        )
    ),

    ADD CONSTRAINT job_tasks_single_executor
    CHECK (
        assigned_server_id IS NULL
        OR assigned_node_id IS NULL
    ),

    ADD CONSTRAINT job_tasks_server_binding
    CHECK (
        (
            assigned_server_id IS NULL
            AND active_server_lease_id IS NULL
        )
        OR (
            executor_type IS NOT DISTINCT FROM 'server'
            AND assigned_server_id IS NOT NULL
            AND active_server_lease_id IS NOT NULL
            AND sharing_revision IS NOT NULL
        )
    ),

    ADD CONSTRAINT job_tasks_scheduler_revision_valid
    CHECK (scheduler_revision >= 0);

CREATE UNIQUE INDEX IF NOT EXISTS
    idx_job_tasks_active_server_lease
ON job_tasks(active_server_lease_id)
WHERE active_server_lease_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS
    idx_job_tasks_server_scheduler
ON job_tasks(assigned_server_id, status)
WHERE assigned_server_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS
    idx_server_nodes_sharing
ON server_nodes(sharing_scope, status, last_seen)
WHERE sharing_enabled = TRUE;

COMMIT;
