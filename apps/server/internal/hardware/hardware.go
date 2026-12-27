package hardware

import (
	"bufio"
	"fmt"
	"os"
	"os/exec"
	"runtime"
	"strconv"
	"strings"
	"syscall"
)

type GPU struct {
	Vendor      string `json:"vendor"`
	Model       string `json:"model"`
	MemoryBytes uint64 `json:"memory_bytes,omitempty"`
	PCIAddress  string `json:"pci_address,omitempty"`
	UUID        string `json:"uuid,omitempty"`
	VendorID    string `json:"vendor_id,omitempty"`
	DeviceID    string `json:"device_id,omitempty"`
	Driver      string `json:"driver,omitempty"`
	CUDAIndex   *int   `json:"cuda_index,omitempty"`
}

type Info struct {
	OS                string        `json:"os"`
	Architecture      string        `json:"architecture"`
	Kernel            string        `json:"kernel"`
	Hostname          string        `json:"hostname"`
	CPUModel          string        `json:"cpu_model"`
	PhysicalCores     int           `json:"physical_cores"`
	LogicalCPUs       int           `json:"logical_cpus"`
	MemoryBytes       uint64        `json:"memory_bytes"`
	StorageTotalBytes uint64        `json:"storage_total_bytes"`
	StorageFreeBytes  uint64        `json:"storage_free_bytes"`
	GPUs              []GPU         `json:"gpus"`
	Accelerators      []Accelerator `json:"accelerators"`
}

func Detect() Info { return DetectAt("/") }

func DetectAt(storagePath string) Info {
	host, _ := os.Hostname()
	if storagePath == "" {
		storagePath = "/"
	}
	total, free := filesystemBytes(storagePath)
	return Info{
		OS: runtime.GOOS, Architecture: runtime.GOARCH, Kernel: command("uname", "-r"), Hostname: host,
		CPUModel: cpuModel(), PhysicalCores: physicalCores(), LogicalCPUs: runtime.NumCPU(), MemoryBytes: memoryBytes(),
		StorageTotalBytes: total, StorageFreeBytes: free, GPUs: gpus(), Accelerators: accelerators(),
	}
}

func command(name string, args ...string) string {
	out, err := exec.Command(name, args...).Output()
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(out))
}

func cpuModel() string {
	f, err := os.Open("/proc/cpuinfo")
	if err != nil {
		return "unknown"
	}
	defer f.Close()
	s := bufio.NewScanner(f)
	for s.Scan() {
		line := s.Text()
		if strings.HasPrefix(line, "model name") {
			if p := strings.SplitN(line, ":", 2); len(p) == 2 {
				return strings.TrimSpace(p[1])
			}
		}
	}
	return "unknown"
}

func physicalCores() int {
	f, err := os.Open("/proc/cpuinfo")
	if err != nil {
		return 0
	}
	defer f.Close()
	seen := map[string]bool{}
	physical, core := "", ""
	flush := func() {
		if physical != "" && core != "" {
			seen[physical+":"+core] = true
		}
		physical, core = "", ""
	}
	s := bufio.NewScanner(f)
	for s.Scan() {
		line := s.Text()
		if line == "" {
			flush()
			continue
		}
		p := strings.SplitN(line, ":", 2)
		if len(p) != 2 {
			continue
		}
		k, v := strings.TrimSpace(p[0]), strings.TrimSpace(p[1])
		if k == "physical id" {
			physical = v
		}
		if k == "core id" {
			core = v
		}
	}
	flush()
	if len(seen) > 0 {
		return len(seen)
	}
	return runtime.NumCPU()
}

func memoryBytes() uint64 {
	b, err := os.ReadFile("/proc/meminfo")
	if err != nil {
		return 0
	}
	for _, line := range strings.Split(string(b), "\n") {
		if strings.HasPrefix(line, "MemTotal:") {
			f := strings.Fields(line)
			if len(f) >= 2 {
				kb, _ := strconv.ParseUint(f[1], 10, 64)
				return kb * 1024
			}
		}
	}
	return 0
}

func filesystemBytes(path string) (uint64, uint64) {
	var st syscall.Statfs_t
	if syscall.Statfs(path, &st) != nil {
		return 0, 0
	}
	unit := uint64(st.Bsize)
	return st.Blocks * unit, st.Bavail * unit
}

func HumanBytes(v uint64) string {
	const gib = 1024 * 1024 * 1024
	if v >= gib {
		return fmt.Sprintf("%.1f GiB", float64(v)/float64(gib))
	}
	return fmt.Sprintf("%d bytes", v)
}
