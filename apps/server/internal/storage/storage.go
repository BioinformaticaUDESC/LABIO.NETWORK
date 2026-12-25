package storage

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"syscall"
)

var ValidRoles = []string{"containers", "cache", "databases", "jobs", "workspace", "models"}

type Selection struct {
	Path   string `json:"path"`
	Device string `json:"device,omitempty"`
	FSUUID string `json:"fs_uuid,omitempty"`
	FSType string `json:"fs_type,omitempty"`
}

type Status struct {
	Selection
	Ready      bool   `json:"ready"`
	Verified   bool   `json:"verified"`
	Reason     string `json:"reason,omitempty"`
	TotalBytes uint64 `json:"total_bytes"`
	FreeBytes  uint64 `json:"free_bytes"`
}

type RoleMap map[string]Selection

type Mount struct {
	Device     string `json:"device"`
	MountPoint string `json:"mount_point"`
	FSType     string `json:"fs_type"`
	TotalBytes uint64 `json:"total_bytes"`
	FreeBytes  uint64 `json:"free_bytes"`
	Selected   bool   `json:"selected"`
}

type BlockDevice struct {
	Name        string   `json:"name"`
	Path        string   `json:"path"`
	SizeBytes   uint64   `json:"size_bytes"`
	FSType      string   `json:"fs_type,omitempty"`
	Type        string   `json:"type"`
	MountPoints []string `json:"mount_points,omitempty"`
	Model       string   `json:"model,omitempty"`
	UUID        string   `json:"uuid,omitempty"`
}

func statePath(dataDir string) string { return filepath.Join(dataDir, "storage.json") }
func rolesPath(dataDir string) string { return filepath.Join(dataDir, "storage-roles.json") }

func Load(dataDir string) (Selection, error) {
	b, err := os.ReadFile(statePath(dataDir))
	if errors.Is(err, os.ErrNotExist) {
		return Selection{Path: "/"}, nil
	}
	if err != nil {
		return Selection{}, err
	}
	var s Selection
	if err := json.Unmarshal(b, &s); err != nil {
		return Selection{}, err
	}
	if s.Path == "" {
		s.Path = "/"
	}
	return s, nil
}

func Save(dataDir string, s Selection) error {
	inspected, err := Inspect(s.Path)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(dataDir, 0o750); err != nil {
		return err
	}
	b, err := json.MarshalIndent(inspected.Selection, "", "  ")
	if err != nil {
		return err
	}
	b = append(b, '\n')
	return os.WriteFile(statePath(dataDir), b, 0o640)
}

func LoadRoles(dataDir string) (RoleMap, error) {
	b, err := os.ReadFile(rolesPath(dataDir))
	if errors.Is(err, os.ErrNotExist) {
		return RoleMap{}, nil
	}
	if err != nil {
		return nil, err
	}
	var r RoleMap
	if err := json.Unmarshal(b, &r); err != nil {
		return nil, err
	}
	if r == nil {
		r = RoleMap{}
	}
	return r, nil
}

func SaveRole(dataDir, role, path string) (Selection, error) {
	if !validRole(role) {
		return Selection{}, fmt.Errorf("unknown storage role %q; valid roles: %s", role, strings.Join(ValidRoles, ", "))
	}
	st, err := Inspect(path)
	if err != nil {
		return Selection{}, err
	}
	roles, err := LoadRoles(dataDir)
	if err != nil {
		return Selection{}, err
	}
	roles[role] = st.Selection
	if err := os.MkdirAll(dataDir, 0o750); err != nil {
		return Selection{}, err
	}
	b, _ := json.MarshalIndent(roles, "", "  ")
	b = append(b, '\n')
	if err := os.WriteFile(rolesPath(dataDir), b, 0o640); err != nil {
		return Selection{}, err
	}
	return st.Selection, nil
}

func ClearRole(dataDir, role string) error {
	if !validRole(role) {
		return fmt.Errorf("unknown storage role %q", role)
	}
	roles, err := LoadRoles(dataDir)
	if err != nil {
		return err
	}
	delete(roles, role)
	if err := os.MkdirAll(dataDir, 0o750); err != nil {
		return err
	}
	b, _ := json.MarshalIndent(roles, "", "  ")
	b = append(b, '\n')
	return os.WriteFile(rolesPath(dataDir), b, 0o640)
}

func RoleStatuses(dataDir string) (map[string]Status, error) {
	roles, err := LoadRoles(dataDir)
	if err != nil {
		return nil, err
	}
	primary, err := Load(dataDir)
	if err != nil {
		return nil, err
	}
	out := map[string]Status{}
	for _, role := range ValidRoles {
		s, ok := roles[role]
		if !ok {
			// Default to a subdirectory of the primary storage. This is only a
			// computed default; it is not persisted until explicitly set.
			s = Selection{Path: filepath.Join(primary.Path, role), Device: primary.Device, FSUUID: primary.FSUUID, FSType: primary.FSType}
			if _, err := os.Stat(s.Path); err != nil {
				out[role] = Status{Selection: s, Ready: false, Verified: primary.FSUUID != "", Reason: "role directory does not exist"}
				continue
			}
		}
		out[role] = Verify(s)
	}
	return out, nil
}

