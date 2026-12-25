CREATE TABLE IF NOT EXISTS auth_magic_links (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) NOT NULL,
    requested_name VARCHAR(255),
    token_hash VARCHAR(64) UNIQUE NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auth_magic_links_email_created
ON auth_magic_links(email, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_auth_magic_links_expires
ON auth_magic_links(expires_at)
WHERE used_at IS NULL;
