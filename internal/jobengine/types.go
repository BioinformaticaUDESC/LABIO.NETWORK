package jobengine

import "time"

const (
	StatusQueued    = "queued"
	StatusPreparing = "preparing"
	StatusRunning   = "running"
	StatusCompleted = "completed"
	StatusFailed    = "failed"
	StatusCancelled = "cancelled"
	StatusRejected  = "rejected"
)

type Resources struct {
	Threads      int    `json:"threads"`
	MemoryBytes  uint64 `json:"memory_bytes"`
	StorageBytes uint64 `json:"storage_bytes"`
	GPU          bool   `json:"gpu"`
}

type ContainerInfo struct {
	Runtime string `json:"runtime"`
	Path    string `json:"path"`
	SHA256  string `json:"sha256"`
	Source  string `json:"source"`
}

type Metadata struct {
	SchemaVersion int           `json:"schema_version"`
	Kind          string        `json:"kind"`
	ID            string        `json:"id"`
	Tool          string        `json:"tool"`
	Status        string        `json:"status"`
	Resources     Resources     `json:"resources"`
	Container     ContainerInfo `json:"container,omitempty"`
	WorkspaceID   string        `json:"workspace_id,omitempty"`
	ProjectID     string        `json:"project_id,omitempty"`
	WorkspacePath string        `json:"workspace_path,omitempty"`
	OriginalInput string        `json:"original_input,omitempty"`
	InputFile     string        `json:"input_file,omitempty"`
	OutputFile    string        `json:"output_file,omitempty"`
	JSONReport    string        `json:"json_report,omitempty"`
	HTMLReport    string        `json:"html_report,omitempty"`
	LogFile       string        `json:"log_file,omitempty"`
	CreatedAt     time.Time     `json:"created_at"`
	StartedAt     *time.Time    `json:"started_at,omitempty"`
	FinishedAt    *time.Time    `json:"finished_at,omitempty"`
	ExitCode      *int          `json:"exit_code,omitempty"`
	Error         string        `json:"error,omitempty"`
}

type FastpRequest struct {
	Threads      int
	MemoryBytes  uint64
	StorageBytes uint64
	InputName    string
	WorkspaceID  string
	ProjectID    string
}
