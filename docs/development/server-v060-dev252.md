# LABIO Server v0.6.0 — Dev.25.1 and Dev.25.2

## API validation

- Go client compilation and regression tests passed.
- Experimental FastAPI router tested with PostgreSQL.
- Eleven authenticated API tests passed.
- Token rotation and consent revocation tested.

## Operating system validation

- Cgroups v2 verified.
- CPU quota verified.
- Memory and swap limits verified.
- Process limits verified.
- GPU device denial verified.
- Process group cancellation verified.

## Limitations

The isolation test is not yet integrated into the Go executor.
Selective GPU authorization remains pending.
Production router integration remains pending.
Remote dispatch remains disabled.
No production deployment was performed.
