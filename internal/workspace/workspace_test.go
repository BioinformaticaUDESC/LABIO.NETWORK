package workspace

import (
	"os"
	"path/filepath"
	"testing"
)

func TestValidID(t *testing.T) {
	good := []string{"local", "default", "ws_123", "project-01", "abc.def"}
	for _, s := range good {
		if !ValidID(s) {
			t.Fatalf("expected valid id %q", s)
		}
	}
	bad := []string{"", ".", "..", "../x", "/tmp/x", "a/b", "a b", "-bad", ".bad", "a..b"}
	for _, s := range bad {
		if ValidID(s) {
			t.Fatalf("expected invalid id %q", s)
		}
	}
}

func TestLinkArtifactUsesHardLink(t *testing.T) {
	srcDir := t.TempDir()
	dstDir := t.TempDir()
	if err := os.WriteFile(filepath.Join(srcDir, "x.fastq"), []byte("@r\nAC\n+\nII\n"), 0o640); err != nil {
		t.Fatal(err)
	}
	a, err := linkArtifact(srcDir, dstDir, "x.fastq", "input")
	if err != nil {
		t.Fatal(err)
	}
	if a.Name != "x.fastq" || a.SizeBytes == 0 || a.SHA256 == "" {
		t.Fatalf("bad artifact: %+v", a)
	}
	s1, _ := os.Stat(filepath.Join(srcDir, "x.fastq"))
	s2, _ := os.Stat(filepath.Join(dstDir, "x.fastq"))
	if !os.SameFile(s1, s2) {
		t.Fatal("expected hard link on same filesystem")
	}
}
