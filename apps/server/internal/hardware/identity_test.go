package hardware

import "testing"

func TestStableNVIDIAIdentity(t *testing.T) {
	g := GPU{
		Vendor:     "NVIDIA",
		UUID:       "GPU-TEST-123",
		PCIAddress: "0000:05:00.0",
	}

	expected := "nvidia:gpu-test-123"

	if g.StableID() != expected {
		t.Fatal(g.StableID())
	}

	g.PCIAddress = "0000:81:00.0"

	if g.StableID() != expected {
		t.Fatal("UUID identity changed")
	}
}

func TestStableAMDIdentity(t *testing.T) {
	g := GPU{
		Vendor:     "AMD",
		VendorID:   "0x1002",
		DeviceID:   "0x747e",
		PCIAddress: "0000:04:00.0",
	}

	expected := "pci:0x1002:0x747e:0000:04:00.0"

	if g.StableID() != expected {
		t.Fatal(g.StableID())
	}
}

func TestGPUIdentitySurvivesReordering(t *testing.T) {
	a := GPU{
		Vendor: "NVIDIA",
		UUID:   "GPU-A",
	}

	b := GPU{
		Vendor: "NVIDIA",
		UUID:   "GPU-B",
	}

	id := a.StableID()

	hw := Info{GPUs: []GPU{b, a}}

	g, index, ok := GPUByStableID(hw, id)

	if !ok || index != 1 || g.UUID != "GPU-A" {
		t.Fatal("incorrect GPU resolution")
	}
}

func TestMissingGPUFailsClosed(t *testing.T) {
	hw := Info{
		GPUs: []GPU{
			{Vendor: "NVIDIA", UUID: "GPU-A"},
		},
	}

	if _, _, ok := GPUByStableID(
		hw, "nvidia:gpu-b",
	); ok {
		t.Fatal("missing GPU was authorized")
	}
}

func TestDuplicateGPUIdentityFailsClosed(t *testing.T) {
	g := GPU{
		Vendor: "NVIDIA",
		UUID:   "GPU-A",
	}

	hw := Info{GPUs: []GPU{g, g}}

	if _, _, ok := GPUByStableID(
		hw, g.StableID(),
	); ok {
		t.Fatal("ambiguous GPU identity")
	}
}

func TestIncompleteIdentity(t *testing.T) {
	g := GPU{Vendor: "AMD"}

	if g.StableID() != "" {
		t.Fatal("incomplete GPU has stable identity")
	}
}
