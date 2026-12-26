# LABIO Object Store

Experimental encrypted scientific object storage.

## Storage

Objects are addressed using a SHA-256 digest of
their owner, project and object context.

Each object directory contains:

- data.enc
- metadata.json

The object payload is encrypted before persistence.
Metadata contains a wrapped DEK and a context-bound
authentication tag.

Uploads use a staging directory and atomic publication.

## Retention

Default: 30 days.
Minimum: 1 hour.
Maximum: 3650 days.

Expired objects cannot be recovered through the store.
Physical deletion is not yet implemented.

## Recovery

Recovery requires full ciphertext authentication,
metadata authentication and SHA-256 verification.

Plaintext is staged in a private directory before
publication. Existing files are not overwritten.

## Limitations

Experimental single-process storage.

A durable KMS is required before persistent real data
can be accepted. MemoryKeyManager is for tests only.

The filesystem root and destination directories must
be controlled by a trusted service account.

Metadata is authenticated but not encrypted.

Context binding does not replace user authentication.

Crash recovery, stale staging cleanup, filesystem
hardening, quotas, lifecycle deletion, multiprocess
locking, rollback protection and external security
review remain pending.

Plaintext temporary recovery files may survive a
process crash. Secure execution staging is required.

No production API integration is enabled.
