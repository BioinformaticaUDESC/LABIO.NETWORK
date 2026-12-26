package remote

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"log"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/BioinformaticaUDESC/labio-server/internal/backend"
	"github.com/BioinformaticaUDESC/labio-server/internal/config"
	"github.com/BioinformaticaUDESC/labio-server/internal/identity"
	"github.com/BioinformaticaUDESC/labio-server/internal/jobengine"
	"github.com/BioinformaticaUDESC/labio-server/internal/workspace"
)

type Worker struct {
	Config  config.Config
	Version string
	Jobs    *jobengine.Engine
	Store   *Store
}

func (w Worker) Run(ctx context.Context) {
	if w.Jobs == nil || w.Store == nil {
		return
	}
	ticker := time.NewTicker(5 * time.Second)
	defer ticker.Stop()
	w.once()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			w.once()
		}
	}
}

func (w Worker) once() {
	cred, err := identity.LoadCredentials(w.Config.DataDir)
	if errors.Is(err, os.ErrNotExist) {
		return
	}
	if err != nil {
		log.Printf("remote jobs: credentials: %v", err)
		return
	}
	client := backend.New(w.Config.APIBaseURL)
	for _, m := range w.Store.List() {
		w.syncMapping(client, cred, m)
	}
	// Experimental safety gate: existing mappings may
	// be synchronized, but no new remote work is admitted
	// until authorization and runtime isolation are complete.
	if !newRemoteJobsEnabled() {
		return
	}

	jobs, err := client.ListRemoteJobs(cred.AccessToken, cred.ServerID)
	if err != nil {
		var he *backend.HTTPError
		if errors.As(err, &he) && he.StatusCode == 404 {
			return
		}
		log.Printf("remote jobs: poll: %v", err)
		return
	}
	for _, rj := range jobs {
		if rj.ServerID != "" && rj.ServerID != cred.ServerID {
			continue
		}
		if _, ok := w.Store.Get(rj.ID); ok {
			continue
		}
		w.acceptNew(client, cred, rj)
	}
}

func (w Worker) acceptNew(client *backend.Client, cred identity.Credentials, rj backend.RemoteJob) {
	if !newRemoteJobsEnabled() {
		return
	}

	if rj.ID == "" {
		return
	}
	fail := func(msg string) {
		_ = client.FailRemoteJob(cred.AccessToken, rj.ID, backend.RemoteJobUpdate{ServerID: cred.ServerID, Status: "rejected", Error: msg, Time: time.Now().UTC()})
	}
	if rj.Tool != "fastp" {
		fail("tool is not enabled for remote execution in v0.5.1")
		return
	}

	input, err := w.resolveInput(rj)
	if err != nil {
		fail(err.Error())
		return
	}
	if err := w.validateObjectURL(input.DownloadURL); err != nil {
		fail("input URL rejected: " + err.Error())
		return
	}
	if !input.ExpiresAt.IsZero() && time.Now().UTC().After(input.ExpiresAt) {
		fail("input signed URL has expired")
		return
	}

	ws, project := rj.WorkspaceID, rj.ProjectID
	if ws == "" {
		ws = "remote"
	}
	if project == "" {
		project = "default"
	}
	if !workspace.ValidID(ws) || !workspace.ValidID(project) {
		fail("invalid workspace/project id")
		return
	}

	storageBytes := rj.Resources.StorageBytes
	if storageBytes == 0 {
		storageBytes = 4 << 30
	}
	maxInput := int64(storageBytes / 2)
	if maxInput < 1<<20 {
		maxInput = 1 << 20
	}
	if input.SizeBytes > 0 && input.SizeBytes > maxInput {
		fail("declared input size exceeds requested job storage safety limit")
		return
	}

	data, err := client.DownloadRemoteInput(input.DownloadURL, maxInput)
	if err != nil {
		fail("input download failed: " + err.Error())
		return
	}
	if input.SizeBytes > 0 && int64(len(data)) != input.SizeBytes {
		fail(fmt.Sprintf("input size mismatch: got %d expected %d", len(data), input.SizeBytes))
		return
	}
	if input.SHA256 != "" {
		got := fmt.Sprintf("%x", sha256.Sum256(data))
		if !strings.EqualFold(got, input.SHA256) {
			fail("input SHA-256 mismatch")
			return
		}
	}

	name := input.Name
	if name == "" {
		name = "input.fastq"
	}
	meta, err := w.Jobs.SubmitFastp(bytes.NewReader(data), jobengine.FastpRequest{
		Threads: rj.Resources.Threads, MemoryBytes: rj.Resources.MemoryBytes, StorageBytes: storageBytes,
		InputName: name, WorkspaceID: ws, ProjectID: project,
	})
	if err != nil {
		fail("local submission rejected: " + err.Error())
		return
	}

	rj.WorkspaceID, rj.ProjectID = ws, project
	mapping := Mapping{RemoteJobID: rj.ID, LocalJobID: meta.ID, RemoteJob: rj, BackendURL: strings.TrimRight(w.Config.APIBaseURL, "/"), ServerID: cred.ServerID, LastLocalStatus: meta.Status}
	if err := w.Store.Put(mapping); err != nil {
		log.Printf("remote jobs: persist mapping %s: %v", rj.ID, err)
		return
	}
	upd := backend.RemoteJobUpdate{ServerID: cred.ServerID, LocalJobID: meta.ID, Status: "accepted", Time: time.Now().UTC()}
	if err := client.AcceptRemoteJob(cred.AccessToken, rj.ID, upd); err == nil {
		mapping.Accepted = true
		_ = w.Store.Put(mapping)
	} else {
		log.Printf("remote jobs: accept callback %s: %v", rj.ID, err)
	}
}

