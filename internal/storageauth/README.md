# LABIO Storage Authorization V1

Experimental Ed25519-signed capability protocol.

The central backend must authenticate users and
verify project permissions before issuing capabilities.

Storage nodes receive only the verification key.

## Authorization scope

Each capability binds:

- Issuer.
- Destination storage node.
- Authenticated subject.
- Object owner.
- Project identifier.
- Object identifier.
- Exactly one authorized operation.
- Issue, activation and expiration timestamps.
- Random token identifier.

Maximum token lifetime: five minutes.

## Supported permissions

- object:write
- object:read
- object:stat
- object:renew
- object:lifecycle
- object:audit

## Collaborative access

The authenticated subject may differ from the
object owner when the central backend explicitly
authorizes collaborative access.

## Limitations

This is a custom signed capability format, not JWT.

Bearer capabilities remain replayable until expiration.

Token identifiers alone do not prevent replay.

Persistent replay protection, idempotency,
immediate revocation, signing-key rotation,
secure key distribution and trusted time
synchronization remain pending.

The central backend must never sign arbitrary
client-provided claims without authorization checks.

User authentication, project ACLs, HTTP endpoints,
quota enforcement and credit settlement are not
implemented by this module.

No production keys are generated.

No production services are modified.
