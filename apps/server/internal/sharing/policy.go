// Package sharing evaluates access using trusted central membership assertions.
// It does not authenticate callers or enable remote execution.
package sharing

import (
	"errors"
	"regexp"
	"time"
)

type Mode string

const (
	Network       Mode = "network"
	Institutional Mode = "institutional"
	Groups        Mode = "groups"
	Private       Mode = "private"
	Paused        Mode = "paused"
)

var id = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$`)
var ErrDenied = errors.New("sharing authorization denied")

type Policy struct {
	OwnerID        string   `json:"owner_id"`
	Consented      bool     `json:"consented"`
	Mode           Mode     `json:"mode"`
	OrganizationID string   `json:"organization_id,omitempty"`
	GroupIDs       []string `json:"group_ids,omitempty"`
	Revision       uint64   `json:"revision"`
}

// Principal must be constructed by the authenticated scheduler, never from job input.
type Principal struct {
	UserID          string
	Authenticated   bool
	OrganizationIDs []string
	GroupIDs        []string
	ValidUntil      time.Time
}

func (p Policy) Validate() error {
	if !id.MatchString(p.OwnerID) || p.Revision == 0 {
		return ErrDenied
	}
	if len(p.GroupIDs) > 128 {
		return ErrDenied
	}
	seen := map[string]bool{}
	for _, g := range p.GroupIDs {
		if !id.MatchString(g) || seen[g] {
			return ErrDenied
		}
		seen[g] = true
	}
	switch p.Mode {
	case Network, Private, Paused:
	case Institutional:
		if !id.MatchString(p.OrganizationID) {
			return ErrDenied
		}
	case Groups:
		if len(p.GroupIDs) == 0 {
			return ErrDenied
		}
	default:
		return ErrDenied
	}
	return nil
}
func contains(ids []string, target string) bool {
	for _, v := range ids {
		if v == target {
			return true
		}
	}
	return false
}

// Authorize requires current consent and matching policy revision. Paused denies even the owner.
func (p Policy) Authorize(a Principal, revision uint64, now time.Time) error {
	if p.Validate() != nil || !p.Consented || p.Mode == Paused || revision != p.Revision || !a.Authenticated || !id.MatchString(a.UserID) || now.IsZero() || !now.Before(a.ValidUntil) {
		return ErrDenied
	}
	if a.UserID == p.OwnerID {
		return nil
	}
	switch p.Mode {
	case Network:
		return nil
	case Institutional:
		if contains(a.OrganizationIDs, p.OrganizationID) {
			return nil
		}
	case Groups:
		for _, g := range p.GroupIDs {
			if contains(a.GroupIDs, g) {
				return nil
			}
		}
	}
	return ErrDenied
}
