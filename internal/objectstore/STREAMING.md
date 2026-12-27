# Verified encrypted streaming

Experimental storage interface: Store.PutVerified.

- Incremental encryption using the existing AES-256-GCM format.
- Fresh data encryption key per object.
- Signed-contract-compatible size and SHA-256 expectations.
- Temporary encrypted staging only.
- Context cancellation checked during reads and before publication.
- Authorization lifetime checked before and after encryption.
- Existing objects are not overwritten.
- Experimental maximum verified object size: 16 GiB.

The expectation must originate from a verified authorization
contract. PutVerified does not itself verify signatures.

Cancellation cannot interrupt an arbitrary blocked io.Reader.
HTTP deadlines and transport cancellation remain necessary.

The store retains its single-process global mutex.
Long transfers can therefore block other storage operations.

The 16 GiB limit is provisional and does not constitute
a complete cryptographic security bound or filesystem quota.

Pending:
- HTTP streaming integration.
- Durable capacity reservations.
- Per-user and per-project quotas.
- Recovery of interrupted operations.
- Aggregate cryptographic key usage limits.
- Transport timeouts.
- Production integration.
