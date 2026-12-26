// labio-backend-dev is a development-only mock of the LABIO.NETWORK server API.
// It validates registration, heartbeat and the v0.5 remote-job protocol locally.
// Do not expose it to the Internet.
package main

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"html/template"
	"io"
	"log"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/BioinformaticaUDESC/labio-server/internal/backend"
	"github.com/BioinformaticaUDESC/labio-server/internal/resources"
)

type pending struct {
	DeviceID   string
	Code       string
	Authorized bool
	ServerID   string
	Token      string
	Mode       string
	Org        string
	Policy     *resources.Policy
}

type devServer struct {
	ServerID string    `json:"server_id"`
	DeviceID string    `json:"device_id"`
	Token    string    `json:"-"`
	Mode     string    `json:"mode"`
	Org      string    `json:"organization_id,omitempty"`
	LastSeen time.Time `json:"last_seen,omitempty"`
}

type devJob struct {
	backend.RemoteJob
	LocalJobID string                     `json:"local_job_id,omitempty"`
	Error      string                     `json:"error,omitempty"`
	Result     map[string]any             `json:"result,omitempty"`
	Uploaded   []backend.UploadedArtifact `json:"uploaded,omitempty"`
	UpdatedAt  time.Time                  `json:"updated_at"`
}

type storedObject struct {
	Name      string    `json:"name"`
	SizeBytes int64     `json:"size_bytes"`
	SHA256    string    `json:"sha256"`
	StoredAt  time.Time `json:"stored_at"`
	Data      []byte    `json:"-"`
}

type store struct {
	sync.Mutex
	byCode     map[string]*pending
	servers    map[string]*devServer
	jobs       map[string]*devJob
	objects    map[string]map[string]storedObject
	signingKey []byte
}

