CREATE TABLE IF NOT EXISTS user_referral_codes (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    code VARCHAR(16) UNIQUE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_referrals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    inviter_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    invited_user_id UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    referral_code VARCHAR(16) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    qualified_at TIMESTAMPTZ,
    rewarded_at TIMESTAMPTZ,
    CONSTRAINT user_referrals_different_users
      CHECK (inviter_user_id <> invited_user_id),
    CONSTRAINT user_referrals_status
      CHECK (status IN ('pending', 'rewarded'))
);

CREATE INDEX IF NOT EXISTS idx_user_referrals_inviter
ON user_referrals(inviter_user_id);

CREATE INDEX IF NOT EXISTS idx_user_referrals_status
ON user_referrals(status);
