package replay

import (
	"crypto/rand"
	"errors"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func fixture(t *testing.T) (
	*Ledger, Operation, time.Time,
) {
	t.Helper()

	var key [32]byte

	if _, err := rand.Read(key[:]); err != nil {
		t.Fatal(err)
	}

	directory := t.TempDir()

	if err := os.Chmod(directory, 0700); err != nil {
		t.Fatal(err)
	}

	ledger, err := Open(directory, key)

	if err != nil {
		t.Fatal(err)
	}

	now := time.Now().UTC()

	op := Operation{
		TokenID:     strings.Repeat("ab", 16),
		Fingerprint: Fingerprint([]byte("synthetic")),
		ExpiresAt:   now.Add(5 * time.Minute).Unix(),
	}

	return ledger, op, now
}

func TestBeginCompleteReplay(t *testing.T) {
	l, op, now := fixture(t)

	_, cached, err := l.Begin(op, now)

	if err != nil || cached {
		t.Fatal("first operation failed", err)
	}

	response := []byte(`{"result":"created"}`)

	if err := l.Complete(op, 201, response, now); err != nil {
		t.Fatal(err)
	}

	record, cached, err := l.Begin(op, now)

	if err != nil || !cached ||
		record.HTTPStatus != 201 ||
		string(record.Response) != string(response) {

		t.Fatal("cached result unavailable", err)
	}
}

func TestPendingRejected(t *testing.T) {
	l, op, now := fixture(t)

	if _, _, err := l.Begin(op, now); err != nil {
		t.Fatal(err)
	}

	if _, _, err := l.Begin(op, now); !errors.Is(err, ErrPending) {
		t.Fatal("pending operation repeated", err)
	}
}

func TestChangedPayloadRejected(t *testing.T) {
	l, op, now := fixture(t)

	if _, _, err := l.Begin(op, now); err != nil {
		t.Fatal(err)
	}

	op.Fingerprint = Fingerprint([]byte("changed"))

	if _, _, err := l.Begin(op, now); !errors.Is(err, ErrConflict) {
		t.Fatal("modified request accepted", err)
	}
}

func TestReopenCompleted(t *testing.T) {
	l, op, now := fixture(t)

	if _, _, err := l.Begin(op, now); err != nil {
		t.Fatal(err)
	}

	if err := l.Complete(op, 201, []byte("ok"), now); err != nil {
		t.Fatal(err)
	}

	reopened, err := Open(l.directory, l.key)

	if err != nil {
		t.Fatal(err)
	}

	record, cached, err := reopened.Begin(op, now)

	if err != nil || !cached || string(record.Response) != "ok" {
		t.Fatal("durable replay failed", err)
	}
}

func TestReopenPending(t *testing.T) {
	l, op, now := fixture(t)

	if _, _, err := l.Begin(op, now); err != nil {
		t.Fatal(err)
	}

	reopened, err := Open(l.directory, l.key)

	if err != nil {
		t.Fatal(err)
	}

	if _, _, err := reopened.Begin(op, now); !errors.Is(err, ErrPending) {
		t.Fatal("interrupted operation repeated")
	}
}

func TestTamperedRecordRejected(t *testing.T) {
	l, op, now := fixture(t)

	if _, _, err := l.Begin(op, now); err != nil {
		t.Fatal(err)
	}

	path := l.path(op.TokenID)

	data, err := os.ReadFile(path)

	if err != nil {
		t.Fatal(err)
	}

	modified := strings.Replace(
		string(data), "PENDING", "COMPLETED", 1,
	)

	if err := os.WriteFile(path, []byte(modified), 0600); err != nil {
		t.Fatal(err)
	}

	if _, _, err := l.Begin(op, now); !errors.Is(err, ErrIntegrity) {
		t.Fatal("tampered record accepted", err)
	}
}

func TestWrongKeyRejected(t *testing.T) {
	l, op, now := fixture(t)

	if _, _, err := l.Begin(op, now); err != nil {
		t.Fatal(err)
	}

	wrong := l.key
	wrong[0] ^= 1

	reopened, err := Open(l.directory, wrong)

	if err != nil {
		t.Fatal(err)
	}

	if _, _, err := reopened.Begin(op, now); !errors.Is(err, ErrIntegrity) {
		t.Fatal("wrong key accepted", err)
	}
}

func TestExpiredOperation(t *testing.T) {
	l, op, _ := fixture(t)

	if _, _, err := l.Begin(
		op, time.Unix(op.ExpiresAt, 0),
	); !errors.Is(err, ErrInvalid) {

		t.Fatal("expired operation accepted")
	}
}

func TestConcurrentReservation(t *testing.T) {
	l, op, now := fixture(t)

	var accepted atomic.Int32
	var group sync.WaitGroup

	for i := 0; i < 20; i++ {
		group.Add(1)

		go func() {
			defer group.Done()

			_, cached, err := l.Begin(op, now)

			if err == nil && !cached {
				accepted.Add(1)
			} else if !errors.Is(err, ErrPending) {
				t.Error("unexpected result", err)
			}
		}()
	}

	group.Wait()

	if accepted.Load() != 1 {
		t.Fatal("duplicate execution admitted")
	}
}

func TestCompletionIdempotency(t *testing.T) {
	l, op, now := fixture(t)

	if _, _, err := l.Begin(op, now); err != nil {
		t.Fatal(err)
	}

	for i := 0; i < 2; i++ {
		if err := l.Complete(op, 201, []byte("ok"), now); err != nil {
			t.Fatal(err)
		}
	}

	if err := l.Complete(
		op, 201, []byte("different"), now,
	); !errors.Is(err, ErrConflict) {

		t.Fatal("completed response overwritten")
	}
}

func TestInvalidTokenPath(t *testing.T) {
	l, op, now := fixture(t)

	op.TokenID = "../outside"

	if _, _, err := l.Begin(op, now); !errors.Is(err, ErrInvalid) {
		t.Fatal("invalid path accepted")
	}
}

func TestFingerprintBoundaries(t *testing.T) {
	a := Fingerprint([]byte("ab"), []byte("c"))
	b := Fingerprint([]byte("a"), []byte("bc"))

	if a == b {
		t.Fatal("ambiguous fingerprint")
	}
}
