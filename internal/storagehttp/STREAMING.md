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

## Transport validation V14.1.4

Synthetic HTTP-handler uploads exercise 128 MiB
and 256 MiB objects without allocating a complete
input buffer.

Additional tests exercise large-object replay,
truncated uploads, digest rejection and cancellation.

Read deadlines are applied through the HTTP response
controller when the transport supports them.

Experimental maximum transfer duration: five minutes.

Unsupported response controllers remain compatible
with in-memory tests. A production listener must
enforce transport timeouts independently.

Heap snapshots and cumulative allocation measurements
are diagnostic only; they are not peak-RSS measurements.

The tests use in-process HTTP requests, not actual
network sockets. TLS, socket timeout enforcement,
slow-client behavior and long-duration upload leases
remain pending.
