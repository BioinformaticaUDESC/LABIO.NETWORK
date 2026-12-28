package api

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/BioinformaticaUDESC/labio-server/internal/backend"
	"github.com/BioinformaticaUDESC/labio-server/internal/config"
	"github.com/BioinformaticaUDESC/labio-server/internal/containers"
	"github.com/BioinformaticaUDESC/labio-server/internal/hardware"
	"github.com/BioinformaticaUDESC/labio-server/internal/identity"
	"github.com/BioinformaticaUDESC/labio-server/internal/jobengine"
	"github.com/BioinformaticaUDESC/labio-server/internal/jobs"
	"github.com/BioinformaticaUDESC/labio-server/internal/remote"
	"github.com/BioinformaticaUDESC/labio-server/internal/resources"
	lruntime "github.com/BioinformaticaUDESC/labio-server/internal/runtime"
	"github.com/BioinformaticaUDESC/labio-server/internal/selftest"
	"github.com/BioinformaticaUDESC/labio-server/internal/state"
	"github.com/BioinformaticaUDESC/labio-server/internal/storage"
	"github.com/BioinformaticaUDESC/labio-server/internal/tools"
	"github.com/BioinformaticaUDESC/labio-server/internal/workspace"
)

type Server struct {
	StorageObjects http.Handler
	Config         config.Config
	HW             hardware.Info
	Version        string
	Jobs           *jobengine.Engine
	Remote         *remote.Store
}

func (s Server) storageStatus() storage.Status {
	sel, err := storage.Load(s.Config.DataDir)
	if err != nil {
		return storage.Status{Ready: false, Reason: err.Error()}
	}
	return storage.Verify(sel)
}

func (s Server) currentHardware() hardware.Info {
	st := s.storageStatus()
	if st.Ready {
		return hardware.DetectAt(st.Path)
	}
	hw := hardware.Detect()
	// Never advertise root filesystem capacity when the configured storage
	// mount disappeared. This prevents jobs being scheduled onto the OS disk.
	hw.StorageTotalBytes = 0
	hw.StorageFreeBytes = 0
	return hw
}

