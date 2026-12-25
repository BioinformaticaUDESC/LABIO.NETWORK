ALTER TABLE researcher_profiles
    ADD COLUMN IF NOT EXISTS bio TEXT,
    ADD COLUMN IF NOT EXISTS photo_bytes BYTEA,
    ADD COLUMN IF NOT EXISTS photo_mime VARCHAR(20);

ALTER TABLE research_projects
    ADD COLUMN IF NOT EXISTS public_profile_visible BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE research_project_contributions
    ADD COLUMN IF NOT EXISTS status VARCHAR(12) NOT NULL DEFAULT 'pending',
    ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

DO $$ BEGIN
    ALTER TABLE research_project_contributions
        ADD CONSTRAINT research_project_contribution_status_check
        CHECK (status IN ('pending', 'accepted', 'rejected'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_research_project_contributions_status
    ON research_project_contributions(project_id, status);
