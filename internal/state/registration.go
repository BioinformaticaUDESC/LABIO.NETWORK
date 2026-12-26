package state

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"time"
)

type Registration struct {
	DeviceID        string    `json:"device_id"`
	PairingCode     string    `json:"pairing_code"`
	VerificationURI string    `json:"verification_uri"`
	ExpiresAt       time.Time `json:"expires_at"`
	PollInterval    int       `json:"poll_interval_seconds"`
	Status          string    `json:"status"` // pending | authorized | expired
}

func path(dataDir string) string { return filepath.Join(dataDir, "registration.json") }

func LoadRegistration(dataDir string) (Registration, error) {
	b, err := os.ReadFile(path(dataDir))
	if err != nil {
		return Registration{}, err
	}
	var r Registration
	if err := json.Unmarshal(b, &r); err != nil {
		return Registration{}, err
	}
	return r, nil
}

func SaveRegistration(dataDir string, r Registration) error {
	if err := os.MkdirAll(dataDir, 0o750); err != nil {
		return err
	}
	b, err := json.MarshalIndent(r, "", "  ")
	if err != nil {
		return err
	}
	b = append(b, '\n')
	return os.WriteFile(path(dataDir), b, 0o640)
}

func ClearRegistration(dataDir string) error {
	err := os.Remove(path(dataDir))
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	return err
}
