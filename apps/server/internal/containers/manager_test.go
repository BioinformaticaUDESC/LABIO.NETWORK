package containers

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/BioinformaticaUDESC/labio-server/internal/tools"
)

func TestStatusForVerifiesCachedImage(t *testing.T) {
	d := t.TempDir()
	img := filepath.Join(d, "fastp.sif")
	if err := os.WriteFile(img, []byte("fake-sif-for-test"), 0o600); err != nil {
		t.Fatal(err)
	}
	hash, err := fileSHA256(img)
	if err != nil {
		t.Fatal(err)
	}
	fi, _ := os.Stat(img)
	recs := map[string]ImageRecord{"fastp": {ToolID: "fastp",
		Source:  "docker://example/fastp:1",
		Version: "1",
		Path:    img, SHA256: hash, SizeBytes: fi.Size()}}
	if err := saveRecords(d, recs); err != nil {
		t.Fatal(err)
	}
	tool := tools.Tool{ID: "fastp", Enabled: true, Container: tools.Container{Image: "docker://example/fastp:1", Version: "1"}}
	st := StatusFor(d, tool)
	if !st.Cached || !st.Verified {
		t.Fatalf("expected verified cache, got %+v", st)
	}
	if err := os.WriteFile(img, []byte("tampered"), 0o600); err != nil {
		t.Fatal(err)
	}
	st = StatusFor(d, tool)
	if st.Verified {
		t.Fatalf("tampered image must not verify: %+v", st)
	}
}

func TestUnpinnedToolCannotBeReady(t *testing.T) {
	st := StatusFor(t.TempDir(), tools.Tool{ID: "spades"})
	if st.Pinned || st.Verified {
		t.Fatalf("unexpected status: %+v", st)
	}
}
