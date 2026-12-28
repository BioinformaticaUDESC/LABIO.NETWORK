package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/BioinformaticaUDESC/labio-server/internal/config"
	"github.com/BioinformaticaUDESC/labio-server/internal/hardware"
	"github.com/BioinformaticaUDESC/labio-server/internal/resources"
	"github.com/BioinformaticaUDESC/labio-server/internal/state"
	lstorage "github.com/BioinformaticaUDESC/labio-server/internal/storage"
	"github.com/BioinformaticaUDESC/labio-server/internal/tools"
)

var version = "dev"

func usage() {
	fmt.Print(`lAbio Server control utility

Usage:
  labioctl status
  labioctl hardware [--local]
  labioctl storage list
  labioctl storage devices
  labioctl storage show
  labioctl storage set PATH
  labioctl storage verify
  labioctl storage roles
  labioctl storage set-role ROLE PATH
  labioctl storage clear-role ROLE
  labioctl resources show
  labioctl resources set --cores N --threads N --ram SIZE --storage SIZE --jobs N [--gpu none|all|0,1] [--vram SIZE]
  labioctl register
  labioctl registration [reset]
  labioctl software [--local]
  labioctl tools status TOOL
  labioctl tools pull TOOL
  labioctl tools self-test TOOL
  labioctl jobs submit fastp --input FILE [--threads N] [--memory SIZE] [--storage SIZE] [--workspace ID] [--project ID]
  labioctl jobs list
  labioctl jobs show JOB_ID
  labioctl jobs status JOB_ID
  labioctl jobs logs JOB_ID [--tail BYTES]
  labioctl jobs cancel JOB_ID
  labioctl workspace list
  labioctl workspace create WORKSPACE_ID
  labioctl workspace show WORKSPACE_ID
  labioctl workspace projects WORKSPACE_ID
  labioctl workspace project create WORKSPACE_ID PROJECT_ID
  labioctl workspace jobs WORKSPACE_ID PROJECT_ID
  labioctl workspace job show WORKSPACE_ID PROJECT_ID JOB_ID
  labioctl workspace attach WORKSPACE_ID PROJECT_ID JOB_ID
  labioctl remote jobs
  labioctl catalog
  labioctl runtime
  labioctl config
  labioctl version

Examples:
  labioctl resources set --cores 32 --threads 64 --ram 64GiB --storage 500GiB --jobs 3 --gpu all
  labioctl tools pull fastp
  labioctl tools self-test fastp
  labioctl workspace create local
  labioctl workspace project create local default
  labioctl jobs submit fastp --input sample.fastq.gz --threads 8 --memory 8GiB --workspace local --project default
  labioctl jobs list
  labioctl register
`)
}

func main() {
	if len(os.Args) < 2 {
		usage()
		os.Exit(2)
	}
	switch os.Args[1] {
	case "status":
		prettyGET(localURL("/v1/status"))
	case "hardware":
		hardwareCommand(os.Args[2:])
	case "storage":
		storageCommand(os.Args[2:])
	case "resources":
		resourcesCommand(os.Args[2:])
	case "register":
		registerCommand()
	case "registration":
		registrationCommand(os.Args[2:])
	case "software":
		softwareCommand(os.Args[2:])
	case "tools":
		toolsCommand(os.Args[2:])
	case "jobs":
		jobsCommand(os.Args[2:])
	case "workspace":
		workspaceCommand(os.Args[2:])
	case "remote":
		remoteCommand(os.Args[2:])
	case "catalog":
		catalogCommand()
	case "runtime":
		prettyGET(localURL("/v1/runtime"))
	case "config":
		c := mustConfig()
		b, _ := json.MarshalIndent(c, "", "  ")
		fmt.Println(string(b))
	case "version":
		fmt.Printf("labioctl %s\n", version)
	default:
		usage()
		os.Exit(2)
	}
}

func registrationCommand(args []string) {
	if len(args) == 0 {
		prettyGET(localURL("/v1/registration"))
		return
	}
	if len(args) == 1 && args[0] == "reset" {
		b, err := requestJSON(http.MethodDelete, localURL("/v1/registration"), nil)
		if err != nil {
			fatal(err.Error())
		}
		prettyJSON(b)
		return
	}
	fatal("usage: labioctl registration [reset]")
}

