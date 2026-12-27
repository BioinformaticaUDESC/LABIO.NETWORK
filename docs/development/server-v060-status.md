# LABIO Server v0.6.0 — Development checkpoint

Status: experimental, not a production release.

## Implemented and locally validated

- Hardware inventory and stable GPU identities.
- Conservative accelerator detection.
- Owner resource authorization.
- Effective resource policy intersection.
- AES-256-GCM encrypted object storage.
- Envelope encryption and persistent key vault.
- Retention and authenticated deletion receipts.
- Scoped Ed25519 storage authorization.
- Signed operation intents.
- Persistent operation idempotency.
- Verified encrypted streaming.
- Synthetic HTTP uploads up to 256 MiB.
- Storage capacity estimation and admission.

## Release blockers

- Durable storage reservations and quotas.
- Physical capacity enforcement.
- Production key provisioning.
- Storage service activation and lifecycle integration.
- Real network transport and long-duration upload validation.
- Central server scheduler and remote execution callbacks.
- Effective resource policy integration.
- CPU, GPU and NPU isolation.
- Multi-user sharing and authorization.
- Central credit accounting and settlement.
- Installer upgrade and rollback validation.
- Clean-machine installation tests.

Remote job admission remains disabled.

The existing production installation is not replaced
by this development checkpoint.

The scientific tool catalog does not imply that every
listed tool is executable through the job engine.

## Source provenance

Experimental source commit: 82a11fb3f26cc0da42908319935667bd3f9b4b1d

Imported from the independently versioned LABIO Server
development repository.

## Development 0.6.0-dev.23

Source commit: f9a2a58cac3a53cb91a6628a757c5c3695f98277

Validated persistent capacity reservations, concurrent
admission, owner quotas, project quotas, idempotent
commit and reservation cancellation.

HTTP integration, authenticated reservation state,
physical allocation and deletion reconciliation remain
release blockers.

## Development 24 — Integrated storage capacity

- Signed streaming uploads integrated with persistent capacity reservations.
- Owner and project quotas enforced before object publication.
- Successful uploads converted into committed storage allocations.
- Idempotent upload replay validated.
- Integration, concurrency, regression, static analysis and build tests passed.
- Production activation remains disabled.
- Interrupted operations require safe reconciliation.
- Physical filesystem allocation and central billing remain pending.
