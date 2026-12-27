package backend

import (
	"fmt"
	"net/http"
	"net/url"
)

// LeaseAction requests an authenticated transition. Completion is intentionally
// excluded until the backend verifies durable output objects.
func (c *Client) LeaseAction(token, serverID, leaseID string, revision int64, action string) error {
	if token == "" || serverID == "" || leaseID == "" || revision <= 0 {
		return fmt.Errorf("invalid lease identity")
	}
	switch action {
	case "RENEW", "RUNNING", "UPLOADING", "FAILED":
	default:
		return fmt.Errorf("unsupported lease action")
	}
	var out struct {
		Accepted bool `json:"accepted"`
	}
	p := "/v1/servers/" + url.PathEscape(serverID) + "/leases/" + url.PathEscape(leaseID) + "/action"
	if err := c.doJSON(http.MethodPost, p, token, map[string]any{"revision": revision, "action": action}, &out); err != nil {
		return err
	}
	if !out.Accepted {
		return fmt.Errorf("lease not accepted")
	}
	return nil
}