func hardwareCommand(args []string) {
	if len(args) > 0 && args[0] == "--local" {
		printHardware(hardware.Detect())
		return
	}
	b, err := get(localURL("/v1/hardware"))
	if err != nil {
		fatal("lAbio Server is not responding: " + err.Error())
	}
	var hw hardware.Info
	if err := json.Unmarshal(b, &hw); err != nil {
		fatal("invalid hardware response: " + err.Error())
	}
	printHardware(hw)
}

func storageCommand(args []string) {
	if len(args) == 0 || args[0] == "show" || args[0] == "verify" {
		b, err := get(localURL("/v1/storage"))
		if err != nil {
			fatal(err.Error())
		}
		var v lstorage.Status
		if err := json.Unmarshal(b, &v); err != nil {
			fatal("invalid storage response: " + err.Error())
		}
		fmt.Printf("Selected path: %s\nDevice:        %s\nFilesystem:    %s\nUUID:          %s\nReady:         %t\nVerified:      %t\nTotal:         %s\nFree:          %s\n", v.Path, blankDash(v.Device), blankDash(v.FSType), blankDash(v.FSUUID), v.Ready, v.Verified, lstorage.HumanBytes(v.TotalBytes), lstorage.HumanBytes(v.FreeBytes))
		if v.Reason != "" {
			fmt.Printf("Note:          %s\n", v.Reason)
		}
		if args[0] == "verify" && !v.Ready {
			os.Exit(1)
		}
		return
	}
	switch args[0] {
	case "list":
		b, err := get(localURL("/v1/storage/mounts"))
		if err != nil {
			fatal(err.Error())
		}
		var mounts []lstorage.Mount
		if err := json.Unmarshal(b, &mounts); err != nil {
			fatal("invalid mount list: " + err.Error())
		}
		fmt.Printf("%-3s %-24s %-10s %-12s %-12s %s\n", "", "MOUNT", "FS", "TOTAL", "FREE", "DEVICE")
		for _, m := range mounts {
			mark := ""
			if m.Selected {
				mark = "*"
			}
			fmt.Printf("%-3s %-24s %-10s %-12s %-12s %s\n", mark, m.MountPoint, m.FSType, lstorage.HumanBytes(m.TotalBytes), lstorage.HumanBytes(m.FreeBytes), m.Device)
		}
	case "devices":
		b, err := get(localURL("/v1/storage/devices"))
		if err != nil {
			fatal(err.Error())
		}
		var devices []lstorage.BlockDevice
		if err := json.Unmarshal(b, &devices); err != nil {
			fatal("invalid device list: " + err.Error())
		}
		fmt.Printf("%-12s %-7s %-11s %-9s %-20s %-18s %s\n", "PATH", "TYPE", "SIZE", "FS", "MOUNT", "UUID", "MODEL")
		for _, d := range devices {
			mount := "-"
			if len(d.MountPoints) > 0 {
				mount = strings.Join(d.MountPoints, ",")
			}
			fmt.Printf("%-12s %-7s %-11s %-9s %-20s %-18s %s\n", d.Path, d.Type, lstorage.HumanBytes(d.SizeBytes), blankDash(d.FSType), trimWidth(mount, 20), trimWidth(blankDash(d.UUID), 18), d.Model)
		}
	case "set":
		if len(args) != 2 {
			fatal("usage: labioctl storage set PATH")
		}
		b, err := requestJSON(http.MethodPut, localURL("/v1/storage"), lstorage.Selection{Path: args[1]})
		if err != nil {
			fatal(err.Error())
		}
		prettyJSON(b)
	case "roles":
		b, err := get(localURL("/v1/storage/roles"))
		if err != nil {
			fatal(err.Error())
		}
		var roles map[string]lstorage.Status
		if err := json.Unmarshal(b, &roles); err != nil {
			fatal("invalid role response: " + err.Error())
		}
		fmt.Printf("%-12s %-34s %-7s %-12s %s\n", "ROLE", "PATH", "READY", "FREE", "DEVICE")
		for _, role := range lstorage.ValidRoles {
			v := roles[role]
			fmt.Printf("%-12s %-34s %-7t %-12s %s\n", role, trimWidth(v.Path, 34), v.Ready, lstorage.HumanBytes(v.FreeBytes), blankDash(v.Device))
		}
	case "set-role":
		if len(args) != 3 {
			fatal("usage: labioctl storage set-role ROLE PATH")
		}
		b, err := requestJSON(http.MethodPut, localURL("/v1/storage/roles/"+args[1]), lstorage.Selection{Path: args[2]})
		if err != nil {
			fatal(err.Error())
		}
		prettyJSON(b)
	case "clear-role":
		if len(args) != 2 {
			fatal("usage: labioctl storage clear-role ROLE")
		}
		b, err := requestJSON(http.MethodDelete, localURL("/v1/storage/roles/"+args[1]), nil)
		if err != nil {
			fatal(err.Error())
		}
		prettyJSON(b)
	default:
		fatal("usage: labioctl storage list|devices|show|set PATH|verify|roles|set-role ROLE PATH|clear-role ROLE")
	}
}

