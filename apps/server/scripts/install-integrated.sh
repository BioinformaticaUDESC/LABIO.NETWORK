#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
SRC=$(cd "$(dirname "$0")/.." && pwd)
PROFILE=${1:-full}
MODULE=${2:-essential}
TARGET=${3:-$HOME/LABIO_INSTALL_TEST_V31_$(date +%Y%m%d_%H%M%S)}
PORT=${4:-18791}
[[ $EUID != 0 ]] || { echo 'Run as ordinary user'; exit 1; }
case "$PROFILE" in compute|storage|full) ;; *) exit 2;; esac
TARGET=$(realpath -m "$TARGET")
[[ $TARGET == "$(realpath "$HOME")"/LABIO_INSTALL_TEST_* && ! -e $TARGET ]] || exit 2
[[ $PORT =~ ^[0-9]{4,5}$ ]] && (( PORT >= 1024 && PORT <= 65535 && PORT != 8787 )) || exit 2
for c in go python3 curl sha256sum; do command -v "$c" >/dev/null; done
python3 - "$PORT" <<'PY'
import socket,sys
with socket.socket() as s: s.bind(('127.0.0.1',int(sys.argv[1])))
PY
mkdir -m 700 "$TARGET"
REL="$TARGET/releases/0.6.0-dev.31.1"
mkdir -p "$REL/bin" "$REL/configs" "$REL/scripts" "$TARGET/config" "$TARGET/state" "$TARGET/storage" "$TARGET/containers" "$TARGET/databases" "$TARGET/logs"
cp "$SRC/configs/tools.json" "$REL/configs/"
cp "$SRC/scripts/labio-modules.py" "$SRC/scripts/labio-doctor.sh" "$REL/scripts/"
(cd "$SRC"; GOMAXPROCS=2 go build -p 2 -ldflags '-X main.version=0.6.0-dev.31.1' -o "$REL/bin/labio-server" ./cmd/labio-server; GOMAXPROCS=2 go build -p 2 -o "$REL/bin/labioctl" ./cmd/labioctl)
python3 "$REL/scripts/labio-modules.py" --profile "$PROFILE" --module "$MODULE" --output "$TARGET/config/modules.json"
python3 - "$TARGET" "$REL" "$PROFILE" "$PORT" <<'PY'
import json,sys,pathlib
p,r,profile,port=sys.argv[1:]; p=pathlib.Path(p)
c=dict(profile=profile,local_compute_enabled=False,server_name='LABIO v31 isolated',api_base_url='http://127.0.0.1:1',listen_address='127.0.0.1:'+port,data_dir=str(p/'state'),tools_manifest=r+'/configs/tools.json',container_dir=str(p/'containers'),database_dir=str(p/'databases'),accept_personal_jobs=False,personal_credits_enabled=False)
(p/'config/config.json').write_text(json.dumps(c,indent=2)+'\n')
PY
ln -s releases/0.6.0-dev.31.1 "$TARGET/current"
(cd "$REL"; sha256sum bin/* configs/* scripts/* > SHA256SUMS; sha256sum -c SHA256SUMS)
PID=''
cleanup(){ if [[ -n $PID ]]; then kill "$PID" 2>/dev/null || true; wait "$PID" 2>/dev/null || true; fi; }
trap cleanup EXIT
"$REL/bin/labio-server" --config "$TARGET/config/config.json" > "$TARGET/logs/smoke.log" 2>&1 &
PID=$!
for i in {1..30}; do kill -0 "$PID"; if curl -fsS --max-time 1 "http://127.0.0.1:$PORT/health" > "$TARGET/logs/health.json" 2>/dev/null; then break; fi; sleep 1; done
curl -fsS --max-time 3 "http://127.0.0.1:$PORT/v1/capabilities" > "$TARGET/logs/capabilities.json"
python3 - "$TARGET" "$PROFILE" <<'PY'
import json,sys,pathlib
p=pathlib.Path(sys.argv[1]); h=json.loads((p/'logs/health.json').read_text()); c=json.loads((p/'logs/capabilities.json').read_text()); assert h['version']=='0.6.0-dev.31.1'; assert c['profile']==sys.argv[2]; assert all(c[k] is False for k in ('remote_execution','heartbeat','local_compute','shared_storage','local_encrypted_storage')); print(c)
PY
cleanup; PID=''
echo "INSTALLATION_SMOKE=PASS"
echo "REMOTE_EXECUTION_ENABLED=NO"
echo "TARGET=$TARGET"
