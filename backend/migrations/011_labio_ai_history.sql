BEGIN;

CREATE TABLE IF NOT EXISTS labio_ai_conversations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title varchar(180) NOT NULL DEFAULT 'Nova conversa',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS labio_ai_messages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id uuid NOT NULL
        REFERENCES labio_ai_conversations(id) ON DELETE CASCADE,
    role varchar(20) NOT NULL CHECK (role IN ('user', 'assistant')),
    content text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_labio_ai_conversations_user_updated
    ON labio_ai_conversations(user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_labio_ai_messages_conversation_created
    ON labio_ai_messages(conversation_id, created_at ASC);

COMMIT;
