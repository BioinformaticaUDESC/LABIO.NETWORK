# LABIO Storage Capacity Engine

Experimental capacity accounting and admission calculations.

Capacity is constrained by both the owner-authorized
sharing budget and actual filesystem availability.

The calculation accounts for committed bytes, outstanding
reservations, cryptographic overhead, metadata allowance
and configurable safety margins.

All accounting uses integer bytes.

The filesystem probe is read-only and uses available
blocks rather than total free blocks.

This package does not create durable reservations,
allocate physical blocks, enforce filesystem quotas,
or prevent concurrent callers from admitting the same
capacity.

Admission must be integrated with an atomic reservation
transaction before enabling production uploads.

The metadata allowance is an estimate, not an exact
measurement of physical allocation.

Outstanding reservations are conservatively subtracted
from filesystem availability, potentially double-counting
partially written staging objects.

Pending:
- Persistent reservation ledger.
- Atomic concurrent admission.
- Volume identity verification.
- Physical allocation enforcement.
- User and project quotas.
- Reservation reconciliation.
- Storage credit settlement.
- Production integration.

## Persistent reservation ledger — dev.23

Experimental durable reservations, owner and project
quotas, serialized admission, idempotent commit and
cancellation.

Zero quota denies new reservations.

Committed storage cannot be released through the
reservation cancellation method.

Current restrictions:

- One ledger instance in one process only.
- No cross-process locking or distributed consensus.
- No authenticated ledger or rollback protection.
- Quotas must come from trusted configuration.
- Filesystem identity binding remains pending.
- Physical block allocation remains pending.
- Object publication and ledger commit are not yet
  one recoverable transaction.
- Deletion reconciliation remains pending.
- Existing objects require inventory reconciliation.
- No production HTTP integration.
- No financial settlement.
