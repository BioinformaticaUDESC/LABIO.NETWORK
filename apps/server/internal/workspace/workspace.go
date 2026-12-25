package workspace

import (
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"syscall"
	"time"

	"github.com/BioinformaticaUDESC/labio-server/internal/storage"
)

const SchemaVersion = 1

type Artifact struct {
	Name         string `json:"name"`
	Kind         string `json:"kind"`
	SizeBytes    int64  `json:"size_bytes"`
	SHA256       string `json:"sha256"`
	RelativePath string `json:"relative_path"`
}

type Manifest struct {
	SchemaVersion int        `json:"schema_version"`
	WorkspaceID   string     `json:"workspace_id"`
	ProjectID     string     `json:"project_id"`
	JobID         string     `json:"job_id"`
	Tool          string     `json:"tool"`
	Status        string     `json:"status"`
	JobPath       string     `json:"job_path"`
	UpdatedAt     time.Time  `json:"updated_at"`
	Inputs        []Artifact `json:"inputs,omitempty"`
	Outputs       []Artifact `json:"outputs,omitempty"`
}

type Workspace struct {
	ID         string    `json:"id"`
	Path       string    `json:"path"`
	ModifiedAt time.Time `json:"modified_at"`
}

type Project struct {
	ID          string    `json:"id"`
	WorkspaceID string    `json:"workspace_id"`
	Path        string    `json:"path"`
	ModifiedAt  time.Time `json:"modified_at"`
}

type JobRef struct {
	ID        string    `json:"id"`
	Tool      string    `json:"tool,omitempty"`
	Status    string    `json:"status,omitempty"`
	UpdatedAt time.Time `json:"updated_at,omitempty"`
	Manifest  string    `json:"manifest"`
}

