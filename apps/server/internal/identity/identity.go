package identity

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"time"
)

type Device struct {
	DeviceID  string    `json:"device_id"`
	CreatedAt time.Time `json:"created_at"`
}

type Credentials struct {
	ServerID       string   `json:"server_id"`
	AccessToken    string   `json:"access_token"`
	Mode           string   `json:"mode,omitempty"`
	OrganizationID string   `json:"organization_id,omitempty"`
	AllowedDomains []string `json:"allowed_domains,omitempty"`
}

func devicePath(dataDir string) string      { return filepath.Join(dataDir, "device.json") }
func CredentialsPath(dataDir string) string { return filepath.Join(dataDir, "credentials.json") }

func Ensure(dataDir string) (Device, error) {
	if b, err := os.ReadFile(devicePath(dataDir)); err == nil {
		var d Device
		if json.Unmarshal(b, &d) == nil && d.DeviceID != "" {
			return d, nil
		}
	}
	raw := make([]byte, 12)
	if _, err := rand.Read(raw); err != nil {
		return Device{}, err
	}
	d := Device{DeviceID: "labio-srv-" + hex.EncodeToString(raw), CreatedAt: time.Now().UTC()}
	if err := os.MkdirAll(dataDir, 0o750); err != nil {
		return Device{}, err
	}
	b, _ := json.MarshalIndent(d, "", "  ")
	b = append(b, '\n')
	if err := os.WriteFile(devicePath(dataDir), b, 0o640); err != nil {
		return Device{}, err
	}
	return d, nil
}

func LoadCredentials(dataDir string) (Credentials, error) {
	b, err := os.ReadFile(CredentialsPath(dataDir))
	if err != nil {
		return Credentials{}, err
	}
	var c Credentials
	if err := json.Unmarshal(b, &c); err != nil {
		return Credentials{}, err
	}
	if c.ServerID == "" || c.AccessToken == "" {
		return Credentials{}, errors.New("invalid credentials")
	}
	return c, nil
}

func SaveCredentials(dataDir string, c Credentials) error {
	if err := os.MkdirAll(dataDir, 0o750); err != nil {
		return err
	}
	b, err := json.MarshalIndent(c, "", "  ")
	if err != nil {
		return err
	}
	b = append(b, '\n')
	return os.WriteFile(CredentialsPath(dataDir), b, 0o600)
}

func ClearCredentials(dataDir string) error {
	err := os.Remove(CredentialsPath(dataDir))
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	return err
}
