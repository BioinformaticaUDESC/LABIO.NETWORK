# LABIO.NETWORK backend contract — lAbio Server v0.2

Production base URL: `https://api.labio.network`.

## Registration

### `POST /v1/servers/register/start`
Receives the server Device ID, agent version, detected hardware, locally configured resource policy, tool catalog and detected container runtimes. Returns a short pairing code, verification URL, expiry and polling interval.

The website route `https://labio.network/server/register` authenticates the user and redeems the pairing code. It is where the user chooses personal or institutional ownership, institution/domain policy, and the CPU/RAM/GPU/storage share limits.

### `GET /v1/servers/register/status?device_id=...&pairing_code=...`
Returns `pending` until the user authorizes the machine. On authorization it returns `server_id`, a server-scoped access token, ownership metadata and the selected resource policy.

The token must be scoped to a single server and rotatable/revocable. The Linux agent never receives the user's account password.

## Heartbeat

### `POST /v1/servers/heartbeat`
Authorization: `Bearer <server token>`.

Reports server status, hardware, current share policy, tools, container runtimes and timestamp. The backend may return an updated resource policy only after a user/organization administrator changed it in the site.

## Resource policy

Hardware totals and shared limits are separate fields. A node must never advertise or schedule more than its configured policy. At minimum the policy includes CPU threads, RAM bytes, storage bytes, maximum concurrent jobs, GPU enablement/indexes and optional VRAM limit.

## Security requirements before remote jobs

Remote shell strings are not part of this protocol. Jobs must reference an allow-listed Tool Registry entry and validated typed parameters. Execution will be isolated by container + cgroups/resource limits. Production traffic must use TLS and server tokens must never be logged.


## Local storage selection (agent-only API)

The server administrator can select which mounted filesystem/path represents LABIO job storage. This is local machine state and the absolute path is not required by the central backend. The central backend receives only capacity and the configured shared-byte limit.

Local daemon endpoints:

- `GET /v1/storage` — selected path and capacity.
- `GET /v1/storage/mounts` — mounted filesystems visible to the daemon.
- `PUT /v1/storage` — select a local path.

After selection, hardware `storage_total_bytes` and `storage_free_bytes` in registration and heartbeat refer to that selected filesystem.

## v0.5.0 remote job control plane

The v0.5.0 client additionally expects:

```text
GET  /v1/servers/{server_id}/jobs
POST /v1/jobs/{job_id}/accept
POST /v1/jobs/{job_id}/progress
POST /v1/jobs/{job_id}/complete
POST /v1/jobs/{job_id}/fail
```

See `REMOTE_API.md` for the typed job schema and security restrictions.

## v0.5.1 signed object storage

Remote jobs can provide `inputs[]` and `outputs[]`. Each input includes a short-lived download URL, optional expected size, SHA-256, and expiry. Each output includes a short-lived PUT URL and expiry. The completion callback reports uploaded artifact metadata. See `OBJECT_STORAGE.md`.
