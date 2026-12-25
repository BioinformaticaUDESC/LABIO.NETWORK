package jobengine

import (
	"testing"

	"github.com/BioinformaticaUDESC/labio-server/internal/resources"
)

func TestValidateRequest(t *testing.T) {
	p := resources.Policy{Configured: true, CPUThreads: 8, MemoryBytes: 16 << 30, StorageBytes: 100 << 30, MaxConcurrentJobs: 2}
	if err := validateRequest(Resources{Threads: 4, MemoryBytes: 2 << 30, StorageBytes: 4 << 30}, p); err != nil {
		t.Fatal(err)
	}
	if err := validateRequest(Resources{Threads: 9, MemoryBytes: 2 << 30, StorageBytes: 4 << 30}, p); err == nil {
		t.Fatal("expected threads rejection")
	}
	if err := validateRequest(Resources{Threads: 2, MemoryBytes: 20 << 30, StorageBytes: 4 << 30}, p); err == nil {
		t.Fatal("expected memory rejection")
	}
	if err := validateRequest(Resources{Threads: 2, MemoryBytes: 2 << 30, StorageBytes: 101 << 30}, p); err == nil {
		t.Fatal("expected storage rejection")
	}
}

func TestCanRunAggregateLimits(t *testing.T) {
	p := resources.Policy{Configured: true, CPUThreads: 64, MemoryBytes: 64 << 30, StorageBytes: 500 << 30, MaxConcurrentJobs: 3}
	used := Resources{Threads: 32, MemoryBytes: 24 << 30, StorageBytes: 100 << 30}
	if !canRun(p, 1, used, Resources{Threads: 16, MemoryBytes: 8 << 30, StorageBytes: 20 << 30}) {
		t.Fatal("expected job to fit")
	}
	if canRun(p, 2, Resources{Threads: 56, MemoryBytes: 24 << 30, StorageBytes: 100 << 30}, Resources{Threads: 16, MemoryBytes: 8 << 30, StorageBytes: 20 << 30}) {
		t.Fatal("expected CPU aggregate rejection")
	}
	if canRun(p, 3, Resources{}, Resources{Threads: 1, MemoryBytes: 1, StorageBytes: 1}) {
		t.Fatal("expected max concurrent jobs rejection")
	}
}
