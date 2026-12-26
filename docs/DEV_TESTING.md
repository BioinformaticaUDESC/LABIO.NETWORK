# lAbio Server development end-to-end test

The development backend is local-only and must never be exposed to the Internet.

## 1. Build

```bash
make VERSION=0.4.1 build
make dev-backend
```

## 2. Start the development backend

```bash
./dist/labio-backend-dev
```

It listens on `127.0.0.1:9090` and includes a small browser registrator at `/dev/register`.

## 3. Start a development server instance

In another terminal:

```bash
export LABIO_CONFIG=$PWD/configs/config.dev.json
./dist/labio-server --config "$LABIO_CONFIG"
```

## 4. Configure resources

```bash
export LABIO_CONFIG=$PWD/configs/config.dev.json
./dist/labioctl resources set --cores 1 --threads 2 --ram 1GiB --storage 2GiB --jobs 1 --gpu none
```

Optionally select a filesystem/path first:

```bash
./dist/labioctl storage list
./dist/labioctl storage set /tmp
./dist/labioctl storage show
```

## 5. Pair through the browser

```bash
./dist/labioctl register
```

Open the printed `http://127.0.0.1:9090/dev/register?code=...` URL. The code is pre-filled. Choose personal or institutional ownership, optionally override resource limits, and click **Authorize server**.

The terminal will detect authorization, persist a server-scoped token, and the daemon will start sending heartbeats.

## 6. Verify

```bash
./dist/labioctl registration
./dist/labioctl status
```

## v0.5.1 signed object test

After registration and authorization, create a remote job with:

```bash
curl -sS -X POST http://127.0.0.1:9090/dev/jobs/fastp \
  -H 'Content-Type: application/json' -d '{}'
```

The job response contains signed `inputs[]` and `outputs[]`. After the node completes the job, inspect uploaded DEV objects:

```bash
curl -sS http://127.0.0.1:9090/dev/objects/RJOB_ID
```

Expected objects are `output.fastq`, `fastp.json`, `fastp.html`, `fastp.log`, and `manifest.json`, each with size and SHA-256.