func blankDash(s string) string {
	if strings.TrimSpace(s) == "" {
		return "-"
	}
	return s
}
func trimWidth(s string, n int) string {
	if len(s) <= n {
		return s
	}
	if n <= 1 {
		return s[:n]
	}
	return s[:n-1] + "…"
}

func registerCommand() {
	body, err := requestJSON(http.MethodPost, localURL("/v1/registration/start"), nil)
	if err != nil {
		fatal("cannot start registration: " + err.Error())
	}
	var reg struct {
		DeviceID        string    `json:"device_id"`
		PairingCode     string    `json:"pairing_code"`
		VerificationURI string    `json:"verification_uri"`
		Status          string    `json:"status"`
		ExpiresAt       time.Time `json:"expires_at"`
		PollInterval    int       `json:"poll_interval_seconds"`
	}
	if err := json.Unmarshal(body, &reg); err != nil {
		fatal("invalid registration response: " + err.Error())
	}
	if reg.PollInterval <= 0 {
		reg.PollInterval = 3
	}
	fmt.Println("lAbio Server Registration")
	fmt.Printf("\nDevice ID:    %s\n", reg.DeviceID)
	fmt.Printf("Pairing code: %s\n", reg.PairingCode)
	fmt.Printf("Open:         %s\n\n", reg.VerificationURI)
	fmt.Println("Authorize the server in LABIO.NETWORK. Waiting for authorization (Ctrl+C to stop)...")
	ticker := time.NewTicker(time.Duration(reg.PollInterval) * time.Second)
	defer ticker.Stop()
	deadline := time.Now().Add(10 * time.Minute)
	for time.Now().Before(deadline) {
		<-ticker.C
		b, err := requestJSON(http.MethodPost, localURL("/v1/registration/poll"), nil)
		if err != nil {
			fmt.Fprintf(os.Stderr, "backend pending/unavailable: %v\n", err)
			continue
		}
		var v map[string]any
		_ = json.Unmarshal(b, &v)
		if status, _ := v["status"].(string); status == "authorized" {
			fmt.Println("\n✓ Server authorized")
			prettyJSON(b)
			return
		}
		fmt.Print(".")
	}
	fatal("registration timed out; run labioctl register again")
}

