package backend

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/BioinformaticaUDESC/labio-server/internal/hardware"
	"github.com/BioinformaticaUDESC/labio-server/internal/resources"
	"github.com/BioinformaticaUDESC/labio-server/internal/runtime"
	"github.com/BioinformaticaUDESC/labio-server/internal/tools"
)

type Client struct {
	BaseURL string
	HTTP    *http.Client
}

type HTTPError struct {
	StatusCode int
	Body       string
}

func (e *HTTPError) Error() string {
	return fmt.Sprintf("backend HTTP %d: %s", e.StatusCode, e.Body)
}

func New(baseURL string) *Client {
	return &Client{BaseURL: strings.TrimRight(baseURL, "/"), HTTP: &http.Client{Timeout: 15 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
}

type RegisterStartRequest struct {
	ProofHash      string            `json:"proof_hash"`
	DeviceID       string            `json:"device_id"`
	AgentVersion   string            `json:"agent_version"`
	Hardware       hardware.Info     `json:"hardware"`
	ResourcePolicy resources.Policy  `json:"resource_policy"`
	Tools          []tools.Tool      `json:"tools"`
	Runtimes       []runtime.Runtime `json:"container_runtimes"`
}

type RegisterStartResponse struct {
	ServerID        string `json:"server_id,omitempty"`
	PairingCode     string `json:"pairing_code"`
	VerificationURI string `json:"verification_uri"`
	ExpiresIn       int    `json:"expires_in_seconds"`
	PollInterval    int    `json:"poll_interval_seconds"`
}

type RegisterStatusResponse struct {
	Status         string            `json:"status"`
	ServerID       string            `json:"server_id,omitempty"`
	AccessToken    string            `json:"access_token,omitempty"`
	Mode           string            `json:"mode,omitempty"`
	OrganizationID string            `json:"organization_id,omitempty"`
	AllowedDomains []string          `json:"allowed_domains,omitempty"`
	ResourcePolicy *resources.Policy `json:"resource_policy,omitempty"`
}

type HeartbeatRequest struct {
	ServerID       string            `json:"server_id"`
	DeviceID       string            `json:"device_id"`
	AgentVersion   string            `json:"agent_version"`
	Status         string            `json:"status"`
	Hardware       hardware.Info     `json:"hardware"`
	ResourcePolicy resources.Policy  `json:"resource_policy"`
	Tools          []tools.Status    `json:"tools"`
	Runtimes       []runtime.Runtime `json:"container_runtimes"`
	Time           time.Time         `json:"time"`
}

type HeartbeatResponse struct {
	OK             bool              `json:"ok"`
	ResourcePolicy *resources.Policy `json:"resource_policy,omitempty"`
}

func (c *Client) RegisterStart(req RegisterStartRequest) (RegisterStartResponse, error) {
	var out RegisterStartResponse
	err := c.doJSON(http.MethodPost, "/v1/servers/register/start", "", req, &out)
	if out.ExpiresIn <= 0 {
		out.ExpiresIn = 600
	}
	if out.PollInterval <= 0 {
		out.PollInterval = 3
	}
	return out, err
}

func (c *Client) RegisterStatus(deviceID, pairingCode string, proof ...string) (RegisterStatusResponse, error) {
	q := url.Values{}
	q.Set("device_id", deviceID)
	q.Set("pairing_code", pairingCode)
	var out RegisterStatusResponse
	token := ""
	if len(proof) == 1 {
		token = proof[0]
	}
	err := c.doJSON(http.MethodGet, "/v1/servers/register/status?"+q.Encode(), token, nil, &out)
	return out, err
}

func (c *Client) Heartbeat(token string, req HeartbeatRequest) (HeartbeatResponse, error) {
	var out HeartbeatResponse
	err := c.doJSON(http.MethodPost, "/v1/servers/heartbeat", token, req, &out)
	return out, err
}

func (c *Client) doJSON(method, path, token string, payload any, out any) error {
	var body io.Reader
	if payload != nil {
		b, err := json.Marshal(payload)
		if err != nil {
			return err
		}
		body = bytes.NewReader(b)
	}
	req, err := http.NewRequest(method, c.BaseURL+path, body)
	if err != nil {
		return err
	}
	req.Header.Set("Accept", "application/json")
	if payload != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	resp, err := c.HTTP.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	b, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return &HTTPError{StatusCode: resp.StatusCode, Body: strings.TrimSpace(string(b))}
	}
	if out != nil && len(b) > 0 {
		if err := json.Unmarshal(b, out); err != nil {
			return fmt.Errorf("invalid backend JSON: %w", err)
		}
	}
	return nil
}

func readLimited(r io.Reader, n int64) ([]byte, error) {
	return io.ReadAll(io.LimitReader(r, n))
}