func (s Server) Handler() http.Handler {
	mux := http.NewServeMux()
	var registrationMu sync.Mutex
	if s.StorageObjects != nil {
		mux.Handle("/v1/storage/objects/", s.StorageObjects)
	}

	mux.HandleFunc("GET /v1/capabilities", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, 200, map[string]any{"profile": s.Config.Profile, "local_compute": s.Config.ComputeEnabled(), "local_encrypted_storage": s.StorageObjects != nil, "shared_storage": false, "remote_execution": false, "heartbeat": s.Config.NetworkEnabled})
	})
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{"status": "ok", "service": "labio-server", "version": s.Version, "time": time.Now().UTC().Format(time.RFC3339)})
	})

	mux.HandleFunc("GET /v1/hardware", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, s.currentHardware())
	})

	mux.HandleFunc("GET /v1/storage", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, 200, s.storageStatus())
	})

	mux.HandleFunc("GET /v1/storage/devices", func(w http.ResponseWriter, r *http.Request) {
		devices, err := storage.Devices()
		if err != nil {
			writeJSON(w, 500, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, devices)
	})

	mux.HandleFunc("GET /v1/storage/roles", func(w http.ResponseWriter, r *http.Request) {
		roles, err := storage.RoleStatuses(s.Config.DataDir)
		if err != nil {
			writeJSON(w, 500, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, roles)
	})

	mux.HandleFunc("PUT /v1/storage/roles/{role}", func(w http.ResponseWriter, r *http.Request) {
		var req storage.Selection
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&req); err != nil {
			writeJSON(w, 400, map[string]string{"error": "invalid JSON: " + err.Error()})
			return
		}
		sel, err := storage.SaveRole(s.Config.DataDir, r.PathValue("role"), req.Path)
		if err != nil {
			writeJSON(w, 400, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, storage.Verify(sel))
	})

	mux.HandleFunc("DELETE /v1/storage/roles/{role}", func(w http.ResponseWriter, r *http.Request) {
		if err := storage.ClearRole(s.Config.DataDir, r.PathValue("role")); err != nil {
			writeJSON(w, 400, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, map[string]string{"status": "cleared", "role": r.PathValue("role")})
	})

	mux.HandleFunc("GET /v1/storage/mounts", func(w http.ResponseWriter, r *http.Request) {
		sel, _ := storage.Load(s.Config.DataDir)
		mounts, err := storage.List(sel.Path)
		if err != nil {
			writeJSON(w, 500, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, mounts)
	})

	mux.HandleFunc("PUT /v1/storage", func(w http.ResponseWriter, r *http.Request) {
		var req storage.Selection
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&req); err != nil {
			writeJSON(w, 400, map[string]string{"error": "invalid JSON: " + err.Error()})
			return
		}
		path, err := storage.Normalize(req.Path)
		if err != nil {
			writeJSON(w, 400, map[string]string{"error": err.Error()})
			return
		}
		newHW := hardware.DetectAt(path)
		pol, err := resources.Load(s.Config.DataDir)
		if err != nil {
			writeJSON(w, 500, map[string]string{"error": err.Error()})
			return
		}
		if pol.Configured {
			if err := resources.Validate(pol, newHW); err != nil {
				writeJSON(w, 400, map[string]string{"error": "selected storage is incompatible with current resource policy: " + err.Error()})
				return
			}
		}
		if err := storage.Save(s.Config.DataDir, storage.Selection{Path: path}); err != nil {
			writeJSON(w, 500, map[string]string{"error": err.Error()})
			return
		}
		sel, _ := storage.Load(s.Config.DataDir)
		writeJSON(w, 200, storage.Verify(sel))
	})

	mux.HandleFunc("GET /v1/status", func(w http.ResponseWriter, r *http.Request) {
		dev, _ := identity.Ensure(s.Config.DataDir)
		pol, _ := resources.Load(s.Config.DataDir)
		cred, credErr := identity.LoadCredentials(s.Config.DataDir)
		mode, orgID := s.Config.Mode, s.Config.OrganizationID
		if credErr == nil {
			if cred.Mode != "" {
				mode = cred.Mode
			}
			if cred.OrganizationID != "" {
				orgID = cred.OrganizationID
			}
		}
		roles, _ := storage.RoleStatuses(s.Config.DataDir)
		writeJSON(w, http.StatusOK, map[string]any{
			"name": s.Config.ServerName, "version": s.Version, "mode": mode, "organization_id": orgID,
			"device_id": dev.DeviceID, "registered": credErr == nil, "hardware": s.currentHardware(), "resource_policy": pol, "container_runtimes": lruntime.Detect(),
			"storage": s.storageStatus(), "storage_roles": roles,
		})
	})

	mux.HandleFunc("GET /v1/tools", func(w http.ResponseWriter, r *http.Request) {
		m, err := tools.Load(s.Config.ToolsManifest)
		if err != nil {
			writeJSON(w, 500, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, tools.Detect(m))
	})

	mux.HandleFunc("GET /v1/catalog", func(w http.ResponseWriter, r *http.Request) {
		m, err := tools.Load(s.Config.ToolsManifest)
		if err != nil {
			writeJSON(w, 500, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, m)
	})

	mux.HandleFunc("GET /v1/runtime", func(w http.ResponseWriter, r *http.Request) { writeJSON(w, 200, lruntime.Detect()) })

	mux.HandleFunc("GET /v1/remote/jobs", func(w http.ResponseWriter, r *http.Request) {
		if s.Remote == nil {
			writeJSON(w, 503, map[string]string{"error": "remote job state is unavailable"})
			return
		}
		writeJSON(w, 200, s.Remote.List())
	})

	mux.HandleFunc("GET /v1/workspaces", func(w http.ResponseWriter, r *http.Request) {
		items, err := workspace.List(s.Config.DataDir)
		if err != nil {
			writeJSON(w, 400, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, items)
	})

	mux.HandleFunc("PUT /v1/workspaces/{id}", func(w http.ResponseWriter, r *http.Request) {
		item, err := workspace.EnsureWorkspace(s.Config.DataDir, r.PathValue("id"))
		if err != nil {
			writeJSON(w, 400, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, item)
	})

	mux.HandleFunc("GET /v1/workspaces/{id}", func(w http.ResponseWriter, r *http.Request) {
		item, err := workspace.Get(s.Config.DataDir, r.PathValue("id"))
		if err != nil {
			if errors.Is(err, os.ErrNotExist) {
				writeJSON(w, 404, map[string]string{"error": "workspace not found"})
				return
			}
			writeJSON(w, 400, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, item)
	})

	mux.HandleFunc("GET /v1/workspaces/{id}/projects", func(w http.ResponseWriter, r *http.Request) {
		items, err := workspace.ListProjects(s.Config.DataDir, r.PathValue("id"))
		if err != nil {
			writeJSON(w, 400, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, items)
	})

	mux.HandleFunc("PUT /v1/workspaces/{id}/projects/{project}", func(w http.ResponseWriter, r *http.Request) {
		item, err := workspace.EnsureProject(s.Config.DataDir, r.PathValue("id"), r.PathValue("project"))
		if err != nil {
			writeJSON(w, 400, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, item)
	})

	mux.HandleFunc("GET /v1/workspaces/{id}/projects/{project}/jobs", func(w http.ResponseWriter, r *http.Request) {
		items, err := workspace.ListJobs(s.Config.DataDir, r.PathValue("id"), r.PathValue("project"))
		if err != nil {
			writeJSON(w, 400, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, items)
	})

	mux.HandleFunc("GET /v1/workspaces/{id}/projects/{project}/jobs/{job}", func(w http.ResponseWriter, r *http.Request) {
		item, err := workspace.GetJob(s.Config.DataDir, r.PathValue("id"), r.PathValue("project"), r.PathValue("job"))
		if err != nil {
			if errors.Is(err, os.ErrNotExist) {
				writeJSON(w, 404, map[string]string{"error": "workspace job not found"})
				return
			}
			writeJSON(w, 400, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, item)
	})

	mux.HandleFunc("POST /v1/workspaces/{id}/projects/{project}/jobs/{job}/attach", func(w http.ResponseWriter, r *http.Request) {
		if s.Jobs == nil {
			writeJSON(w, 503, map[string]string{"error": "job engine is unavailable"})
			return
		}
		m, err := s.Jobs.AttachWorkspace(r.PathValue("job"), r.PathValue("id"), r.PathValue("project"))
		if err != nil {
			writeJSON(w, 409, map[string]any{"error": err.Error(), "job": m})
			return
		}
		writeJSON(w, 200, m)
	})

	mux.HandleFunc("GET /v1/jobs", func(w http.ResponseWriter, r *http.Request) {
		items, err := jobs.List(s.Config.DataDir)
		if err != nil {
			writeJSON(w, 500, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, items)
	})

	mux.HandleFunc("POST /v1/jobs/submit/fastp", func(w http.ResponseWriter, r *http.Request) {
		if s.Jobs == nil {
			writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "job engine is unavailable"})
			return
		}
		mr, err := r.MultipartReader()
		if err != nil {
			writeJSON(w, 400, map[string]string{"error": "multipart/form-data is required: " + err.Error()})
			return
		}
		req := jobengine.FastpRequest{}
		for {
			part, err := mr.NextPart()
			if errors.Is(err, io.EOF) {
				break
			}
			if err != nil {
				writeJSON(w, 400, map[string]string{"error": "invalid multipart request: " + err.Error()})
				return
			}
			switch part.FormName() {
			case "threads":
				b, _ := io.ReadAll(io.LimitReader(part, 32))
				req.Threads, _ = strconv.Atoi(string(b))
			case "memory_bytes":
				b, _ := io.ReadAll(io.LimitReader(part, 64))
				req.MemoryBytes, _ = strconv.ParseUint(string(b), 10, 64)
			case "storage_bytes":
				b, _ := io.ReadAll(io.LimitReader(part, 64))
				req.StorageBytes, _ = strconv.ParseUint(string(b), 10, 64)
			case "workspace_id":
				b, _ := io.ReadAll(io.LimitReader(part, 128))
				req.WorkspaceID = strings.TrimSpace(string(b))
			case "project_id":
				b, _ := io.ReadAll(io.LimitReader(part, 128))
				req.ProjectID = strings.TrimSpace(string(b))
			case "input":
				req.InputName = part.FileName()
				meta, submitErr := s.Jobs.SubmitFastp(part, req)
				if submitErr != nil {
					writeJSON(w, 400, map[string]string{"error": submitErr.Error()})
					return
				}
				writeJSON(w, http.StatusAccepted, meta)
				return
			}
			_ = part.Close()
		}
		writeJSON(w, 400, map[string]string{"error": "input file is required"})
	})

	mux.HandleFunc("GET /v1/jobs/{id}/status", func(w http.ResponseWriter, r *http.Request) {
		if s.Jobs == nil {
			writeJSON(w, 503, map[string]string{"error": "job engine is unavailable"})
			return
		}
		m, err := s.Jobs.Status(r.PathValue("id"))
		if err != nil {
			writeJSON(w, 404, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, m)
	})

	mux.HandleFunc("GET /v1/jobs/{id}/logs", func(w http.ResponseWriter, r *http.Request) {
		tail := int64(64 << 10)
		if raw := r.URL.Query().Get("tail"); raw != "" {
			if v, err := strconv.ParseInt(raw, 10, 64); err == nil && v > 0 && v <= 8<<20 {
				tail = v
			}
		}
		b, err := jobs.ReadLog(s.Config.DataDir, r.PathValue("id"), tail)
		if err != nil {
			if errors.Is(err, os.ErrNotExist) {
				writeJSON(w, 404, map[string]string{"error": "job log not found"})
				return
			}
			writeJSON(w, 400, map[string]string{"error": err.Error()})
			return
		}
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.WriteHeader(200)
		_, _ = w.Write(b)
	})

	mux.HandleFunc("POST /v1/jobs/{id}/cancel", func(w http.ResponseWriter, r *http.Request) {
		if s.Jobs == nil {
			writeJSON(w, 503, map[string]string{"error": "job engine is unavailable"})
			return
		}
		m, err := s.Jobs.Cancel(r.PathValue("id"))
		if err != nil {
			writeJSON(w, 409, map[string]any{"error": err.Error(), "job": m})
			return
		}
		writeJSON(w, 200, m)
	})

	mux.HandleFunc("GET /v1/jobs/{id}", func(w http.ResponseWriter, r *http.Request) {
		j, err := jobs.Get(s.Config.DataDir, r.PathValue("id"))
		if err != nil {
			if errors.Is(err, os.ErrNotExist) {
				writeJSON(w, 404, map[string]string{"error": "job not found"})
				return
			}
			writeJSON(w, 400, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, j)
	})

	mux.HandleFunc("GET /v1/containers/{tool}", func(w http.ResponseWriter, r *http.Request) {
		m, err := tools.Load(s.Config.ToolsManifest)
		if err != nil {
			writeJSON(w, 500, map[string]string{"error": err.Error()})
			return
		}
		t, err := containers.FindTool(m, r.PathValue("tool"))
		if err != nil {
			writeJSON(w, 404, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, containers.StatusFor(s.Config.DataDir, t))
	})

	mux.HandleFunc("POST /v1/containers/{tool}/pull", func(w http.ResponseWriter, r *http.Request) {
		if !s.Config.ComputeEnabled() {
			writeJSON(w, 403, map[string]string{"error": "local compute disabled"})
			return
		}
		m, err := tools.Load(s.Config.ToolsManifest)
		if err != nil {
			writeJSON(w, 500, map[string]string{"error": err.Error()})
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 30*time.Minute)
		defer cancel()
		rec, err := containers.Pull(ctx, s.Config.DataDir, m, r.PathValue("tool"))
		if err != nil {
			writeJSON(w, 400, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, rec)
	})

	mux.HandleFunc("POST /v1/self-test/{tool}", func(w http.ResponseWriter, r *http.Request) {
		if !s.Config.ComputeEnabled() {
			writeJSON(w, 403, map[string]string{"error": "local compute disabled"})
			return
		}
		if r.PathValue("tool") != "fastp" {
			writeJSON(w, 400, map[string]string{"error": "only fastp self-test is implemented in v0.5.1"})
			return
		}
		m, err := tools.Load(s.Config.ToolsManifest)
		if err != nil {
			writeJSON(w, 500, map[string]string{"error": err.Error()})
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Minute)
		defer cancel()
		res, err := selftest.Fastp(ctx, s.Config.DataDir, m)
		if err != nil {
			writeJSON(w, 400, map[string]any{"error": err.Error(), "result": res})
			return
		}
		writeJSON(w, 200, res)
	})

	mux.HandleFunc("GET /v1/resources", func(w http.ResponseWriter, r *http.Request) {
		p, err := resources.Load(s.Config.DataDir)
		if err != nil {
			writeJSON(w, 500, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, map[string]any{"hardware": s.currentHardware(), "resource_policy": p})
	})

	mux.HandleFunc("DELETE /v1/resources", func(w http.ResponseWriter, r *http.Request) {
		// Revocation must remain available even when
		// the selected storage is unavailable.
		if err := resources.Save(s.Config.DataDir, resources.Policy{}); err != nil {
			writeJSON(w, 500, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, map[string]any{
			"status":          "disabled",
			"resource_policy": resources.Policy{},
		})
	})

	mux.HandleFunc("PUT /v1/resources", func(w http.ResponseWriter, r *http.Request) {
		if st := s.storageStatus(); !st.Ready {
			writeJSON(w, 409, map[string]string{"error": "selected storage is not ready: " + st.Reason})
			return
		}
		var p resources.Policy
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&p); err != nil {
			writeJSON(w, 400, map[string]string{"error": "invalid JSON: " + err.Error()})
			return
		}
		p.Configured = true
		if err := resources.Validate(p, s.currentHardware()); err != nil {
			writeJSON(w, 400, map[string]string{"error": err.Error()})
			return
		}
		if err := resources.Save(s.Config.DataDir, p); err != nil {
			writeJSON(w, 500, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, p)
	})

	mux.HandleFunc("DELETE /v1/registration", func(w http.ResponseWriter, r *http.Request) {
		if err := identity.ClearCredentials(s.Config.DataDir); err != nil {
			writeJSON(w, 500, map[string]string{"error": err.Error()})
			return
		}
		_ = state.ClearRegistration(s.Config.DataDir)
		_ = os.Remove(filepath.Join(s.Config.DataDir, "pairing.secret"))
		writeJSON(w, 200, map[string]any{"status": "unregistered", "credentials_cleared": true})
	})

	mux.HandleFunc("GET /v1/registration", func(w http.ResponseWriter, r *http.Request) {
		dev, _ := identity.Ensure(s.Config.DataDir)
		cred, err := identity.LoadCredentials(s.Config.DataDir)
		if err == nil {
			writeJSON(w, 200, map[string]any{"status": "authorized", "device_id": dev.DeviceID, "server_id": cred.ServerID, "mode": cred.Mode, "organization_id": cred.OrganizationID})
			return
		}
		reg, err := state.LoadRegistration(s.Config.DataDir)
		if errors.Is(err, os.ErrNotExist) {
			writeJSON(w, 200, map[string]any{"status": "unregistered", "device_id": dev.DeviceID})
			return
		}
		if err != nil {
			writeJSON(w, 500, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, reg)
	})

	mux.HandleFunc("POST /v1/registration/start", func(w http.ResponseWriter, r *http.Request) {
		if st := s.storageStatus(); !st.Ready {
			writeJSON(w, 409, map[string]string{"error": "cannot register while selected storage is not ready: " + st.Reason})
			return
		}
		dev, err := identity.Ensure(s.Config.DataDir)
		if err != nil {
			writeJSON(w, 500, map[string]string{"error": err.Error()})
			return
		}
		if _, err := identity.LoadCredentials(s.Config.DataDir); err == nil {
			writeJSON(w, 409, map[string]string{"error": "already registered; revoke and reset first"})
			return
		} else if !errors.Is(err, os.ErrNotExist) {
			writeJSON(w, 500, map[string]string{"error": "cannot read registration credentials"})
			return
		}
		pol := resources.Policy{}
		proof, err := state.NewSecret()
		if err != nil {
			writeJSON(w, 500, map[string]string{"error": "cannot generate pairing proof"})
			return
		}
		digest := sha256.Sum256([]byte(proof))
		m, err := tools.Load(s.Config.ToolsManifest)
		if err != nil {
			writeJSON(w, 500, map[string]string{"error": err.Error()})
			return
		}
		resp, err := backend.New(s.Config.APIBaseURL).RegisterStart(backend.RegisterStartRequest{
			DeviceID: dev.DeviceID, AgentVersion: s.Version, ProofHash: hex.EncodeToString(digest[:]), Hardware: s.currentHardware(), ResourcePolicy: pol, Tools: m.Tools, Runtimes: lruntime.Detect(),
		})
		if err != nil {
			var he *backend.HTTPError
			if errors.As(err, &he) && he.StatusCode == http.StatusNotFound {
				writeJSON(w, http.StatusServiceUnavailable, map[string]string{
					"error":  "LABIO.NETWORK registration API is not deployed at " + s.Config.APIBaseURL + "/v1/servers/register/start",
					"detail": err.Error(),
				})
				return
			}
			writeJSON(w, 502, map[string]string{"error": err.Error()})
			return
		}
		if resp.VerificationURI == "" {
			resp.VerificationURI = s.Config.RegisterURL
		}
		reg := state.Registration{DeviceID: dev.DeviceID, PairingCode: resp.PairingCode, VerificationURI: resp.VerificationURI, ExpiresAt: time.Now().UTC().Add(time.Duration(resp.ExpiresIn) * time.Second), PollInterval: resp.PollInterval, Status: "pending"}
		if err := state.AtomicWrite(filepath.Join(s.Config.DataDir, "pairing.secret"), []byte(proof+"\n"), 0600); err != nil {
			writeJSON(w, 500, map[string]string{"error": "cannot save pairing proof"})
			return
		}
		if err := state.SaveRegistration(s.Config.DataDir, reg); err != nil {
			writeJSON(w, 500, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, reg)
	})

	mux.HandleFunc("POST /v1/registration/poll", func(w http.ResponseWriter, r *http.Request) {
		reg, err := state.LoadRegistration(s.Config.DataDir)
		if err != nil {
			writeJSON(w, 400, map[string]string{"error": "no pending registration"})
			return
		}
		if time.Now().UTC().After(reg.ExpiresAt) {
			reg.Status = "expired"
			_ = state.SaveRegistration(s.Config.DataDir, reg)
			writeJSON(w, 410, reg)
			return
		}
		proof, err := state.ReadSecret(s.Config.DataDir, "pairing.secret")
		if err != nil {
			writeJSON(w, 409, map[string]string{"error": "pairing proof absent; start a new pairing"})
			return
		}
		resp, err := backend.New(s.Config.APIBaseURL).RegisterStatus(reg.DeviceID, reg.PairingCode, proof)
		if err != nil {
			writeJSON(w, 502, map[string]string{"error": err.Error()})
			return
		}
		if resp.Status != "authorized" {
			writeJSON(w, 200, map[string]any{"status": resp.Status, "registration": reg})
			return
		}
		if resp.ServerID == "" || resp.AccessToken == "" {
			writeJSON(w, http.StatusBadGateway, map[string]string{"error": "backend authorized registration without server_id/access_token"})
			return
		}
		cred := identity.Credentials{ServerID: resp.ServerID, AccessToken: resp.AccessToken, Mode: resp.Mode, OrganizationID: resp.OrganizationID, AllowedDomains: resp.AllowedDomains}
		if err := identity.SaveCredentials(s.Config.DataDir, cred); err != nil {
			writeJSON(w, 500, map[string]string{"error": err.Error()})
			return
		}
		// Central registration cannot grant local resources.
		// Owner authorization remains independently controlled.
		reg.Status = "authorized"
		_ = state.SaveRegistration(s.Config.DataDir, reg)
		_ = os.Remove(filepath.Join(s.Config.DataDir, "pairing.secret"))
		writeJSON(w, 200, map[string]any{"status": "authorized", "server_id": resp.ServerID, "mode": resp.Mode, "organization_id": resp.OrganizationID, "central_resource_policy": resp.ResourcePolicy})
	})

	return requestLog(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if s.Config.NetworkEnabled && r.URL.Path != "/v1/capabilities" && !strings.HasPrefix(r.URL.Path, "/v1/storage/objects/") {
			secret, err := state.ReadSecret(s.Config.DataDir, "admin.secret")
			if err != nil || subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")), []byte("Bearer "+secret)) != 1 {
				writeJSON(w, 401, map[string]string{"error": "local administration authorization required"})
				return
			}
		}
		if r.URL.Path == "/v1/registration" || strings.HasPrefix(r.URL.Path, "/v1/registration/") {
			registrationMu.Lock()
			defer registrationMu.Unlock()
			w.Header().Set("Cache-Control", "no-store")
		}
		if s.Config.NetworkEnabled && r.URL.Path == "/v1/resources" && r.Method == http.MethodPut {
			writeJSON(w, 403, map[string]string{"error": "inventory-only pilot: resource sharing disabled"})
			return
		}
		if !s.Config.NetworkEnabled && r.Method != http.MethodGet && (r.URL.Path == "/v1/registration" || strings.HasPrefix(r.URL.Path, "/v1/registration/")) {
			writeJSON(w, 403, map[string]string{"error": "registration disabled in experimental build"})
			return
		}
		mux.ServeHTTP(w, r)
	}))
}

func requestLog(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { started := time.Now(); next.ServeHTTP(w, r); _ = started })
}
func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
