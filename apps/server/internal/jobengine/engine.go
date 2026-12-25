package jobengine

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/BioinformaticaUDESC/labio-server/internal/containers"
	"github.com/BioinformaticaUDESC/labio-server/internal/jobs"
	"github.com/BioinformaticaUDESC/labio-server/internal/resources"
	"github.com/BioinformaticaUDESC/labio-server/internal/storage"
	"github.com/BioinformaticaUDESC/labio-server/internal/tools"
	"github.com/BioinformaticaUDESC/labio-server/internal/workspace"
)

type runningJob struct {
	resources Resources
	cancel    context.CancelFunc
}

type Engine struct {
	dataDir       string
	toolsManifest string
	mu            sync.Mutex
	queue         []string
	running       map[string]runningJob
	wake          chan struct{}
}

func New(dataDir, toolsManifest string) *Engine {
	return &Engine{dataDir: dataDir, toolsManifest: toolsManifest, running: map[string]runningJob{}, wake: make(chan struct{}, 1)}
}

func (e *Engine) Start(ctx context.Context) error {
	if err := e.recover(); err != nil {
		return err
	}
	go e.loop(ctx)
	e.signal()
	return nil
}

func (e *Engine) signal() {
	select {
	case e.wake <- struct{}{}:
	default:
	}
}

func (e *Engine) recover() error {
	root, err := jobs.Root(e.dataDir)
	if err != nil {
		// A fresh server may not have the jobs storage role configured yet.
		// Keep the daemon online for administration; submissions will be rejected
		// until verified jobs storage is available.
		return nil
	}
	entries, err := os.ReadDir(root)
	if err != nil {
		return err
	}
	for _, ent := range entries {
		if !ent.IsDir() {
			continue
		}
		m, err := e.load(ent.Name())
		if err != nil || m.Kind != "managed" {
			continue
		}
		switch m.Status {
		case StatusQueued:
			e.queue = append(e.queue, m.ID)
		case StatusPreparing, StatusRunning:
			now := time.Now().UTC()
			code := -1
			m.Status, m.FinishedAt, m.ExitCode, m.Error = StatusFailed, &now, &code, "daemon restarted during job execution"
			_ = e.save(m)
			_ = e.syncWorkspace(m)
		}
	}
	sort.Strings(e.queue)
	return nil
}

func (e *Engine) loop(ctx context.Context) {
	ticker := time.NewTicker(500 * time.Millisecond)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			e.mu.Lock()
			for _, r := range e.running {
				r.cancel()
			}
			e.mu.Unlock()
			return
		case <-e.wake:
			e.schedule(ctx)
		case <-ticker.C:
			e.schedule(ctx)
		}
	}
}

func (e *Engine) schedule(parent context.Context) {
	policy, err := resources.Load(e.dataDir)
	if err != nil || !policy.Configured {
		return
	}
	for {
		e.mu.Lock()
		idx := e.firstRunnableLocked(policy)
		if idx < 0 {
			e.mu.Unlock()
			return
		}
		id := e.queue[idx]
		e.queue = append(e.queue[:idx], e.queue[idx+1:]...)
		m, err := e.load(id)
		if err != nil {
			e.mu.Unlock()
			continue
		}
		ctx, cancel := context.WithCancel(parent)
		e.running[id] = runningJob{resources: m.Resources, cancel: cancel}
		m.Status = StatusPreparing
		_ = e.save(m)
		_ = e.syncWorkspace(m)
		e.mu.Unlock()
		go e.run(ctx, id)
	}
}

func canRun(p resources.Policy, runningCount int, used, req Resources) bool {
	if p.MaxConcurrentJobs <= 0 || runningCount >= p.MaxConcurrentJobs {
		return false
	}
	return used.Threads+req.Threads <= p.CPUThreads &&
		used.MemoryBytes+req.MemoryBytes <= p.MemoryBytes &&
		used.StorageBytes+req.StorageBytes <= p.StorageBytes
}

