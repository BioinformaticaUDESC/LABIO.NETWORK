package remote

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"sort"
	"sync"
	"time"

	"github.com/BioinformaticaUDESC/labio-server/internal/backend"
)

type Mapping struct {
	RemoteJobID      string            `json:"remote_job_id"`
	LocalJobID       string            `json:"local_job_id"`
	RemoteJob        backend.RemoteJob `json:"remote_job,omitempty"`
	BackendURL       string            `json:"backend_url,omitempty"`
	ServerID         string            `json:"server_id,omitempty"`
	Accepted         bool              `json:"accepted"`
	TerminalReported bool              `json:"terminal_reported"`
	LastLocalStatus  string            `json:"last_local_status,omitempty"`
	UpdatedAt        time.Time         `json:"updated_at"`
}

type Store struct {
	path string
	mu   sync.Mutex
	m    map[string]Mapping
}

func Open(dataDir string) (*Store, error) {
	s := &Store{path: filepath.Join(dataDir, "remote-jobs.json"), m: map[string]Mapping{}}
	b, err := os.ReadFile(s.path)
	if errors.Is(err, os.ErrNotExist) {
		return s, nil
	}
	if err != nil {
		return nil, err
	}
	var items []Mapping
	if err := json.Unmarshal(b, &items); err != nil {
		return nil, err
	}
	for _, v := range items {
		if v.RemoteJobID != "" && v.LocalJobID != "" {
			s.m[v.RemoteJobID] = v
		}
	}
	return s, nil
}

func (s *Store) Get(remoteID string) (Mapping, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	v, ok := s.m[remoteID]
	return v, ok
}

func (s *Store) Put(v Mapping) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	v.UpdatedAt = time.Now().UTC()
	s.m[v.RemoteJobID] = v
	return s.saveLocked()
}

func (s *Store) List() []Mapping {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]Mapping, 0, len(s.m))
	for _, v := range s.m {
		out = append(out, v)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].UpdatedAt.After(out[j].UpdatedAt) })
	return out
}

func (s *Store) saveLocked() error {
	if err := os.MkdirAll(filepath.Dir(s.path), 0o750); err != nil {
		return err
	}
	items := make([]Mapping, 0, len(s.m))
	for _, v := range s.m {
		items = append(items, v)
	}
	sort.Slice(items, func(i, j int) bool { return items[i].RemoteJobID < items[j].RemoteJobID })
	b, err := json.MarshalIndent(items, "", "  ")
	if err != nil {
		return err
	}
	tmp := s.path + ".tmp"
	if err := os.WriteFile(tmp, append(b, '\n'), 0o640); err != nil {
		return err
	}
	return os.Rename(tmp, s.path)
}
