package admission

import (
	"github.com/BioinformaticaUDESC/labio-server/internal/hardware"
	"github.com/BioinformaticaUDESC/labio-server/internal/resources"
	"github.com/BioinformaticaUDESC/labio-server/internal/sharing"
	"testing"
	"time"
)

func TestCheckCPU(t *testing.T) {
	now := time.Now()
	hw := hardware.Info{PhysicalCores: 4, LogicalCPUs: 8, MemoryBytes: 8 << 30, StorageFreeBytes: 20 << 30}
	owner := resources.Policy{Configured: true, CPUCores: 2, CPUThreads: 2, MemoryBytes: 1 << 30, StorageBytes: 2 << 30, MaxConcurrentJobs: 1}
	central := owner
	consent := sharing.Policy{OwnerID: "owner", Consented: true, Mode: sharing.Network, Revision: 2}
	principal := sharing.Principal{UserID: "researcher", Authenticated: true, ValidUntil: now.Add(time.Minute)}
	req := Request{Tool: "fastp", ResourceClass: "CPU_SERVER", Revision: 2, Threads: 2, MemoryBytes: 1 << 30, StorageBytes: 1 << 30, LeaseExpires: now.Add(time.Minute)}
	if e := CheckCPU(req, principal, consent, owner, &central, hw, now); e != nil {
		t.Fatal(e)
	}
	for _, tc := range []struct {
		name   string
		change func(*Request, *sharing.Principal, *sharing.Policy, *resources.Policy, *resources.Policy)
	}{
		{"revoked", func(r *Request, a *sharing.Principal, s *sharing.Policy, o, c *resources.Policy) { s.Consented = false }},
		{"private", func(r *Request, a *sharing.Principal, s *sharing.Policy, o, c *resources.Policy) {
			s.Mode = sharing.Private
		}},
		{"stale revision", func(r *Request, a *sharing.Principal, s *sharing.Policy, o, c *resources.Policy) { r.Revision = 1 }},
		{"expired", func(r *Request, a *sharing.Principal, s *sharing.Policy, o, c *resources.Policy) {
			r.LeaseExpires = now
		}},
		{"busy", func(r *Request, a *sharing.Principal, s *sharing.Policy, o, c *resources.Policy) { r.ActiveJobs = 1 }},
		{"GPU", func(r *Request, a *sharing.Principal, s *sharing.Policy, o, c *resources.Policy) {
			r.ResourceClass = "GPU_HPC"
		}},
		{"untrusted tool", func(r *Request, a *sharing.Principal, s *sharing.Policy, o, c *resources.Policy) { r.Tool = "bash" }},
		{"owner disabled", func(r *Request, a *sharing.Principal, s *sharing.Policy, o, c *resources.Policy) {
			o.Configured = false
		}},
		{"central reduced", func(r *Request, a *sharing.Principal, s *sharing.Policy, o, c *resources.Policy) {
			c.MemoryBytes = 512 << 20
		}},
		{"unauthenticated", func(r *Request, a *sharing.Principal, s *sharing.Policy, o, c *resources.Policy) {
			a.Authenticated = false
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r, a, s, o, c := req, principal, consent, owner, central
			tc.change(&r, &a, &s, &o, &c)
			if CheckCPU(r, a, s, o, &c, hw, now) == nil {
				t.Fatal("unexpected authorization")
			}
		})
	}
	if CheckCPU(req, principal, consent, owner, nil, hw, now) == nil {
		t.Fatal("missing central policy accepted")
	}
}
