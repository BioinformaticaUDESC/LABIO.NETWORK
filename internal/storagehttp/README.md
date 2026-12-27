# LABIO Authenticated Storage HTTP API

Experimental HTTP handler.

All object operations require a valid Ed25519
capability scoped to the destination node, owner,
project, object and requested operation.

The handler is not registered with the production
HTTP server.

## Implemented operations

- Binary upload.
- Authorized download.
- Public object metadata.
- Retention renewal.
- Lifecycle inspection.
- Deletion receipt inspection.

Object responses exclude internal encryption
envelopes and metadata authentication tags.

Uploads are limited to 64 MiB and require
a known Content-Length.

Only two simultaneous requests are admitted.

Downloads use verified temporary recovery files
in a private directory.

## Limitations

This is an experimental handler, not a deployed API.

Uploads are buffered in memory.

Temporary recovered plaintext may survive a crash.

TLS, persistent replay protection, idempotency,
request deadlines, quotas, storage reservations,
large-object streaming and production key provisioning
remain pending.

Retention requests are not yet bound to an authorized
billing budget or signed expiration constraint.

Bearer capabilities remain replayable until expiration.

The central backend must authenticate users and
enforce project ACLs before issuing capabilities.

No production routes or services are modified.
