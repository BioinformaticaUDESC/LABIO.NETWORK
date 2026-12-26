package hardware

import (
	"os"
	"path/filepath"
	"testing"
)

func TestAcceleratorClassification(t *testing.T) {
	cases := map[string]string{
		"intel_vpu":  "NPU",
		"ivpu":       "NPU",
		"amdxdna":    "NPU",
		"habanalabs": "AI_ACCELERATOR",
		"qaic":       "AI_ACCELERATOR",
		"qat":        "UNKNOWN_ACCELERATOR",
		"nvidia":     "UNKNOWN_ACCELERATOR",
		"":           "UNKNOWN_ACCELERATOR",
	}

	for driver, expected := range cases {
		if actual := acceleratorType(driver); actual != expected {
			t.Fatalf(
				"%s: got %s, want %s",
				driver, actual, expected,
			)
		}
	}
}

func TestAcceleratorInventory(t *testing.T) {
	root := t.TempDir()
	pciRoot := filepath.Join(root, "pci")
	accelRoot := filepath.Join(root, "accel")

	for _, p := range []string{pciRoot, accelRoot} {
		if err := os.MkdirAll(p, 0700); err != nil {
			t.Fatal(err)
		}
	}

	fixtures := []struct {
		address string
		class   string
		vendor  string
		driver  string
	}{
		{"0000:01:00.0", "0x120000", "0x8086", "intel_vpu"},
		{"0000:02:00.0", "0x120000", "0x1022", "amdxdna"},
		{"0000:03:00.0", "0x030200", "0x10de", "nvidia"},
		{"0000:04:00.0", "0x120000", "0x8086", "unknown"},
		{"0000:05:00.0", "0x040300", "0x1002", "snd_hda_intel"},
	}

	for _, f := range fixtures {
		p := filepath.Join(pciRoot, f.address)

		if err := os.MkdirAll(p, 0700); err != nil {
			t.Fatal(err)
		}

		for name, value := range map[string]string{
			"class":  f.class,
			"vendor": f.vendor,
			"device": "0x1234",
		} {
			if err := os.WriteFile(
				filepath.Join(p, name),
				[]byte(value),
				0600,
			); err != nil {
				t.Fatal(err)
			}
		}

		driver := filepath.Join(
			root, "drivers", f.driver,
		)

		if err := os.MkdirAll(driver, 0700); err != nil {
			t.Fatal(err)
		}

		if err := os.Symlink(
			driver,
			filepath.Join(p, "driver"),
		); err != nil {
			t.Fatal(err)
		}
	}

	result := scanAccelerators(
		pciRoot,
		accelRoot,
		nil,
	)

	if len(result) != 3 {
		t.Fatalf(
			"expected 3 accelerators, got %d",
			len(result),
		)
	}

	npus := 0
	unknown := 0

	for _, device := range result {
		switch device.Type {
		case "NPU":
			npus++
		case "UNKNOWN_ACCELERATOR":
			unknown++
		}

		if device.RuntimeVerified {
			t.Fatal("detection cannot verify runtime")
		}
	}

	if npus != 2 || unknown != 1 {
		t.Fatalf(
			"incorrect classification: %+v",
			result,
		)
	}
}

func TestEmptyAcceleratorInventory(t *testing.T) {
	result := scanAccelerators(
		t.TempDir(),
		t.TempDir(),
		nil,
	)

	if result == nil || len(result) != 0 {
		t.Fatal("expected empty accelerator inventory")
	}
}
