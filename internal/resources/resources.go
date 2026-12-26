package resources

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"

	"github.com/BioinformaticaUDESC/labio-server/internal/hardware"
	"github.com/BioinformaticaUDESC/labio-server/internal/state"
)

type Policy struct {
	Configured        bool   `json:"configured"`
	CPUCores          int    `json:"cpu_cores,omitempty"`
	CPUThreads        int    `json:"cpu_threads"`
	MemoryBytes       uint64 `json:"memory_bytes"`
	StorageBytes      uint64 `json:"storage_bytes"`
	MaxConcurrentJobs int    `json:"max_concurrent_jobs"`
	GPUEnabled        bool   `json:"gpu_enabled"`
	GPUIndexes        []int  `json:"gpu_indexes,omitempty"`
	VRAMLimitBytes    uint64 `json:"vram_limit_bytes,omitempty"`
}

func Path(dataDir string) string { return filepath.Join(dataDir, "resources.json") }

func Load(dataDir string) (Policy, error) {
	b, err := os.ReadFile(Path(dataDir))
	if errors.Is(err, os.ErrNotExist) {
		return Policy{}, nil
	}
	if err != nil {
		return Policy{}, err
	}
	var p Policy
	if err := json.Unmarshal(b, &p); err != nil {
		return Policy{}, err
	}
	return p, nil
}

func Save(dataDir string, p Policy) error {
	if err := os.MkdirAll(dataDir, 0o750); err != nil {
		return err
	}
	b, err := json.MarshalIndent(p, "", "  ")
	if err != nil {
		return err
	}
	b = append(b, '\n')
	return state.AtomicWrite(Path(dataDir), b, 0o640)
}

func Validate(p Policy, hw hardware.Info) error {
	if p.CPUCores < 0 || p.CPUCores > hw.PhysicalCores {
		return fmt.Errorf("cpu_cores must be between 0 and %d", hw.PhysicalCores)
	}
	if p.CPUThreads < 0 || p.CPUThreads > hw.LogicalCPUs {
		return fmt.Errorf("cpu_threads must be between 0 and %d", hw.LogicalCPUs)
	}
	if p.CPUCores > 0 && p.CPUThreads > 0 && p.CPUThreads < p.CPUCores {
		return errors.New("cpu_threads cannot be lower than cpu_cores")
	}
	if p.MemoryBytes > hw.MemoryBytes {
		return fmt.Errorf("memory_bytes exceeds detected RAM")
	}
	if p.StorageBytes > hw.StorageFreeBytes && hw.StorageFreeBytes > 0 {
		return fmt.Errorf("storage_bytes exceeds currently available storage")
	}
	if p.MaxConcurrentJobs < 0 {
		return errors.New("max_concurrent_jobs cannot be negative")
	}
	if p.GPUEnabled && len(hw.GPUs) == 0 {
		return errors.New("GPU sharing requested but no GPU was detected")
	}
	if p.GPUEnabled && len(p.GPUIndexes) == 0 {
		return errors.New("GPU sharing requires at least one gpu index")
	}
	for _, idx := range p.GPUIndexes {
		if idx < 0 || idx >= len(hw.GPUs) {
			return fmt.Errorf("gpu index %d is invalid", idx)
		}
		if p.VRAMLimitBytes > 0 && hw.GPUs[idx].MemoryBytes > 0 && p.VRAMLimitBytes > hw.GPUs[idx].MemoryBytes {
			return fmt.Errorf("vram_limit_bytes exceeds detected VRAM for gpu index %d", idx)
		}
	}
	if p.Configured && (p.CPUThreads == 0 || p.MemoryBytes == 0 || p.MaxConcurrentJobs == 0) {
		return errors.New("configured policy requires cpu_threads, memory_bytes and max_concurrent_jobs greater than zero")
	}
	return nil
}
