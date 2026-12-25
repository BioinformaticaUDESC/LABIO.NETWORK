BEGIN;

CREATE TABLE IF NOT EXISTS user_social_rewards (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    platform VARCHAR(32) NOT NULL,
    reward_credits NUMERIC(14,2) NOT NULL DEFAULT 20,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, platform),
    CHECK (platform IN ('instagram', 'facebook'))
);

CREATE INDEX IF NOT EXISTS idx_user_social_rewards_user
ON user_social_rewards(user_id, created_at DESC);

COMMIT;
