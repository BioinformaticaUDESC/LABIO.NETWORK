package hardware

import (
	"context"
	"encoding/csv"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

var pciPattern = regexp.MustCompile(
	`^([0-9a-fA-F]{4,8}):([0-9a-fA-F]{2}):([0-9a-fA-F]{2})\.([0-7])$`,
)

func normalizePCI(value string) string {
	m := pciPattern.FindStringSubmatch(
		strings.TrimSpace(value),
	)

	if m == nil {
		return ""
	}

	domain, err := strconv.ParseUint(m[1], 16, 32)
	if err != nil {
		return ""
	}

	return strings.ToLower(fmt.Sprintf(
		"%04x:%s:%s.%s",
		domain, m[2], m[3], m[4],
	))
}

func vendorName(id string) string {
	switch strings.ToLower(id) {
	case "0x10de":
		return "NVIDIA"
	case "0x1002":
		return "AMD"
	case "0x8086":
		return "Intel"
	default:
		return "Unknown"
	}
}

func readAttribute(path string) string {
	b, err := os.ReadFile(path)
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(b))
}

func readUintAttribute(path string) uint64 {
	n, _ := strconv.ParseUint(
		readAttribute(path), 10, 64,
	)
	return n
}

func gpuCommand(name string, args ...string) string {
	ctx, cancel := context.WithTimeout(
		context.Background(),
		5*time.Second,
	)
	defer cancel()

	b, err := exec.CommandContext(
		ctx, name, args...,
	).Output()

	if err != nil {
		return ""
	}

	return string(b)
}

func parseNVIDIA(raw string) []GPU {
	reader := csv.NewReader(strings.NewReader(raw))
	reader.TrimLeadingSpace = true
	reader.FieldsPerRecord = -1

	result := make([]GPU, 0)
	seen := make(map[string]bool)

	for {
		row, err := reader.Read()

		if err == io.EOF {
			break
		}

		if err != nil || len(row) != 5 {
			continue
		}

		index, err := strconv.Atoi(
			strings.TrimSpace(row[0]),
		)

		if err != nil || index < 0 {
			continue
		}

		pci := normalizePCI(row[2])

		if pci == "" || seen[pci] {
			continue
		}

		seen[pci] = true

		memory, _ := strconv.ParseUint(
			strings.TrimSpace(row[4]),
			10, 64,
		)

		idx := index

		result = append(result, GPU{
			Vendor:      "NVIDIA",
			VendorID:    "0x10de",
			Model:       strings.TrimSpace(row[3]),
			PCIAddress:  pci,
			UUID:        strings.TrimSpace(row[1]),
			MemoryBytes: memory * 1024 * 1024,
			CUDAIndex:   &idx,
		})
	}

	sort.Slice(result, func(i, j int) bool {
		return *result[i].CUDAIndex <
			*result[j].CUDAIndex
	})

	return result
}

func pciModels(raw string) map[string]string {
	result := make(map[string]string)

	for _, line := range strings.Split(raw, "\n") {
		fields := strings.Fields(line)

		if len(fields) < 2 {
			continue
		}

		pci := normalizePCI(fields[0])

		if pci == "" {
			continue
		}

		parts := strings.SplitN(line, ": ", 2)

		if len(parts) == 2 {
			result[pci] = strings.TrimSpace(parts[1])
		}
	}

	return result
}

func scanPCIGPUs(
	root string,
	models map[string]string,
) []GPU {
	entries, err := os.ReadDir(root)

	if err != nil {
		return nil
	}

	result := make([]GPU, 0)

	for _, entry := range entries {
		path := filepath.Join(root, entry.Name())

		class := readAttribute(
			filepath.Join(path, "class"),
		)

		// Somente controladores de video.
		// NPUs serao inventariadas separadamente.
		if !strings.HasPrefix(class, "0x03") {
			continue
		}

		pci := normalizePCI(entry.Name())

		if pci == "" {
			continue
		}

		vendor := readAttribute(
			filepath.Join(path, "vendor"),
		)

		device := readAttribute(
			filepath.Join(path, "device"),
		)

		model := models[pci]

		if model == "" {
			model = vendorName(vendor) + " " + device
		}

		driver := ""

		if target, err := filepath.EvalSymlinks(
			filepath.Join(path, "driver"),
		); err == nil {
			driver = filepath.Base(target)
		}

		result = append(result, GPU{
			Vendor:     vendorName(vendor),
			VendorID:   vendor,
			DeviceID:   device,
			PCIAddress: pci,
			Model:      model,
			Driver:     driver,
			MemoryBytes: readUintAttribute(
				filepath.Join(
					path,
					"mem_info_vram_total",
				),
			),
		})
	}

	return result
}

func mergeGPUs(nvidia, pci []GPU) []GPU {
	result := make([]GPU, 0)
	seen := make(map[string]int)

	// Preserva a ordem CUDA antes dos demais
	// dispositivos, sem confundir os dois indices.
	for _, group := range [][]GPU{nvidia, pci} {
		for _, gpu := range group {
			if gpu.PCIAddress == "" {
				continue
			}

			if idx, ok := seen[gpu.PCIAddress]; ok {
				current := &result[idx]

				if current.Driver == "" {
					current.Driver = gpu.Driver
				}

				if current.DeviceID == "" {
					current.DeviceID = gpu.DeviceID
				}

				if current.MemoryBytes == 0 {
					current.MemoryBytes = gpu.MemoryBytes
				}

				continue
			}

			seen[gpu.PCIAddress] = len(result)
			result = append(result, gpu)
		}
	}

	return result
}

func gpus() []GPU {
	nvidia := parseNVIDIA(gpuCommand(
		"nvidia-smi",
		"--query-gpu=index,uuid,pci.bus_id,name,memory.total",
		"--format=csv,noheader,nounits",
	))

	models := pciModels(gpuCommand("lspci", "-Dnn"))

	pci := scanPCIGPUs(
		"/sys/bus/pci/devices",
		models,
	)

	return mergeGPUs(nvidia, pci)
}
