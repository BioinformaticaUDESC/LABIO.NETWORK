package jobs

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/BioinformaticaUDESC/labio-server/internal/storage"
)

type File struct {
	Name    string    `json:"name"`
	Size    int64     `json:"size_bytes"`
	ModTime time.Time `json:"modified_at"`
}

type Job struct {
	ID          string         `json:"id"`
	Path        string         `json:"path"`
	ModTime     time.Time      `json:"modified_at"`
	Status      string         `json:"status,omitempty"`
	Tool        string         `json:"tool,omitempty"`
	Threads     int            `json:"threads,omitempty"`
	CreatedAt   time.Time      `json:"created_at,omitempty"`
	WorkspaceID string         `json:"workspace_id,omitempty"`
	ProjectID   string         `json:"project_id,omitempty"`
	Files       []File         `json:"files,omitempty"`
	Metadata    map[string]any `json:"metadata,omitempty"`
}

func Root(dataDir string) (string, error) {
	roles, err := storage.RoleStatuses(dataDir)
	if err != nil {
		return "", err
	}
	st, ok := roles["jobs"]
	if !ok || !st.Ready || !st.Verified {
		return "", fmt.Errorf("jobs storage is not ready/verified")
	}
	return st.Path, nil
}

func ValidID(id string) bool {
	if id == "" || id == "." || id == ".." || strings.ContainsRune(id, os.PathSeparator) {
		return false
	}
	return filepath.Base(id) == id
}

// validID is kept for backward-compatible package tests.
func validID(id string) bool { return ValidID(id) }

func metadataMap(path string) map[string]any {
	b, err := os.ReadFile(filepath.Join(path, "labio-job.json"))
	if err != nil {
		return nil
	}
	var m map[string]any
	if json.Unmarshal(b, &m) != nil {
		return nil
	}
	return m
}

func enrich(j *Job, m map[string]any) {
	if m == nil {
		return
	}
	j.Metadata = m
	if v, ok := m["status"].(string); ok {
		j.Status = v
	}
	if v, ok := m["tool"].(string); ok {
		j.Tool = v
	}
	if v, ok := m["workspace_id"].(string); ok {
		j.WorkspaceID = v
	}
	if v, ok := m["project_id"].(string); ok {
		j.ProjectID = v
	}
	if v, ok := m["created_at"].(string); ok {
		if t, err := time.Parse(time.RFC3339Nano, v); err == nil {
			j.CreatedAt = t
		}
	}
	if v, ok := m["threads"].(float64); ok {
		j.Threads = int(v)
	}
	if r, ok := m["resources"].(map[string]any); ok {
		if v, ok := r["threads"].(float64); ok {
			j.Threads = int(v)
		}
	}
	// Backward compatibility with self-test metadata from v0.3.x.
	if j.CreatedAt.IsZero() {
		if v, ok := m["started_at"].(string); ok {
			if t, err := time.Parse(time.RFC3339Nano, v); err == nil {
				j.CreatedAt = t
			}
		}
	}
}

func List(dataDir string) ([]Job, error) {
	root, err := Root(dataDir)
	if err != nil {
		return nil, err
	}
	entries, err := os.ReadDir(root)
	if err != nil {
		return nil, err
	}
	out := make([]Job, 0)
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		fi, err := e.Info()
		if err != nil {
			continue
		}
		p := filepath.Join(root, e.Name())
		j := Job{ID: e.Name(), Path: p, ModTime: fi.ModTime().UTC()}
		enrich(&j, metadataMap(p))
		out = append(out, j)
	}
	sort.Slice(out, func(i, j int) bool {
		ti, tj := out[i].CreatedAt, out[j].CreatedAt
		if ti.IsZero() {
			ti = out[i].ModTime
		}
		if tj.IsZero() {
			tj = out[j].ModTime
		}
		return ti.After(tj)
	})
	return out, nil
}

func Get(dataDir, id string) (Job, error) {
	if !ValidID(id) {
		return Job{}, fmt.Errorf("invalid job id")
	}
	root, err := Root(dataDir)
	if err != nil {
		return Job{}, err
	}
	p := filepath.Join(root, id)
	fi, err := os.Stat(p)
	if err != nil {
		return Job{}, err
	}
	if !fi.IsDir() {
		return Job{}, fmt.Errorf("job is not a directory")
	}
	j := Job{ID: id, Path: p, ModTime: fi.ModTime().UTC()}
	entries, err := os.ReadDir(p)
	if err != nil {
		return Job{}, err
	}
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		efi, err := e.Info()
		if err != nil {
			continue
		}
		j.Files = append(j.Files, File{Name: e.Name(), Size: efi.Size(), ModTime: efi.ModTime().UTC()})
	}
	sort.Slice(j.Files, func(i, k int) bool { return j.Files[i].Name < j.Files[k].Name })
	enrich(&j, metadataMap(p))
	return j, nil
}

func ReadLog(dataDir, id string, tailBytes int64) ([]byte, error) {
	if !ValidID(id) {
		return nil, fmt.Errorf("invalid job id")
	}
	root, err := Root(dataDir)
	if err != nil {
		return nil, err
	}
	path := filepath.Join(root, id, "fastp.log")
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	fi, err := f.Stat()
	if err != nil {
		return nil, err
	}
	if tailBytes <= 0 {
		tailBytes = 64 << 10
	}
	start := fi.Size() - tailBytes
	if start < 0 {
		start = 0
	}
	if _, err := f.Seek(start, 0); err != nil {
		return nil, err
	}
	b := make([]byte, fi.Size()-start)
	n, err := f.Read(b)
	if err != nil && n == 0 {
		return nil, err
	}
	return b[:n], nil
}
