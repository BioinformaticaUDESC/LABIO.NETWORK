# lAbio Server v0.5.1 Remote Control Plane

The backend sends typed jobs, never shell commands. v0.5.1 remote execution remains limited to `fastp` while the protocol is validated.

## Queue

`GET /v1/servers/{server_id}/jobs`

A v0.5.1 job may contain:

```json
{
  "id": "rjob_...",
  "server_id": "srv_...",
  "tool": "fastp",
  "workspace_id": "remote",
  "project_id": "default",
  "resources": {
    "threads": 2,
    "memory_bytes": 2147483648,
    "storage_bytes": 4294967296,
    "gpu": false
  },
  "inputs": [{
    "name": "sample.fastq",
    "download_url": "https://object-store/...signed...",
    "sha256": "...",
    "size_bytes": 168,
    "expires_at": "..."
  }],
  "outputs": [{
    "name": "fastp.json",
    "upload_url": "https://object-store/...signed...",
    "expires_at": "..."
  }]
}
```

Legacy `input_url` / `input_name` remain accepted for v0.5 compatibility.

## Callbacks

- `POST /v1/jobs/{job_id}/accept`
- `POST /v1/jobs/{job_id}/progress`
- `POST /v1/jobs/{job_id}/complete`
- `POST /v1/jobs/{job_id}/fail`

The completion callback may contain `uploaded[]` with object name, size and SHA-256.

## Origin policy

Object URLs must use HTTP(S) and match either the configured API origin or an exact origin listed in `trusted_object_storage_origins`. This is an SSRF defense; production S3/MinIO deployments should list only their intended object endpoint.