func ValidID(id string) bool {
	id = strings.TrimSpace(id)
	if id == "" || len(id) > 64 || id == "." || id == ".." {
		return false
	}
	for i, r := range id {
		ok := (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '-' || r == '_' || r == '.'
		if !ok || (i == 0 && (r == '-' || r == '.')) {
			return false
		}
	}
	return !strings.Contains(id, "..")
}

func Root(dataDir string) (string, error) {
	roles, err := storage.RoleStatuses(dataDir)
	if err != nil {
		return "", err
	}
	st, ok := roles["workspace"]
	if !ok || !st.Ready || !st.Verified {
		reason := st.Reason
		if reason == "" {
			reason = "workspace storage is not configured"
		}
		return "", fmt.Errorf("workspace storage is not ready/verified: %s", reason)
	}
	return st.Path, nil
}

func workspacePath(root, id string) string { return filepath.Join(root, "workspaces", id) }
func projectPath(root, workspaceID, projectID string) string {
	return filepath.Join(workspacePath(root, workspaceID), "projects", projectID)
}
func jobPath(root, workspaceID, projectID, jobID string) string {
	return filepath.Join(projectPath(root, workspaceID, projectID), "jobs", jobID)
}

func EnsureWorkspace(dataDir, id string) (Workspace, error) {
	if !ValidID(id) {
		return Workspace{}, errors.New("invalid workspace id: use 1-64 letters, numbers, '.', '_' or '-'")
	}
	root, err := Root(dataDir)
	if err != nil {
		return Workspace{}, err
	}
	p := workspacePath(root, id)
	if err := os.MkdirAll(filepath.Join(p, "projects"), 0o750); err != nil {
		return Workspace{}, err
	}
	fi, err := os.Stat(p)
	if err != nil {
		return Workspace{}, err
	}
	return Workspace{ID: id, Path: p, ModifiedAt: fi.ModTime().UTC()}, nil
}

func EnsureProject(dataDir, workspaceID, projectID string) (Project, error) {
	if !ValidID(projectID) {
		return Project{}, errors.New("invalid project id: use 1-64 letters, numbers, '.', '_' or '-'")
	}
	ws, err := EnsureWorkspace(dataDir, workspaceID)
	if err != nil {
		return Project{}, err
	}
	root, err := Root(dataDir)
	if err != nil {
		return Project{}, err
	}
	p := projectPath(root, ws.ID, projectID)
	if err := os.MkdirAll(filepath.Join(p, "jobs"), 0o750); err != nil {
		return Project{}, err
	}
	fi, err := os.Stat(p)
	if err != nil {
		return Project{}, err
	}
	return Project{ID: projectID, WorkspaceID: ws.ID, Path: p, ModifiedAt: fi.ModTime().UTC()}, nil
}

func List(dataDir string) ([]Workspace, error) {
	root, err := Root(dataDir)
	if err != nil {
		return nil, err
	}
	base := filepath.Join(root, "workspaces")
	if err := os.MkdirAll(base, 0o750); err != nil {
		return nil, err
	}
	entries, err := os.ReadDir(base)
	if err != nil {
		return nil, err
	}
	out := []Workspace{}
	for _, e := range entries {
		if !e.IsDir() || !ValidID(e.Name()) {
			continue
		}
		fi, err := e.Info()
		if err != nil {
			continue
		}
		out = append(out, Workspace{ID: e.Name(), Path: filepath.Join(base, e.Name()), ModifiedAt: fi.ModTime().UTC()})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out, nil
}

func Get(dataDir, id string) (Workspace, error) {
	if !ValidID(id) {
		return Workspace{}, errors.New("invalid workspace id")
	}
	root, err := Root(dataDir)
	if err != nil {
		return Workspace{}, err
	}
	p := workspacePath(root, id)
	fi, err := os.Stat(p)
	if err != nil {
		return Workspace{}, err
	}
	if !fi.IsDir() {
		return Workspace{}, errors.New("workspace is not a directory")
	}
	return Workspace{ID: id, Path: p, ModifiedAt: fi.ModTime().UTC()}, nil
}

func ListProjects(dataDir, workspaceID string) ([]Project, error) {
	if !ValidID(workspaceID) {
		return nil, errors.New("invalid workspace id")
	}
	root, err := Root(dataDir)
	if err != nil {
		return nil, err
	}
	base := filepath.Join(workspacePath(root, workspaceID), "projects")
	entries, err := os.ReadDir(base)
	if err != nil {
		return nil, err
	}
	out := []Project{}
	for _, e := range entries {
		if !e.IsDir() || !ValidID(e.Name()) {
			continue
		}
		fi, err := e.Info()
		if err != nil {
			continue
		}
		out = append(out, Project{ID: e.Name(), WorkspaceID: workspaceID, Path: filepath.Join(base, e.Name()), ModifiedAt: fi.ModTime().UTC()})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out, nil
}

func ListJobs(dataDir, workspaceID, projectID string) ([]JobRef, error) {
	if !ValidID(workspaceID) || !ValidID(projectID) {
		return nil, errors.New("invalid workspace/project id")
	}
	root, err := Root(dataDir)
	if err != nil {
		return nil, err
	}
	base := filepath.Join(projectPath(root, workspaceID, projectID), "jobs")
	entries, err := os.ReadDir(base)
	if err != nil {
		return nil, err
	}
	out := []JobRef{}
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		mp := filepath.Join(base, e.Name(), "manifest.json")
		ref := JobRef{ID: e.Name(), Manifest: mp}
		b, err := os.ReadFile(mp)
		if err == nil {
			var m Manifest
			if json.Unmarshal(b, &m) == nil {
				ref.Tool, ref.Status, ref.UpdatedAt = m.Tool, m.Status, m.UpdatedAt
			}
		}
		out = append(out, ref)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].UpdatedAt.After(out[j].UpdatedAt) })
	return out, nil
}

func GetJob(dataDir, workspaceID, projectID, jobID string) (Manifest, error) {
	if !ValidID(workspaceID) || !ValidID(projectID) || !ValidID(jobID) {
		return Manifest{}, errors.New("invalid workspace/project/job id")
	}
	root, err := Root(dataDir)
	if err != nil {
		return Manifest{}, err
	}
	b, err := os.ReadFile(filepath.Join(jobPath(root, workspaceID, projectID, jobID), "manifest.json"))
	if err != nil {
		return Manifest{}, err
	}
	var m Manifest
	if err := json.Unmarshal(b, &m); err != nil {
		return Manifest{}, err
	}
	return m, nil
}