func (e *Engine) firstRunnableLocked(p resources.Policy) int {
	used := Resources{}
	for _, r := range e.running {
		used.Threads += r.resources.Threads
		used.MemoryBytes += r.resources.MemoryBytes
		used.StorageBytes += r.resources.StorageBytes
	}
	for i, id := range e.queue {
		m, err := e.load(id)
		if err != nil {
			continue
		}
		if canRun(p, len(e.running), used, m.Resources) {
			return i
		}
	}
	return -1
}

func (e *Engine) run(ctx context.Context, id string) {
	defer func() {
		e.mu.Lock()
		delete(e.running, id)
		e.mu.Unlock()
		e.signal()
	}()
	m, err := e.load(id)
	if err != nil {
		return
	}
	now := time.Now().UTC()
	m.Status, m.StartedAt = StatusRunning, &now
	_ = e.save(m)
	_ = e.syncWorkspace(m)

	exitCode, runErr := e.runFastp(ctx, &m)
	finished := time.Now().UTC()
	m.FinishedAt, m.ExitCode = &finished, &exitCode
	if errors.Is(ctx.Err(), context.Canceled) {
		m.Status, m.Error = StatusCancelled, "cancelled by administrator"
	} else if runErr != nil {
		m.Status, m.Error = StatusFailed, runErr.Error()
	} else {
		m.Status, m.Error = StatusCompleted, ""
	}
	_ = e.save(m)
	if syncErr := e.syncWorkspace(m); syncErr != nil && m.Status == StatusCompleted {
		m.Status = StatusFailed
		m.Error = "workspace publish failed: " + syncErr.Error()
		_ = e.save(m)
	}
}

