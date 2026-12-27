package resources

import (
	"testing"

	"github.com/BioinformaticaUDESC/labio-server/internal/hardware"
)

func TestValidateRespectsLimits(t *testing.T) {
	hw := hardware.Info{PhysicalCores: 8, LogicalCPUs: 16, MemoryBytes: 32 << 30, StorageFreeBytes: 100 << 30, GPUs: []hardware.GPU{{Vendor: "AMD",
		VendorID:    "0x1002",
		DeviceID:    "0x747e",
		PCIAddress:  "0000:04:00.0",
		MemoryBytes: 16 << 30}}}
	good := Policy{Configured: true, CPUCores: 4, CPUThreads: 8, MemoryBytes: 8 << 30, StorageBytes: 10 << 30, MaxConcurrentJobs: 2, GPUEnabled: true, GPUIds: []string{hw.GPUs[0].StableID()}, VRAMLimitBytes: 8 << 30}
	if err := Validate(good, hw); err != nil {
		t.Fatalf("valid policy rejected: %v", err)
	}
	bad := good
	bad.CPUThreads = 17
	if err := Validate(bad, hw); err == nil {
		t.Fatal("expected excessive CPU thread policy to fail")
	}
	bad = good
	bad.StorageBytes = 101 << 30
	if err := Validate(bad, hw); err == nil {
		t.Fatal("expected excessive storage policy to fail")
	}
	bad = good
	bad.CPUCores = 8
	bad.CPUThreads = 4
	if err := Validate(bad, hw); err == nil {
		t.Fatal("expected cpu_threads lower than cpu_cores to fail")
	}
	bad = good
	bad.VRAMLimitBytes = 17 << 30
	if err := Validate(bad, hw); err == nil {
		t.Fatal("expected excessive VRAM policy to fail")
	}
}
