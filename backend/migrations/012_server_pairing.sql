CREATE TABLE IF NOT EXISTS server_nodes (
    server_id TEXT PRIMARY KEY,
    device_id TEXT NOT NULL UNIQUE,
    owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    mode TEXT NOT NULL DEFAULT 'personal',
    organization_id TEXT,
    availability TEXT NOT NULL DEFAULT 'idle_only',
    usage_policy TEXT NOT NULL DEFAULT 'labio_network',
    agent_version TEXT NOT NULL DEFAULT '',
    hardware JSONB NOT NULL DEFAULT '{}'::jsonb,
    resource_policy JSONB NOT NULL DEFAULT '{}'::jsonb,
    tools JSONB NOT NULL DEFAULT '[]'::jsonb,
    container_runtimes JSONB NOT NULL DEFAULT '[]'::jsonb,
    access_token_hash TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'offline',
    last_seen TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_server_nodes_owner
ON server_nodes(owner_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS server_pairings (
    pairing_code TEXT PRIMARY KEY,
    device_id TEXT NOT NULL,
    request_payload JSONB NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    expires_at TIMESTAMPTZ NOT NULL,
    owner_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    server_id TEXT REFERENCES server_nodes(server_id) ON DELETE SET NULL,
    access_token_encrypted TEXT,
    mode TEXT,
    organization_id TEXT,
    allowed_domains JSONB NOT NULL DEFAULT '[]'::jsonb,
    resource_policy JSONB NOT NULL DEFAULT '{}'::jsonb,
    authorized_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_server_pairings_device_status
ON server_pairings(device_id, status);
