package hardware

import (
	"os"
	"path/filepath"
	"strings"
)

type Accelerator struct {
	Type            string   `json:"type"`
	Vendor          string   `json:"vendor"`
	Model           string   `json:"model"`
	PCIAddress      string   `json:"pci_address"`
	VendorID        string   `json:"vendor_id"`
	DeviceID        string   `json:"device_id"`
	Driver          string   `json:"driver,omitempty"`
	DeviceNodes     []string `json:"device_nodes,omitempty"`
	RuntimeVerified bool     `json:"runtime_verified"`
}

func acceleratorType(driver string) string {
	switch strings.ToLower(driver) {
	case "intel_vpu", "ivpu", "amdxdna":
		return "NPU"
	case "habanalabs", "qaic":
		return "AI_ACCELERATOR"
	default:
		return "UNKNOWN_ACCELERATOR"
	}
}

func acceleratorVendor(id string) string {
	switch strings.ToLower(id) {
	case "0x8086":
		return "Intel"
	case "0x1022", "0x1002":
		return "AMD"
	case "0x1ac1":
		return "Google"
	case "0x17cb":
		return "Qualcomm"
	case "0x1da3":
		return "Habana Labs"
	default:
		return "Unknown"
	}
}

func scanAccelerators(
	pciRoot string,
	accelRoot string,
	models map[string]string,
) []Accelerator {

	result := make([]Accelerator, 0)
	nodes := make(map[string][]string)

	devices, _ := os.ReadDir(accelRoot)

	for _, entry := range devices {
		if !strings.HasPrefix(entry.Name(), "accel") {
			continue
		}

		target, err := filepath.EvalSymlinks(
			filepath.Join(
				accelRoot,
				entry.Name(),
				"device",
			),
		)

		if err != nil {
			continue
		}

		pci := normalizePCI(filepath.Base(target))

		if pci == "" {
			continue
		}

		nodes[pci] = append(
			nodes[pci],
			"/dev/accel/"+entry.Name(),
		)
	}

	entries, err := os.ReadDir(pciRoot)

	if err != nil {
		return result
	}

	for _, entry := range entries {
		path := filepath.Join(pciRoot, entry.Name())

		pci := normalizePCI(entry.Name())

		if pci == "" {
			continue
		}

		class := readAttribute(
			filepath.Join(path, "class"),
		)

		// GPUs possuem inventario independente.
		if strings.HasPrefix(class, "0x03") {
			continue
		}

		driver := ""

		if target, err := filepath.EvalSymlinks(
			filepath.Join(path, "driver"),
		); err == nil {
			driver = filepath.Base(target)
		}

		kind := acceleratorType(driver)

		candidate := strings.HasPrefix(class, "0x12") ||
			len(nodes[pci]) > 0 ||
			kind != "UNKNOWN_ACCELERATOR"

		if !candidate {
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
			model = acceleratorVendor(vendor) +
				" " + device
		}

		result = append(result, Accelerator{
			Type:        kind,
			Vendor:      acceleratorVendor(vendor),
			Model:       model,
			PCIAddress:  pci,
			VendorID:    vendor,
			DeviceID:    device,
			Driver:      driver,
			DeviceNodes: nodes[pci],

			// Deteccao nao comprova capacidade
			// de executar workloads.
			RuntimeVerified: false,
		})
	}

	return result
}

func accelerators() []Accelerator {
	models := pciModels(
		gpuCommand("lspci", "-Dnn"),
	)

	return scanAccelerators(
		"/sys/bus/pci/devices",
		"/sys/class/accel",
		models,
	)
}