func main() {
	s := &store{byCode: map[string]*pending{}, servers: map[string]*devServer{}, jobs: map[string]*devJob{}, objects: map[string]map[string]storedObject{}, signingKey: []byte("labio-dev-object-signing-key-v051")}
	mux := http.NewServeMux()

	mux.HandleFunc("GET /dev", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, `<html><body><h1>LABIO development backend</h1><p>v0.5.1 registration + heartbeat + signed object storage + remote job queue.</p><p><a href="/dev/jobs">Remote jobs (JSON)</a></p></body></html>`)
	})

	mux.HandleFunc("POST /v1/servers/register/start", func(w http.ResponseWriter, r *http.Request) {
		var req backend.RegisterStartRequest
		if json.NewDecoder(r.Body).Decode(&req) != nil || req.DeviceID == "" {
			write(w, 400, map[string]string{"error": "invalid request"})
			return
		}
		code := shortCode()
		p := &pending{DeviceID: req.DeviceID, Code: code, Mode: "personal"}
		s.Lock()
		s.byCode[code] = p
		s.Unlock()
		log.Printf("registration created device=%s code=%s", req.DeviceID, code)
		write(w, 200, backend.RegisterStartResponse{PairingCode: code, VerificationURI: "http://127.0.0.1:9090/dev/register?code=" + code, ExpiresIn: 600, PollInterval: 2})
	})

	mux.HandleFunc("GET /v1/servers/register/status", func(w http.ResponseWriter, r *http.Request) {
		code, device := r.URL.Query().Get("pairing_code"), r.URL.Query().Get("device_id")
		s.Lock()
		p := s.byCode[code]
		s.Unlock()
		if p == nil || p.DeviceID != device {
			write(w, 404, map[string]string{"error": "registration not found"})
			return
		}
		if !p.Authorized {
			write(w, 200, backend.RegisterStatusResponse{Status: "pending"})
			return
		}
		write(w, 200, backend.RegisterStatusResponse{Status: "authorized", ServerID: p.ServerID, AccessToken: p.Token, Mode: p.Mode, OrganizationID: p.Org, ResourcePolicy: p.Policy})
	})

	mux.HandleFunc("POST /v1/servers/heartbeat", func(w http.ResponseWriter, r *http.Request) {
		token := bearer(r)
		var hb backend.HeartbeatRequest
		if json.NewDecoder(r.Body).Decode(&hb) != nil {
			write(w, 400, map[string]string{"error": "invalid heartbeat"})
			return
		}
		s.Lock()
		srv := s.servers[hb.ServerID]
		if srv == nil || srv.Token != token {
			s.Unlock()
			write(w, 401, map[string]string{"error": "unauthorized"})
			return
		}
		srv.LastSeen = time.Now().UTC()
		s.Unlock()
		log.Printf("heartbeat server=%s device=%s cpu=%d ram=%d storage=%d", hb.ServerID, hb.DeviceID, hb.ResourcePolicy.CPUThreads, hb.ResourcePolicy.MemoryBytes, hb.ResourcePolicy.StorageBytes)
		write(w, 200, backend.HeartbeatResponse{OK: true})
	})

	// Remote queue consumed by a registered lAbio Server.
	mux.HandleFunc("GET /v1/servers/{server}/jobs", func(w http.ResponseWriter, r *http.Request) {
		serverID, token := r.PathValue("server"), bearer(r)
		s.Lock()
		defer s.Unlock()
		srv := s.servers[serverID]
		if srv == nil || srv.Token != token {
			write(w, 401, map[string]string{"error": "unauthorized"})
			return
		}
		out := []backend.RemoteJob{}
		for _, j := range s.jobs {
			if j.ServerID == serverID && j.Status == "queued" {
				out = append(out, j.RemoteJob)
			}
		}
		sort.Slice(out, func(i, j int) bool { return out[i].CreatedAt.Before(out[j].CreatedAt) })
		write(w, 200, out)
	})

	for _, action := range []string{"accept", "progress", "complete", "fail"} {
		action := action
		mux.HandleFunc("POST /v1/jobs/{job}/"+action, func(w http.ResponseWriter, r *http.Request) {
			token, id := bearer(r), r.PathValue("job")
			var upd backend.RemoteJobUpdate
			if json.NewDecoder(r.Body).Decode(&upd) != nil {
				write(w, 400, map[string]string{"error": "invalid update"})
				return
			}
			s.Lock()
			defer s.Unlock()
			j := s.jobs[id]
			if j == nil {
				write(w, 404, map[string]string{"error": "job not found"})
				return
			}
			srv := s.servers[j.ServerID]
			if srv == nil || srv.Token != token || upd.ServerID != j.ServerID {
				write(w, 401, map[string]string{"error": "unauthorized"})
				return
			}
			if upd.LocalJobID != "" {
				j.LocalJobID = upd.LocalJobID
			}
			switch action {
			case "accept":
				j.Status = "accepted"
			case "progress":
				j.Status = upd.Status
			case "complete":
				j.Status = "completed"
				j.Result = upd.Result
				j.Uploaded = upd.Uploaded
			case "fail":
				j.Status = upd.Status
				if j.Status == "" {
					j.Status = "failed"
				}
				j.Error = upd.Error
			}
			j.UpdatedAt = time.Now().UTC()
			write(w, 200, map[string]any{"ok": true, "job_id": id, "status": j.Status})
		})
	}

	mux.HandleFunc("GET /dev/object/{job}/{name}", func(w http.ResponseWriter, r *http.Request) {
		jobID, name := r.PathValue("job"), r.PathValue("name")
		if !verifyObjectSignature(s.signingKey, http.MethodGet, jobID, name, r.URL.Query().Get("expires"), r.URL.Query().Get("sig")) {
			write(w, 403, map[string]string{"error": "invalid or expired signed URL"})
			return
		}
		if name != "sample.fastq" {
			http.NotFound(w, r)
			return
		}
		s.Lock()
		j := s.jobs[jobID]
		s.Unlock()
		if j == nil {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/octet-stream")
		fmt.Fprint(w, sampleFASTQ)
	})

	mux.HandleFunc("PUT /dev/object/{job}/{name}", func(w http.ResponseWriter, r *http.Request) {
		jobID, name := r.PathValue("job"), r.PathValue("name")
		if !verifyObjectSignature(s.signingKey, http.MethodPut, jobID, name, r.URL.Query().Get("expires"), r.URL.Query().Get("sig")) {
			write(w, 403, map[string]string{"error": "invalid or expired signed URL"})
			return
		}
		const maxObject = int64(64 << 20)
		b, err := io.ReadAll(io.LimitReader(r.Body, maxObject+1))
		if err != nil || int64(len(b)) > maxObject {
			write(w, 413, map[string]string{"error": "object too large"})
			return
		}
		sum := fmt.Sprintf("%x", sha256.Sum256(b))
		if hdr := strings.TrimSpace(r.Header.Get("X-LABIO-SHA256")); hdr != "" && !strings.EqualFold(hdr, sum) {
			write(w, 400, map[string]string{"error": "SHA-256 mismatch"})
			return
		}
		s.Lock()
		if s.jobs[jobID] == nil {
			s.Unlock()
			write(w, 404, map[string]string{"error": "job not found"})
			return
		}
		if s.objects[jobID] == nil {
			s.objects[jobID] = map[string]storedObject{}
		}
		s.objects[jobID][name] = storedObject{Name: name, SizeBytes: int64(len(b)), SHA256: sum, StoredAt: time.Now().UTC(), Data: b}
		s.Unlock()
		write(w, 200, map[string]any{"ok": true, "name": name, "size_bytes": len(b), "sha256": sum})
	})

	mux.HandleFunc("GET /dev/objects/{job}", func(w http.ResponseWriter, r *http.Request) {
		s.Lock()
		objs := s.objects[r.PathValue("job")]
		out := make([]storedObject, 0, len(objs))
		for _, o := range objs {
			out = append(out, o)
		}
		s.Unlock()
		sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
		write(w, 200, out)
	})

	// Creates a typed fastp job using the built-in sample FASTQ.
	mux.HandleFunc("POST /dev/jobs/fastp", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			ServerID     string `json:"server_id"`
			WorkspaceID  string `json:"workspace_id"`
			ProjectID    string `json:"project_id"`
			Threads      int    `json:"threads"`
			MemoryBytes  uint64 `json:"memory_bytes"`
			StorageBytes uint64 `json:"storage_bytes"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		s.Lock()
		defer s.Unlock()
		if req.ServerID == "" && len(s.servers) == 1 {
			for id := range s.servers {
				req.ServerID = id
			}
		}
		if s.servers[req.ServerID] == nil {
			write(w, 400, map[string]string{"error": "unknown server_id"})
			return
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
		if req.WorkspaceID == "" {
			req.WorkspaceID = "remote"
		}
		if req.ProjectID == "" {
			req.ProjectID = "default"
		}
		id := "rjob_" + randomHex(8)
		now := time.Now().UTC()
		expires := now.Add(30 * time.Minute)
		inputURL := signedObjectURL(s.signingKey, http.MethodGet, id, "sample.fastq", expires)
		sampleBytes := []byte(sampleFASTQ)
		input := backend.RemoteInput{Name: "sample.fastq", DownloadURL: inputURL, SHA256: fmt.Sprintf("%x", sha256.Sum256(sampleBytes)), SizeBytes: int64(len(sampleBytes)), ExpiresAt: expires}
		outputNames := []string{"output.fastq", "fastp.json", "fastp.html", "fastp.log", "manifest.json"}
		outputs := make([]backend.RemoteOutput, 0, len(outputNames))
		for _, name := range outputNames {
			outputs = append(outputs, backend.RemoteOutput{Name: name, UploadURL: signedObjectURL(s.signingKey, http.MethodPut, id, name, expires), ExpiresAt: expires})
		}
		job := &devJob{RemoteJob: backend.RemoteJob{ID: id, ServerID: req.ServerID, Tool: "fastp", Inputs: []backend.RemoteInput{input}, Outputs: outputs, WorkspaceID: req.WorkspaceID, ProjectID: req.ProjectID, Resources: backend.RemoteResources{Threads: req.Threads, MemoryBytes: req.MemoryBytes, StorageBytes: req.StorageBytes}, Status: "queued", CreatedAt: now}, UpdatedAt: now}
		s.jobs[id] = job
		write(w, 201, job)
	})

	mux.HandleFunc("GET /dev/jobs", func(w http.ResponseWriter, r *http.Request) {
		s.Lock()
		defer s.Unlock()
		out := make([]devJob, 0, len(s.jobs))
		for _, j := range s.jobs {
			out = append(out, *j)
		}
		sort.Slice(out, func(i, j int) bool { return out[i].CreatedAt.After(out[j].CreatedAt) })
		write(w, 200, out)
	})

	mux.HandleFunc("GET /dev/servers", func(w http.ResponseWriter, r *http.Request) {
		s.Lock()
		defer s.Unlock()
		out := make([]devServer, 0, len(s.servers))
		for _, v := range s.servers {
			out = append(out, *v)
		}
		write(w, 200, out)
	})

	// JSON authorization endpoint for automated integration tests.
	mux.HandleFunc("POST /dev/authorize", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Code           string            `json:"code"`
			Mode           string            `json:"mode"`
			OrganizationID string            `json:"organization_id"`
			ResourcePolicy *resources.Policy `json:"resource_policy"`
		}
		if json.NewDecoder(r.Body).Decode(&req) != nil {
			write(w, 400, map[string]string{"error": "invalid request"})
			return
		}
		s.Lock()
		defer s.Unlock()
		p := s.byCode[req.Code]
		if p == nil {
			write(w, 404, map[string]string{"error": "code not found"})
			return
		}
		authorizeLocked(s, p, req.Mode, req.OrganizationID, req.ResourcePolicy)
		write(w, 200, map[string]any{"ok": true, "server_id": p.ServerID, "code": p.Code})
	})

	mux.HandleFunc("/dev/register", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_ = devRegistrationTemplate.Execute(w, map[string]string{"Code": r.URL.Query().Get("code")})
			return
		}
		if r.Method != http.MethodPost {
			http.Error(w, "method not allowed", 405)
			return
		}
		if err := r.ParseForm(); err != nil {
			http.Error(w, "invalid form", 400)
			return
		}
		code := r.FormValue("code")
		s.Lock()
		p := s.byCode[code]
		if p == nil {
			s.Unlock()
			http.Error(w, "pairing code not found", 404)
			return
		}
		cores, _ := strconv.Atoi(r.FormValue("cores"))
		threads, _ := strconv.Atoi(r.FormValue("threads"))
		ram, _ := strconv.ParseUint(r.FormValue("ram_gib"), 10, 64)
		storage, _ := strconv.ParseUint(r.FormValue("storage_gib"), 10, 64)
		jobs, _ := strconv.Atoi(r.FormValue("jobs"))
		var pol *resources.Policy
		if threads > 0 && ram > 0 && jobs > 0 {
			x := resources.Policy{Configured: true, CPUCores: cores, CPUThreads: threads, MemoryBytes: ram << 30, StorageBytes: storage << 30, MaxConcurrentJobs: jobs}
			if r.FormValue("gpu") == "on" {
				x.GPUEnabled = true
				x.GPUIndexes = []int{0}
				v, _ := strconv.ParseUint(r.FormValue("vram_gib"), 10, 64)
				x.VRAMLimitBytes = v << 30
			}
			pol = &x
		}
		authorizeLocked(s, p, r.FormValue("mode"), r.FormValue("organization_id"), pol)
		serverID := p.ServerID
		s.Unlock()
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprintf(w, "<html><body><h1>lAbio Server authorized</h1><p>Server ID: <code>%s</code></p><p>Remote queue is now available.</p></body></html>", serverID)
	})

	log.Println("LABIO development backend v0.5.1 listening on 127.0.0.1:9090")
	log.Fatal(http.ListenAndServe("127.0.0.1:9090", mux))
}

func authorizeLocked(s *store, p *pending, mode, org string, pol *resources.Policy) {
	p.Authorized = true
	p.ServerID = "srv_" + randomHex(8)
	p.Token = "dev_" + randomHex(24)
	if mode != "" {
		p.Mode = mode
	}
	p.Org = org
	p.Policy = pol
	s.servers[p.ServerID] = &devServer{ServerID: p.ServerID, DeviceID: p.DeviceID, Token: p.Token, Mode: p.Mode, Org: p.Org}
}

func bearer(r *http.Request) string {
	h := r.Header.Get("Authorization")
	if strings.HasPrefix(h, "Bearer ") {
		return strings.TrimSpace(strings.TrimPrefix(h, "Bearer "))
	}
	return ""
}

var devRegistrationTemplate = template.Must(template.New("register").Parse(`<!doctype html><html><head><meta charset="utf-8"><title>lAbio Server DEV Registrator</title><style>body{font-family:system-ui,sans-serif;max-width:760px;margin:40px auto;padding:0 20px;background:#f7f9fc;color:#10203a}form{background:white;padding:24px;border-radius:14px;box-shadow:0 4px 20px #0001}label{display:block;margin:12px 0 4px}input,select{width:100%;padding:9px;box-sizing:border-box}button{margin-top:20px;padding:11px 18px;font-weight:700}.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.check{display:flex;gap:8px;align-items:center}.check input{width:auto}</style></head><body><h1>lAbio Server DEV</h1><p>Development-only pairing page.</p><form method="post" action="/dev/register"><label>Pairing code</label><input name="code" value="{{.Code}}" required><label>Ownership</label><select name="mode"><option value="personal">Personal</option><option value="institutional">Institutional</option></select><label>Organization ID</label><input name="organization_id" placeholder="udesc"><h3>Shared resources (optional override)</h3><div class="grid"><div><label>Physical cores</label><input name="cores" type="number" min="0" value="32"></div><div><label>Threads</label><input name="threads" type="number" min="1" value="64"></div><div><label>RAM GiB</label><input name="ram_gib" type="number" min="1" value="64"></div><div><label>Storage GiB</label><input name="storage_gib" type="number" min="0" value="500"></div><div><label>Concurrent jobs</label><input name="jobs" type="number" min="1" value="3"></div><div><label>VRAM GiB</label><input name="vram_gib" type="number" min="0" value="12"></div></div><label class="check"><input name="gpu" type="checkbox"> Share GPU 0</label><button type="submit">Authorize server</button></form></body></html>`))

const sampleFASTQ = "@LABIO_REMOTE_1\nACGTACGTACGTACGTACGTACGTACGTACGT\n+\nIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIII\n@LABIO_REMOTE_2\nTGCATGCATGCATGCATGCATGCATGCATGCA\n+\nIIIIIIIIIIIIIIIIIIIIIIIIIIIIIIII\n"

func signedObjectURL(key []byte, method, jobID, name string, expires time.Time) string {
	exp := strconv.FormatInt(expires.Unix(), 10)
	sig := objectSignature(key, method, jobID, name, exp)
	return fmt.Sprintf("http://127.0.0.1:9090/dev/object/%s/%s?expires=%s&sig=%s", urlPath(jobID), urlPath(name), exp, sig)
}

func verifyObjectSignature(key []byte, method, jobID, name, expires, sig string) bool {
	n, err := strconv.ParseInt(expires, 10, 64)
	if err != nil || time.Now().UTC().Unix() > n {
		return false
	}
	want := objectSignature(key, method, jobID, name, expires)
	return hmac.Equal([]byte(want), []byte(sig))
}

func objectSignature(key []byte, method, jobID, name, expires string) string {
	h := hmac.New(sha256.New, key)
	fmt.Fprintf(h, "%s\n%s\n%s\n%s", method, jobID, name, expires)
	return hex.EncodeToString(h.Sum(nil))
}

func urlPath(s string) string {
	r := strings.NewReplacer("%", "%25", "/", "%2F", "?", "%3F", "#", "%23", " ", "%20")
	return r.Replace(s)
}

func shortCode() string {
	b := make([]byte, 4)
	_, _ = rand.Read(b)
	h := strings.ToUpper(hex.EncodeToString(b))
	return h[:4] + "-" + h[4:8]
}
func randomHex(n int) string { b := make([]byte, n); _, _ = rand.Read(b); return hex.EncodeToString(b) }
func write(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
