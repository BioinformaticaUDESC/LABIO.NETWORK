BEGIN;

CREATE TABLE IF NOT EXISTS tutorial_pilot_feedback (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tutorial_id VARCHAR(80) NOT NULL,
    participant_hash CHAR(64) NOT NULL,
    prior_knowledge SMALLINT NOT NULL CHECK (prior_knowledge BETWEEN 1 AND 4),
    clarity SMALLINT NOT NULL CHECK (clarity BETWEEN 1 AND 5),
    content_sequence SMALLINT NOT NULL CHECK (content_sequence BETWEEN 1 AND 5),
    content_amount SMALLINT NOT NULL CHECK (content_amount BETWEEN 1 AND 5),
    difficulty SMALLINT NOT NULL CHECK (difficulty BETWEEN 1 AND 5),
    visual_support SMALLINT NOT NULL CHECK (visual_support BETWEEN 1 AND 5),
    navigation SMALLINT NOT NULL CHECK (navigation BETWEEN 1 AND 5),
    sample_to_fastq SMALLINT NOT NULL CHECK (sample_to_fastq BETWEEN 1 AND 5),
    readiness SMALLINT NOT NULL CHECK (readiness BETWEEN 1 AND 5),
    recommendation SMALLINT NOT NULL CHECK (recommendation BETWEEN 1 AND 5),
    tutorial_score SMALLINT NOT NULL CHECK (tutorial_score BETWEEN 0 AND 25),
    tutorial_passed BOOLEAN NOT NULL,
    display_context VARCHAR(24) NOT NULL CHECK (display_context IN ('workspace', 'tela_cheia')),
    quality_index NUMERIC(4,2) NOT NULL,
    understanding_index NUMERIC(4,2) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tutorial_id, participant_hash)
);

CREATE INDEX IF NOT EXISTS idx_tutorial_pilot_feedback_tutorial
ON tutorial_pilot_feedback(tutorial_id, created_at DESC);

COMMIT;