func SyncJob(dataDir, workspaceID, projectID, jobID, tool, status, sourceDir string, inputNames, outputNames []string) (Manifest, error) {
	if !ValidID(jobID) {
		return Manifest{}, errors.New("invalid job id")
	}
	if _, err := EnsureProject(dataDir, workspaceID, projectID); err != nil {
		return Manifest{}, err
	}
	root, err := Root(dataDir)
	if err != nil {
		return Manifest{}, err
	}
	dest := jobPath(root, workspaceID, projectID, jobID)
	inDir, outDir := filepath.Join(dest, "inputs"), filepath.Join(dest, "outputs")
	if err := os.MkdirAll(inDir, 0o750); err != nil {
		return Manifest{}, err
	}
	if err := os.MkdirAll(outDir, 0o750); err != nil {
		return Manifest{}, err
	}
	m := Manifest{SchemaVersion: SchemaVersion, WorkspaceID: workspaceID, ProjectID: projectID, JobID: jobID, Tool: tool, Status: status, JobPath: sourceDir, UpdatedAt: time.Now().UTC()}
	for _, name := range inputNames {
		if a, err := linkArtifact(sourceDir, inDir, name, "input"); err == nil {
			m.Inputs = append(m.Inputs, a)
		} else if !os.IsNotExist(err) {
			return Manifest{}, err
		}
	}
	for _, name := range outputNames {
		if a, err := linkArtifact(sourceDir, outDir, name, "output"); err == nil {
			m.Outputs = append(m.Outputs, a)
		} else if !os.IsNotExist(err) {
			return Manifest{}, err
		}
	}
	b, err := json.MarshalIndent(m, "", "  ")
	if err != nil {
		return Manifest{}, err
	}
	tmp := filepath.Join(dest, "manifest.json.tmp")
	final := filepath.Join(dest, "manifest.json")
	if err := os.WriteFile(tmp, append(b, '\n'), 0o640); err != nil {
		return Manifest{}, err
	}
	if err := os.Rename(tmp, final); err != nil {
		return Manifest{}, err
	}
	return m, nil
}

func linkArtifact(sourceDir, destDir, name, kind string) (Artifact, error) {
	if filepath.Base(name) != name || name == "" {
		return Artifact{}, errors.New("invalid artifact name")
	}
	src := filepath.Join(sourceDir, name)
	fi, err := os.Stat(src)
	if err != nil {
		return Artifact{}, err
	}
	if !fi.Mode().IsRegular() {
		return Artifact{}, fmt.Errorf("artifact %s is not a regular file", name)
	}
	dst := filepath.Join(destDir, name)
	if dfi, err := os.Stat(dst); err == nil {
		if os.SameFile(fi, dfi) {
			sum, err := fileSHA256(src)
			if err != nil {
				return Artifact{}, err
			}
			return Artifact{Name: name, Kind: kind, SizeBytes: fi.Size(), SHA256: sum, RelativePath: filepath.Join(kind+"s", name)}, nil
		}
		_ = os.Remove(dst)
	}
	if err := os.Link(src, dst); err != nil {
		var linkErr *os.LinkError
		if errors.As(err, &linkErr) && errors.Is(linkErr.Err, syscall.EXDEV) {
			if err := copyFile(src, dst, fi.Mode().Perm()); err != nil {
				return Artifact{}, err
			}
		} else {
			return Artifact{}, err
		}
	}
	sum, err := fileSHA256(src)
	if err != nil {
		return Artifact{}, err
	}
	return Artifact{Name: name, Kind: kind, SizeBytes: fi.Size(), SHA256: sum, RelativePath: filepath.Join(kind+"s", name)}, nil
}

func fileSHA256(path string) (string, error) {
	f, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer f.Close()
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return "", err
	}
	return fmt.Sprintf("%x", h.Sum(nil)), nil
}

func copyFile(src, dst string, mode os.FileMode) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.OpenFile(dst, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, mode&0o640)
	if err != nil {
		return err
	}
	_, cpErr := io.Copy(out, in)
	closeErr := out.Close()
	if cpErr != nil {
		return cpErr
	}
	return closeErr
}
