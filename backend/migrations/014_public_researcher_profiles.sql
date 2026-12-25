CREATE TABLE IF NOT EXISTS researcher_profiles (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    institutions TEXT[] NOT NULL DEFAULT '{}',
    education_level VARCHAR(80),
    linkedin_url TEXT,
    lattes_url TEXT,
    orcid_url TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS researcher_tutorial_completions (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tutorial_id VARCHAR(40) NOT NULL,
    completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, tutorial_id)
);

CREATE INDEX IF NOT EXISTS idx_researcher_tutorial_completions_user
    ON researcher_tutorial_completions(user_id, completed_at DESC);
