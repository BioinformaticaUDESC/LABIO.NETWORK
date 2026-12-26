package objectstore

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"time"
)

const MetadataVersion = 1

type Metadata struct {
	Version int `json:"version"`

	Context KeyContext `json:"context"`

	PlaintextBytes uint64 `json:"plaintext_bytes"`
	EncryptedBytes uint64 `json:"encrypted_bytes"`
	Chunks         uint64 `json:"chunks"`

	SHA256 string `json:"sha256"`

	CreatedAt time.Time `json:"created_at"`
	ExpiresAt time.Time `json:"expires_at"`

	RetentionSeconds int64 `json:"retention_seconds"`

	Envelope KeyEnvelope `json:"key_envelope"`

	Authentication string `json:"authentication"`
}

func (m Metadata) Expired(now time.Time) bool {
	return !now.Before(m.ExpiresAt)
}

func metadataMAC(
	m Metadata,
	dek Key,
) ([]byte, error) {

	m.Authentication = ""

	encoded, err := json.Marshal(m)

	if err != nil {
		return nil, err
	}

	// Derive a separate authentication key
	// from the independent object DEK.
	derive := hmac.New(sha256.New, dek[:])

	_, _ = derive.Write(
		[]byte("LABIO-METADATA-KEY-V1"),
	)

	key := derive.Sum(nil)

	defer clear(key)

	mac := hmac.New(sha256.New, key)

	_, _ = mac.Write(
		[]byte("LABIO-OBJECT-METADATA-V1"),
	)

	_, _ = mac.Write(encoded)

	return mac.Sum(nil), nil
}

func signMetadata(
	m *Metadata,
	dek Key,
) error {

	tag, err := metadataMAC(*m, dek)

	if err != nil {
		return err
	}

	m.Authentication = hex.EncodeToString(tag)

	return nil
}

func verifyMetadata(
	m Metadata,
	dek Key,
) error {

	if m.Version != MetadataVersion {
		return errors.New(
			"unsupported metadata version",
		)
	}

	if len(m.Authentication) != 64 {
		return errors.New(
			"invalid metadata authentication",
		)
	}

	supplied, err := hex.DecodeString(
		m.Authentication,
	)

	if err != nil {
		return err
	}

	expected, err := metadataMAC(m, dek)

	if err != nil {
		return err
	}

	if !hmac.Equal(supplied, expected) {
		return errors.New(
			"metadata authentication failed",
		)
	}

	if m.CreatedAt.IsZero() ||
		!m.ExpiresAt.After(m.CreatedAt) ||
		m.RetentionSeconds <= 0 ||
		m.RetentionSeconds > int64(MaxRetention/time.Second) {

		return errors.New(
			"invalid retention metadata",
		)
	}

	expectedExpiry := m.CreatedAt.Add(
		time.Duration(m.RetentionSeconds) * time.Second,
	)

	if !expectedExpiry.Equal(m.ExpiresAt) {
		return errors.New(
			"inconsistent expiration metadata",
		)
	}

	return nil
}
