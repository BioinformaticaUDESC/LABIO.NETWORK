CREATE TABLE IF NOT EXISTS user_legal_acceptances (
    id BIGSERIAL PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    legal_version VARCHAR(32) NOT NULL,
    terms_accepted BOOLEAN NOT NULL,
    privacy_accepted BOOLEAN NOT NULL,
    distributed_processing_accepted BOOLEAN NOT NULL,
    source VARCHAR(32) NOT NULL DEFAULT 'unknown',
    accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, legal_version)
);

CREATE INDEX IF NOT EXISTS idx_user_legal_acceptances_user
ON user_legal_acceptances(user_id, accepted_at DESC);
