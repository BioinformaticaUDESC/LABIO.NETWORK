CREATE TABLE IF NOT EXISTS network_institution_first_seen (
    institution_key VARCHAR(180) PRIMARY KEY,
    display_name VARCHAR(180) NOT NULL,
    first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    is_legacy BOOLEAN NOT NULL DEFAULT FALSE
);

-- Existing profile affiliations form the baseline. Their original join dates
-- were not recorded, so do not present them as new registrations this month.
INSERT INTO network_institution_first_seen
    (institution_key, display_name, first_seen_at, is_legacy)
SELECT lower(btrim(institution)), min(btrim(institution)), NOW(), TRUE
FROM researcher_profiles p
CROSS JOIN LATERAL unnest(p.institutions) AS institution
WHERE btrim(institution) <> ''
GROUP BY lower(btrim(institution))
ON CONFLICT (institution_key) DO NOTHING;
