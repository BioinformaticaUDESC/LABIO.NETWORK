package containers

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"syscall"
	"time"

	"github.com/BioinformaticaUDESC/labio-server/internal/state"
	"github.com/BioinformaticaUDESC/labio-server/internal/storage"
	"github.com/BioinformaticaUDESC/labio-server/internal/tools"
)

type ImageRecord struct {
	ToolID    string    `json:"tool_id"`
	ToolName  string    `json:"tool_name"`
	Source    string    `json:"source"`
	Version   string    `json:"version,omitempty"`
	Path      string    `json:"path"`
	SHA256    string    `json:"sha256"`
	SizeBytes int64     `json:"size_bytes"`
	PulledAt  time.Time `json:"pulled_at"`
	Runtime   string    `json:"runtime"`
}

type Status struct {
	ToolID    string `json:"tool_id"`
	Pinned    bool   `json:"pinned"`
	Cached    bool   `json:"cached"`
	Verified  bool   `json:"verified"`
	Reason    string `json:"reason,omitempty"`
	Source    string `json:"source,omitempty"`
	Path      string `json:"path,omitempty"`
	SHA256    string `json:"sha256,omitempty"`
	SizeBytes int64  `json:"size_bytes,omitempty"`
}

func recordsPath(dataDir string) string { return filepath.Join(dataDir, "container-images.json") }

func LoadRecords(dataDir string) (map[string]ImageRecord, error) {
	b, err := os.ReadFile(recordsPath(dataDir))
	if errors.Is(err, os.ErrNotExist) {
		return map[string]ImageRecord{}, nil
	}
	if err != nil {
		return nil, err
	}
	var m map[string]ImageRecord
	if err := json.Unmarshal(b, &m); err != nil {
		return nil, err
	}
	if m == nil {
		m = map[string]ImageRecord{}
	}
	return m, nil
}

func saveRecords(dataDir string, m map[string]ImageRecord) error {
	if err := os.MkdirAll(dataDir, 0o750); err != nil {
		return err
	}
	b, err := json.MarshalIndent(m, "", "  ")
	if err != nil {
		return err
	}
	return state.AtomicWrite(recordsPath(dataDir), append(b, '\n'), 0o640)
}

func FindTool(m tools.Manifest, id string) (tools.Tool, error) {
	for _, t := range m.Tools {
		if t.ID == id {
			return t, nil
		}
	}
	return tools.Tool{}, fmt.Errorf("unknown tool %q", id)
}

func StatusFor(dataDir string, t tools.Tool) Status {
	st := Status{ToolID: t.ID, Source: t.Container.Image, Pinned: strings.TrimSpace(t.Container.Image) != ""}
	if !st.Pinned {
		st.Reason = "container image is not pinned in the tool manifest"
		return st
	}
	records, err := LoadRecords(dataDir)
	if err != nil {
		st.Reason = err.Error()
		return st
	}
	rec, ok := records[t.ID]
	if !ok {
		st.Reason = "container is not cached"
		return st
	}
	if !t.Enabled {
		st.Reason = "tool is disabled"
		return st
	}

	if rec.ToolID != t.ID ||
		rec.Source != strings.TrimSpace(t.Container.Image) ||
		rec.Version != t.Container.Version {
		st.Reason = "cached image does not match current manifest"
		return st
	}

	st.Path, st.SHA256, st.SizeBytes = rec.Path, rec.SHA256, rec.SizeBytes
	fi, err := os.Stat(rec.Path)
	if err != nil {
		st.Reason = "cached image is unavailable: " + err.Error()
		return st
	}
	if !fi.Mode().IsRegular() {
		st.Reason = "cached image is not a regular file"
		return st
	}

	st.Cached = true
	if fi.Size() != rec.SizeBytes {
		st.Reason = "cached image size changed"
		return st
	}
	hash, err := fileSHA256(rec.Path)
	if err != nil {
		st.Reason = err.Error()
		return st
	}
	if hash != rec.SHA256 {
		st.Reason = "cached image checksum mismatch"
		return st
	}
	st.Verified = true
	return st
}

