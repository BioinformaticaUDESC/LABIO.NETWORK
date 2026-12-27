package containers

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/BioinformaticaUDESC/labio-server/internal/tools"
)

func TestV060ManifestBinding(t *testing.T) {
	d := t.TempDir()
	img := filepath.Join(d, "fastp.sif")
	payload := []byte("synthetic-container")

	if err := os.WriteFile(img, payload, 0600); err != nil {
		t.Fatal(err)
	}

	hash, err := fileSHA256(img)
	if err != nil {
		t.Fatal(err)
	}

	record := ImageRecord{
		ToolID:    "fastp",
		Source:    "docker://example/fastp:1",
		Version:   "1",
		Path:      img,
		SHA256:    hash,
		SizeBytes: int64(len(payload)),
	}

	if err := saveRecords(
		d, map[string]ImageRecord{"fastp": record},
	); err != nil {
		t.Fatal(err)
	}

	valid := tools.Tool{
		ID:      "fastp",
		Enabled: true,
		Container: tools.Container{
			Image:   record.Source,
			Version: record.Version,
		},
	}

	if !StatusFor(d, valid).Verified {
		t.Fatal("valid image rejected")
	}

	t.Run("source mismatch", func(t *testing.T) {
		changed := valid
		changed.Container.Image = "docker://example/other:1"
		if StatusFor(d, changed).Verified {
			t.Fatal("wrong source accepted")
		}
	})

	t.Run("version mismatch", func(t *testing.T) {
		changed := valid
		changed.Container.Version = "2"
		if StatusFor(d, changed).Verified {
			t.Fatal("wrong version accepted")
		}
	})

	t.Run("disabled tool", func(t *testing.T) {
		changed := valid
		changed.Enabled = false
		if StatusFor(d, changed).Verified {
			t.Fatal("disabled tool accepted")
		}
	})

	t.Run("checksum mismatch", func(t *testing.T) {
		changed := record
		changed.SHA256 = "invalid"

		if err := saveRecords(
			d, map[string]ImageRecord{"fastp": changed},
		); err != nil {
			t.Fatal(err)
		}

		if StatusFor(d, valid).Verified {
			t.Fatal("wrong checksum accepted")
		}
	})
}