func validRole(role string) bool {
	for _, r := range ValidRoles {
		if role == r {
			return true
		}
	}
	return false
}

func Normalize(path string) (string, error) {
	if strings.TrimSpace(path) == "" {
		return "", errors.New("storage path cannot be empty")
	}
	abs, err := filepath.Abs(path)
	if err != nil {
		return "", err
	}
	real, err := filepath.EvalSymlinks(abs)
	if err != nil {
		return "", fmt.Errorf("cannot resolve storage path %q: %w", path, err)
	}
	st, err := os.Stat(real)
	if err != nil {
		return "", err
	}
	if !st.IsDir() {
		return "", fmt.Errorf("storage path %q is not a directory", real)
	}
	return real, nil
}

// Inspect resolves a path to its current mounted filesystem and captures a
// stable filesystem UUID when findmnt exposes one. The UUID is later used to
// detect the dangerous case where a mount disappeared but the mountpoint
// directory still exists on the root filesystem.
func Inspect(path string) (Status, error) {
	p, err := Normalize(path)
	if err != nil {
		return Status{}, err
	}
	total, free, err := FilesystemBytes(p)
	if err != nil {
		return Status{}, err
	}
	sel := Selection{Path: p}
	if fm, err := findMount(p); err == nil {
		sel.Device, sel.FSType, sel.FSUUID = fm.Device, fm.FSType, fm.FSUUID
	}
	return Status{Selection: sel, Ready: true, Verified: sel.FSUUID != "", TotalBytes: total, FreeBytes: free}, nil
}

// Verify confirms that the selected path is still backed by the same
// filesystem it had when selected. Legacy selections without UUID metadata are
// allowed but marked unverified until the administrator runs storage set again.
func Verify(s Selection) Status {
	cur, err := Inspect(s.Path)
	if err != nil {
		return Status{Selection: s, Ready: false, Verified: s.FSUUID != "", Reason: err.Error()}
	}
	if s.FSUUID == "" {
		cur.Path = s.Path
		cur.Verified = false
		if s.Device != "" {
			if cur.Device != s.Device {
				cur.Ready = false
				cur.Reason = fmt.Sprintf("mount source mismatch: expected %s on %s, found %s", s.Device, s.Path, cur.Device)
				return cur
			}
			cur.Ready = true
			cur.Reason = "filesystem UUID is unavailable; mount identity is checked by source only"
			return cur
		}
		cur.Ready = true
		cur.Reason = "legacy selection has no filesystem identity; run 'labioctl storage set " + s.Path + "' once to refresh it"
		return cur
	}
	cur.Verified = true
	// Some virtual filesystems do not expose UUIDs, but a persisted UUID must
	// always match when one was captured.
	if cur.FSUUID == "" || cur.FSUUID != s.FSUUID {
		return Status{Selection: s, Ready: false, Verified: true, Reason: fmt.Sprintf("filesystem mismatch: expected UUID %s on %s, found UUID %s on %s", s.FSUUID, s.Path, cur.FSUUID, cur.Device), TotalBytes: cur.TotalBytes, FreeBytes: cur.FreeBytes}
	}
	// Keep the persisted canonical path while refreshing device/type metadata.
	cur.Path = s.Path
	return cur
}

func FilesystemBytes(path string) (total, free uint64, err error) {
	var st syscall.Statfs_t
	if err := syscall.Statfs(path, &st); err != nil {
		return 0, 0, err
	}
	unit := uint64(st.Bsize)
	return st.Blocks * unit, st.Bavail * unit, nil
}

type mountInfo struct {
	Device string
	FSType string
	FSUUID string
}

func findMount(path string) (mountInfo, error) {
	if _, err := exec.LookPath("findmnt"); err != nil {
		return mountInfo{}, err
	}
	out, err := exec.Command("findmnt", "-n", "-T", path, "-o", "SOURCE,FSTYPE,UUID", "--raw").Output()
	if err != nil {
		return mountInfo{}, err
	}
	fields := strings.Fields(strings.TrimSpace(string(out)))
	if len(fields) < 2 {
		return mountInfo{}, errors.New("findmnt returned incomplete filesystem metadata")
	}
	m := mountInfo{Device: fields[0], FSType: fields[1]}
	if len(fields) >= 3 && fields[2] != "-" {
		m.FSUUID = fields[2]
	}
	return m, nil
}