func validatePublishedSource(ctx context.Context, source string) error {
	const prefix = "docker://quay.io/"
	if !strings.HasPrefix(source, prefix) || strings.Contains(source, "@sha256:") {
		return nil
	}
	rest := strings.TrimPrefix(source, prefix)
	lastSlash := strings.LastIndex(rest, "/")
	lastColon := strings.LastIndex(rest, ":")
	if lastColon <= lastSlash || lastColon == len(rest)-1 {
		return fmt.Errorf("Quay source must use an explicit tag or digest: %s", source)
	}
	repository := rest[:lastColon]
	tag := rest[lastColon+1:]
	endpoint := "https://quay.io/api/v1/repository/" + repository + "/tag/?specificTag=" + url.QueryEscape(tag) + "&onlyActiveTags=true&limit=1"
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return err
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", "labio-server/0.5.1")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return fmt.Errorf("cannot verify pinned Quay tag %s: %w", tag, err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("cannot verify pinned Quay tag %s: registry HTTP %d", tag, resp.StatusCode)
	}
	var payload struct {
		Tags []struct {
			Name string `json:"name"`
		} `json:"tags"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&payload); err != nil {
		return fmt.Errorf("cannot parse Quay tag response: %w", err)
	}
	for _, item := range payload.Tags {
		if item.Name == tag {
			return nil
		}
	}
	return fmt.Errorf("pinned container tag is not published in Quay: %s", source)
}

func Pull(ctx context.Context, dataDir string, manifest tools.Manifest, toolID string) (ImageRecord, error) {
	if err := os.MkdirAll(dataDir, 0o750); err != nil {
		return ImageRecord{}, err
	}

	lock, err := os.OpenFile(
		filepath.Join(dataDir, ".container-pull.lock"),
		os.O_CREATE|os.O_RDWR, 0o600,
	)
	if err != nil {
		return ImageRecord{}, err
	}
	defer lock.Close()

	if err := syscall.Flock(
		int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB,
	); err != nil {
		return ImageRecord{}, fmt.Errorf(
			"another container installation is active: %w", err,
		)
	}
	defer syscall.Flock(int(lock.Fd()), syscall.LOCK_UN)

	t, err := FindTool(manifest, toolID)
	if err != nil {
		return ImageRecord{}, err
	}
	if !t.Enabled {
		return ImageRecord{}, fmt.Errorf("tool %s is disabled", toolID)
	}
	source := strings.TrimSpace(t.Container.Image)
	if source == "" {
		return ImageRecord{}, fmt.Errorf("tool %s does not yet have a pinned container image", toolID)
	}
	if !strings.HasPrefix(source, "docker://") && !strings.HasPrefix(source, "oras://") && !strings.HasPrefix(source, "library://") {
		return ImageRecord{}, fmt.Errorf("unsupported container source %q", source)
	}
	if err := validatePublishedSource(ctx, source); err != nil {
		return ImageRecord{}, err
	}
	apptainer, err := exec.LookPath("apptainer")
	if err != nil {
		return ImageRecord{}, errors.New("apptainer is required; install it before pulling tool containers")
	}
	roles, err := storage.RoleStatuses(dataDir)
	if err != nil {
		return ImageRecord{}, err
	}
	cr, ok := roles["containers"]
	if !ok || !cr.Ready || !cr.Verified {
		return ImageRecord{}, fmt.Errorf("containers storage is not ready/verified: %s", cr.Reason)
	}
	cache, ok := roles["cache"]
	if !ok || !cache.Ready || !cache.Verified {
		return ImageRecord{}, fmt.Errorf("cache storage is not ready/verified: %s", cache.Reason)
	}
	if err := os.MkdirAll(cr.Path, 0o750); err != nil {
		return ImageRecord{}, err
	}
	cacheDir := filepath.Join(cache.Path, "apptainer")
	tmpDir := filepath.Join(cache.Path, "tmp")
	if err := os.MkdirAll(cacheDir, 0o750); err != nil {
		return ImageRecord{}, err
	}
	if err := os.MkdirAll(tmpDir, 0o750); err != nil {
		return ImageRecord{}, err
	}

	tag := safeName(t.Container.Version)
	if tag == "" {
		tag = "pinned"
	}
	dest := filepath.Join(cr.Path, safeName(t.ID)+"-"+tag+".sif")
	tempDir, err := os.MkdirTemp(cr.Path, ".labio-pull-")
	if err != nil {
		return ImageRecord{}, err
	}
	defer os.RemoveAll(tempDir)

	tmp := filepath.Join(tempDir, "image.sif")
	cmd := exec.CommandContext(ctx, apptainer, "pull", "--force", tmp, source)
	cmd.Env = append(os.Environ(), "APPTAINER_CACHEDIR="+cacheDir, "APPTAINER_TMPDIR="+tmpDir)
	out, err := cmd.CombinedOutput()
	if err != nil {
		_ = os.Remove(tmp)
		return ImageRecord{}, fmt.Errorf("apptainer pull failed: %w: %s", err, trimOutput(out))
	}
	if err := os.Rename(tmp, dest); err != nil {
		return ImageRecord{}, err
	}
	hash, err := fileSHA256(dest)
	if err != nil {
		return ImageRecord{}, err
	}
	fi, err := os.Stat(dest)
	if err != nil {
		return ImageRecord{}, err
	}
	rec := ImageRecord{ToolID: t.ID, ToolName: t.Name, Source: source, Version: t.Container.Version, Path: dest, SHA256: hash, SizeBytes: fi.Size(), PulledAt: time.Now().UTC(), Runtime: "apptainer"}
	records, err := LoadRecords(dataDir)
	if err != nil {
		return ImageRecord{}, err
	}
	records[t.ID] = rec
	if err := saveRecords(dataDir, records); err != nil {
		return ImageRecord{}, err
	}
	return rec, nil
}

func ImageFor(dataDir string, t tools.Tool) (ImageRecord, error) {
	st := StatusFor(dataDir, t)
	if !st.Verified {
		return ImageRecord{}, fmt.Errorf("container for %s is not verified: %s", t.ID, st.Reason)
	}
	records, err := LoadRecords(dataDir)
	if err != nil {
		return ImageRecord{}, err
	}
	return records[t.ID], nil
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
	return hex.EncodeToString(h.Sum(nil)), nil
}

var nonSafe = regexp.MustCompile(`[^A-Za-z0-9._-]+`)

func safeName(s string) string { return strings.Trim(nonSafe.ReplaceAllString(s, "_"), "._-") }
func trimOutput(b []byte) string {
	s := strings.TrimSpace(string(b))
	if len(s) > 1200 {
		s = s[len(s)-1200:]
	}
	return s
}
