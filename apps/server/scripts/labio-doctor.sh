#!/usr/bin/env bash
set -uo pipefail

PROFILE="${1:-full}"

case "$PROFILE" in
    compute|storage|full) ;;
    *)
        echo "Usage: labio-doctor.sh [compute|storage|full]"
        exit 2
        ;;
esac

MISSING=0

section() {
    printf '\n===== %s =====\n' "$1"
}

required() {
    if command -v "$1" >/dev/null 2>&1; then
        printf '[OK] %s: %s\n' "$1" "$(command -v "$1")"
    else
        printf '[MISSING] %s\n' "$1"
        MISSING=$((MISSING+1))
    fi
}

optional() {
    if command -v "$1" >/dev/null 2>&1; then
        printf '[OK] %s: %s\n' "$1" "$(command -v "$1")"
    else
        printf '[OPTIONAL] %s not installed\n' "$1"
    fi
}

section "LABIO SERVER DOCTOR"

echo "PROFILE=$PROFILE"
echo "ARCH=$(uname -m)"
echo "KERNEL=$(uname -r)"

if [ -r /etc/os-release ]; then
    grep -E '^(ID|VERSION_ID|PRETTY_NAME)=' /etc/os-release
fi

section "CORE DEPENDENCIES"

for CMD in systemctl curl openssl sha256sum tar findmnt
do
    required "$CMD"
done

optional labio-server
optional labioctl
optional go
optional docker

section "CPU AND MEMORY"

lscpu | grep -E \
    '^(Architecture|CPU\(s\)|Model name|Socket\(s\)|Core\(s\) per socket):'

free -h

section "CGROUP AND ISOLATION"

if [ -r /sys/fs/cgroup/cgroup.controllers ]; then
    echo "[OK] cgroup v2"
    cat /sys/fs/cgroup/cgroup.controllers
else
    echo "[MISSING] cgroup v2"
    MISSING=$((MISSING+1))
fi

if [ "$PROFILE" != storage ]; then

    section "CONTAINER RUNTIME"

    required apptainer

    if command -v apptainer >/dev/null 2>&1; then
        timeout 10 apptainer --version
    fi

    section "NVIDIA GPU"

    if command -v nvidia-smi >/dev/null 2>&1; then
        timeout 10 nvidia-smi \
            --query-gpu=index,name,uuid,memory.total,driver_version \
            --format=csv || echo "[WARN] NVIDIA query failed"
    else
        echo "[OPTIONAL] NVIDIA runtime unavailable"
    fi

    section "AMD GPU"

    optional rocminfo
    optional rocm-smi
    optional amd-smi

    if [ -e /dev/kfd ]; then
        echo "[OK] AMD KFD device detected"
    fi

    section "NPU AND ACCELERATORS"

    if [ -d /sys/class/accel ]; then
        ls -la /sys/class/accel
    else
        echo "[INFO] No Linux accelerator class detected"
    fi

fi

section "STORAGE"

lsblk -e 7 \
    -o NAME,SIZE,FSTYPE,MOUNTPOINTS

df -hT -x tmpfs -x devtmpfs

for PATHNAME in \
    /srv/labio \
    /var/lib/labio-server \
    /var/lib/labio-storage-pilot \
    /opt/labio/containers
do
    if [ -d "$PATHNAME" ]; then
        echo "[FOUND] $PATHNAME"

        findmnt -T "$PATHNAME" \
            -o TARGET,SOURCE,FSTYPE \
            --noheadings || true
    else
        echo "[ABSENT] $PATHNAME"
    fi
done

section "CRYPTOGRAPHY"

if command -v openssl >/dev/null 2>&1; then
    openssl version
fi

optional cryptsetup
optional fscrypt
optional age

section "INSTALLED SERVICE"

systemctl is-active labio-server || true
systemctl is-enabled labio-server || true

section "SCIENTIFIC CONTAINER CACHE"

for CACHE in \
    /opt/labio/containers \
    /mnt/labio-fast-disk/LABIO_FAST/containers
do
    if [ -d "$CACHE" ]; then
        find "$CACHE" -maxdepth 2 \
            -type f -name '*.sif' \
            -printf '%f | %s bytes\n' 2>/dev/null
    fi
done

section "FINAL RESULT"

echo "PROFILE=$PROFILE"
echo "MISSING_REQUIRED_DEPENDENCIES=$MISSING"
echo "SYSTEM_MODIFIED=NO"
echo "DRIVERS_INSTALLED=NO"
echo "SERVICE_RESTARTED=NO"

if [ "$MISSING" -eq 0 ]; then
    echo "DEPENDENCY_CHECK=PASS"
else
    echo "DEPENDENCY_CHECK=INCOMPLETE"
    exit 1
fi
