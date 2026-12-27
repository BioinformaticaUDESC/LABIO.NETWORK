package capacity

import (
	"errors"
	"math"
	"testing"
)

func example() (Policy, Usage) {
	return Policy{
		Enabled:                  true,
		SharedBytes:              2 * TiB,
		SafetyMarginBytes:        100 * GiB,
		MinimumPhysicalFreeBytes: 100 * GiB,
	}, Usage{
		PhysicalTotalBytes:     4 * TiB,
		PhysicalAvailableBytes: 3 * TiB,
		CommittedBytes:         650 * GiB,
		ReservedBytes:          150 * GiB,
	}
}

func TestCapacityNormal(t *testing.T) {
	p, u := example()

	s, err := Evaluate(p, u)

	if err != nil {
		t.Fatal(err)
	}

	if s.AvailableBytes != 1148*GiB {
		t.Fatalf("unexpected capacity: %+v", s)
	}
}

func TestCapacityDisabled(t *testing.T) {
	p, u := example()
	p.Enabled = false

	s, err := Evaluate(p, u)

	if err != nil || s.AvailableBytes != 0 {
		t.Fatal("disabled policy advertised capacity")
	}

	_, err = Admit(p, u, GiB)

	if !errors.Is(err, ErrDisabled) {
		t.Fatal("disabled storage accepted upload")
	}
}

func TestCapacityPhysicalLimit(t *testing.T) {
	p, u := example()

	u.PhysicalAvailableBytes = 300 * GiB

	s, err := Evaluate(p, u)

	if err != nil {
		t.Fatal(err)
	}

	if s.AvailableBytes != 50*GiB {
		t.Fatalf("physical limit ignored: %+v", s)
	}
}

func TestCapacityOvercommitted(t *testing.T) {
	p, u := example()

	u.CommittedBytes = 2 * TiB

	s, err := Evaluate(p, u)

	if err != nil {
		t.Fatal(err)
	}

	if !s.Overcommitted ||
		s.AvailableBytes != 0 {

		t.Fatal("overcommit not detected")
	}
}

func TestCapacitySafetyMargin(t *testing.T) {
	p, u := example()

	u.PhysicalAvailableBytes = 50 * GiB

	s, err := Evaluate(p, u)

	if err != nil {
		t.Fatal(err)
	}

	if s.AvailableBytes != 0 {
		t.Fatal("physical safety margin ignored")
	}
}

func TestCapacityInvalidPolicy(t *testing.T) {
	p, u := example()

	p.SafetyMarginBytes = p.SharedBytes

	_, err := Evaluate(p, u)

	if !errors.Is(err, ErrInvalid) {
		t.Fatal("invalid policy accepted")
	}
}

func TestCapacityInvalidPhysicalUsage(t *testing.T) {
	p, u := example()

	u.PhysicalAvailableBytes =
		u.PhysicalTotalBytes + 1

	_, err := Evaluate(p, u)

	if !errors.Is(err, ErrInvalid) {
		t.Fatal("invalid physical usage accepted")
	}
}

func TestCapacityOverflow(t *testing.T) {
	p, u := example()

	u.CommittedBytes = math.MaxUint64
	u.ReservedBytes = 1

	_, err := Evaluate(p, u)

	if !errors.Is(err, ErrOverflow) {
		t.Fatal("integer overflow accepted")
	}
}

func TestCapacityAdmission(t *testing.T) {
	p, u := example()

	a, err := Admit(p, u, GiB)

	if err != nil {
		t.Fatal(err)
	}

	if a.RequiredBytes <= GiB {
		t.Fatal("cryptographic overhead ignored")
	}

	if a.AvailableAfterBytes !=
		a.AvailableBeforeBytes-a.RequiredBytes {

		t.Fatal("invalid admission calculation")
	}
}

func TestCapacityInsufficient(t *testing.T) {
	p, u := example()

	u.PhysicalAvailableBytes =
		p.MinimumPhysicalFreeBytes

	_, err := Admit(p, u, GiB)

	if !errors.Is(err, ErrInsufficient) {
		t.Fatal("insufficient capacity accepted")
	}
}

func TestCapacityEmptyObject(t *testing.T) {
	n, err := EstimateEncryptedBytes(0)

	if err != nil {
		t.Fatal(err)
	}

	if n != FixedCryptoOverhead+
		MetadataAllowance {

		t.Fatal("empty object overhead missing")
	}
}

func TestCapacityChunkBoundary(t *testing.T) {
	a, err := EstimateEncryptedBytes(
		ChunkBytes,
	)

	if err != nil {
		t.Fatal(err)
	}

	b, err := EstimateEncryptedBytes(
		ChunkBytes + 1,
	)

	if err != nil {
		t.Fatal(err)
	}

	if b-a != RecordOverhead+1 {
		t.Fatal("incorrect chunk overhead")
	}
}

func TestCapacityObjectLimit(t *testing.T) {
	_, err := EstimateEncryptedBytes(
		MaxObjectBytes + 1,
	)

	if !errors.Is(err, ErrObjectLimit) {
		t.Fatal("object limit ignored")
	}
}

func TestCapacityFilesystem(t *testing.T) {
	fs, err := InspectFilesystem(t.TempDir())

	if err != nil {
		t.Fatal(err)
	}

	if fs.TotalBytes == 0 ||
		fs.BlockBytes == 0 ||
		fs.AvailableBytes > fs.TotalBytes {

		t.Fatalf("invalid filesystem: %+v", fs)
	}

	t.Logf(
		"total_gib=%.2f available_gib=%.2f",
		float64(fs.TotalBytes)/float64(GiB),
		float64(fs.AvailableBytes)/float64(GiB),
	)
}

func TestCapacityMissingFilesystem(t *testing.T) {
	_, err := InspectFilesystem(
		t.TempDir() + "/nonexistent",
	)

	if err == nil {
		t.Fatal("missing filesystem accepted")
	}
}
