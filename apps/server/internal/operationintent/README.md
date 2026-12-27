# LABIO Signed Operation Intent V1

Experimental cryptographic storage contract.

The operation identifier is independent of temporary
access capability identifiers.

Signed fields bind the operation to:

- Researcher and object owner.
- Scientific project and object.
- Destination storage node.
- Authorized operation.
- Expected plaintext size and SHA-256.
- Maximum authorized object size.
- Authorized retention or renewal expiration.
- Financial reservation identifier.
- Pricing policy version.
- Authorization validity period.

Ed25519 signatures use a separate domain from
ordinary storage access capabilities.

The operation fingerprint excludes authorization
timestamps, allowing the same immutable contract
to be reauthorized without changing its identity.

## Experimental limits

- Intent lifetime: 24 hours.
- Contract object size: 64 GiB.
- Retention: 1 hour to 3650 days.

The existing HTTP upload limit remains 64 MiB.

## Limitations

This module does not issue production contracts.

It does not validate actual financial reservations
against the central backend.

The operation fingerprint is not yet integrated
with the persistent replay ledger.

The HTTP handler does not yet require signed intents.

Global operation uniqueness, reservation ownership,
revocation, settlement and reconciliation require
central backend integration.

The backend must preserve immutable operation
contracts across reauthorization.

No production keys, routes or services are modified.
