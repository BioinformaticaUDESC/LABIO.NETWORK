package adapters

import (
	"os"
	"path/filepath"
	"testing"
)

func TestContainerArguments(t *testing.T) {
	dir := t.TempDir()
	work := filepath.Join(dir, "work")
	image := filepath.Join(dir, "test.sif")

	if err := os.Mkdir(work, 0700); err != nil {
		t.Fatal(err)
	}

	if err := os.WriteFile(
		image, []byte("synthetic"), 0600,
	); err != nil {
		t.Fatal(err)
	}

	input := filepath.Join(work, "reads.fasta")

	if err := os.WriteFile(
		input, []byte(">seq\nACGT\n"), 0600,
	); err != nil {
		t.Fatal(err)
	}

	r := Request{
		Tool:      "seqkit",
		Operation: "stats",
		Input:     "reads.fasta",
		Threads:   2,
	}

	args, plan, err := ContainerArguments(r, image, work)

	if err != nil {
		t.Fatal(err)
	}

	if len(args) == 0 ||
		plan.StdoutFile != "statistics.tsv" {
		t.Fatal("invalid invocation")
	}

	output := filepath.Join(work, "statistics.tsv")

	if err := os.WriteFile(
		output, []byte("synthetic result"), 0600,
	); err != nil {
		t.Fatal(err)
	}

	if _, _, err := ContainerArguments(r, image, work); err == nil {
		t.Fatal("existing output accepted")
	}

	artifacts, err := ValidateResults(work, plan, 1024)

	if err != nil || len(artifacts) != 1 {
		t.Fatalf("result validation failed: %v", err)
	}

	if len(artifacts[0].SHA256) != 64 {
		t.Fatal("missing checksum")
	}

	if _, err := ValidateResults(work, plan, 1); err == nil {
		t.Fatal("oversized output accepted")
	}

	if err := os.Remove(output); err != nil {
		t.Fatal(err)
	}

	if _, err := ValidateResults(work, plan, 1024); err == nil {
		t.Fatal("missing output accepted")
	}

	if err := os.Symlink(input, output); err != nil {
		t.Fatal(err)
	}

	if _, err := ValidateResults(work, plan, 1024); err == nil {
		t.Fatal("symlink output accepted")
	}

	if err := os.Remove(output); err != nil {
		t.Fatal(err)
	}

	if err := os.Link(input, output); err != nil {
		t.Fatal(err)
	}

	if _, err := ValidateResults(work, plan, 1024); err == nil {
		t.Fatal("hardlink output accepted")
	}
}

func TestDuplicateArtifacts(t *testing.T) {
	dir := t.TempDir()

	if err := os.WriteFile(
		filepath.Join(dir, "result.txt"),
		[]byte("result"), 0600,
	); err != nil {
		t.Fatal(err)
	}

	plan := Plan{
		Outputs: []string{"result.txt", "result.txt"},
	}

	if _, err := ValidateResults(dir, plan, 1024); err == nil {
		t.Fatal("duplicate artifact accepted")
	}
}
