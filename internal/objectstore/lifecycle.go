package objectstore

import (
	"encoding/json"
	"errors"
	"path/filepath"
	"time"

	"github.com/BioinformaticaUDESC/labio-server/internal/state"
)

const (
	DefaultWarningWindow = 7 * 24 * time.Hour
)

type LifecycleStatus string

const (
	LifecycleActive   LifecycleStatus = "ACTIVE"
	LifecycleExpiring LifecycleStatus = "EXPIRING"
	LifecycleExpired  LifecycleStatus = "EXPIRED"
)

type LifecycleInfo struct {
	Context KeyContext `json:"context"`

	Status LifecycleStatus `json:"status"`

	CreatedAt time.Time `json:"created_at"`
	ExpiresAt time.Time `json:"expires_at"`

	RemainingSeconds int64 `json:"remaining_seconds"`

	PlaintextBytes uint64 `json:"plaintext_bytes"`
	EncryptedBytes uint64 `json:"encrypted_bytes"`

	RenewalAllowed   bool `json:"renewal_allowed"`
	DeletionEligible bool `json:"deletion_eligible"`
}

func lifecycleInfo(
	m Metadata,
	now time.Time,
	warning time.Duration,
) LifecycleInfo {

	remaining := m.ExpiresAt.Sub(now)

	result := LifecycleInfo{
		Context:        m.Context,
		Status:         LifecycleActive,
		CreatedAt:      m.CreatedAt,
		ExpiresAt:      m.ExpiresAt,
		PlaintextBytes: m.PlaintextBytes,
		EncryptedBytes: m.EncryptedBytes,
		RenewalAllowed: true,
	}

	if remaining <= 0 {
		result.Status = LifecycleExpired
		result.RenewalAllowed = false
		result.DeletionEligible = true

		return result
	}

	result.RemainingSeconds = int64(
		remaining / time.Second,
	)

	if remaining <= warning {
		result.Status = LifecycleExpiring
	}

	return result
}

// Lifecycle verifies authenticated metadata before
// determining whether an object is expired.
func (s *Store) Lifecycle(
	ctx KeyContext,
	warning time.Duration,
) (LifecycleInfo, error) {

	if warning == 0 {
		warning = DefaultWarningWindow
	}

	if warning < 0 || warning > MaxRetention {
		return LifecycleInfo{}, errors.New(
			"invalid expiration warning window",
		)
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	metadata, dek, _, err := s.load(ctx)

	defer clear(dek[:])

	if err != nil {
		return LifecycleInfo{}, err
	}

	return lifecycleInfo(
		metadata,
		s.now().UTC(),
		warning,
	), nil
}

// RenewUntil extends the expiration date of an
// active object without modifying its ciphertext.
//
// Authorization must be enforced by the caller.
// Expired objects cannot be revived by this method.
func (s *Store) RenewUntil(
	ctx KeyContext,
	expiration time.Time,
) (Metadata, error) {

	s.mu.Lock()
	defer s.mu.Unlock()

	metadata, dek, directory, err := s.load(ctx)

	defer clear(dek[:])

	if err != nil {
		return Metadata{}, err
	}

	now := s.now().UTC()

	if metadata.Expired(now) {
		return Metadata{}, ErrObjectExpired
	}

	expiration = expiration.UTC()

	if !expiration.After(metadata.ExpiresAt) {
		return Metadata{}, errors.New(
			"renewal must extend current expiration",
		)
	}

	if expiration.Sub(now) < MinRetention {
		return Metadata{}, errors.New(
			"renewal duration below minimum",
		)
	}

	// Metadata v1 represents retention relative
	// to the original creation timestamp.
	duration := expiration.Sub(metadata.CreatedAt)

	if duration <= 0 ||
		duration > MaxRetention ||
		duration%time.Second != 0 {

		return Metadata{}, errors.New(
			"renewal exceeds supported retention",
		)
	}

	metadata.ExpiresAt = expiration

	metadata.RetentionSeconds = int64(
		duration / time.Second,
	)

	if err := signMetadata(
		&metadata, dek,
	); err != nil {
		return Metadata{}, err
	}

	if err := verifyMetadata(
		metadata, dek,
	); err != nil {
		return Metadata{}, err
	}

	encoded, err := json.MarshalIndent(
		metadata, "", "  ",
	)

	if err != nil {
		return Metadata{}, err
	}

	encoded = append(encoded, '\n')

	if len(encoded) > MaxMetadataBytes {
		return Metadata{}, errors.New(
			"metadata exceeds size limit",
		)
	}

	// Only authenticated metadata changes.
	// The ciphertext and wrapped DEK remain unchanged.
	if err := state.AtomicWrite(
		filepath.Join(directory, "metadata.json"),
		encoded,
		0600,
	); err != nil {
		return Metadata{}, err
	}

	return metadata, nil
}
