package resources

import (
	"reflect"
	"testing"
)

func TestEffectivePolicyCannotExpandOwner(t *testing.T) {
	hw := authorizationHardware()
	owner := authorizedPolicy()

	central := owner

	central.CPUCores = 44
	central.CPUThreads = 88
	central.MemoryBytes = 94 << 30
	central.StorageBytes = 100 << 30
	central.MaxConcurrentJobs = 100

	central.GPUIds = []string{
		"nvidia:gpu-a",
		"nvidia:gpu-b",
	}

	central.VRAMLimitBytes = 16 << 30

	p, err := EffectivePolicy(
		owner, &central, hw,
	)

	if err != nil {
		t.Fatal(err)
	}

	if !reflect.DeepEqual(p, owner) {
		t.Fatalf(
			"owner limits expanded: %+v",
			p,
		)
	}
}

func TestEffectivePolicyCentralRestriction(t *testing.T) {
	hw := authorizationHardware()
	owner := authorizedPolicy()

	central := owner
	central.CPUCores = 2
	central.CPUThreads = 4
	central.MemoryBytes = 4 << 30
	central.StorageBytes = 2 << 30
	central.MaxConcurrentJobs = 1
	central.VRAMLimitBytes = 4 << 30

	p, err := EffectivePolicy(
		owner, &central, hw,
	)

	if err != nil {
		t.Fatal(err)
	}

	if !reflect.DeepEqual(p, central) {
		t.Fatalf(
			"central restriction not enforced: %+v",
			p,
		)
	}
}

func TestEffectivePolicyGPUIntersection(t *testing.T) {
	owner := authorizedPolicy()
	central := owner

	central.GPUIds = []string{
		"nvidia:gpu-a",
	}

	p, err := EffectivePolicy(
		owner,
		&central,
		authorizationHardware(),
	)

	if err != nil {
		t.Fatal(err)
	}

	if p.GPUEnabled ||
		len(p.GPUIds) != 0 ||
		p.VRAMLimitBytes != 0 {
		t.Fatal("unauthorized GPU enabled")
	}
}

func TestEffectivePolicyOwnerDisabled(t *testing.T) {
	central := authorizedPolicy()

	p, err := EffectivePolicy(
		Policy{},
		&central,
		authorizationHardware(),
	)

	if err != nil || p.Configured {
		t.Fatal("disabled owner was activated")
	}
}

func TestEffectivePolicyMissingCentral(t *testing.T) {
	p, err := EffectivePolicy(
		authorizedPolicy(),
		nil,
		authorizationHardware(),
	)

	if err != nil || p.Configured {
		t.Fatal("missing central authorization accepted")
	}
}

func TestEffectivePolicyCentralPause(t *testing.T) {
	owner := authorizedPolicy()
	central := Policy{}

	p, err := EffectivePolicy(
		owner,
		&central,
		authorizationHardware(),
	)

	if err != nil || p.Configured {
		t.Fatal("central pause ignored")
	}
}

func TestEffectivePolicyRejectsLegacyCentralGPU(t *testing.T) {
	owner := authorizedPolicy()
	central := owner

	central.GPUIds = nil
	central.GPUIndexes = []int{0}

	if _, err := EffectivePolicy(
		owner,
		&central,
		authorizationHardware(),
	); err == nil {
		t.Fatal("legacy central policy accepted")
	}
}

func TestEffectivePolicyZeroCPU(t *testing.T) {
	owner := authorizedPolicy()
	central := owner

	central.CPUCores = 0
	central.CPUThreads = 0

	p, err := EffectivePolicy(
		owner,
		&central,
		authorizationHardware(),
	)

	if err != nil || p.Configured {
		t.Fatal("zero CPU policy enabled")
	}
}

func TestEffectivePolicyOwnerUnchanged(t *testing.T) {
	owner := authorizedPolicy()
	original := authorizedPolicy()

	central := owner

	central.GPUIds = []string{
		"nvidia:gpu-a",
	}

	_, err := EffectivePolicy(
		owner,
		&central,
		authorizationHardware(),
	)

	if err != nil {
		t.Fatal(err)
	}

	if !reflect.DeepEqual(owner, original) {
		t.Fatal("owner policy mutated")
	}
}

func TestOptionalVRAMLimit(t *testing.T) {
	cases := []struct {
		a, b, expected uint64
	}{
		{0, 0, 0},
		{0, 8, 8},
		{8, 0, 8},
		{8, 16, 8},
		{16, 8, 8},
	}

	for _, c := range cases {
		if minOptionalLimit(c.a, c.b) != c.expected {
			t.Fatal("incorrect VRAM limit", c)
		}
	}
}