func List(selected string) ([]Mount, error) {
	selected, _ = Normalize(selected)
	f, err := os.Open("/proc/self/mounts")
	if err != nil {
		return nil, err
	}
	defer f.Close()

	// Key by block device so bind mounts and parent directories on the same
	// filesystem do not look like independent storage devices.
	byDevice := map[string]Mount{}
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		fields := strings.Fields(sc.Text())
		if len(fields) < 3 {
			continue
		}
		device := unescapeMount(fields[0])
		mp := unescapeMount(fields[1])
		fs := fields[2]
		if pseudoFS(fs) || fs == "squashfs" || strings.HasPrefix(device, "/dev/loop") {
			continue
		}
		if !strings.HasPrefix(device, "/dev/") {
			continue
		}
		total, free, err := FilesystemBytes(mp)
		if err != nil || total == 0 {
			continue
		}
		cand := Mount{Device: device, MountPoint: mp, FSType: fs, TotalBytes: total, FreeBytes: free, Selected: pathWithin(selected, mp)}
		old, ok := byDevice[device]
		if !ok || cand.Selected || (!old.Selected && len(cand.MountPoint) < len(old.MountPoint)) {
			byDevice[device] = cand
		}
	}
	if err := sc.Err(); err != nil {
		return nil, err
	}
	mounts := make([]Mount, 0, len(byDevice))
	for _, m := range byDevice {
		mounts = append(mounts, m)
	}
	sort.Slice(mounts, func(i, j int) bool { return mounts[i].Device < mounts[j].Device })
	return mounts, nil
}

func Devices() ([]BlockDevice, error) {
	p, err := exec.LookPath("lsblk")
	if err != nil {
		return nil, errors.New("lsblk is required to enumerate block devices")
	}
	out, err := exec.Command(p, "-J", "-b", "-o", "NAME,PATH,SIZE,FSTYPE,TYPE,MOUNTPOINTS,MODEL,UUID").Output()
	if err != nil {
		return nil, err
	}

	// Use a generic recursive decoder because lsblk nests partitions.
	var generic struct {
		BlockDevices []map[string]any `json:"blockdevices"`
	}
	if err := json.Unmarshal(out, &generic); err != nil {
		return nil, err
	}
	var result []BlockDevice
	var walk func([]map[string]any)
	walk = func(nodes []map[string]any) {
		for _, n := range nodes {
			typ, _ := n["type"].(string)
			if typ == "disk" || typ == "part" {
				d := BlockDevice{
					Name: str(n["name"]), Path: str(n["path"]), FSType: str(n["fstype"]), Type: typ,
					Model: strings.TrimSpace(str(n["model"])), UUID: str(n["uuid"]), SizeBytes: number(n["size"]),
				}
				if arr, ok := n["mountpoints"].([]any); ok {
					for _, v := range arr {
						if s := str(v); s != "" {
							d.MountPoints = append(d.MountPoints, s)
						}
					}
				}
				result = append(result, d)
			}
			if kids, ok := n["children"].([]any); ok {
				var childMaps []map[string]any
				for _, k := range kids {
					if m, ok := k.(map[string]any); ok {
						childMaps = append(childMaps, m)
					}
				}
				walk(childMaps)
			}
		}
	}
	walk(generic.BlockDevices)
	sort.Slice(result, func(i, j int) bool { return result[i].Path < result[j].Path })
	return result, nil
}

func str(v any) string {
	if v == nil {
		return ""
	}
	if s, ok := v.(string); ok {
		return s
	}
	return fmt.Sprint(v)
}
func number(v any) uint64 {
	switch x := v.(type) {
	case float64:
		return uint64(x)
	case string:
		n, _ := strconv.ParseUint(x, 10, 64)
		return n
	case json.Number:
		n, _ := strconv.ParseUint(string(x), 10, 64)
		return n
	}
	return 0
}

func pathWithin(path, root string) bool {
	if path == root {
		return true
	}
	if root == "/" {
		return strings.HasPrefix(path, "/")
	}
	return strings.HasPrefix(path, strings.TrimRight(root, "/")+"/")
}

func unescapeMount(s string) string {
	r := strings.NewReplacer("\\040", " ", "\\011", "\t", "\\012", "\n", "\\134", "\\")
	return r.Replace(s)
}

func pseudoFS(fs string) bool {
	switch fs {
	case "proc", "sysfs", "devtmpfs", "devpts", "tmpfs", "cgroup", "cgroup2", "pstore", "securityfs", "debugfs", "tracefs", "configfs", "fusectl", "mqueue", "hugetlbfs", "rpc_pipefs", "autofs", "binfmt_misc", "nsfs", "ramfs", "efivarfs":
		return true
	default:
		return false
	}
}

func HumanBytes(v uint64) string {
	units := []struct {
		name string
		size float64
	}{{"TiB", 1 << 40}, {"GiB", 1 << 30}, {"MiB", 1 << 20}}
	for _, u := range units {
		if float64(v) >= u.size {
			return strconv.FormatFloat(float64(v)/u.size, 'f', 1, 64) + " " + u.name
		}
	}
	return fmt.Sprintf("%d bytes", v)
}
