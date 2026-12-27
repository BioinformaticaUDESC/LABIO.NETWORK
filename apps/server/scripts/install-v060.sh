#!/usr/bin/env bash
set -euo pipefail
umask 077

SOURCE="$(cd "$(dirname "$0")" && pwd)"

PROFILE="${1:-full}"
TARGET="${2:-}"

case "$PROFILE" in
    compute|storage|full) ;;
    *)
        echo "Invalid profile"
        exit 2
        ;;
esac

if [ -z "$TARGET" ]; then
    echo "Usage: install.sh PROFILE STAGING_DIRECTORY"
    exit 2
fi

if [ "$(id -u)" -eq 0 ]; then
    echo "Experimental staging installer must not run as root"
    exit 1
fi

TARGET="$(realpath -m -- "$TARGET")"
HOME_REAL="$(realpath -- "$HOME")"

case "$TARGET" in
    "$HOME_REAL"/LABIO_INSTALL_TEST_*) ;;
    *)
        echo "Target outside authorized staging area"
        exit 1
        ;;
esac

if [ -e "$TARGET" ] || [ -L "$TARGET" ]; then
    echo "Target already exists; refusing overwrite"
    exit 1
fi

VERSION="$(cat "$SOURCE/VERSION")"
PACKAGE_ARCH="$(cat "$SOURCE/ARCH")"

case "$(uname -m)" in
    x86_64) HOST_ARCH=amd64 ;;
    aarch64) HOST_ARCH=arm64 ;;
    *)
        echo "Unsupported architecture"
        exit 1
        ;;
esac

if [ "$HOST_ARCH" != "$PACKAGE_ARCH" ]; then
    echo "Architecture mismatch"
    exit 1
fi

echo "===== PACKAGE INTEGRITY ====="

(
    cd "$SOURCE"
    sha256sum -c SHA256SUMS
)

echo "===== DEPENDENCY CHECK ====="

bash "$SOURCE/scripts/labio-doctor.sh" "$PROFILE"

echo "===== STAGING INSTALLATION ====="

mkdir -m 0700 "$TARGET"

RELEASE="$TARGET/releases/$VERSION"

mkdir -p \
    "$RELEASE/bin" \
    "$RELEASE/scripts" \
    "$TARGET/config" \
    "$TARGET/state" \
    "$TARGET/storage" \
    "$TARGET/logs"

install -m 0755 \
    "$SOURCE/bin/labio-server" \
    "$RELEASE/bin/labio-server"

install -m 0755 \
    "$SOURCE/bin/labioctl" \
    "$RELEASE/bin/labioctl"

install -m 0755 \
    "$SOURCE/scripts/labio-doctor.sh" \
    "$RELEASE/scripts/labio-doctor.sh"

printf '%s\n' "$PROFILE" > "$TARGET/config/profile"

ln -s "releases/$VERSION" "$TARGET/current"

echo "===== INSTALLATION RESULT ====="

echo "PROFILE=$PROFILE"
echo "VERSION=$VERSION"
echo "ARCHITECTURE=$HOST_ARCH"
echo "TARGET=$TARGET"
echo "INSTALLATION_MODE=STAGING"
echo "SYSTEM_SERVICE_MODIFIED=NO"
echo "REMOTE_EXECUTION_ENABLED=NO"
echo "INSTALLATION=PASS"
