ALTER TABLE research_projects
ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_research_projects_visible_created
ON research_projects(status, created_at DESC)
WHERE deleted_at IS NULL;