func (e *Engine) SubmitFastp(input io.Reader, req FastpRequest) (Metadata, error) {
	policy, err := resources.Load(e.dataDir)
	if err != nil {
		return Metadata{}, err
	}
	if !policy.Configured {
		return Metadata{}, errors.New("resource policy is not configured")
	}
	if req.Threads <= 0 {
		req.Threads = 2
	}
	if req.MemoryBytes == 0 {
		req.MemoryBytes = 2 << 30
	}
	if req.StorageBytes == 0 {
		req.StorageBytes = 4 << 30
	}
	if strings.TrimSpace(req.WorkspaceID) == "" {
		req.WorkspaceID = "local"
	}
	if strings.TrimSpace(req.ProjectID) == "" {
		req.ProjectID = "default"
	}
	if !workspace.ValidID(req.WorkspaceID) || !workspace.ValidID(req.ProjectID) {
		return Metadata{}, errors.New("invalid workspace/project id")
	}
	if _, err := workspace.EnsureProject(e.dataDir, req.WorkspaceID, req.ProjectID); err != nil {
		return Metadata{}, err
	}
	res := Resources{Threads: req.Threads, MemoryBytes: req.MemoryBytes, StorageBytes: req.StorageBytes}
	if err := validateRequest(res, policy); err != nil {
		return Metadata{}, err
	}

	manifest, err := tools.Load(e.toolsManifest)
	if err != nil {
		return Metadata{}, err
	}
	tool, err := containers.FindTool(manifest, "fastp")
	if err != nil {
		return Metadata{}, err
	}
	img, err := containers.ImageFor(e.dataDir, tool)
	if err != nil {
		return Metadata{}, err
	}
	roles, err := storage.RoleStatuses(e.dataDir)
	if err != nil {
		return Metadata{}, err
	}
	jr := roles["jobs"]
	if !jr.Ready || !jr.Verified {
		return Metadata{}, fmt.Errorf("jobs storage is not ready/verified: %s", jr.Reason)
	}
	if req.StorageBytes > jr.FreeBytes {
		return Metadata{}, fmt.Errorf("job storage reservation exceeds currently free jobs storage")
	}

	name := strings.ToLower(strings.TrimSpace(req.InputName))
	gz := strings.HasSuffix(name, ".fastq.gz") || strings.HasSuffix(name, ".fq.gz")
	if !(gz || strings.HasSuffix(name, ".fastq") || strings.HasSuffix(name, ".fq")) {
		return Metadata{}, errors.New("fastp input must end in .fastq, .fq, .fastq.gz, or .fq.gz")
	}
	id := "job-fastp-" + time.Now().UTC().Format("20060102T150405.000000000Z")
	work := filepath.Join(jr.Path, id)
	if err := os.MkdirAll(work, 0o750); err != nil {
		return Metadata{}, err
	}
	cleanup := true
	defer func() {
		if cleanup {
			_ = os.RemoveAll(work)
		}
	}()

	inputFile, outputFile := "input.fastq", "output.fastq"
	if gz {
		inputFile, outputFile = "input.fastq.gz", "output.fastq.gz"
	}
	dst, err := os.OpenFile(filepath.Join(work, inputFile), os.O_CREATE|os.O_WRONLY|os.O_EXCL, 0o640)
	if err != nil {
		return Metadata{}, err
	}
	maxInput := int64(req.StorageBytes / 2)
	if maxInput < 1<<20 {
		maxInput = 1 << 20
	}
	n, copyErr := io.Copy(dst, io.LimitReader(input, maxInput+1))
	closeErr := dst.Close()
	if copyErr != nil {
		return Metadata{}, copyErr
	}
	if closeErr != nil {
		return Metadata{}, closeErr
	}
	if n > maxInput {
		return Metadata{}, fmt.Errorf("input exceeds safe limit for requested job storage (%d bytes)", req.StorageBytes)
	}

	created := time.Now().UTC()
	m := Metadata{
		SchemaVersion: 1, Kind: "managed", ID: id, Tool: "fastp", Status: StatusQueued,
		Resources:   res,
		Container:   ContainerInfo{Runtime: img.Runtime, Path: img.Path, SHA256: img.SHA256, Source: img.Source},
		WorkspaceID: req.WorkspaceID, ProjectID: req.ProjectID,
		OriginalInput: filepath.Base(req.InputName), InputFile: inputFile, OutputFile: outputFile,
		JSONReport: "fastp.json", HTMLReport: "fastp.html", LogFile: "fastp.log", CreatedAt: created,
	}
	if err := e.save(m); err != nil {
		return Metadata{}, err
	}
	if err := e.syncWorkspace(m); err != nil {
		return Metadata{}, err
	}
	root, _ := workspace.Root(e.dataDir)
	m.WorkspacePath = filepath.Join(root, "workspaces", m.WorkspaceID, "projects", m.ProjectID, "jobs", m.ID)
	if err := e.save(m); err != nil {
		return Metadata{}, err
	}
	cleanup = false
	e.mu.Lock()
	e.queue = append(e.queue, id)
	e.mu.Unlock()
	e.signal()
	return m, nil
}

func (e *Engine) syncWorkspace(m Metadata) error {
	if m.WorkspaceID == "" || m.ProjectID == "" {
		return nil
	}
	root, err := jobs.Root(e.dataDir)
	if err != nil {
		return err
	}
	work := filepath.Join(root, m.ID)
	inputs := []string{}
	if m.InputFile != "" {
		inputs = append(inputs, m.InputFile)
	}
	outputs := []string{}
	for _, name := range []string{m.OutputFile, m.JSONReport, m.HTMLReport, m.LogFile} {
		if name != "" {
			outputs = append(outputs, name)
		}
	}
	_, err = workspace.SyncJob(e.dataDir, m.WorkspaceID, m.ProjectID, m.ID, m.Tool, m.Status, work, inputs, outputs)
	return err
}

