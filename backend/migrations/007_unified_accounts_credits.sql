BEGIN;

ALTER TABLE jobs
    ADD COLUMN IF NOT EXISTS requester_user_id UUID
        REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE jobs
    ADD COLUMN IF NOT EXISTS credits_cost NUMERIC(14,2)
        NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_jobs_requester_created
ON jobs(requester_user_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_credit_job_charge_unique
ON credit_transactions(job_id, transaction_type)
WHERE job_id IS NOT NULL AND transaction_type = 'job_charge';

CREATE UNIQUE INDEX IF NOT EXISTS idx_credit_job_refund_unique
ON credit_transactions(job_id, transaction_type)
WHERE job_id IS NOT NULL AND transaction_type = 'job_refund';

COMMIT;
