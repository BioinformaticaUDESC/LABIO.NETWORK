# LABIO Persistent Operation Ledger V1

Experimental authenticated operation ledger.

A mutation is reserved durably before execution.
Completed identical requests return their recorded
response without executing the mutation again.

A request fingerprint binds the signed capability,
HTTP method, path, relevant headers and body.

Records are authenticated with HMAC-SHA-256.

The ledger key must be independently provisioned
and securely persisted outside the ledger directory.

## Failure model

Interrupted or failed operations remain pending.

Pending operations cannot automatically execute again.
Reconciliation must independently establish their
side effects before allowing further action.

This design favors duplicate prevention over availability.

## Limitations

- Single ledger instance and trusted filesystem.
- No multi-process coordination.
- No rollback or record deletion protection.
- No automatic pending-operation reconciliation.
- No record garbage collection or quota.
- No independent financial settlement.
- Response metadata is authenticated but not encrypted.
- HTTP upload buffering temporarily duplicates memory.
- Replay protection applies only through the wrapper.
- The unwrapped handler remains experimental.
- Retention renewal integration requires additional
  dedicated end-to-end replay tests.
- New capabilities with different token IDs require
  a future stable backend operation identifier.

The production server must not expose the experimental
handler until these limitations are addressed.
