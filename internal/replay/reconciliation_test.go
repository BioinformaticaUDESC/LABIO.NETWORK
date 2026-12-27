package replay

import (
	"bytes"
	"context"
	"errors"
	"os"
	"strings"
	"testing"
	"time"
)

func TestReconciliationRecentPending(t *testing.T) {
	l, op, now := fixture(t)

	if _, _, err := l.Begin(op, now); err != nil {
		t.Fatal(err)
	}

	info, err := l.Inspect(
		op.TokenID,
		now.Add(time.Minute),
		0,
	)

	if err != nil ||
		info.Status != Pending ||
		info.RequiresReconciliation {

		t.Fatal("incorrect pending status", err)
	}
}

func TestReconciliationStalePending(t *testing.T) {
	l, op, now := fixture(t)

	if _, _, err := l.Begin(op, now); err != nil {
		t.Fatal(err)
	}

	info, err := l.Inspect(
		op.TokenID,
		now.Add(20*time.Minute),
		0,
	)

	if err != nil ||
		info.Status != ReconciliationRequired ||
		!info.RequiresReconciliation ||
		!info.AuthorizationExpired {

		t.Fatal("stale operation not identified", err)
	}
}

func TestReconciliationCompleted(t *testing.T) {
	l, op, now := fixture(t)

	if _, _, err := l.Begin(op, now); err != nil {
		t.Fatal(err)
	}

	if err := l.Complete(
		op, 201, []byte("ok"), now,
	); err != nil {
		t.Fatal(err)
	}

	info, err := l.Inspect(
		op.TokenID,
		now.Add(24*time.Hour),
		0,
	)

	if err != nil ||
		info.Status != Completed ||
		info.RequiresReconciliation {

		t.Fatal("completed operation misclassified", err)
	}
}

func TestReconciliationReadOnly(t *testing.T) {
	l, op, now := fixture(t)

	if _, _, err := l.Begin(op, now); err != nil {
		t.Fatal(err)
	}

	path := l.path(op.TokenID)

	before, err := os.ReadFile(path)

	if err != nil {
		t.Fatal(err)
	}

	_, err = l.InspectOperations(
		context.Background(),
		now.Add(time.Hour),
		0, 100,
	)

	if err != nil {
		t.Fatal(err)
	}

	after, err := os.ReadFile(path)

	if err != nil {
		t.Fatal(err)
	}

	if !bytes.Equal(before, after) {
		t.Fatal("inspection modified ledger")
	}
}

func TestReconciliationTamperedRecord(t *testing.T) {
	l, op, now := fixture(t)

	if _, _, err := l.Begin(op, now); err != nil {
		t.Fatal(err)
	}

	path := l.path(op.TokenID)

	data, err := os.ReadFile(path)

	if err != nil {
		t.Fatal(err)
	}

	changed := strings.Replace(
		string(data),
		"PENDING",
		"COMPLETED",
		1,
	)

	if err := os.WriteFile(
		path, []byte(changed), 0600,
	); err != nil {
		t.Fatal(err)
	}

	report, err := l.InspectOperations(
		context.Background(),
		now, 0, 100,
	)

	if err != nil ||
		report.IntegrityFailures != 1 ||
		report.Completed != 0 {

		t.Fatal("tampered record trusted", err)
	}
}

func TestReconciliationMixedOperations(t *testing.T) {
	l, op, now := fixture(t)

	completed := op
	completed.TokenID = strings.Repeat("cd", 16)

	for _, operation := range []Operation{
		op, completed,
	} {
		if _, _, err := l.Begin(
			operation, now,
		); err != nil {
			t.Fatal(err)
		}
	}

	if err := l.Complete(
		completed, 201, []byte("ok"), now,
	); err != nil {
		t.Fatal(err)
	}

	report, err := l.InspectOperations(
		context.Background(),
		now.Add(time.Hour),
		0, 100,
	)

	if err != nil ||
		report.Examined != 2 ||
		report.Completed != 1 ||
		report.Pending != 1 ||
		report.ReconciliationRequired != 1 {

		t.Fatal("incorrect report", report, err)
	}
}

func TestReconciliationCancellation(t *testing.T) {
	l, _, now := fixture(t)

	ctx, cancel := context.WithCancel(
		context.Background(),
	)

	cancel()

	_, err := l.InspectOperations(
		ctx, now, 0, 100,
	)

	if !errors.Is(err, context.Canceled) {
		t.Fatal("cancellation ignored", err)
	}
}

func TestReconciliationInvalidTimeout(t *testing.T) {
	l, op, now := fixture(t)

	if _, err := l.Inspect(
		op.TokenID, now, time.Second,
	); !errors.Is(err, ErrInvalid) {

		t.Fatal("invalid timeout accepted")
	}
}

func TestReconciliationBoundedBatch(t *testing.T) {
	l, op, now := fixture(t)

	for _, id := range []string{
		strings.Repeat("aa", 16),
		strings.Repeat("bb", 16),
		strings.Repeat("cc", 16),
	} {
		operation := op
		operation.TokenID = id

		if _, _, err := l.Begin(
			operation, now,
		); err != nil {
			t.Fatal(err)
		}
	}

	report, err := l.InspectOperations(
		context.Background(),
		now, 0, 2,
	)

	if err != nil ||
		report.Examined != 2 ||
		!report.Truncated {

		t.Fatal("inspection limit not enforced", err)
	}
}

func TestReconciliationDoesNotPermitRetry(t *testing.T) {
	l, op, now := fixture(t)

	if _, _, err := l.Begin(op, now); err != nil {
		t.Fatal(err)
	}

	_, err := l.Inspect(
		op.TokenID,
		now.Add(time.Hour),
		0,
	)

	if err != nil {
		t.Fatal(err)
	}

	if _, _, err := l.Begin(
		op, now.Add(time.Second),
	); !errors.Is(err, ErrPending) {

		t.Fatal("inspection released pending operation")
	}
}
