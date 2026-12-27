# LABIO Server v0.6.0 — Dev.27

Status: experimental development checkpoint.

## Distribution

- Read-only dependency diagnostics.
- Compute, Storage and Full staging profiles.
- AMD64 and ARM64 precompiled packages.
- SHA-256 package integrity verification.

## Scientific infrastructure

- Atomic container registry persistence.
- Container installation locking.
- Manifest source and version binding.
- Executable probe timeouts.
- Typed adapters for SeqKit, SAMtools, MAFFT,
  IQ-TREE and Minimap2.
- Apptainer invocation construction.
- Output size and SHA-256 validation.
- Symbolic link and hardlink rejection.

## Validation

- Go regression tests passed.
- Selected race detector tests passed.
- Server and CLI compilation passed.
- Installer syntax validation passed.

## Pending integration

- Actual scientific execution of new adapters.
- Operational installation profiles.
- Resource enforcement and executor isolation.
- Storage lifecycle integration.
- Scheduler and credit settlement integration.
- Signed releases and operational rollback.
- ARM64 runtime testing.

Production remains unchanged.
Remote execution remains disabled.
