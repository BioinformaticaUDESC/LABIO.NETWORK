# lAbio Server storage

## Primary storage

Select the filesystem used to validate the storage quota advertised to LABIO.NETWORK:

```bash
labioctl storage set /srv/labio
labioctl storage verify
```

The selection persists the filesystem UUID when available. If the mount later disappears and the mountpoint falls back to the root filesystem, lAbio Server marks storage as not ready and refuses registration/heartbeat rather than advertising the wrong disk.

## Storage roles

The primary path can be split by function:

```bash
labioctl storage roles
labioctl storage set-role containers /srv/labio-fast/containers
labioctl storage set-role cache /srv/labio-fast/cache
labioctl storage set-role databases /srv/labio/databases
labioctl storage set-role jobs /srv/labio/jobs
labioctl storage set-role workspace /srv/labio/workspace
labioctl storage set-role models /srv/labio/models
```

Roles not explicitly configured default to a same-named subdirectory below the primary storage path.

## Devices

```bash
labioctl storage devices
labioctl storage list
```

`devices` includes mounted and unmounted disks/partitions reported by `lsblk`; `list` only shows mounted real block filesystems and deduplicates bind mounts by device.

## Persistent Linux mount

Do not rely on `/media/<user>/...` desktop automounts for a system service. Mount the data disk at a stable system path using `/etc/fstab` and the filesystem UUID. Keep backups and verify the UUID with `labioctl storage devices` or `blkid` before editing fstab.
