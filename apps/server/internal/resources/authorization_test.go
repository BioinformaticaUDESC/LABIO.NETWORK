package resources

import (
	"testing"

	"github.com/BioinformaticaUDESC/labio-server/internal/hardware"
)

func authorizationHardware() hardware.Info {
	return hardware.Info{
		PhysicalCores:    44,
		LogicalCPUs:      88,
		MemoryBytes:      94 << 30,
		StorageFreeBytes: 100 << 30,
		GPUs: []hardware.GPU{
			{
				Vendor:      "NVIDIA",
				UUID:        "GPU-A",
				MemoryBytes: 16 << 30,
			},
			{
				Vendor:      "NVIDIA",
				UUID:        "GPU-B",
				MemoryBytes: 16 << 30,
			},
		},
	}
}

func authorizedPolicy() Policy {
	return Policy{
		Configured:        true,
		CPUCores:          4,
		CPUThreads:        8,
		MemoryBytes:       8 << 30,
		StorageBytes:      5 << 30,
		MaxConcurrentJobs: 2,
		GPUEnabled:        true,
		GPUIds:            []string{"nvidia:gpu-b"},
		VRAMLimitBytes:    8 << 30,
	}
}

func TestPersistentAuthorization(t *testing.T) {
	hw := authorizationHardware()
	p := authorizedPolicy()

	if err := Validate(p, hw); err != nil {
		t.Fatal(err)
	}

	hw.GPUs[0], hw.GPUs[1] =
		hw.GPUs[1], hw.GPUs[0]

	if err := Validate(p, hw); err != nil {
		t.Fatal("reordering invalidated policy", err)
	}
}

func TestLegacyIndexesRejected(t *testing.T) {
	p := authorizedPolicy()
	p.GPUIds = nil
	p.GPUIndexes = []int{1}

	if Validate(p, authorizationHardware()) == nil {
		t.Fatal("legacy authorization accepted")
	}
}

func TestMissingGPURejected(t *testing.T) {
	p := authorizedPolicy()
	hw := authorizationHardware()

	hw.GPUs = hw.GPUs[:1]

	if Validate(p, hw) == nil {
		t.Fatal("missing GPU accepted")
	}
}

func TestDuplicateAuthorizationRejected(t *testing.T) {
	p := authorizedPolicy()

	p.GPUIds = []string{
		"nvidia:gpu-b",
		"nvidia:gpu-b",
	}

	if Validate(p, authorizationHardware()) == nil {
		t.Fatal("duplicate GPU accepted")
	}
}

func TestUnknownVRAMRejected(t *testing.T) {
	p := authorizedPolicy()
	hw := authorizationHardware()

	hw.GPUs[1].MemoryBytes = 0

	if Validate(p, hw) == nil {
		t.Fatal("unknown GPU capacity accepted")
	}
}

func TestDisabledGPUAllocationRejected(t *testing.T) {
	p := authorizedPolicy()
	p.GPUEnabled = false

	if Validate(p, authorizationHardware()) == nil {
		t.Fatal("disabled GPU allocation accepted")
	}
}

func TestUnknownStorageRejected(t *testing.T) {
	p := authorizedPolicy()
	hw := authorizationHardware()

	hw.StorageFreeBytes = 0

	if Validate(p, hw) == nil {
		t.Fatal("unknown storage capacity accepted")
	}
}

func TestExplicitGPUSelection(t *testing.T) {
	hw := authorizationHardware()

	ids, err := AuthorizeGPUIndexes(
		hw, []int{1},
	)

	if err != nil {
		t.Fatal(err)
	}

	if len(ids) != 1 ||
		ids[0] != "nvidia:gpu-b" {
		t.Fatal("incorrect GPU selected")
	}
}

func TestInvalidGPUSelections(t *testing.T) {
	hw := authorizationHardware()

	for _, indexes := range [][]int{
		nil,
		{-1},
		{2},
		{1, 1},
	} {
		if _, err := AuthorizeGPUIndexes(
			hw, indexes,
		); err == nil {
			t.Fatalf(
				"invalid selection accepted: %v",
				indexes,
			)
		}
	}
}
