BEGIN;

CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE labio_credit_metering_events
ADD CONSTRAINT labio_metering_no_overlap
EXCLUDE USING gist (
    server_id WITH =,
    category WITH =,
    tstzrange(interval_start,interval_end,'[)') WITH &&
);

COMMIT;