func resourcesCommand(args []string) {
	if len(args) == 0 || args[0] == "show" {
		prettyGET(localURL("/v1/resources"))
		return
	}
	if args[0] == "disable" {
		b, err := requestJSON(http.MethodDelete, localURL("/v1/resources"), nil)
		if err != nil {
			fatal(err.Error())
		}
		prettyJSON(b)
		return
	}

	if args[0] != "set" {
		fatal("usage: labioctl resources show|set|disable")
	}
	fs := flag.NewFlagSet("resources set", flag.ExitOnError)
	cores := fs.Int("cores", 0, "shared physical CPU cores (optional)")
	threads := fs.Int("threads", 0, "shared logical CPU threads")
	cpuAlias := fs.Int("cpu", 0, "deprecated alias for --threads")
	ram := fs.String("ram", "", "shared RAM, e.g. 64GiB")
	storage := fs.String("storage", "", "shared storage, e.g. 500GiB")
	jobs := fs.Int("jobs", 0, "maximum concurrent jobs")
	gpu := fs.String("gpu", "none", "none, all, or comma-separated GPU indexes")
	vram := fs.String("vram", "", "optional VRAM limit")
	_ = fs.Parse(args[1:])
	rb, err := parseBytes(*ram)
	if err != nil {
		fatal("ram: " + err.Error())
	}
	sb, err := parseBytes(*storage)
	if err != nil {
		fatal("storage: " + err.Error())
	}
	var vb uint64
	if *vram != "" {
		vb, err = parseBytes(*vram)
		if err != nil {
			fatal("vram: " + err.Error())
		}
	}
	sharedThreads := *threads
	if sharedThreads == 0 && *cpuAlias > 0 {
		sharedThreads = *cpuAlias
	}
	p := resources.Policy{Configured: true, CPUCores: *cores, CPUThreads: sharedThreads, MemoryBytes: rb, StorageBytes: sb, MaxConcurrentJobs: *jobs, VRAMLimitBytes: vb}
	hw := hardware.Detect()
	switch *gpu {
	case "none":
		p.GPUEnabled = false
	case "all":
		p.GPUEnabled = true
		for i := range hw.GPUs {
			p.GPUIndexes = append(p.GPUIndexes, i)
		}
	default:
		p.GPUEnabled = true
		for _, part := range strings.Split(*gpu, ",") {
			i, err := strconv.Atoi(strings.TrimSpace(part))
			if err != nil || i < 0 {
				fatal("--gpu must be none, all, or comma-separated GPU indexes such as 0,1")
			}
			p.GPUIndexes = append(p.GPUIndexes, i)
		}
	}
	if p.GPUEnabled {
		ids, err := resources.AuthorizeGPUIndexes(
			hw, p.GPUIndexes,
		)
		if err != nil {
			fatal(err.Error())
		}
		p.GPUIds = ids
		p.GPUIndexes = nil
	}

	b, err := requestJSON(http.MethodPut, localURL("/v1/resources"), p)
	if err != nil {
		fatal(err.Error())
	}
	prettyJSON(b)
}

func softwareCommand(args []string) {
	c := mustConfig()
	local := len(args) > 0 && args[0] == "--local"
	var statuses []tools.Status
	if local {
		m, err := tools.Load(c.ToolsManifest)
		if err != nil {
			fatal(err.Error())
		}
		statuses = tools.Detect(m)
	} else {
		b, err := get(localURL("/v1/tools"))
		if err != nil {
			fatal("lAbio Server is not responding: " + err.Error())
		}
		if err := json.Unmarshal(b, &statuses); err != nil {
			fatal(err.Error())
		}
	}
	fmt.Printf("%-16s %-28s %-10s %s\n", "ID", "NAME", "STATUS", "PATH")
	for _, s := range statuses {
		st := "MISSING"
		if !s.Tool.Enabled {
			st = "DISABLED"
		} else if s.Available {
			st = "READY"
		}
		fmt.Printf("%-16s %-28s %-10s %s\n", s.Tool.ID, s.Tool.Name, st, s.Path)
	}
}

func toolsCommand(args []string) {
	if len(args) != 2 {
		fatal("usage: labioctl tools status|pull|self-test TOOL")
	}
	action, toolID := args[0], args[1]
	switch action {
	case "status":
		prettyGET(localURL("/v1/containers/" + toolID))
	case "pull":
		b, err := requestJSONWithTimeout(http.MethodPost, localURL("/v1/containers/"+toolID+"/pull"), nil, 35*time.Minute)
		if err != nil {
			fatal(err.Error())
		}
		prettyJSON(b)
	case "self-test":
		b, err := requestJSONWithTimeout(http.MethodPost, localURL("/v1/self-test/"+toolID), nil, 10*time.Minute)
		if err != nil {
			fatal(err.Error())
		}
		prettyJSON(b)
	default:
		fatal("usage: labioctl tools status|pull|self-test TOOL")
	}
}