func (w Worker) resolveInput(rj backend.RemoteJob) (backend.RemoteInput, error) {
	if len(rj.Inputs) > 0 {
		if len(rj.Inputs) != 1 {
			return backend.RemoteInput{}, errors.New("fastp v0.5.1 requires exactly one remote input")
		}
		in := rj.Inputs[0]
		if strings.TrimSpace(in.DownloadURL) == "" {
			return backend.RemoteInput{}, errors.New("remote input has no download_url")
		}
		return in, nil
	}
	if strings.TrimSpace(rj.InputURL) == "" {
		return backend.RemoteInput{}, errors.New("remote job has no input")
	}
	return backend.RemoteInput{Name: rj.InputName, DownloadURL: rj.InputURL}, nil
}

func (w Worker) validateObjectURL(raw string) error {
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") {
		return errors.New("URL must use http or https")
	}
	allowed := []string{w.Config.APIBaseURL}
	allowed = append(allowed, w.Config.TrustedObjectStorageOrigins...)
	for _, rawAllowed := range allowed {
		a, err := url.Parse(strings.TrimSpace(rawAllowed))
		if err == nil && strings.EqualFold(u.Scheme, a.Scheme) && strings.EqualFold(u.Host, a.Host) {
			return nil
		}
	}
	return errors.New("origin is not the configured backend or a trusted object-storage origin")
}

