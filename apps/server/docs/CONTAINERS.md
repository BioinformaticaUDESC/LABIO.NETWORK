# lAbio Server container runtime (v0.3)

v0.3 uses Apptainer for local administrator-approved scientific containers.

Security rules:

- No arbitrary remote shell execution.
- A tool must have a non-empty approved `container.image` in `tools.json` before it can be pulled.
- Images are stored in the configured `containers` storage role.
- Apptainer cache/temp are stored under the configured `cache` role.
- After pull, the SIF SHA-256 and size are recorded in `/var/lib/labio-server/container-images.json`.
- The SHA-256 is re-checked before execution.
- `fastp` is currently the only execution-enabled catalog tool. v0.4.x supports both the synthetic self-test and managed Job Engine submissions.
- The self-test uses `apptainer exec --contain --cleanenv --no-eval` and binds only its dedicated job directory to `/work`.

Current approved executable image:

- fastp 1.3.6, BioContainers linux-64 build `h43da1c4_0`
- source: `docker://quay.io/biocontainers/fastp:1.3.6--h43da1c4_0`

Commands:

```bash
labioctl tools status fastp
labioctl tools pull fastp
labioctl tools self-test fastp
```

## v0.4.0 registry availability fix

The Bioconda linux-64 package for fastp 1.3.7 was published before the corresponding BioContainers tag became available in Quay. The executable container pin is therefore held at the confirmed published tag `fastp:1.3.6--h43da1c4_0` until the newer image is present. lAbio Server does not silently substitute an unverified tag.
