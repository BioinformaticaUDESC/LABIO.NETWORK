package hardware

import (
	"os"
	"path/filepath"
	"testing"
)

func TestNormalizePCI(t *testing.T) {
	cases := map[string]string{
		"00000000:05:00.0": "0000:05:00.0",
		"0000:81:00.0":     "0000:81:00.0",
		"0000:AB:00.0":     "0000:ab:00.0",
		"invalid":          "",
	}

	for input, expected := range cases {
		if actual := normalizePCI(input); actual != expected {
			t.Fatalf("%q: got %q, want %q",
				input, actual, expected)
		}
	}
}

func TestVendorClassification(t *testing.T) {
	if vendorName("0x10de") != "NVIDIA" {
		t.Fatal("NVIDIA classified incorrectly")
	}

	if vendorName("0x1002") != "AMD" {
		t.Fatal("AMD classified incorrectly")
	}
}

func TestNVIDIAAndPCIDeduplication(t *testing.T) {
	raw := `0, GPU-test-0, 00000000:05:00.0, Tesla V100, 16384
1, GPU-test-1, 00000000:81:00.0, Tesla V100, 16384
0, GPU-test-0, 00000000:05:00.0, Tesla V100, 16384`

	nvidia := parseNVIDIA(raw)

	pci := []GPU{
		{
			Vendor:      "AMD",
			PCIAddress:  "0000:04:00.0",
			MemoryBytes: 17163091968,
		},
		{
			Vendor:     "NVIDIA",
			PCIAddress: "0000:05:00.0",
			Driver:     "nvidia",
		},
		{
			Vendor:     "NVIDIA",
			PCIAddress: "0000:81:00.0",
			Driver:     "nvidia",
		},
	}

	result := mergeGPUs(nvidia, pci)

	if len(result) != 3 {
		t.Fatalf("expected 3 GPUs, got %d", len(result))
	}

	for i := 0; i < 2; i++ {
		if result[i].Vendor != "NVIDIA" ||
			result[i].MemoryBytes != 16<<30 ||
			result[i].CUDAIndex == nil ||
			*result[i].CUDAIndex != i ||
			result[i].Driver != "nvidia" {
			t.Fatalf("incorrect NVIDIA GPU: %+v", result[i])
		}
	}

	if result[2].Vendor != "AMD" ||
		result[2].MemoryBytes != 17163091968 {
		t.Fatal("incorrect AMD inventory")
	}
}

func TestPCIScanExcludesAcceleratorAndAudio(t *testing.T) {
	root := t.TempDir()

	fixtures := []struct {
		address, class, vendor string
	}{
		{"0000:04:00.0", "0x030000", "0x1002"},
		{"0000:04:00.1", "0x040300", "0x1002"},
		{"0000:05:00.0", "0x030200", "0x10de"},
		{"0000:06:00.0", "0x120000", "0x8086"},
	}

	for _, fixture := range fixtures {
		path := filepath.Join(root, fixture.address)

		if err := os.Mkdir(path, 0700); err != nil {
			t.Fatal(err)
		}

		for name, value := range map[string]string{
			"class":  fixture.class,
			"vendor": fixture.vendor,
			"device": "0x1234",
		} {
			if err := os.WriteFile(
				filepath.Join(path, name),
				[]byte(value), 0600,
			); err != nil {
				t.Fatal(err)
			}
		}
	}

	result := scanPCIGPUs(root, nil)

	if len(result) != 2 {
		t.Fatalf("expected 2 GPUs, got %d", len(result))
	}
}

func TestNVIDIAUnavailableMemory(t *testing.T) {
	result := parseNVIDIA(
		"0, GPU-test, 00000000:05:00.0, Tesla V100, [N/A]",
	)

	if len(result) != 1 || result[0].MemoryBytes != 0 {
		t.Fatal("unknown VRAM must remain unknown")
	}
}
