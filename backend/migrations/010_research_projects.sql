CREATE TABLE IF NOT EXISTS research_projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title VARCHAR(180) NOT NULL,
    summary TEXT NOT NULL,
    research_area VARCHAR(100),
    institution VARCHAR(180),
    contribution_needed VARCHAR(80) NOT NULL DEFAULT 'computacao',
    resource_details TEXT,
    credits_budget NUMERIC(14,2) NOT NULL DEFAULT 0,
    status VARCHAR(30) NOT NULL DEFAULT 'open',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT research_projects_status_check CHECK (status IN ('open', 'in_progress', 'completed', 'paused'))
);

CREATE INDEX IF NOT EXISTS idx_research_projects_status_created
ON research_projects(status, created_at DESC);

CREATE TABLE IF NOT EXISTS research_project_contributions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES research_projects(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    contribution_type VARCHAR(80) NOT NULL DEFAULT 'computacao',
    message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(project_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_research_project_contributions_project
ON research_project_contributions(project_id, created_at DESC);
