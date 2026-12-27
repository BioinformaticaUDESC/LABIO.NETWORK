package objectstore

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestDeletionActiveRejected(t *testing.T) {
	s, ctx, _, _ := lifecycleFixture(t)

	_, err := s.DeleteExpired(ctx)

	if !errors.Is(err, ErrObjectActive) {
		t.Fatal("active object deletion accepted", err)
	}

	if _, err := s.Stat(ctx); err != nil {
		t.Fatal("active object lost", err)
	}
}

func TestDeletionExpired(t *testing.T) {
	s, ctx, metadata, now :=
		lifecycleFixture(t)

	*now = metadata.ExpiresAt

	receipt, err := s.DeleteExpired(ctx)

	if err != nil {
		t.Fatal(err)
	}

	if receipt.Status != DeletionComplete ||
		receipt.DeletedAt == nil ||
		receipt.EncryptedBytes != metadata.EncryptedBytes {

		t.Fatal("invalid deletion receipt")
	}

	if _, err := s.Stat(ctx); !errors.Is(err, ErrObjectNotFound) {

		t.Fatal("deleted object still available")
	}

	id, _ := contextIdentity(ctx)

	for _, path := range []string{
		filepath.Join(s.root, id),
		filepath.Join(s.root, ".deleting-"+id),
	} {
		if _, err := os.Lstat(path); !errors.Is(err, os.ErrNotExist) {

			t.Fatal("deleted object directory remains")
		}
	}

	record, err := s.DeletionRecord(ctx)

	if err != nil ||
		record.Status != DeletionComplete {

		t.Fatal("deletion receipt unavailable", err)
	}
}

func TestDeletionIdempotent(t *testing.T) {
	s, ctx, metadata, now :=
		lifecycleFixture(t)

	*now = metadata.ExpiresAt

	first, err := s.DeleteExpired(ctx)

	if err != nil {
		t.Fatal(err)
	}

	*now = now.Add(time.Hour)

	second, err := s.DeleteExpired(ctx)

	if err != nil {
		t.Fatal(err)
	}

	if !first.DeletedAt.Equal(
		*second.DeletedAt,
	) {
		t.Fatal("deletion timestamp changed")
	}
}

func TestDeletionIdentifierReuseRejected(t *testing.T) {
	s, ctx, metadata, now :=
		lifecycleFixture(t)

	*now = metadata.ExpiresAt

	if _, err := s.DeleteExpired(ctx); err != nil {
		t.Fatal(err)
	}

	_, err := s.Put(
		ctx,
		bytes.NewReader([]byte("replacement")),
		0,
	)

	if !errors.Is(err, ErrObjectDeleted) {
		t.Fatal("retired identifier reused", err)
	}
}

func TestDeletionWrongContextRejected(t *testing.T) {
	s, ctx, metadata, now :=
		lifecycleFixture(t)

	*now = metadata.ExpiresAt

	other := ctx
	other.OwnerID = "different-owner"

	if _, err := s.DeleteExpired(other); !errors.Is(err, ErrObjectNotFound) {

		t.Fatal("incorrect context accepted")
	}

	if _, err := s.Stat(ctx); err != nil {
		t.Fatal("original object lost", err)
	}
}

func TestDeletionTamperedMetadataRejected(t *testing.T) {
	s, ctx, metadata, _ :=
		lifecycleFixture(t)

	metadata.ExpiresAt = metadata.CreatedAt.Add(
		-time.Hour,
	)

	encoded, err := json.Marshal(metadata)

	if err != nil {
		t.Fatal(err)
	}

	path := filepath.Join(
		objectDirectory(t, s, ctx),
		"metadata.json",
	)

	if err := os.WriteFile(
		path, encoded, 0600,
	); err != nil {
		t.Fatal(err)
	}

	if _, err := s.DeleteExpired(ctx); err == nil {
		t.Fatal("tampered metadata authorized deletion")
	}

	if _, err := os.Stat(
		filepath.Join(
			objectDirectory(t, s, ctx),
			"data.enc",
		),
	); err != nil {
		t.Fatal("object removed after metadata tampering")
	}
}

func TestDeletionDryRun(t *testing.T) {
	s, ctx, metadata, now :=
		lifecycleFixture(t)

	*now = metadata.ExpiresAt

	report, err := s.SweepExpired(
		context.Background(), true,
	)

	if err != nil {
		t.Fatal(err)
	}

	if report.Eligible != 1 ||
		report.Deleted != 0 ||
		report.Failed != 0 {

		t.Fatalf("invalid dry run: %+v", report)
	}

	if _, err := s.Stat(ctx); err != nil {
		t.Fatal("dry run modified object")
	}

	if _, err := os.Stat(
		s.receiptDirectory(),
	); !errors.Is(err, os.ErrNotExist) {

		t.Fatal("dry run created receipts")
	}
}

func TestDeletionSweepMixedObjects(t *testing.T) {
	s, ctx, metadata, now :=
		lifecycleFixture(t)

	active := ctx
	active.ObjectID = "long-retention"

	if _, err := s.Put(
		active,
		bytes.NewReader([]byte("keep")),
		90*24*time.Hour,
	); err != nil {
		t.Fatal(err)
	}

	*now = metadata.ExpiresAt

	report, err := s.SweepExpired(
		context.Background(), false,
	)

	if err != nil {
		t.Fatal(err)
	}

	if report.Examined != 2 ||
		report.Active != 1 ||
		report.Eligible != 1 ||
		report.Deleted != 1 ||
		report.Failed != 0 {

		t.Fatalf("invalid sweep: %+v", report)
	}

	if _, err := s.Stat(active); err != nil {
		t.Fatal("active object incorrectly removed")
	}
}

