# lAbio Workspace Layer v0.4.1

## Scope

The Workspace Layer separates transient job execution state from project-oriented artifact organization. It is local-only in v0.4.1; it does not expose the filesystem to the internet and does not yet use S3/MinIO.

## Layout

```text
WORKSPACE_ROLE/
  workspaces/
    WORKSPACE_ID/
      projects/
        PROJECT_ID/
          jobs/
            JOB_ID/
              inputs/
              outputs/
              manifest.json
```

The job scratch directory remains under the verified `jobs` storage role. On the current LABIO server, `jobs` and `workspace` share the same filesystem, so artifacts are published using hard links and do not consume a duplicate copy. If roles are on different filesystems, v0.4.1 falls back to a copy.

## IDs

Workspace/project/job IDs are path-safe identifiers of 1-64 ASCII letters, numbers, `.`, `_`, and `-`. Traversal forms and path separators are rejected.

## Job integration

New managed jobs default to:

```text
workspace_id = local
project_id   = default
```

A submission can override both with `--workspace` and `--project`. The managed `labio-job.json` stores these IDs and the resolved workspace job path.

Workspace `manifest.json` records the job ID/tool/state plus published input/output artifacts. It is refreshed at admission and state transitions.

## CLI

```text
labioctl workspace list
labioctl workspace create WORKSPACE_ID
labioctl workspace show WORKSPACE_ID
labioctl workspace projects WORKSPACE_ID
labioctl workspace project create WORKSPACE_ID PROJECT_ID
labioctl workspace jobs WORKSPACE_ID PROJECT_ID
labioctl workspace job show WORKSPACE_ID PROJECT_ID JOB_ID
labioctl workspace attach WORKSPACE_ID PROJECT_ID JOB_ID
```

`workspace attach` migrates an existing v0.4 managed job into a workspace without re-running the scientific computation. v0.3 self-tests are legacy jobs and cannot be attached to the v0.4 engine.

## Future backend/object storage

The production design will keep metadata in the LABIO.NETWORK backend and large files in object storage (S3/MinIO compatible). The node will receive typed job requests and short-lived signed URLs rather than arbitrary filesystem paths or shell commands.
