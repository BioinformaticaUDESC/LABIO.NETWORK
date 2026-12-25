# lAbio Server v0.5.1 Object Storage Contract

v0.5.1 adds a signed-object transport layer between LABIO.NETWORK and the node. The node never receives permanent S3/MinIO credentials. The backend supplies short-lived HTTP(S) download/upload URLs scoped to a single object.

## Remote input

A typed remote job may contain:

```json
{
  "inputs": [{
    "name": "sample.fastq.gz",
    "download_url": "https://objects.example/...signed...",
    "sha256": "...",
    "size_bytes": 123456,
    "expires_at": "2026-09-17T03:00:00Z"
  }]
}
```

Before local submission the node verifies:

- URL scheme is HTTP(S)
- origin equals the configured backend origin or a value in `trusted_object_storage_origins`
- URL is not expired according to the job metadata
- declared size does not exceed the job storage safety limit
- downloaded byte count equals `size_bytes`, when supplied
- SHA-256 equals the declared digest, when supplied

## Remote output

The backend supplies one signed PUT URL per expected artifact. For fastp v0.5.1 these are:

- `output.fastq` / `output.fastq.gz`
- `fastp.json`
- `fastp.html`
- `fastp.log`
- `manifest.json`

The node calculates SHA-256 while preparing upload, sends it in `X-LABIO-SHA256`, uploads by HTTP PUT, then reports uploaded artifact name, size and digest in the completion callback.

## Workspace manifest

Workspace artifacts now include SHA-256 in `manifest.json`. Local workspace paths remain node-private and are metadata only; the persistent cross-node representation is the object-store artifact set plus the backend database record.

## Trust model

For production S3/MinIO, add only the exact object-storage origins required by the deployment:

```json
{
  "trusted_object_storage_origins": [
    "https://objects.labio.network"
  ]
}
```

Do not add broad wildcard origins. Signed URL authorization is still enforced by the object storage itself.
