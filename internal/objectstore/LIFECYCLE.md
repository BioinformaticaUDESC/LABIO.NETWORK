# LABIO Object Lifecycle

Experimental retention management.

## States

ACTIVE:
    Object remains available.

EXPIRING:
    Object is within its expiration warning window.

EXPIRED:
    Recovery is blocked.
    Object is eligible for lifecycle deletion.

DELETED:
    Reserved for a future lifecycle implementation.

## Retention

Default retention: 30 days.
Default warning window: 7 days.
Minimum retention: 1 hour.
Maximum total retention: 3650 days from creation.

RenewUntil extends an existing active object's
expiration without modifying its encrypted payload.

Renewal preserves the original creation date,
object digest, ciphertext and wrapped DEK.

Metadata authentication is recalculated and
persisted atomically.

Expired objects cannot be revived.

## Limitations

Physical deletion is not implemented in V13.1.

Lifecycle classification is performed on demand.
No background expiration worker is running.

No production authorization, credit reservation,
notification delivery or billing integration exists.

The caller must enforce authenticated ownership.

Permanent retention is not yet supported.

The metadata format does not currently prevent
rollback to an older authenticated version.

The store assumes a trusted clock, trusted filesystem
and a single controlling process.

Deletion eligibility is not proof of physical deletion.