func jobsCommand(args []string) {
	if len(args) == 0 || args[0] == "list" {
		b, err := get(localURL("/v1/jobs"))
		if err != nil {
			fatal(err.Error())
		}
		var items []struct {
			ID          string    `json:"id"`
			Status      string    `json:"status"`
			Tool        string    `json:"tool"`
			Threads     int       `json:"threads"`
			CreatedAt   time.Time `json:"created_at"`
			ModTime     time.Time `json:"modified_at"`
			WorkspaceID string    `json:"workspace_id"`
			ProjectID   string    `json:"project_id"`
		}
		if err := json.Unmarshal(b, &items); err != nil {
			fatal("invalid jobs response: " + err.Error())
		}
		fmt.Printf("%-44s %-11s %-9s %-7s %-12s %-12s %s\n", "JOB ID", "STATUS", "TOOL", "THREADS", "WORKSPACE", "PROJECT", "CREATED (UTC)")
		for _, j := range items {
			created := j.CreatedAt
			if created.IsZero() {
				created = j.ModTime
			}
			status, tool := j.Status, j.Tool
			if status == "" {
				status = "legacy"
			}
			if tool == "" {
				tool = "-"
			}
			ws, project := j.WorkspaceID, j.ProjectID
			if ws == "" {
				ws = "-"
			}
			if project == "" {
				project = "-"
			}
			fmt.Printf("%-44s %-11s %-9s %-7d %-12s %-12s %s\n", trimWidth(j.ID, 44), status, tool, j.Threads, trimWidth(ws, 12), trimWidth(project, 12), created.UTC().Format(time.RFC3339))
		}
		return
	}
	switch args[0] {
	case "submit":
		if len(args) < 2 {
			fatal("usage: labioctl jobs submit fastp --input FILE [--threads N] [--memory SIZE] [--storage SIZE] [--workspace ID] [--project ID]")
		}
		if args[1] != "fastp" {
			fatal("v0.5.1 supports jobs submit fastp only")
		}
		fs := flag.NewFlagSet("jobs submit fastp", flag.ExitOnError)
		input := fs.String("input", "", "FASTQ/FASTQ.GZ input file")
		threads := fs.Int("threads", 2, "CPU threads")
		memory := fs.String("memory", "2GiB", "memory reservation")
		storageReq := fs.String("storage", "4GiB", "job storage reservation")
		workspaceID := fs.String("workspace", "local", "workspace id")
		projectID := fs.String("project", "default", "project id")
		_ = fs.Parse(args[2:])
		if *input == "" {
			fatal("--input is required")
		}
		memBytes, err := parseBytes(*memory)
		if err != nil {
			fatal("memory: " + err.Error())
		}
		storageBytes, err := parseBytes(*storageReq)
		if err != nil {
			fatal("storage: " + err.Error())
		}
		b, err := submitFastp(*input, *threads, memBytes, storageBytes, *workspaceID, *projectID)
		if err != nil {
			fatal(err.Error())
		}
		prettyJSON(b)
	case "show":
		if len(args) != 2 {
			fatal("usage: labioctl jobs show JOB_ID")
		}
		prettyGET(localURL("/v1/jobs/" + args[1]))
	case "status":
		if len(args) != 2 {
			fatal("usage: labioctl jobs status JOB_ID")
		}
		prettyGET(localURL("/v1/jobs/" + args[1] + "/status"))
	case "logs":
		if len(args) < 2 {
			fatal("usage: labioctl jobs logs JOB_ID [--tail BYTES]")
		}
		fs := flag.NewFlagSet("jobs logs", flag.ExitOnError)
		tail := fs.Int64("tail", 65536, "maximum bytes from end of log")
		_ = fs.Parse(args[2:])
		b, err := get(localURL("/v1/jobs/" + args[1] + "/logs?tail=" + strconv.FormatInt(*tail, 10)))
		if err != nil {
			fatal(err.Error())
		}
		fmt.Print(string(b))
		if len(b) > 0 && b[len(b)-1] != '\n' {
			fmt.Println()
		}
	case "cancel":
		if len(args) != 2 {
			fatal("usage: labioctl jobs cancel JOB_ID")
		}
		b, err := requestJSON(http.MethodPost, localURL("/v1/jobs/"+args[1]+"/cancel"), nil)
		if err != nil {
			fatal(err.Error())
		}
		prettyJSON(b)
	default:
		fatal("usage: labioctl jobs submit|list|show|status|logs|cancel")
	}
}

