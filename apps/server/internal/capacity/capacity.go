package capacity

import (
	"errors"
	"math"
)

const (
	KiB uint64 = 1024
	MiB uint64 = 1024 * KiB
	GiB uint64 = 1024 * MiB
	TiB uint64 = 1024 * GiB

	ChunkBytes uint64 = 4 * MiB

	// AES-GCM tag plus record length.
	RecordOverhead uint64 = 20

	// Encrypted format header and final record.
	FixedCryptoOverhead uint64 = 88

	// Conservative metadata and filesystem allowance.
	MetadataAllowance uint64 = 128 * KiB

	MaxObjectBytes uint64 = 16 * GiB
)

var (
	ErrDisabled = errors.New(
		"storage sharing disabled",
	)
	ErrInvalid = errors.New(
		"invalid capacity configuration",
	)
	ErrOverflow = errors.New(
		"capacity arithmetic overflow",
	)
	ErrInsufficient = errors.New(
		"insufficient storage capacity",
	)
	ErrObjectLimit = errors.New(
		"object exceeds experimental limit",
	)
)

type Policy struct {
	Enabled bool `json:"enabled"`

	SharedBytes uint64 `json:"shared_bytes"`

	SafetyMarginBytes uint64 `json:"safety_margin_bytes"`

	MinimumPhysicalFreeBytes uint64 `json:"minimum_physical_free_bytes"`
}

type Usage struct {
	PhysicalTotalBytes uint64 `json:"physical_total_bytes"`

	PhysicalAvailableBytes uint64 `json:"physical_available_bytes"`

	CommittedBytes uint64 `json:"committed_bytes"`

	ReservedBytes uint64 `json:"reserved_bytes"`
}

type Snapshot struct {
	Policy Policy `json:"policy"`

	Usage Usage `json:"usage"`

	SharedAvailableBytes uint64 `json:"shared_available_bytes"`

	PhysicalSafeBytes uint64 `json:"physical_safe_bytes"`

	AvailableBytes uint64 `json:"available_bytes"`

	Overcommitted bool `json:"overcommitted"`
}

type Admission struct {
	PlaintextBytes uint64 `json:"plaintext_bytes"`

	RequiredBytes uint64 `json:"required_bytes"`

	AvailableBeforeBytes uint64 `json:"available_before_bytes"`

	AvailableAfterBytes uint64 `json:"available_after_bytes"`
}

func checkedAdd(a, b uint64) (uint64, error) {
	if b > math.MaxUint64-a {
		return 0, ErrOverflow
	}

	return a + b, nil
}

func subtractFloor(a, b uint64) uint64 {
	if b >= a {
		return 0
	}

	return a - b
}

func min(a, b uint64) uint64 {
	if a < b {
		return a
	}

	return b
}

func EstimateEncryptedBytes(
	plaintext uint64,
) (uint64, error) {

	if plaintext > MaxObjectBytes {
		return 0, ErrObjectLimit
	}

	chunks := plaintext / ChunkBytes

	if plaintext%ChunkBytes != 0 {
		chunks++
	}

	total, err := checkedAdd(
		plaintext,
		chunks*RecordOverhead,
	)

	if err != nil {
		return 0, err
	}

	total, err = checkedAdd(
		total,
		FixedCryptoOverhead,
	)

	if err != nil {
		return 0, err
	}

	return checkedAdd(
		total,
		MetadataAllowance,
	)
}

func (p Policy) Validate() error {
	if !p.Enabled {
		return nil
	}

	if p.SharedBytes == 0 ||
		p.SafetyMarginBytes >= p.SharedBytes {

		return ErrInvalid
	}

	return nil
}

func Evaluate(
	p Policy,
	u Usage,
) (Snapshot, error) {

	result := Snapshot{
		Policy: p,
		Usage:  u,
	}

	if err := p.Validate(); err != nil {
		return result, err
	}

	if u.PhysicalAvailableBytes >
		u.PhysicalTotalBytes {

		return result, ErrInvalid
	}

	if !p.Enabled {
		return result, nil
	}

	if p.SharedBytes > u.PhysicalTotalBytes {
		return result, ErrInvalid
	}

	allocated, err := checkedAdd(
		u.CommittedBytes,
		u.ReservedBytes,
	)

	if err != nil {
		return result, err
	}

	sharedBudget := subtractFloor(
		p.SharedBytes,
		p.SafetyMarginBytes,
	)

	result.Overcommitted =
		allocated > sharedBudget

	result.SharedAvailableBytes =
		subtractFloor(sharedBudget, allocated)

	// Physical availability already reflects files
	// written to disk. Subtract outstanding
	// reservations conservatively.
	physicalBudget := subtractFloor(
		u.PhysicalAvailableBytes,
		p.MinimumPhysicalFreeBytes,
	)

	result.PhysicalSafeBytes =
		subtractFloor(
			physicalBudget,
			u.ReservedBytes,
		)

	result.AvailableBytes = min(
		result.SharedAvailableBytes,
		result.PhysicalSafeBytes,
	)

	return result, nil
}

func Admit(
	p Policy,
	u Usage,
	plaintext uint64,
) (Admission, error) {

	var result Admission

	if !p.Enabled {
		return result, ErrDisabled
	}

	snapshot, err := Evaluate(p, u)

	if err != nil {
		return result, err
	}

	required, err := EstimateEncryptedBytes(
		plaintext,
	)

	if err != nil {
		return result, err
	}

	if snapshot.Overcommitted ||
		required > snapshot.AvailableBytes {

		return result, ErrInsufficient
	}

	return Admission{
		PlaintextBytes:       plaintext,
		RequiredBytes:        required,
		AvailableBeforeBytes: snapshot.AvailableBytes,
		AvailableAfterBytes:  snapshot.AvailableBytes - required,
	}, nil
}