func (w Worker) syncMapping(client *backend.Client, cred identity.Credentials, m Mapping) {
	// v0.5.1 binds persisted mappings to the backend/server that created them.
	// Legacy mappings without this binding are not replayed across a re-registration.
	if m.BackendURL == "" || m.ServerID == "" {
		return
	}
	if strings.TrimRight(m.BackendURL, "/") != strings.TrimRight(w.Config.APIBaseURL, "/") || m.ServerID != cred.ServerID {
		return
	}
	meta, err := w.Jobs.Status(m.LocalJobID)
	if err != nil {
		if !m.TerminalReported {
			_ = client.FailRemoteJob(cred.AccessToken, m.RemoteJobID, backend.RemoteJobUpdate{ServerID: cred.ServerID, LocalJobID: m.LocalJobID, Status: "failed", Error: "local job state missing: " + err.Error(), Time: time.Now().UTC()})
		}
		return
	}
	if !m.Accepted {
		if err := client.AcceptRemoteJob(cred.AccessToken, m.RemoteJobID, backend.RemoteJobUpdate{ServerID: cred.ServerID, LocalJobID: m.LocalJobID, Status: "accepted", Time: time.Now().UTC()}); err == nil {
			m.Accepted = true
		}
	}
	if meta.Status != m.LastLocalStatus && !isTerminal(meta.Status) {
		if err := client.ProgressRemoteJob(cred.AccessToken, m.RemoteJobID, backend.RemoteJobUpdate{ServerID: cred.ServerID, LocalJobID: m.LocalJobID, Status: meta.Status, Time: time.Now().UTC()}); err != nil {
			log.Printf("remote jobs: progress callback %s: %v", m.RemoteJobID, err)
		}
		m.LastLocalStatus = meta.Status
		_ = w.Store.Put(m)
	}
	if m.TerminalReported || !isTerminal(meta.Status) {
		return
	}

	upd := backend.RemoteJobUpdate{ServerID: cred.ServerID, LocalJobID: m.LocalJobID, Status: meta.Status, Time: time.Now().UTC()}
	if meta.Status == jobengine.StatusCompleted {
		if meta.WorkspaceID != "" && meta.ProjectID != "" {
			manifest, manifestErr := workspace.GetJob(w.Config.DataDir, meta.WorkspaceID, meta.ProjectID, meta.ID)
			if manifestErr == nil {
				upd.Result = map[string]any{"workspace_id": meta.WorkspaceID, "project_id": meta.ProjectID, "manifest": manifest}
				if len(m.RemoteJob.Outputs) > 0 {
					uploaded, upErr := w.uploadOutputs(client, meta, manifest, m.RemoteJob.Outputs)
					if upErr != nil {
						upd.Status, upd.Error = "failed", "result upload failed: "+upErr.Error()
						if err := client.FailRemoteJob(cred.AccessToken, m.RemoteJobID, upd); err == nil {
							m.TerminalReported = true
							m.LastLocalStatus = meta.Status
							_ = w.Store.Put(m)
						}
						return
					}
					upd.Uploaded = uploaded
				}
			}
		}
		err = client.CompleteRemoteJob(cred.AccessToken, m.RemoteJobID, upd)
	} else {
		upd.Error = meta.Error
		err = client.FailRemoteJob(cred.AccessToken, m.RemoteJobID, upd)
	}
	if err != nil {
		log.Printf("remote jobs: terminal callback %s: %v", m.RemoteJobID, err)
		return
	}
	m.TerminalReported = true
	m.LastLocalStatus = meta.Status
	_ = w.Store.Put(m)
}

func (w Worker) uploadOutputs(client *backend.Client, meta jobengine.Metadata, manifest workspace.Manifest, specs []backend.RemoteOutput) ([]backend.UploadedArtifact, error) {
	if meta.WorkspacePath == "" {
		return nil, errors.New("workspace path is missing")
	}
	paths := map[string]string{"manifest.json": filepath.Join(meta.WorkspacePath, "manifest.json")}
	for _, a := range manifest.Outputs {
		paths[a.Name] = filepath.Join(meta.WorkspacePath, a.RelativePath)
	}
	uploaded := make([]backend.UploadedArtifact, 0, len(specs))
	for _, spec := range specs {
		if spec.Name == "" || spec.UploadURL == "" {
			return nil, errors.New("invalid remote output specification")
		}
		if !spec.ExpiresAt.IsZero() && time.Now().UTC().After(spec.ExpiresAt) {
			return nil, fmt.Errorf("upload URL for %s has expired", spec.Name)
		}
		if err := w.validateObjectURL(spec.UploadURL); err != nil {
			return nil, fmt.Errorf("upload URL for %s rejected: %w", spec.Name, err)
		}
		path, ok := paths[spec.Name]
		if !ok {
			return nil, fmt.Errorf("requested output %s was not produced", spec.Name)
		}
		up, err := client.UploadRemoteFile(spec.UploadURL, path)
		if err != nil {
			return nil, fmt.Errorf("upload %s: %w", spec.Name, err)
		}
		up.Name = spec.Name
		uploaded = append(uploaded, up)
	}
	return uploaded, nil
}

func isTerminal(s string) bool {
	switch s {
	case jobengine.StatusCompleted, jobengine.StatusFailed, jobengine.StatusCancelled, jobengine.StatusRejected:
		return true
	default:
		return false
	}
}
func (w Worker) String() string { return fmt.Sprintf("remote worker backend=%s", w.Config.APIBaseURL) }
