package hardware

import (
	"bufio"
	"bytes"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"syscall"
)

type GPU struct {
	Vendor      string `json:"vendor"`
	Model       string `json:"model"`
	MemoryBytes uint64 `json:"memory_bytes,omitempty"`
}

type Info struct {
	OS                string `json:"os"`
	Architecture      string `json:"architecture"`
	Kernel            string `json:"kernel"`
	Hostname          string `json:"hostname"`
	CPUModel          string `json:"cpu_model"`
	PhysicalCores     int    `json:"physical_cores"`
	LogicalCPUs       int    `json:"logical_cpus"`
	MemoryBytes       uint64 `json:"memory_bytes"`
	StorageTotalBytes uint64 `json:"storage_total_bytes"`
	StorageFreeBytes  uint64 `json:"storage_free_bytes"`
	GPUs              []GPU  `json:"gpus"`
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
		StorageTotalBytes: total, StorageFreeBytes: free, GPUs: gpus(),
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

func gpus() []GPU {
	var out []GPU
	if p, err := exec.LookPath("nvidia-smi"); err == nil {
		cmd := exec.Command(p, "--query-gpu=name,memory.total", "--format=csv,noheader,nounits")
		if b, err := cmd.Output(); err == nil {
			for _, line := range bytes.Split(b, []byte{'\n'}) {
				v := strings.TrimSpace(string(line))
				if v == "" {
					continue
				}
				parts := strings.Split(v, ",")
				g := GPU{Vendor: "NVIDIA", Model: strings.TrimSpace(parts[0])}
				if len(parts) > 1 {
					mib, _ := strconv.ParseUint(strings.TrimSpace(parts[1]), 10, 64)
					g.MemoryBytes = mib * 1024 * 1024
				}
				out = append(out, g)
			}
		}
	}
	nvidiaCount := len(out)
	if p, err := exec.LookPath("lspci"); err == nil {
		if b, err := exec.Command(p).Output(); err == nil {
			for _, line := range strings.Split(string(b), "\n") {
				lower := strings.ToLower(line)
				if !strings.Contains(lower, "vga compatible controller") && !strings.Contains(lower, "3d controller") {
					continue
				}
				vendor := "GPU"
				switch {
				case strings.Contains(lower, "amd") || strings.Contains(lower, "advanced micro devices") || strings.Contains(lower, "ati"):
					vendor = "AMD"
				case strings.Contains(lower, "nvidia"):
					if nvidiaCount > 0 {
						continue
					}
					vendor = "NVIDIA"
				case strings.Contains(lower, "intel"):
					vendor = "Intel"
				}
				parts := strings.SplitN(line, ": ", 2)
				model := strings.TrimSpace(line)
				if len(parts) == 2 {
					model = strings.TrimSpace(parts[1])
				}
				out = append(out, GPU{Vendor: vendor, Model: model})
			}
		}
	}
	amdVRAM := amdVRAMBytes()
	ai := 0
	for i := range out {
		if out[i].Vendor == "AMD" && ai < len(amdVRAM) {
			out[i].MemoryBytes = amdVRAM[ai]
			ai++
		}
	}
	return out
}

func amdVRAMBytes() []uint64 {
	paths, _ := filepath.Glob("/sys/class/drm/card*/device/mem_info_vram_total")
	var out []uint64
	for _, p := range paths {
		b, err := os.ReadFile(p)
		if err != nil {
			continue
		}
		v, err := strconv.ParseUint(strings.TrimSpace(string(b)), 10, 64)
		if err == nil && v > 0 {
			out = append(out, v)
		}
	}
	return out
}

func HumanBytes(v uint64) string {
	const gib = 1024 * 1024 * 1024
	if v >= gib {
		return fmt.Sprintf("%.1f GiB", float64(v)/float64(gib))
	}
	return fmt.Sprintf("%d bytes", v)
}
