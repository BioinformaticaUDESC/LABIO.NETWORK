# LABIO Global Operation Ledger V1

Experimental integration of signed operation intents
with persistent authenticated operation records.

The strict HTTP wrapper requires both a valid storage
capability and a signed operation intent for upload
and retention mutations.

Operation identity is independent of temporary access
tokens and authorization timestamps.

Completed identical operations return the previous
response without repeating their side effects.

Changed contracts are rejected.
Pending operations remain blocked.

## Timestamp compatibility

New objects use UTC timestamps with whole-second
precision, matching signed Unix expiration timestamps.

Authenticated metadata continues to bind creation,
expiration and retention duration.

Existing fractional-second metadata remains readable,
but renewal through whole-second signed contracts
requires a separate compatibility migration.

## Limitations

The ledger is local to one storage node.
It is not a central financial ledger.

The strict HTTP wrapper is not registered in production.

Legacy experimental handlers must not be exposed
as alternative production routes.

Completed responses represent historical operations,
not proof of current object availability.

Financial reservations are signed identifiers,
not validated balances.

Central issuance, automatic reconciliation,
multi-process locking, revocation, quotas, streaming,
financial settlement and production key provisioning
remain pending.

No production credits are generated.
