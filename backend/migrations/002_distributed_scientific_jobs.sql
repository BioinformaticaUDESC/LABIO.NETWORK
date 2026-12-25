BEGIN;

-- ============================================================
-- JOB CIENTÍFICO PAI
-- Ex.: docking de 10.000 ligantes contra 10.000 receptores
-- ============================================================

CREATE TABLE IF NOT EXISTS scientific_jobs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id uuid REFERENCES users(id) ON DELETE SET NULL,

    name varchar(255),
    workflow varchar(100),
    tool varchar(100) NOT NULL,
    tool_version varchar(50),

    status varchar(30) NOT NULL DEFAULT 'queued',

    input_data jsonb NOT NULL DEFAULT '{}'::jsonb,
    parameters jsonb NOT NULL DEFAULT '{}'::jsonb,
    scheduler_config jsonb NOT NULL DEFAULT '{}'::jsonb,

    total_tasks bigint NOT NULL DEFAULT 0,
    queued_tasks bigint NOT NULL DEFAULT 0,
    running_tasks bigint NOT NULL DEFAULT 0,
    completed_tasks bigint NOT NULL DEFAULT 0,
    failed_tasks bigint NOT NULL DEFAULT 0,

    progress numeric(6,3) NOT NULL DEFAULT 0,

    credits_budget numeric(14,2) NOT NULL DEFAULT 0,
    credits_paid numeric(14,2) NOT NULL DEFAULT 0,

    created_at timestamptz NOT NULL DEFAULT now(),
    started_at timestamptz,
    completed_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_scientific_jobs_user
    ON scientific_jobs(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_scientific_jobs_status
    ON scientific_jobs(status, created_at);


-- ============================================================
-- FRAGMENTOS / SHARDS / WORK UNITS
--
-- Um smartphone recebe uma task, NÃO o scientific_job inteiro.
-- O tamanho da task poderá variar conforme capacidade do nó.
-- ============================================================

CREATE TABLE IF NOT EXISTS job_tasks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    scientific_job_id uuid NOT NULL
        REFERENCES scientific_jobs(id) ON DELETE CASCADE,

    sequence bigint NOT NULL,

    shard_key varchar(255),

    tool varchar(100) NOT NULL,
    tool_version varchar(50),

    status varchar(30) NOT NULL DEFAULT 'queued',

    input_data jsonb NOT NULL DEFAULT '{}'::jsonb,
    parameters jsonb NOT NULL DEFAULT '{}'::jsonb,
    resources jsonb NOT NULL DEFAULT '{}'::jsonb,

    estimated_compute_units numeric(18,6) NOT NULL DEFAULT 0,
    reward_credits numeric(14,4) NOT NULL DEFAULT 0,

    assigned_node_id uuid
        REFERENCES nodes(id) ON DELETE SET NULL,

    progress numeric(6,3) NOT NULL DEFAULT 0,

    attempt integer NOT NULL DEFAULT 0,
    max_attempts integer NOT NULL DEFAULT 3,

    claimed_at timestamptz,
    started_at timestamptz,
    heartbeat_at timestamptz,
    completed_at timestamptz,

    result_summary jsonb NOT NULL DEFAULT '{}'::jsonb,

    -- Ponte temporária com o executor atual.
    -- Permite migrar gradualmente sem quebrar /mobile/jobs.
    execution_job_id uuid
        REFERENCES jobs(id) ON DELETE SET NULL,

    created_at timestamptz NOT NULL DEFAULT now(),

    UNIQUE(scientific_job_id, sequence)
);

CREATE INDEX IF NOT EXISTS idx_job_tasks_scheduler
    ON job_tasks(status, created_at);

CREATE INDEX IF NOT EXISTS idx_job_tasks_scientific_job
    ON job_tasks(scientific_job_id, status);

CREATE INDEX IF NOT EXISTS idx_job_tasks_node
    ON job_tasks(assigned_node_id, status);

CREATE INDEX IF NOT EXISTS idx_job_tasks_execution_job
    ON job_tasks(execution_job_id)
    WHERE execution_job_id IS NOT NULL;


-- ============================================================
-- RESULTADOS DE CADA FRAGMENTO
-- Pode haver mais de uma tentativa por task.
-- ============================================================

CREATE TABLE IF NOT EXISTS task_results (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    task_id uuid NOT NULL
        REFERENCES job_tasks(id) ON DELETE CASCADE,

    node_id uuid
        REFERENCES nodes(id) ON DELETE SET NULL,

    attempt integer NOT NULL DEFAULT 1,

    status varchar(30) NOT NULL DEFAULT 'completed',

    output_data jsonb NOT NULL DEFAULT '{}'::jsonb,
    metrics jsonb NOT NULL DEFAULT '{}'::jsonb,

    result_checksum varchar(128),

    created_at timestamptz NOT NULL DEFAULT now(),

    UNIQUE(task_id, attempt)
);

CREATE INDEX IF NOT EXISTS idx_task_results_task
    ON task_results(task_id);


-- ============================================================
-- CRÉDITOS POR FRAGMENTO
--
-- Mantém job_id existente intacto para compatibilidade,
-- mas permite pagamento idempotente por task.
-- ============================================================

ALTER TABLE credit_transactions
    ADD COLUMN IF NOT EXISTS scientific_job_id uuid;

ALTER TABLE credit_transactions
    ADD COLUMN IF NOT EXISTS task_id uuid;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'credit_transactions_scientific_job_id_fkey'
    ) THEN
        ALTER TABLE credit_transactions
            ADD CONSTRAINT credit_transactions_scientific_job_id_fkey
            FOREIGN KEY (scientific_job_id)
            REFERENCES scientific_jobs(id)
            ON DELETE SET NULL;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'credit_transactions_task_id_fkey'
    ) THEN
        ALTER TABLE credit_transactions
            ADD CONSTRAINT credit_transactions_task_id_fkey
            FOREIGN KEY (task_id)
            REFERENCES job_tasks(id)
            ON DELETE SET NULL;
    END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_credit_task_reward_unique
    ON credit_transactions(task_id, transaction_type)
    WHERE task_id IS NOT NULL
      AND transaction_type = 'task_reward';

CREATE INDEX IF NOT EXISTS idx_credit_scientific_job
    ON credit_transactions(scientific_job_id)
    WHERE scientific_job_id IS NOT NULL;

COMMIT;
