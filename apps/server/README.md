# lAbio Server v0.5.1

Linux compute node for LABIO.NETWORK. The daemon exposes a local control API, detects hardware/runtime capabilities, enforces the configured sharing policy, executes approved bioinformatics containers through the typed Job Engine, publishes results to the Workspace layer, and can consume typed jobs from a registered LABIO.NETWORK backend.

## v0.5.1 milestone: Signed Object Storage + Workspace Sync

v0.5.1 extends the validated v0.5 remote control plane with integrity-checked object transport. Remote jobs can now carry input descriptors with size, SHA-256 and expiring download URLs, plus expiring upload URLs for expected outputs. The node never receives permanent object-storage credentials.

Implemented safeguards include:

- typed remote jobs only; no arbitrary remote shell
- approved/pinned container requirement
- SHA-256 validation of remote input
- declared-size validation before Job Engine submission
- trusted object-storage origin allowlist
- expiring signed URL metadata
- SHA-256 on Workspace artifacts
- signed PUT upload of job outputs and `manifest.json`
- persistent remote-job specification for restart-safe result upload
- legacy v0.5 `input_url` compatibility

The development backend simulates an S3/MinIO-style signed object workflow locally. Production deployment should use presigned URLs from the real object store.

## Build

```bash
go test ./...
make VERSION=0.5.1 build
make dev-backend
```

## Install

```bash
./scripts/install-local.sh
```

See `docs/OBJECT_STORAGE.md`, `docs/REMOTE_API.md`, `docs/JOB_ENGINE.md`, `docs/WORKSPACE.md`, and `docs/DEV_TESTING.md`.
