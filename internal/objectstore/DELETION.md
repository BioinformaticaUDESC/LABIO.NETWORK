# LABIO Automatic Deletion Engine

Experimental expiration-based deletion.

## Procedure

1. Authenticate object metadata.
2. Verify that retention has expired.
3. Persist a pending deletion receipt.
4. Rename the object into a retired directory.
5. Remove wrapped-key metadata and ciphertext.
6. Persist the completed deletion receipt.

Deletion receipts contain no wrapped DEKs or
plaintext encryption keys.

Completed identifiers cannot be reused.

Pending operations can be resumed after interruption.

## Safety

Active objects cannot be deleted by expiration.

Dry runs do not write receipts or remove files.

Unexpected directory contents stop deletion.

The lifecycle worker supports context cancellation.

## Limitations

Deletion receipts are not cryptographically signed.

The implementation assumes a trusted private
filesystem and a single controlling Store instance.

The lifecycle worker is not enabled in production.

Filesystem unlink is not guaranteed physical erasure.

Backups, replicas, snapshots, temporary plaintext
and previously copied key envelopes may survive.

Deletion does not constitute verified cryptographic
erasure when recoverable envelopes still exist.

Independent audit, rollback protection, central
authorization, legal holds, replica deletion,
billing reconciliation and crash recovery validation
remain pending.

No real scientific objects are deleted by tests.
