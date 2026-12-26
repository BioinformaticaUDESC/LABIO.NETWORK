package backend

import (
	"crypto/sha256"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"time"
)

type RemoteResources struct {
	Threads      int    `json:"threads"`
	MemoryBytes  uint64 `json:"memory_bytes"`
	StorageBytes uint64 `json:"storage_bytes"`
	GPU          bool   `json:"gpu"`
}

type RemoteInput struct {
	Name        string    `json:"name"`
	DownloadURL string    `json:"download_url"`
	SHA256      string    `json:"sha256"`
	SizeBytes   int64     `json:"size_bytes"`
	ExpiresAt   time.Time `json:"expires_at,omitempty"`
}

type RemoteOutput struct {
	Name      string    `json:"name"`
	UploadURL string    `json:"upload_url"`
	ExpiresAt time.Time `json:"expires_at,omitempty"`
}

type UploadedArtifact struct {
	Name      string `json:"name"`
	SHA256    string `json:"sha256"`
	SizeBytes int64  `json:"size_bytes"`
}

type RemoteJob struct {
	ID       string `json:"id"`
	ServerID string `json:"server_id"`
	Tool     string `json:"tool"`
	// Legacy v0.5 fields are retained for backward compatibility.
	InputURL    string          `json:"input_url,omitempty"`
	InputName   string          `json:"input_name,omitempty"`
	Inputs      []RemoteInput   `json:"inputs,omitempty"`
	Outputs     []RemoteOutput  `json:"outputs,omitempty"`
	WorkspaceID string          `json:"workspace_id"`
	ProjectID   string          `json:"project_id"`
	Resources   RemoteResources `json:"resources"`
	Status      string          `json:"status"`
	CreatedAt   time.Time       `json:"created_at"`
}

type RemoteJobUpdate struct {
	ServerID   string             `json:"server_id"`
	LocalJobID string             `json:"local_job_id,omitempty"`
	Status     string             `json:"status"`
	Error      string             `json:"error,omitempty"`
	Result     map[string]any     `json:"result,omitempty"`
	Uploaded   []UploadedArtifact `json:"uploaded,omitempty"`
	Time       time.Time          `json:"time"`
}

func (c *Client) ListRemoteJobs(token, serverID string) ([]RemoteJob, error) {
	var out []RemoteJob
	p := "/v1/servers/" + url.PathEscape(serverID) + "/jobs"
	err := c.doJSON(http.MethodGet, p, token, nil, &out)
	return out, err
}

func (c *Client) AcceptRemoteJob(token, jobID string, update RemoteJobUpdate) error {
	return c.doJSON(http.MethodPost, "/v1/jobs/"+url.PathEscape(jobID)+"/accept", token, update, nil)
}
func (c *Client) ProgressRemoteJob(token, jobID string, update RemoteJobUpdate) error {
	return c.doJSON(http.MethodPost, "/v1/jobs/"+url.PathEscape(jobID)+"/progress", token, update, nil)
}
func (c *Client) CompleteRemoteJob(token, jobID string, update RemoteJobUpdate) error {
	return c.doJSON(http.MethodPost, "/v1/jobs/"+url.PathEscape(jobID)+"/complete", token, update, nil)
}
func (c *Client) FailRemoteJob(token, jobID string, update RemoteJobUpdate) error {
	return c.doJSON(http.MethodPost, "/v1/jobs/"+url.PathEscape(jobID)+"/fail", token, update, nil)
}

func (c *Client) DownloadRemoteInput(rawURL string, maxBytes int64) ([]byte, error) {
	if maxBytes <= 0 {
		return nil, fmt.Errorf("invalid input download limit")
	}
	req, err := http.NewRequest(http.MethodGet, rawURL, nil)
	if err != nil {
		return nil, err
	}
	client := &http.Client{Timeout: 2 * time.Hour}
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		return nil, &HTTPError{StatusCode: resp.StatusCode, Body: "input download failed"}
	}
	if resp.ContentLength > maxBytes {
		return nil, fmt.Errorf("remote input exceeds limit: %d > %d bytes", resp.ContentLength, maxBytes)
	}
	b, err := readLimited(resp.Body, maxBytes+1)
	if err != nil {
		return nil, err
	}
	if int64(len(b)) > maxBytes {
		return nil, fmt.Errorf("remote input exceeds limit: > %d bytes", maxBytes)
	}
	return b, nil
}

func (c *Client) UploadRemoteFile(rawURL, path string) (UploadedArtifact, error) {
	f, err := os.Open(path)
	if err != nil {
		return UploadedArtifact{}, err
	}
	defer f.Close()
	fi, err := f.Stat()
	if err != nil {
		return UploadedArtifact{}, err
	}
	if !fi.Mode().IsRegular() {
		return UploadedArtifact{}, fmt.Errorf("upload source is not a regular file")
	}

	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return UploadedArtifact{}, err
	}
	sum := fmt.Sprintf("%x", h.Sum(nil))
	if _, err := f.Seek(0, io.SeekStart); err != nil {
		return UploadedArtifact{}, err
	}

	req, err := http.NewRequest(http.MethodPut, rawURL, f)
	if err != nil {
		return UploadedArtifact{}, err
	}
	req.ContentLength = fi.Size()
	req.Header.Set("Content-Type", "application/octet-stream")
	req.Header.Set("X-LABIO-SHA256", sum)
	client := &http.Client{Timeout: 4 * time.Hour}
	resp, err := client.Do(req)
	if err != nil {
		return UploadedArtifact{}, err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		b, _ := io.ReadAll(io.LimitReader(resp.Body, 64<<10))
		return UploadedArtifact{}, &HTTPError{StatusCode: resp.StatusCode, Body: string(b)}
	}
	return UploadedArtifact{Name: fi.Name(), SHA256: sum, SizeBytes: fi.Size()}, nil
}
