CREATE TABLE IF NOT EXISTS research_project_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES research_projects(id) ON DELETE CASCADE,
    sender_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recipient_user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    visibility VARCHAR(12) NOT NULL CHECK (visibility IN ('public', 'private')),
    body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT research_project_message_recipient_check CHECK (
        (visibility = 'public' AND recipient_user_id IS NULL) OR
        (visibility = 'private' AND recipient_user_id IS NOT NULL AND recipient_user_id <> sender_user_id)
    )
);

CREATE INDEX IF NOT EXISTS idx_research_project_messages_project_created
    ON research_project_messages(project_id, created_at DESC);
