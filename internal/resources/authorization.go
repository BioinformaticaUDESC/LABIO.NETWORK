package resources

import (
	"errors"
	"fmt"

	"github.com/BioinformaticaUDESC/labio-server/internal/hardware"
)

// ValidateGPUAuthorization validates persistent
// owner-approved device identities.
func ValidateGPUAuthorization(
	p Policy,
	hw hardware.Info,
) error {

	if !p.GPUEnabled {
		if len(p.GPUIds) > 0 ||
			len(p.GPUIndexes) > 0 ||
			p.VRAMLimitBytes > 0 {
			return errors.New(
				"disabled GPU policy contains GPU allocations",
			)
		}

		return nil
	}

	if !p.Configured {
		return errors.New(
			"GPU sharing requires a configured policy",
		)
	}

	if len(p.GPUIndexes) > 0 {
		return errors.New(
			"legacy GPU indexes require explicit owner reauthorization",
		)
	}

	if len(p.GPUIds) == 0 {
		return errors.New(
			"GPU sharing requires persistent gpu_ids",
		)
	}

	seen := make(map[string]bool)

	for _, id := range p.GPUIds {
		if id == "" || seen[id] {
			return fmt.Errorf(
				"invalid or duplicate GPU identity: %q",
				id,
			)
		}

		seen[id] = true

		gpu, _, ok := hardware.GPUByStableID(
			hw, id,
		)

		if !ok {
			return fmt.Errorf(
				"authorized GPU unavailable or ambiguous: %s",
				id,
			)
		}

		if gpu.MemoryBytes == 0 {
			return fmt.Errorf(
				"GPU memory capacity is unknown: %s",
				id,
			)
		}

		if p.VRAMLimitBytes > gpu.MemoryBytes {
			return fmt.Errorf(
				"VRAM allocation exceeds GPU capacity: %s",
				id,
			)
		}
	}

	return nil
}

// AuthorizeGPUIndexes converts an explicit local
// selection into persistent device identities.
//
// This must not be used to silently migrate an old
// authorization after hardware enumeration changes.
func AuthorizeGPUIndexes(
	hw hardware.Info,
	indexes []int,
) ([]string, error) {

	if len(indexes) == 0 {
		return nil, errors.New(
			"empty GPU selection",
		)
	}

	ids := make([]string, 0, len(indexes))
	seen := make(map[string]bool)

	for _, index := range indexes {
		if index < 0 || index >= len(hw.GPUs) {
			return nil, fmt.Errorf(
				"invalid GPU index: %d", index,
			)
		}

		id := hw.GPUs[index].StableID()

		if id == "" || seen[id] {
			return nil, errors.New(
				"missing or duplicate GPU identity",
			)
		}

		if _, _, ok := hardware.GPUByStableID(
			hw, id,
		); !ok {
			return nil, errors.New(
				"ambiguous GPU identity",
			)
		}

		seen[id] = true
		ids = append(ids, id)
	}

	return ids, nil
}
