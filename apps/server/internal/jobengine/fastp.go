package jobengine

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"

	"github.com/BioinformaticaUDESC/labio-server/internal/containers"
	"github.com/BioinformaticaUDESC/labio-server/internal/storage"
	"github.com/BioinformaticaUDESC/labio-server/internal/tools"
)

func (e *Engine) runFastp(ctx context.Context, m *Metadata) (int, error) {
	// Re-verify the cached SIF immediately before execution. This catches any
	// modification that happened after the job was accepted into the queue.
	manifest, err := tools.Load(e.toolsManifest)
	if err != nil {
		return -1, err
	}
	tool, err := containers.FindTool(manifest, m.Tool)
	if err != nil {
		return -1, err
	}
	img, err := containers.ImageFor(e.dataDir, tool)
	if err != nil {
		return -1, err
	}
	if img.Path != m.Container.Path || img.SHA256 != m.Container.SHA256 {
		return -1, errors.New("container identity changed after job submission")
	}
	apptainer, err := exec.LookPath("apptainer")
	if err != nil {
		return -1, errors.New("apptainer is not installed")
	}
	roles, err := storage.RoleStatuses(e.dataDir)
	if err != nil {
		return -1, err
	}
	cache := roles["cache"]
	if !cache.Ready || !cache.Verified {
		return -1, fmt.Errorf("cache storage is not ready/verified: %s", cache.Reason)
	}
	root, err := jobsRoot(e.dataDir)
	if err != nil {
		return -1, err
	}
	work := filepath.Join(root, m.ID)
	logPath := filepath.Join(work, m.LogFile)
	logFile, err := os.OpenFile(logPath, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o640)
	if err != nil {
		return -1, err
	}
	defer logFile.Close()

	cacheDir := filepath.Join(cache.Path, "apptainer")
	tmpDir := filepath.Join(cache.Path, "tmp")
	_ = os.MkdirAll(cacheDir, 0o750)
	_ = os.MkdirAll(tmpDir, 0o750)

	args := []string{"exec", "--contain", "--cleanenv", "--no-eval", "--bind", work + ":/work", m.Container.Path,
		"fastp", "--in1", "/work/" + m.InputFile, "--out1", "/work/" + m.OutputFile,
		"--thread", strconv.Itoa(m.Resources.Threads), "--json", "/work/" + m.JSONReport, "--html", "/work/" + m.HTMLReport}
	cmd := exec.CommandContext(ctx, apptainer, args...)
	cmd.Stdout, cmd.Stderr = logFile, logFile
	cmd.Env = append(os.Environ(),
		"APPTAINER_CACHEDIR="+cacheDir, "APPTAINER_TMPDIR="+tmpDir,
		"OMP_NUM_THREADS="+strconv.Itoa(m.Resources.Threads), "OPENBLAS_NUM_THREADS="+strconv.Itoa(m.Resources.Threads))
	err = cmd.Run()
	exitCode := 0
	if err != nil {
		exitCode = -1
		var ee *exec.ExitError
		if errors.As(err, &ee) {
			exitCode = ee.ExitCode()
		}
		if errors.Is(ctx.Err(), context.Canceled) {
			return exitCode, ctx.Err()
		}
		return exitCode, fmt.Errorf("fastp exited with code %d: %w", exitCode, err)
	}
	for _, name := range []string{m.OutputFile, m.JSONReport, m.HTMLReport} {
		fi, statErr := os.Stat(filepath.Join(work, name))
		if statErr != nil || fi.Size() == 0 {
			return exitCode, fmt.Errorf("required output missing/empty: %s", name)
		}
	}
	b, err := os.ReadFile(filepath.Join(work, m.JSONReport))
	if err != nil {
		return exitCode, err
	}
	var v any
	if err := json.Unmarshal(b, &v); err != nil {
		return exitCode, fmt.Errorf("fastp JSON report is invalid: %w", err)
	}
	return exitCode, nil
}

func jobsRoot(dataDir string) (string, error) {
	roles, err := storage.RoleStatuses(dataDir)
	if err != nil {
		return "", err
	}
	st := roles["jobs"]
	if !st.Ready || !st.Verified {
		return "", errors.New("jobs storage is not ready/verified")
	}
	return st.Path, nil
}
