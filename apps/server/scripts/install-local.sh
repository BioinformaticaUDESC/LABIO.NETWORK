#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
VERSION="${VERSION:-0.5.1}"

if [[ $EUID -eq 0 ]]; then
  echo "Do not run this installer with sudo. Run: ./scripts/install-local.sh" >&2
  exit 1
fi
if ! command -v go >/dev/null 2>&1; then
  echo "Go was not found in PATH. Install Go 1.23+ and retry." >&2
  exit 1
fi

printf 'Building lAbio Server %s as %s...\n' "$VERSION" "$(id -un)"
make VERSION="$VERSION" build

if ! id labio >/dev/null 2>&1; then
  sudo useradd --system --home /var/lib/labio-server --shell /usr/sbin/nologin labio
fi

sudo install -d -o root  -g root  -m 0755 /opt/labio /opt/labio/bin /opt/labio/tools
sudo install -d -o labio -g labio -m 0750 /opt/labio/cache /opt/labio/containers /opt/labio/databases
sudo install -d -o labio -g labio -m 0750 /var/lib/labio-server
sudo install -d -o root  -g labio -m 0755 /etc/labio-server

sudo install -o root -g root -m 0755 dist/labio-server /usr/local/bin/labio-server
sudo install -o root -g root -m 0755 dist/labioctl /usr/local/bin/labioctl

if [[ ! -f /etc/labio-server/config.json ]]; then
  sudo install -o root -g labio -m 0644 configs/config.example.json /etc/labio-server/config.json
else
  # Preserve ownership/backend choices from an existing installation.
  sudo chmod 0644 /etc/labio-server/config.json
fi
sudo install -o root -g labio -m 0644 configs/tools.json /etc/labio-server/tools.json
sudo install -o root -g root -m 0644 packaging/systemd/labio-server.service /etc/systemd/system/labio-server.service

sudo systemctl daemon-reload
sudo systemctl stop labio-server 2>/dev/null || true
if command -v ss >/dev/null 2>&1 && ss -ltnp 2>/dev/null | grep -q '127.0.0.1:8787'; then
  echo "Port 127.0.0.1:8787 is already in use by a non-systemd process:" >&2
  ss -ltnp 2>/dev/null | grep '127.0.0.1:8787' >&2 || true
  exit 1
fi
sudo systemctl enable --now labio-server
sleep 0.3

echo
labioctl version
echo
labioctl status || true
echo
labioctl runtime || true
echo
printf 'Catalog: '
labioctl catalog | head -n 1 || true
echo
sudo systemctl --no-pager --full status labio-server || true