func submitFastp(inputPath string, threads int, memoryBytes, storageBytes uint64, workspaceID, projectID string) ([]byte, error) {
	f, err := os.Open(inputPath)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	pr, pw := io.Pipe()
	mw := multipart.NewWriter(pw)
	errCh := make(chan error, 1)
	go func() {
		defer close(errCh)
		if err := mw.WriteField("threads", strconv.Itoa(threads)); err != nil {
			_ = pw.CloseWithError(err)
			errCh <- err
			return
		}
		if err := mw.WriteField("memory_bytes", strconv.FormatUint(memoryBytes, 10)); err != nil {
			_ = pw.CloseWithError(err)
			errCh <- err
			return
		}
		if err := mw.WriteField("storage_bytes", strconv.FormatUint(storageBytes, 10)); err != nil {
			_ = pw.CloseWithError(err)
			errCh <- err
			return
		}
		if err := mw.WriteField("workspace_id", workspaceID); err != nil {
			_ = pw.CloseWithError(err)
			errCh <- err
			return
		}
		if err := mw.WriteField("project_id", projectID); err != nil {
			_ = pw.CloseWithError(err)
			errCh <- err
			return
		}
		part, err := mw.CreateFormFile("input", filepath.Base(inputPath))
		if err != nil {
			_ = pw.CloseWithError(err)
			errCh <- err
			return
		}
		if _, err := io.Copy(part, f); err != nil {
			_ = pw.CloseWithError(err)
			errCh <- err
			return
		}
		if err := mw.Close(); err != nil {
			_ = pw.CloseWithError(err)
			errCh <- err
			return
		}
		_ = pw.Close()
	}()
	req, err := http.NewRequest(http.MethodPost, localURL("/v1/jobs/submit/fastp"), pr)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", mw.FormDataContentType())
	client := http.Client{Timeout: 2 * time.Hour}
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	b, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}
	for e := range errCh {
		if e != nil {
			return nil, e
		}
	}
	if resp.StatusCode >= 400 {
		return nil, fmt.Errorf("HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(b)))
	}
	return b, nil
}

