package config

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
)

type Config struct {
	ServerName                  string   `json:"server_name"`
	APIBaseURL                  string   `json:"api_base_url"`
	RegisterURL                 string   `json:"register_url"`
	ListenAddress               string   `json:"listen_address"`
	DataDir                     string   `json:"data_dir"`
	ToolsManifest               string   `json:"tools_manifest"`
	ContainerDir                string   `json:"container_dir"`
	DatabaseDir                 string   `json:"database_dir"`
	Mode                        string   `json:"mode"`
	OrganizationID              string   `json:"organization_id,omitempty"`
	AllowedDomains              []string `json:"allowed_domains,omitempty"`
	AcceptPersonal              bool     `json:"accept_personal_jobs"`
	PersonalCredits             bool     `json:"personal_credits_enabled"`
	HeartbeatSeconds            int      `json:"heartbeat_seconds"`
	TrustedObjectStorageOrigins []string `json:"trusted_object_storage_origins,omitempty"`
}

func Default() Config {
	return Config{
		ServerName:       "lAbio Server",
		APIBaseURL:       "https://api.labio.network",
		RegisterURL:      "https://labio.network/server/register",
		ListenAddress:    "127.0.0.1:8787",
		DataDir:          "/var/lib/labio-server",
		ToolsManifest:    "/etc/labio-server/tools.json",
		ContainerDir:     "/opt/labio/containers",
		DatabaseDir:      "/opt/labio/databases",
		Mode:             "personal",
		AcceptPersonal:   true,
		PersonalCredits:  true,
		HeartbeatSeconds: 30,
	}
}

func Path() string {
	if p := os.Getenv("LABIO_CONFIG"); p != "" {
		return p
	}
	return "/etc/labio-server/config.json"
}

func Load(path string) (Config, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return Config{}, err
	}
	var c Config
	if err := json.Unmarshal(b, &c); err != nil {
		return Config{}, err
	}
	if c.ServerName == "" || c.ListenAddress == "" || c.DataDir == "" || c.APIBaseURL == "" {
		return Config{}, errors.New("invalid configuration: server_name, api_base_url, listen_address and data_dir are required")
	}
	if c.RegisterURL == "" {
		c.RegisterURL = "https://labio.network/server/register"
	}
	if c.ContainerDir == "" {
		c.ContainerDir = "/opt/labio/containers"
	}
	if c.DatabaseDir == "" {
		c.DatabaseDir = "/opt/labio/databases"
	}
	if c.HeartbeatSeconds <= 0 {
		c.HeartbeatSeconds = 30
	}
	return c, nil
}

func Save(path string, c Config) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	b, err := json.MarshalIndent(c, "", "  ")
	if err != nil {
		return err
	}
	b = append(b, '\n')
	return os.WriteFile(path, b, 0o640)
}
