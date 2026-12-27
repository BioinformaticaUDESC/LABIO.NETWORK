package capacity

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func ledgerFixture(t *testing.T) (
	*Ledger, string, Policy, Quotas,
) {
	t.Helper()

	dir := t.TempDir()

	if err := os.Chmod(dir, 0700); err != nil {
		t.Fatal(err)
	}

	path := filepath.Join(dir, "reservations.json")

	l, err := OpenLedger(path)

	if err != nil {
		t.Fatal(err)
	}

	return l, dir, Policy{
		Enabled:                  true,
		SharedBytes:              64 * MiB,
		SafetyMarginBytes:        MiB,
		MinimumPhysicalFreeBytes: MiB,
	}, Quotas{
		OwnerBytes:   64 * MiB,
		ProjectBytes: 64 * MiB,
	}
}

func sampleReservation(id string) Reservation {
	return Reservation{
		ID:             id,
		OwnerID:        "researcher-1",
		ProjectID:      "project-1",
		ObjectID:       "object-" + id,
		PlaintextBytes: MiB,
	}
}

func TestReservationPersistence(t *testing.T) {
	l, dir, p, q := ledgerFixture(t)

	now := time.Now()

	r, err := l.Reserve(
		sampleReservation("r1"), p, q, dir, now,
	)

	if err != nil {
		t.Fatal(err)
	}

	reopened, err := OpenLedger(l.path)

	if err != nil {
		t.Fatal(err)
	}

	saved, err := reopened.Get(r.ID)

	if err != nil || saved.Status != Reserved ||
		saved.ReservedBytes != r.ReservedBytes {
		t.Fatal("reservation persistence failed")
	}
}

func TestReservationIdempotency(t *testing.T) {
	l, dir, p, q := ledgerFixture(t)

	r := sampleReservation("r1")
	now := time.Now()

	first, err := l.Reserve(r, p, q, dir, now)

	if err != nil {
		t.Fatal(err)
	}

	second, err := l.Reserve(
		r, p, q, dir, now.Add(time.Second),
	)

	if err != nil || first != second {
		t.Fatal("reservation retry changed state")
	}

	r.PlaintextBytes++

	_, err = l.Reserve(r, p, q, dir, now)

	if !errors.Is(err, ErrConflict) {
		t.Fatal("changed reservation accepted")
	}
}

func TestReservationCommitRelease(t *testing.T) {
	l, dir, p, q := ledgerFixture(t)

	now := time.Now()

	r, err := l.Reserve(
		sampleReservation("r1"), p, q, dir, now,
	)

	if err != nil {
		t.Fatal(err)
	}

	if err := l.Commit(
		r.ID, r.ReservedBytes, now,
	); err != nil {
		t.Fatal(err)
	}

	if err := l.Commit(
		r.ID, r.ReservedBytes, now,
	); err != nil {
		t.Fatal("commit retry failed")
	}

	if err := l.Release(r.ID, now); !errors.Is(err, ErrTransition) {
		t.Fatal("committed storage released without deletion")
	}
}

func TestReservationCancellation(t *testing.T) {
	l, dir, p, q := ledgerFixture(t)

	now := time.Now()

	r, err := l.Reserve(
		sampleReservation("r1"), p, q, dir, now,
	)

	if err != nil {
		t.Fatal(err)
	}

	for i := 0; i < 2; i++ {
		if err := l.Release(r.ID, now); err != nil {
			t.Fatal(err)
		}
	}

	if err := l.Commit(r.ID, MiB, now); !errors.Is(err, ErrTransition) {
		t.Fatal("released reservation committed")
	}
}

func TestReservationOwnerQuota(t *testing.T) {
	l, dir, p, q := ledgerFixture(t)

	q.OwnerBytes = 2 * MiB

	now := time.Now()

	_, err := l.Reserve(
		sampleReservation("r1"), p, q, dir, now,
	)

	if err != nil {
		t.Fatal(err)
	}

	_, err = l.Reserve(
		sampleReservation("r2"), p, q, dir, now,
	)

	if !errors.Is(err, ErrQuota) {
		t.Fatal("owner quota exceeded")
	}
}

func TestReservationProjectQuota(t *testing.T) {
	l, dir, p, q := ledgerFixture(t)

	q.ProjectBytes = MiB

	_, err := l.Reserve(
		sampleReservation("r1"), p, q, dir, time.Now(),
	)

	if !errors.Is(err, ErrQuota) {
		t.Fatal("project quota exceeded")
	}
}

func TestReservationConcurrentAdmission(t *testing.T) {
	l, dir, p, q := ledgerFixture(t)

	required, err := EstimateEncryptedBytes(MiB)

	if err != nil {
		t.Fatal(err)
	}

	p.SharedBytes = 4*required + MiB

	var accepted atomic.Int32
	var wg sync.WaitGroup

	for i := 0; i < 32; i++ {
		wg.Add(1)

		go func(i int) {
			defer wg.Done()

			_, err := l.Reserve(
				sampleReservation(fmt.Sprintf("r%d", i)),
				p, q, dir, time.Now(),
			)

			if err == nil {
				accepted.Add(1)
			} else if !errors.Is(err, ErrInsufficient) {
				t.Errorf("unexpected admission error: %v", err)
			}
		}(i)
	}

	wg.Wait()

	if accepted.Load() != 4 {
		t.Fatalf("accepted=%d expected=4", accepted.Load())
	}
}

func TestReservationCorruptedLedger(t *testing.T) {
	l, _, _, _ := ledgerFixture(t)

	if err := os.WriteFile(
		l.path, []byte("{invalid"), 0600,
	); err != nil {
		t.Fatal(err)
	}

	if _, err := OpenLedger(l.path); err == nil {
		t.Fatal("corrupted ledger accepted")
	}
}