func workspaceCommand(args []string) {
	if len(args) == 0 || args[0] == "list" {
		b, err := get(localURL("/v1/workspaces"))
		if err != nil {
			fatal(err.Error())
		}
		var items []struct {
			ID         string    `json:"id"`
			Path       string    `json:"path"`
			ModifiedAt time.Time `json:"modified_at"`
		}
		if err := json.Unmarshal(b, &items); err != nil {
			fatal("invalid workspace response: " + err.Error())
		}
		fmt.Printf("%-24s %-40s %s\n", "WORKSPACE", "PATH", "MODIFIED (UTC)")
		for _, v := range items {
			fmt.Printf("%-24s %-40s %s\n", v.ID, trimWidth(v.Path, 40), v.ModifiedAt.UTC().Format(time.RFC3339))
		}
		return
	}
	switch args[0] {
	case "create":
		if len(args) != 2 {
			fatal("usage: labioctl workspace create WORKSPACE_ID")
		}
		b, err := requestJSON(http.MethodPut, localURL("/v1/workspaces/"+args[1]), nil)
		if err != nil {
			fatal(err.Error())
		}
		prettyJSON(b)
	case "show":
		if len(args) != 2 {
			fatal("usage: labioctl workspace show WORKSPACE_ID")
		}
		prettyGET(localURL("/v1/workspaces/" + args[1]))
	case "projects":
		if len(args) != 2 {
			fatal("usage: labioctl workspace projects WORKSPACE_ID")
		}
		b, err := get(localURL("/v1/workspaces/" + args[1] + "/projects"))
		if err != nil {
			fatal(err.Error())
		}
		var items []struct {
			ID          string    `json:"id"`
			WorkspaceID string    `json:"workspace_id"`
			Path        string    `json:"path"`
			ModifiedAt  time.Time `json:"modified_at"`
		}
		if err := json.Unmarshal(b, &items); err != nil {
			fatal(err.Error())
		}
		fmt.Printf("%-24s %-40s %s\n", "PROJECT", "PATH", "MODIFIED (UTC)")
		for _, v := range items {
			fmt.Printf("%-24s %-40s %s\n", v.ID, trimWidth(v.Path, 40), v.ModifiedAt.UTC().Format(time.RFC3339))
		}
	case "project":
		if len(args) != 4 || args[1] != "create" {
			fatal("usage: labioctl workspace project create WORKSPACE_ID PROJECT_ID")
		}
		b, err := requestJSON(http.MethodPut, localURL("/v1/workspaces/"+args[2]+"/projects/"+args[3]), nil)
		if err != nil {
			fatal(err.Error())
		}
		prettyJSON(b)
	case "jobs":
		if len(args) != 3 {
			fatal("usage: labioctl workspace jobs WORKSPACE_ID PROJECT_ID")
		}
		b, err := get(localURL("/v1/workspaces/" + args[1] + "/projects/" + args[2] + "/jobs"))
		if err != nil {
			fatal(err.Error())
		}
		var items []struct {
			ID        string    `json:"id"`
			Tool      string    `json:"tool"`
			Status    string    `json:"status"`
			UpdatedAt time.Time `json:"updated_at"`
		}
		if err := json.Unmarshal(b, &items); err != nil {
			fatal(err.Error())
		}
		fmt.Printf("%-44s %-10s %-11s %s\n", "JOB ID", "TOOL", "STATUS", "UPDATED (UTC)")
		for _, v := range items {
			fmt.Printf("%-44s %-10s %-11s %s\n", trimWidth(v.ID, 44), v.Tool, v.Status, v.UpdatedAt.UTC().Format(time.RFC3339))
		}
	case "job":
		if len(args) != 5 || args[1] != "show" {
			fatal("usage: labioctl workspace job show WORKSPACE_ID PROJECT_ID JOB_ID")
		}
		prettyGET(localURL("/v1/workspaces/" + args[2] + "/projects/" + args[3] + "/jobs/" + args[4]))
	case "attach":
		if len(args) != 4 {
			fatal("usage: labioctl workspace attach WORKSPACE_ID PROJECT_ID JOB_ID")
		}
		b, err := requestJSON(http.MethodPost, localURL("/v1/workspaces/"+args[1]+"/projects/"+args[2]+"/jobs/"+args[3]+"/attach"), nil)
		if err != nil {
			fatal(err.Error())
		}
		prettyJSON(b)
	default:
		fatal("usage: labioctl workspace list|create|show|projects|project create|jobs|job show|attach")
	}
}

func remoteCommand(args []string) {
	if len(args) != 1 || args[0] != "jobs" {
		fatal("usage: labioctl remote jobs")
	}
	b, err := get(localURL("/v1/remote/jobs"))
	if err != nil {
		fatal(err.Error())
	}
	var items []struct {
		RemoteJobID      string    `json:"remote_job_id"`
		LocalJobID       string    `json:"local_job_id"`
		Accepted         bool      `json:"accepted"`
		TerminalReported bool      `json:"terminal_reported"`
		LastLocalStatus  string    `json:"last_local_status"`
		UpdatedAt        time.Time `json:"updated_at"`
	}
	if err := json.Unmarshal(b, &items); err != nil {
		fatal("invalid remote jobs response: " + err.Error())
	}
	fmt.Printf("%-28s %-44s %-11s %-9s %-9s %s\n", "REMOTE JOB", "LOCAL JOB", "STATUS", "ACCEPTED", "REPORTED", "UPDATED (UTC)")
	for _, v := range items {
		fmt.Printf("%-28s %-44s %-11s %-9t %-9t %s\n", trimWidth(v.RemoteJobID, 28), trimWidth(v.LocalJobID, 44), blankDash(v.LastLocalStatus), v.Accepted, v.TerminalReported, v.UpdatedAt.UTC().Format(time.RFC3339))
	}
}

func catalogCommand() {
	b, err := get(localURL("/v1/catalog"))
	if err != nil {
		fatal(err.Error())
	}
	var m tools.Manifest
	if json.Unmarshal(b, &m) != nil {
		fatal("invalid catalog response")
	}
	fmt.Printf("lAbio Tool Catalog — %d tools\n\n", len(m.Tools))
	fmt.Printf("%-16s %-28s %-22s %-12s\n", "ID", "NAME", "CATEGORY", "CONTAINER")
	for _, t := range m.Tools {
		container := t.Container.Provider
		if t.Container.Package != "" {
			container += "/" + t.Container.Package
		}
		fmt.Printf("%-16s %-28s %-22s %-12s\n", t.ID, t.Name, t.Category, container)
	}
}

