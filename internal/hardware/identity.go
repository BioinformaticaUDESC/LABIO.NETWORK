package hardware

import (
	"fmt"
	"strings"
)

// StableID identifies a physical GPU independently
// of its position in the inventory.
func (g GPU) StableID() string {
	uuid := strings.ToLower(strings.TrimSpace(g.UUID))

	if g.Vendor == "NVIDIA" &&
		strings.HasPrefix(uuid, "gpu-") &&
		len(uuid) > 4 {
		return "nvidia:" + uuid
	}

	pci := normalizePCI(g.PCIAddress)
	vendor := strings.ToLower(
		strings.TrimSpace(g.VendorID),
	)
	device := strings.ToLower(
		strings.TrimSpace(g.DeviceID),
	)

	if pci == "" || vendor == "" || device == "" {
		return ""
	}

	return fmt.Sprintf(
		"pci:%s:%s:%s",
		vendor,
		device,
		pci,
	)
}

// GPUByStableID resolves an authorized identity
// against the current hardware inventory.
func GPUByStableID(
	hw Info,
	id string,
) (GPU, int, bool) {

	if id == "" {
		return GPU{}, -1, false
	}

	found := -1

	for i, gpu := range hw.GPUs {
		if gpu.StableID() != id {
			continue
		}

		// Ambiguous identities must fail closed.
		if found >= 0 {
			return GPU{}, -1, false
		}

		found = i
	}

	if found < 0 {
		return GPU{}, -1, false
	}

	return hw.GPUs[found], found, true
}
