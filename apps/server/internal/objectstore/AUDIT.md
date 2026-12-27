# LABIO Lifecycle Audit V1

Deletion receipts are authenticated with HMAC-SHA-256.

The audit key must be independent of object DEKs,
KEKs and the vault root key.

The key is provisioned externally and is never
persisted by this module.

## Security properties

- Authenticated deletion status and timestamps.
- Authenticated object identity and context.
- Authenticated encrypted-byte accounting.
- Unsigned and modified receipts are rejected.
- Missing audit keys block expiration deletion.
- Interrupted deletions require authenticated receipts.
- Read-only expiration simulation remains available.

## Limitations

HMAC authentication is not a digital signature
and does not provide non-repudiation.

This is not an append-only or rollback-resistant ledger.

A privileged administrator holding the audit key
can forge receipts.

Audit key rotation, secure provisioning, independent
verification, receipt replication and central ledger
reconciliation remain pending.

Authenticated receipts alone do not prove physical
erasure or authorize financial credit settlement.

The trusted filesystem and single-controller
assumptions remain in effect.

The production deletion worker remains disabled.