func TestDeletionResumeRetiredObject(t *testing.T) {
	s, ctx, metadata, now :=
		lifecycleFixture(t)

	*now = metadata.ExpiresAt

	id, _ := contextIdentity(ctx)

	receipt := DeletionReceipt{
		Version:        1,
		ObjectIdentity: id,
		Context:        ctx,
		Status:         DeletionPending,
		Reason:         "RETENTION_EXPIRED",
		ExpiresAt:      metadata.ExpiresAt,
		RequestedAt:    *now,
		EncryptedBytes: metadata.EncryptedBytes,
	}

	if err := s.saveReceipt(receipt); err != nil {
		t.Fatal(err)
	}

	retired := filepath.Join(
		s.root, ".deleting-"+id,
	)

	if err := os.Rename(
		objectDirectory(t, s, ctx),
		retired,
	); err != nil {
		t.Fatal(err)
	}

	// Simulate interruption after DEK metadata removal.
	if err := os.Remove(
		filepath.Join(retired, "metadata.json"),
	); err != nil {
		t.Fatal(err)
	}

	report, err := s.SweepExpired(
		context.Background(), false,
	)

	if err != nil {
		t.Fatal(err)
	}

	if report.Resumed != 1 ||
		report.Failed != 0 {

		t.Fatalf("resume failed: %+v", report)
	}

	completed, err := s.DeletionRecord(ctx)

	if err != nil ||
		completed.Status != DeletionComplete {

		t.Fatal("resumed deletion not completed")
	}
}

func TestDeletionPendingCannotDeleteActive(t *testing.T) {
	s, ctx, metadata, now :=
		lifecycleFixture(t)

	id, _ := contextIdentity(ctx)

	receipt := DeletionReceipt{
		Version:        1,
		ObjectIdentity: id,
		Context:        ctx,
		Status:         DeletionPending,
		Reason:         "RETENTION_EXPIRED",
		ExpiresAt:      now.Add(-time.Hour),
		RequestedAt:    *now,
		EncryptedBytes: metadata.EncryptedBytes,
	}

	if err := s.saveReceipt(receipt); err != nil {
		t.Fatal(err)
	}

	if _, err := s.DeleteExpired(ctx); !errors.Is(err, ErrObjectActive) {

		t.Fatal("pending receipt bypassed expiration")
	}

	if _, err := s.Stat(ctx); err != nil {
		t.Fatal("active object removed")
	}
}

func TestDeletionUnexpectedFilePreserved(t *testing.T) {
	s, ctx, metadata, now :=
		lifecycleFixture(t)

	*now = metadata.ExpiresAt

	unexpected := filepath.Join(
		objectDirectory(t, s, ctx),
		"unexpected.txt",
	)

	if err := os.WriteFile(
		unexpected,
		[]byte("preserve"),
		0600,
	); err != nil {
		t.Fatal(err)
	}

	if _, err := s.DeleteExpired(ctx); err == nil {
		t.Fatal("unexpected directory content removed")
	}

	id, _ := contextIdentity(ctx)

	preserved := filepath.Join(
		s.root,
		".deleting-"+id,
		"unexpected.txt",
	)

	data, err := os.ReadFile(preserved)

	if err != nil || string(data) != "preserve" {
		t.Fatal("unexpected file was lost")
	}
}

func TestDeletionCancelledSweep(t *testing.T) {
	s, ctx, metadata, now :=
		lifecycleFixture(t)

	*now = metadata.ExpiresAt

	cancellation, cancel := context.WithCancel(
		context.Background(),
	)

	cancel()

	_, err := s.SweepExpired(
		cancellation, false,
	)

	if !errors.Is(err, context.Canceled) {
		t.Fatal("cancellation ignored")
	}

	if _, err := s.Stat(ctx); err != nil {
		t.Fatal("cancelled sweep removed object")
	}
}

func TestDeletionWorkerCancellation(t *testing.T) {
	s, _, _, _ := lifecycleFixture(t)

	ctx, cancel := context.WithCancel(
		context.Background(),
	)

	defer cancel()

	calls := 0

	err := s.RunLifecycle(
		ctx,
		time.Minute,
		true,
		func(report SweepReport, err error) {
			calls++

			if err != nil {
				t.Error(err)
			}

			if !report.DryRun {
				t.Error("dry run not preserved")
			}

			cancel()
		},
	)

	if !errors.Is(err, context.Canceled) ||
		calls != 1 {

		t.Fatal("worker cancellation failed")
	}
}

func TestConfirmedDeletionEvidence(t *testing.T) {
	s, ctx, metadata, now := lifecycleFixture(t)
	if r, e := s.ConfirmedDeletion(ctx); e != nil || r != nil {
		t.Fatal(r, e)
	}
	*now = metadata.ExpiresAt
	if _, e := s.DeleteExpired(ctx); e != nil {
		t.Fatal(e)
	}
	if r, e := s.ConfirmedDeletion(ctx); e != nil || r == nil {
		t.Fatal(r, e)
	}
	id, _ := contextIdentity(ctx)
	if e := os.Mkdir(filepath.Join(s.root, id), 0700); e != nil {
		t.Fatal(e)
	}
	if _, e := s.ConfirmedDeletion(ctx); e == nil {
		t.Fatal("accepted existing directory")
	}
	if e := os.Remove(filepath.Join(s.root, id)); e != nil {
		t.Fatal(e)
	}
	if e := os.WriteFile(s.receiptPath(id), []byte(`{}`), 0600); e != nil {
		t.Fatal(e)
	}
	if _, e := s.ConfirmedDeletion(ctx); e == nil {
		t.Fatal("accepted forged receipt")
	}

}
