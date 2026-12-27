// Package admission checks a trusted scheduler request against local consent.
// It is a preflight only: it neither authenticates transport nor starts work.
package admission

import (
	"fmt"
	"github.com/BioinformaticaUDESC/labio-server/internal/hardware"
	"github.com/BioinformaticaUDESC/labio-server/internal/resources"
	"github.com/BioinformaticaUDESC/labio-server/internal/sharing"
	"time"
)

type Request struct {
	Tool, ResourceClass       string
	Revision                  uint64
	Threads                   int
	MemoryBytes, StorageBytes uint64
	ActiveJobs                int
	LeaseExpires              time.Time
}

// CheckCPU requires trusted membership, current lease and both resource policies.
// ActiveJobs must be measured locally under the admission lock by the caller.
func CheckCPU(r Request, principal sharing.Principal, consent sharing.Policy, owner resources.Policy, central *resources.Policy, hw hardware.Info, now time.Time) error {
	if err := consent.Authorize(principal, r.Revision, now); err != nil {
		return err
	}
	if r.Tool != "fastp" || r.ResourceClass != "CPU_SERVER" || !now.Before(r.LeaseExpires) || r.LeaseExpires.Sub(now) > 180*time.Second {
		return fmt.Errorf("unsupported or expired pilot lease")
	}
	if r.Threads < 1 || r.Threads > 2 || r.MemoryBytes == 0 || r.MemoryBytes > 1<<30 || r.StorageBytes == 0 || r.ActiveJobs < 0 {
		return fmt.Errorf("invalid pilot resource request")
	}
	p, err := resources.EffectivePolicy(owner, central, hw)
	if err != nil {
		return err
	}
	if !p.Configured || r.Threads > p.CPUThreads || r.MemoryBytes > p.MemoryBytes || r.StorageBytes > p.StorageBytes || r.ActiveJobs >= p.MaxConcurrentJobs || r.ActiveJobs != 0 {
		return fmt.Errorf("local resource authorization denied")
	}
	return nil
}
