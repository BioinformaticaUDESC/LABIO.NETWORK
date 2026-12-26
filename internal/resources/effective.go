package resources

import (
	"fmt"

	"github.com/BioinformaticaUDESC/labio-server/internal/hardware"
)

// EffectivePolicy computes the intersection of the
// owner authorization and the central restrictions.
//
// A missing or invalid authorization fails closed.
// This function never persists or expands owner policy.
func EffectivePolicy(
	owner Policy,
	central *Policy,
	hw hardware.Info,
) (Policy, error) {

	if !owner.Configured {
		return Policy{}, nil
	}

	if err := Validate(owner, hw); err != nil {
		return Policy{}, fmt.Errorf(
			"invalid owner authorization: %w", err,
		)
	}

	if central == nil || !central.Configured {
		return Policy{}, nil
	}

	c := *central

	if c.CPUCores < 0 ||
		c.CPUThreads < 0 ||
		c.MaxConcurrentJobs < 0 {
		return Policy{}, fmt.Errorf(
			"negative central resource limit",
		)
	}

	if len(c.GPUIndexes) > 0 {
		return Policy{}, fmt.Errorf(
			"central policy contains legacy GPU indexes",
		)
	}

	if c.CPUCores > 0 &&
		c.CPUThreads < c.CPUCores {
		return Policy{}, fmt.Errorf(
			"inconsistent central CPU limits",
		)
	}

	if !c.GPUEnabled &&
		(len(c.GPUIds) > 0 ||
			c.VRAMLimitBytes > 0) {
		return Policy{}, fmt.Errorf(
			"inconsistent central GPU policy",
		)
	}

	allowed := make(map[string]bool)

	for _, id := range c.GPUIds {
		if id == "" || allowed[id] {
			return Policy{}, fmt.Errorf(
				"invalid central GPU identity",
			)
		}

		allowed[id] = true
	}

	if c.GPUEnabled && len(allowed) == 0 {
		return Policy{}, fmt.Errorf(
			"central GPU policy has no identities",
		)
	}

	p := Policy{
		Configured: true,

		CPUCores: minInt(
			owner.CPUCores,
			c.CPUCores,
		),

		CPUThreads: minInt(
			owner.CPUThreads,
			c.CPUThreads,
		),

		MemoryBytes: minUint(
			owner.MemoryBytes,
			c.MemoryBytes,
		),

		StorageBytes: minUint(
			owner.StorageBytes,
			c.StorageBytes,
		),

		MaxConcurrentJobs: minInt(
			owner.MaxConcurrentJobs,
			c.MaxConcurrentJobs,
		),
	}

	if p.CPUCores > p.CPUThreads {
		p.CPUCores = p.CPUThreads
	}

	if p.CPUThreads == 0 ||
		p.MemoryBytes == 0 ||
		p.MaxConcurrentJobs == 0 {
		return Policy{}, nil
	}

	if owner.GPUEnabled && c.GPUEnabled {
		for _, id := range owner.GPUIds {
			if allowed[id] {
				p.GPUIds = append(
					p.GPUIds, id,
				)
			}
		}

		p.GPUEnabled = len(p.GPUIds) > 0

		if p.GPUEnabled {
			p.VRAMLimitBytes = minOptionalLimit(
				owner.VRAMLimitBytes,
				c.VRAMLimitBytes,
			)
		}
	}

	if err := Validate(p, hw); err != nil {
		return Policy{}, fmt.Errorf(
			"invalid effective policy: %w", err,
		)
	}

	return p, nil
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}

func minUint(a, b uint64) uint64 {
	if a < b {
		return a
	}
	return b
}

// Zero means no explicit VRAM cap.
// Physical device capacity remains the upper bound.
func minOptionalLimit(a, b uint64) uint64 {
	if a == 0 {
		return b
	}

	if b == 0 {
		return a
	}

	return minUint(a, b)
}
