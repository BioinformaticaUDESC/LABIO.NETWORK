package selftest

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"github.com/BioinformaticaUDESC/labio-server/internal/containers"
	"github.com/BioinformaticaUDESC/labio-server/internal/resources"
	"github.com/BioinformaticaUDESC/labio-server/internal/storage"
	"github.com/BioinformaticaUDESC/labio-server/internal/tools"
)

type Result struct {
	Tool        string    `json:"tool"`
	Status      string    `json:"status"`
	StartedAt   time.Time `json:"started_at"`
	FinishedAt  time.Time `json:"finished_at"`
	Threads     int       `json:"threads"`
	WorkDir     string    `json:"work_dir"`
	Image       string    `json:"image"`
	ImageSHA256 string    `json:"image_sha256"`
	OutputFASTQ string    `json:"output_fastq"`
	JSONReport  string    `json:"json_report"`
	HTMLReport  string    `json:"html_report"`
	Log         string    `json:"log"`
}

func Fastp(ctx context.Context, dataDir string, manifest tools.Manifest) (Result, error) {
	t, err := containers.FindTool(manifest, "fastp")
	if err != nil {
		return Result{}, err
	}
	img, err := containers.ImageFor(dataDir, t)
	if err != nil {
		return Result{}, err
	}
	roles, err := storage.RoleStatuses(dataDir)
	if err != nil {
		return Result{}, err
	}
	jobs := roles["jobs"]
	if !jobs.Ready || !jobs.Verified {
		return Result{}, fmt.Errorf("jobs storage is not ready/verified: %s", jobs.Reason)
	}
	cache := roles["cache"]
	if !cache.Ready || !cache.Verified {
		return Result{}, fmt.Errorf("cache storage is not ready/verified: %s", cache.Reason)
	}
	policy, err := resources.Load(dataDir)
	if err != nil {
		return Result{}, err
	}
	threads := 2
	if policy.Configured && policy.CPUThreads > 0 && policy.CPUThreads < threads {
		threads = policy.CPUThreads
	}
	if threads < 1 {
		return Result{}, fmt.Errorf("resource policy does not allow CPU threads")
	}
	id := time.Now().UTC().Format("20060102T150405.000000000Z")
	work := filepath.Join(jobs.Path, "selftest-fastp-"+strings.ReplaceAll(id, ":", ""))
	if err := os.MkdirAll(work, 0o750); err != nil {
		return Result{}, err
	}
	input := filepath.Join(work, "input.fastq")
	output := filepath.Join(work, "output.fastq")
	jsonReport := filepath.Join(work, "fastp.json")
	htmlReport := filepath.Join(work, "fastp.html")
	logPath := filepath.Join(work, "fastp.log")
	fastq := "@labio_read_1\nACGTACGTACGTACGTACGTACGTACGTACGT\n+\nIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIII\n@labio_read_2\nTGCATGCATGCATGCATGCATGCATGCATGCA\n+\nIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIII\n"
	if err := os.WriteFile(input, []byte(fastq), 0o640); err != nil {
		return Result{}, err
	}
	apptainer, err := exec.LookPath("apptainer")
	if err != nil {
		return Result{}, err
	}
	cacheDir := filepath.Join(cache.Path, "apptainer")
	tmpDir := filepath.Join(cache.Path, "tmp")
	_ = os.MkdirAll(cacheDir, 0o750)
	_ = os.MkdirAll(tmpDir, 0o750)
	started := time.Now().UTC()
	args := []string{"exec", "--contain", "--cleanenv", "--no-eval", "--bind", work + ":/work", img.Path,
		"fastp", "--in1", "/work/input.fastq", "--out1", "/work/output.fastq", "--thread", fmt.Sprint(threads), "--json", "/work/fastp.json", "--html", "/work/fastp.html"}
	cmd := exec.CommandContext(ctx, apptainer, args...)
	cmd.Env = append(os.Environ(), "APPTAINER_CACHEDIR="+cacheDir, "APPTAINER_TMPDIR="+tmpDir)
	out, runErr := cmd.CombinedOutput()
	_ = os.WriteFile(logPath, out, 0o640)
	result := Result{Tool: "fastp", Status: "passed", StartedAt: started, FinishedAt: time.Now().UTC(), Threads: threads, WorkDir: work, Image: img.Path, ImageSHA256: img.SHA256, OutputFASTQ: output, JSONReport: jsonReport, HTMLReport: htmlReport, Log: logPath}
	if runErr != nil {
		result.Status = "failed"
		writeMetadata(work, result)
		return result, fmt.Errorf("fastp container self-test failed: %w: %s", runErr, trim(out))
	}
	for _, p := range []string{output, jsonReport, htmlReport} {
		if fi, err := os.Stat(p); err != nil || fi.Size() == 0 {
			result.Status = "failed"
			return result, fmt.Errorf("self-test output missing/empty: %s", p)
		}
	}
	// Check that fastp actually produced valid JSON.
	b, err := os.ReadFile(jsonReport)
	if err != nil {
		return result, err
	}
	var v any
	if err := json.Unmarshal(b, &v); err != nil {
		result.Status = "failed"
		writeMetadata(work, result)
		return result, fmt.Errorf("fastp JSON report invalid: %w", err)
	}
	writeMetadata(work, result)
	return result, nil
}

func writeMetadata(work string, result Result) {
	b, err := json.MarshalIndent(result, "", "  ")
	if err != nil {
		return
	}
	_ = os.WriteFile(filepath.Join(work, "labio-job.json"), append(b, '\n'), 0o640)
}

func trim(b []byte) string {
	s := strings.TrimSpace(string(b))
	if len(s) > 1200 {
		s = s[len(s)-1200:]
	}
	return s
}
