package tools

import (
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"strings"
	"time"
)

type Container struct {
	Provider string `json:"provider"` // biocontainers | upstream | labio
	Package  string `json:"package,omitempty"`
	Image    string `json:"image,omitempty"` // fully pinned/approved source, e.g. docker://quay.io/...:tag
	Version  string `json:"version,omitempty"`
}

type Accelerators struct {
	CPU  bool `json:"cpu"`
	CUDA bool `json:"cuda,omitempty"`
	ROCm bool `json:"rocm,omitempty"`
}

type Tool struct {
	ID           string       `json:"id"`
	Name         string       `json:"name"`
	Executables  []string     `json:"executables,omitempty"`
	Probe        []string     `json:"probe,omitempty"`
	Category     string       `json:"category"`
	Enabled      bool         `json:"enabled"`
	OpenSource   bool         `json:"open_source"`
	Homepage     string       `json:"homepage,omitempty"`
	Container    Container    `json:"container"`
	Accelerators Accelerators `json:"accelerators"`
}

type Manifest struct {
	Version int    `json:"version"`
	Tools   []Tool `json:"tools"`
}

type Status struct {
	Tool      Tool   `json:"tool"`
	Available bool   `json:"available"`
	Path      string `json:"path,omitempty"`
	Source    string `json:"source,omitempty"` // host | container-cache
}

func Load(path string) (Manifest, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return Manifest{}, err
	}
	var m Manifest
	if err := json.Unmarshal(b, &m); err != nil {
		return Manifest{}, err
	}
	return m, nil
}

func Detect(m Manifest) []Status {
	result := make([]Status, 0, len(m.Tools))
	for _, t := range m.Tools {
		s := Status{Tool: t}
		if t.Enabled {
			for _, exe := range t.Executables {
				if p, err := exec.LookPath(exe); err == nil {
					s.Available, s.Path, s.Source = true, p, "host"
					break
				}
			}
			if !s.Available && len(t.Probe) > 0 {
				ctx, cancel := context.WithTimeout(
					context.Background(), 5*time.Second,
				)
				cmd := exec.CommandContext(
					ctx, t.Probe[0], t.Probe[1:]...,
				)
				err := cmd.Run()
				cancel()

				if err == nil {
					s.Available, s.Path, s.Source = true, strings.Join(t.Probe, " "), "host"
				}
			}
		}
		result = append(result, s)
	}
	return result
}

func Version(executable string) string {
	candidates := [][]string{{"--version"}, {"-version"}, {"version"}}
	for _, args := range candidates {
		ctx, cancel := context.WithTimeout(
			context.Background(), 5*time.Second,
		)
		cmd := exec.CommandContext(ctx, executable, args...)
		b, err := cmd.CombinedOutput()
		cancel()
		if err == nil && len(b) > 0 {
			line := strings.Split(strings.TrimSpace(string(b)), "\n")[0]
			if len(line) > 140 {
				line = line[:140]
			}
			return line
		}
	}
	return ""
}
