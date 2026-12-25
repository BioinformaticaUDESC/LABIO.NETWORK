CREATE TABLE IF NOT EXISTS daily_challenge_completions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    challenge_id VARCHAR(64) NOT NULL,
    challenge_date DATE NOT NULL DEFAULT CURRENT_DATE,
    reward_credits NUMERIC(14,2) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, challenge_id, challenge_date)
);

CREATE INDEX IF NOT EXISTS idx_daily_challenge_user_date
ON daily_challenge_completions(user_id, challenge_date);
