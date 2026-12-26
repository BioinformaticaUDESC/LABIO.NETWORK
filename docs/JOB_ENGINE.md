# lAbio Job Engine v0.4.1

## Scope

The v0.4 engine is asynchronous and local. It provides a typed submission interface for `fastp` and persists each managed job in the verified `jobs` storage role.

## Metadata

Each managed job contains `labio-job.json` with:

- schema/version and job ID
- tool ID and state
- resource reservations (threads, RAM, storage)
- container runtime/path/source/SHA-256
- input/output/report/log names
- created/started/finished timestamps
- exit code and error message

## States

- `queued`: accepted and waiting for resources
- `preparing`: scheduler reserved resources
- `running`: child container process started
- `completed`: required outputs validated
- `failed`: execution/validation failed
- `cancelled`: administrator cancelled queued or running work
- `rejected`: reserved for policy/schema rejection before queue admission

## Scheduler

The scheduler loads the current local resource policy and admits work when all are true:

1. running jobs < `max_concurrent_jobs`
2. sum(running threads) + requested threads <= shared threads
3. sum(running RAM reservations) + requested RAM <= shared RAM
4. sum(running storage reservations) + requested storage <= shared storage

v0.4.x reservations prevent scheduler overcommit but are not kernel hard limits. cgroup v2 enforcement is a later requirement before production remote jobs.

## fastp execution

The executor uses:

```text
apptainer exec --contain --cleanenv --no-eval --bind JOB:/work IMAGE fastp ...
```

The cached image is verified by SHA-256 before submission. The daemon validates `output.fastq[.gz]`, `fastp.json` and `fastp.html` before setting `completed`.

## Restart recovery

On daemon startup:

- persisted `queued` managed jobs are re-queued;
- jobs persisted as `preparing` or `running` are marked `failed` because the original child process cannot be safely reattached;
- legacy v0.3 self-tests remain visible through `jobs list/show` but are not managed by the v0.4 scheduler.

## Workspace integration (v0.4.1)

Managed jobs now store `workspace_id`, `project_id`, and `workspace_path`. New jobs default to `local/default` unless explicitly selected. Job artifacts are published to the Workspace Layer and its manifest is updated across scheduler state changes.