func validateRequest(r Resources, p resources.Policy) error {
	if r.Threads < 1 || r.Threads > p.CPUThreads {
		return fmt.Errorf("threads must be between 1 and %d", p.CPUThreads)
	}
	if r.MemoryBytes < 1 || r.MemoryBytes > p.MemoryBytes {
		return fmt.Errorf("memory request exceeds shared policy")
	}
	if r.StorageBytes < 1 || r.StorageBytes > p.StorageBytes {
		return fmt.Errorf("storage request exceeds shared policy")
	}
	if r.GPU {
		return errors.New("fastp does not request GPU resources")
	}
	return nil
}

func (e *Engine) Cancel(id string) (Metadata, error) {
	m, err := e.load(id)
	if err != nil {
		return Metadata{}, err
	}
	e.mu.Lock()
	if r, ok := e.running[id]; ok {
		r.cancel()
		e.mu.Unlock()
		return m, nil
	}
	for i, q := range e.queue {
		if q == id {
			e.queue = append(e.queue[:i], e.queue[i+1:]...)
			e.mu.Unlock()
			now := time.Now().UTC()
			code := -1
			m.Status, m.FinishedAt, m.ExitCode, m.Error = StatusCancelled, &now, &code, "cancelled before execution"
			if err := e.save(m); err != nil {
				return Metadata{}, err
			}
			_ = e.syncWorkspace(m)
			return m, nil
		}
	}
	e.mu.Unlock()
	if m.Status == StatusCompleted || m.Status == StatusFailed || m.Status == StatusCancelled || m.Status == StatusRejected {
		return m, fmt.Errorf("job is already in terminal state %s", m.Status)
	}
	return m, errors.New("job is not queued or running")
}

func (e *Engine) Status(id string) (Metadata, error) { return e.load(id) }

func (e *Engine) AttachWorkspace(id, workspaceID, projectID string) (Metadata, error) {
	if !workspace.ValidID(workspaceID) || !workspace.ValidID(projectID) {
		return Metadata{}, errors.New("invalid workspace/project id")
	}
	m, err := e.load(id)
	if err != nil {
		return Metadata{}, err
	}
	if m.Status == StatusPreparing || m.Status == StatusRunning {
		return m, errors.New("cannot reassign workspace while job is running")
	}
	if _, err := workspace.EnsureProject(e.dataDir, workspaceID, projectID); err != nil {
		return Metadata{}, err
	}
	root, err := workspace.Root(e.dataDir)
	if err != nil {
		return Metadata{}, err
	}
	m.WorkspaceID, m.ProjectID = workspaceID, projectID
	m.WorkspacePath = filepath.Join(root, "workspaces", workspaceID, "projects", projectID, "jobs", m.ID)
	if err := e.save(m); err != nil {
		return Metadata{}, err
	}
	if err := e.syncWorkspace(m); err != nil {
		return Metadata{}, err
	}
	return m, nil
}

func (e *Engine) metaPath(id string) (string, error) {
	if !jobs.ValidID(id) {
		return "", errors.New("invalid job id")
	}
	root, err := jobs.Root(e.dataDir)
	if err != nil {
		return "", err
	}
	return filepath.Join(root, id, "labio-job.json"), nil
}

func (e *Engine) load(id string) (Metadata, error) {
	path, err := e.metaPath(id)
	if err != nil {
		return Metadata{}, err
	}
	b, err := os.ReadFile(path)
	if err != nil {
		return Metadata{}, err
	}
	var m Metadata
	if err := json.Unmarshal(b, &m); err != nil {
		return Metadata{}, err
	}
	if m.Kind != "managed" {
		return Metadata{}, errors.New("job is not managed by v0.4 engine")
	}
	return m, nil
}

func (e *Engine) save(m Metadata) error {
	path, err := e.metaPath(m.ID)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o750); err != nil {
		return err
	}
	b, err := json.MarshalIndent(m, "", "  ")
	if err != nil {
		return err
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, append(b, '\n'), 0o640); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}