func localURL(path string) string { c := mustConfig(); return "http://" + c.ListenAddress + path }
func mustConfig() config.Config {
	c, err := config.Load(config.Path())
	if err != nil {
		fatal("cannot load config: " + err.Error())
	}
	return c
}
func prettyGET(url string) {
	b, err := get(url)
	if err != nil {
		fatal(err.Error())
	}
	prettyJSON(b)
}
func get(url string) ([]byte, error) { return requestJSON(http.MethodGet, url, nil) }
func requestJSON(method, url string, payload any) ([]byte, error) {
	return requestJSONWithTimeout(method, url, payload, 20*time.Second)
}

func requestJSONWithTimeout(method, url string, payload any, timeout time.Duration) ([]byte, error) {
	var r io.Reader
	if payload != nil {
		b, err := json.Marshal(payload)
		if err != nil {
			return nil, err
		}
		r = bytes.NewReader(b)
	}
	req, err := http.NewRequest(method, url, r)
	if err != nil {
		return nil, err
	}
	if payload != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	cfg := mustConfig()
	if cfg.NetworkEnabled {
		secret, err := state.ReadSecret(cfg.DataDir, "admin.secret")
		if err != nil {
			return nil, err
		}
		if !strings.HasPrefix(url, "http://"+cfg.ListenAddress+"/") {
			return nil, errors.New("refusing nonlocal administrative request")
		}
		req.Header.Set("Authorization", "Bearer "+secret)
	}
	client := http.Client{Timeout: timeout, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	b, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode >= 400 {
		return nil, fmt.Errorf("HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(b)))
	}
	return b, nil
}
func prettyJSON(b []byte) {
	var v any
	if json.Unmarshal(b, &v) != nil {
		fmt.Println(string(b))
		return
	}
	p, _ := json.MarshalIndent(v, "", "  ")
	fmt.Println(string(p))
}
func printHardware(h hardware.Info) {
	fmt.Printf("OS:            %s/%s\nKernel:        %s\nHostname:      %s\nCPU:           %s\nPhysical cores:%d\nLogical CPUs:  %d\nMemory:        %s\nStorage total: %s\nStorage free:  %s\n", h.OS, h.Architecture, h.Kernel, h.Hostname, h.CPUModel, h.PhysicalCores, h.LogicalCPUs, hardware.HumanBytes(h.MemoryBytes), hardware.HumanBytes(h.StorageTotalBytes), hardware.HumanBytes(h.StorageFreeBytes))
	if len(h.GPUs) == 0 {
		fmt.Println("GPU:           none detected")
	} else {
		for i, g := range h.GPUs {
			vram := ""
			if g.MemoryBytes > 0 {
				vram = " | VRAM " + hardware.HumanBytes(g.MemoryBytes)
			}
			fmt.Printf("GPU %d:         %s — %s%s\n", i+1, g.Vendor, g.Model, vram)
		}
	}
}
func parseBytes(s string) (uint64, error) {
	if s == "" {
		return 0, errors.New("value is required")
	}
	x := strings.TrimSpace(strings.ToUpper(s))
	units := []struct {
		s string
		m uint64
	}{{"TIB", 1 << 40}, {"GIB", 1 << 30}, {"MIB", 1 << 20}, {"TB", 1000000000000}, {"GB", 1000000000}, {"MB", 1000000}, {"B", 1}}
	for _, u := range units {
		if strings.HasSuffix(x, u.s) {
			n := strings.TrimSpace(strings.TrimSuffix(x, u.s))
			f, err := strconv.ParseFloat(n, 64)
			if err != nil || f < 0 {
				return 0, fmt.Errorf("invalid size %q", s)
			}
			return uint64(f * float64(u.m)), nil
		}
	}
	f, err := strconv.ParseFloat(x, 64)
	if err != nil {
		return 0, fmt.Errorf("invalid size %q", s)
	}
	return uint64(f), nil
}
func fatal(msg string) { fmt.Fprintln(os.Stderr, "error:", msg); os.Exit(1) }
