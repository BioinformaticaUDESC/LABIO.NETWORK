package storagehttp

import (
	"github.com/BioinformaticaUDESC/labio-server/internal/capacity"
	"path/filepath"
	"testing"
)

func TestCapacityIntegratedUpload(t *testing.T) {
	for _, deny := range []bool{false, true} {
		t.Run(map[bool]string{false: "commit-and-replay", true: "quota-denial"}[deny], func(t *testing.T) {
			f := newGlobalFixture(t)
			l, err := capacity.OpenLedger(filepath.Join(f.root, "capacity.json"))
			if err != nil {
				t.Fatal(err)
			}
			q := uint64(8 * capacity.MiB)
			if deny {
				q = 0
			}
			f.handler, err = WithCapacityOperations(f.fixture.handler, f.ledger, CapacityConfig{Ledger: l, Policy: capacity.Policy{Enabled: true, SharedBytes: 8 * capacity.MiB}, Quotas: func(string, string) (capacity.Quotas, error) {
				return capacity.Quotas{OwnerBytes: q, ProjectBytes: q}, nil
			}})
			if err != nil {
				t.Fatal(err)
			}
			data := []byte("synthetic")
			i := f.intent(t, data)
			r := f.uploadGlobal(t, i, data)
			if deny {
				if r.Code != 507 {
					t.Fatal(r.Code, r.Body.String())
				}
				if _, err := l.Get(i.ReservationID); err == nil {
					t.Fatal("denied reservation exists")
				}
				return
			}
			if r.Code != 201 {
				t.Fatal(r.Code, r.Body.String())
			}
			v, err := l.Get(i.ReservationID)
			if err != nil || v.Status != capacity.Committed {
				t.Fatal(v, err)
			}
			r = f.uploadGlobal(t, i, data)
			if r.Code != 201 || r.Header().Get("X-Labio-Idempotent-Replay") != "true" {
				t.Fatal(r.Code, r.Body.String())
			}
		})
	}
}
