#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
SRC=$(cd "$(dirname "$0")/.." && pwd)
PROFILE=${1:-full}; MODULE=${2:-all}; TARGET=${3:-$HOME/LABIO_INSTALL_TEST_V32_$(date +%Y%m%d_%H%M%S)}; PORT=${4:-18792}; SHARE=${5:-10240}; OWNER=${6:-2048}; PROJECT=${7:-1024}
TARGET=$(realpath -m "$TARGET")
[[ $TARGET =~ ^[a-zA-Z0-9_./-]+$ ]] || exit 2
for c in openssl systemctl python3; do command -v "$c" >/dev/null; done
systemctl --user show-environment >/dev/null
bash "$SRC/scripts/install-integrated.sh" "$PROFILE" "$MODULE" "$TARGET" "$PORT"
REL="$TARGET/current"
ARGS=()
if [[ $PROFILE != compute ]]; then
 mkdir -m 700 "$TARGET/keys"
 openssl rand -out "$TARGET/keys/root.key" 32
 for key in access intent; do
   openssl genpkey -algorithm ED25519 -out "$TARGET/keys/$key.pem"
   openssl pkey -in "$TARGET/keys/$key.pem" -pubout -outform DER -out "$TARGET/keys/$key.der"
 done
 python3 - "$TARGET" "$SHARE" "$OWNER" "$PROJECT" <<'PY'
import pathlib,json,sys,shutil
p=pathlib.Path(sys.argv[1]); s,o,j=map(int,sys.argv[2:]); assert 0<j<=o<=s<=1048576
assert shutil.disk_usage(p/'storage').free >= (s+1024)*1048576, 'insufficient free space'
def pub(k):
 d=(p/'keys'/f'{k}.der').read_bytes(); assert d[:12].hex()=='302a300506032b6570032100' and len(d)==44; return d[12:].hex()
c=dict(root=str(p/'storage'),root_key_file=str(p/'keys/root.key'),access_public_key_hex=pub('access'),intent_public_key_hex=pub('intent'),audience='labio-local-'+p.name,shared_mib=s,owner_mib=o,project_mib=j)
(p/'config/storage.json').write_text(json.dumps(c,indent=2)+'\n')
PY
 ARGS=(--storage-config "$TARGET/config/storage.json")
fi
UNIT="labio-pilot-$(basename "$TARGET" | tr A-Z a-z).service"
DIR="$HOME/.config/systemd/user"; mkdir -p "$DIR"
[[ ! -e "$DIR/$UNIT" ]]
cat > "$DIR/$UNIT" <<EOF
[Unit]
Description=LABIO isolated local pilot
[Service]
ExecStart=$REL/bin/labio-server --config $TARGET/config/config.json ${ARGS[*]}
Restart=on-failure
RestartSec=5
CPUQuota=100%
MemoryMax=512M
TasksMax=64
NoNewPrivileges=yes
UMask=0077
[Install]
WantedBy=default.target
EOF
systemctl --user daemon-reload
systemctl --user start "$UNIT"
trap 'systemctl --user stop "$UNIT" || true' ERR
for i in {1..30}; do if curl -fsS --max-time 1 "http://127.0.0.1:$PORT/v1/capabilities" > "$TARGET/logs/operational.json" 2>/dev/null; then break; fi; sleep 1; done
python3 - "$TARGET" "$PROFILE" <<'PY'
import json,sys,pathlib
c=json.loads((pathlib.Path(sys.argv[1])/'logs/operational.json').read_text()); assert c['profile']==sys.argv[2]; assert c['local_encrypted_storage']==(sys.argv[2]!='compute'); assert not any(c[k] for k in ('local_compute','remote_execution','heartbeat','shared_storage')); print(c)
PY
systemctl --user enable "$UNIT"
trap - ERR
printf 'DEV32_LOCAL_SERVICE=PASS\nUNIT=%s\nTARGET=%s\n' "$UNIT" "$TARGET"
