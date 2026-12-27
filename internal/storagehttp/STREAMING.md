# Global HTTP encrypted streaming

Experimental signed-intent uploads use Store.PutVerified.

The upload body is consumed incrementally rather than
loaded completely into memory.

Properties:
- Scoped access capability.
- Signed operation intent.
- Exact authorized size.
- SHA-256 verification before object publication.
- Encrypted staging.
- Persistent operation ledger.
- Bounded-memory retry verification.
- Authorization expiration enforcement.
- Experimental maximum object size: 16 GiB.
- Legacy upload limit remains 64 MiB.

A failed operation remains pending until reconciliation.
This includes invalid bodies received after reservation.

The access capability and signed intent must both remain
valid until object publication.

The implementation is not connected to production.

Pending:
- HTTP transport read deadlines.
- Long-duration upload authorization leases.
- Large-object HTTP integration tests.
- Removal of obsolete unreachable upload code.
- Durable physical capacity reservations.
- User and project quotas.
- Automatic operation reconciliation.
- Central financial settlement.
- Concurrent storage isolation.
