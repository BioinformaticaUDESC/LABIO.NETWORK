package backend

import (
	"fmt"
	"net/http"
	"net/url"
)

// DispatchAssignment is a lease descriptor, not authorization to execute.
type DispatchAssignment struct {
	LeaseID  string `json:"lease_id"`
	TaskID   string `json:"task_id"`
	Revision int64  `json:"revision"`
	Tool     string `json:"tool"`
}

// Dispatch is experimental and is not called by the remote worker.
func (c *Client) Dispatch(token, serverID string) (*DispatchAssignment, error) {
	if token == "" || serverID == "" {
		return nil, fmt.Errorf("missing server identity")
	}
	var out struct {
		Assignment *DispatchAssignment `json:"assignment"`
	}
	if err := c.doJSON(http.MethodPost, "/v1/servers/"+url.PathEscape(serverID)+"/dispatch", token, nil, &out); err != nil {
		return nil, err
	}
	if a := out.Assignment; a != nil && (a.LeaseID == "" || a.TaskID == "" || a.Revision <= 0 || a.Tool != "fastp") {
		return nil, fmt.Errorf("invalid pilot assignment")
	}
	return out.Assignment, nil
}
