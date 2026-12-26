# LABIO encrypted object format v1

Experimental binary format.

- AES-256-GCM.
- Fresh random 256-bit key per encryption.
- Four MiB maximum plaintext record size.
- Twenty-byte authenticated header.
- Nonce: four-byte prefix and eight-byte record counter.
- AAD binds header, object identity, index and length.
- Data records contain a four-byte plaintext length
  followed by ciphertext and a 16-byte authentication tag.
- Final record contains an authenticated total size,
  chunk count and SHA-256 digest.
- Truncated, reordered and appended records are rejected.
- Maximum number of data records: 2^24.

## Security constraints

The returned object key must never be stored unwrapped.
Decryption output must remain unpublished until the final
record has been successfully authenticated.
Partial output must be discarded on failure.

This package is not yet a complete object store.
Key encapsulation, authenticated metadata, authorization,
quotas, retention, secure staging and lifecycle management
are required before production use.

No compatibility guarantee is provided for this
experimental format until security review is complete.
