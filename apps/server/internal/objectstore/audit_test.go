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

func TestAuditMissingKeyBlocksDeletion(t *testing.T) {
	s, ctx, metadata, now := lifecycleFixture(t)

	*now = metadata.ExpiresAt

	s.auditConfigured = false
	s.auditKey = Key{}

	_, err := s.DeleteExpired(ctx)

	if !errors.Is(err, ErrAuditUnavailable) {
		t.Fatal("deletion without audit key accepted", err)
	}

	if _, err := s.Stat(ctx); err != nil {
		t.Fatal("object lost", err)
	}
}

func TestAuditReceiptAuthenticated(t *testing.T) {
	s, ctx, metadata, now := lifecycleFixture(t)

	*now = metadata.ExpiresAt

	receipt, err := s.DeleteExpired(ctx)

	if err != nil {
		t.Fatal(err)
	}

	if receipt.AuditVersion != AuditVersion {
		t.Fatal("audit version missing")
	}

	if err := verifyReceiptAuthentication(
		receipt, s.auditKey,
	); err != nil {
		t.Fatal(err)
	}

	stored, err := s.DeletionRecord(ctx)

	if err != nil {
		t.Fatal(err)
	}

	if stored.Authentication != receipt.Authentication {
		t.Fatal("persisted receipt mismatch")
	}
}

func TestAuditTamperingRejected(t *testing.T) {
	s, ctx, metadata, now := lifecycleFixture(t)

	*now = metadata.ExpiresAt

	receipt, err := s.DeleteExpired(ctx)

	if err != nil {
		t.Fatal(err)
	}

	receipt.EncryptedBytes += 1000000

	encoded, err := json.Marshal(receipt)

	if err != nil {
		t.Fatal(err)
	}

	id, _ := contextIdentity(ctx)

	if err := os.WriteFile(
		s.receiptPath(id),
		encoded,
		0600,
	); err != nil {
		t.Fatal(err)
	}

	if _, err := s.DeletionRecord(ctx); err == nil {
		t.Fatal("tampered receipt accepted")
	}
}

func TestAuditWrongKeyRejected(t *testing.T) {
	s, ctx, metadata, now := lifecycleFixture(t)

	*now = metadata.ExpiresAt

	receipt, err := s.DeleteExpired(ctx)

	if err != nil {
		t.Fatal(err)
	}

	wrong, err := GenerateKey()

	if err != nil {
		t.Fatal(err)
	}

	if err := verifyReceiptAuthentication(
		receipt, wrong,
	); err == nil {
		t.Fatal("wrong audit key accepted")
	}
}

func TestAuditUnsignedReceiptRejected(t *testing.T) {
	s, ctx, metadata, now := lifecycleFixture(t)

	*now = metadata.ExpiresAt

	receipt, err := s.DeleteExpired(ctx)

	if err != nil {
		t.Fatal(err)
	}

	receipt.Authentication = ""
	receipt.AuditVersion = 0

	if err := verifyReceiptAuthentication(
		receipt, s.auditKey,
	); err == nil {
		t.Fatal("unsigned receipt accepted")
	}
}

func TestAuditReopen(t *testing.T) {
	s, ctx, metadata, now := lifecycleFixture(t)

	*now = metadata.ExpiresAt

	original, err := s.DeleteExpired(ctx)

	if err != nil {
		t.Fatal(err)
	}

	reopened, err := NewStore(
		filepath.Dir(s.root),
		s.keys,
	)

	if err != nil {
		t.Fatal(err)
	}

	if err := reopened.ConfigureAuditKey(
		s.auditKey,
	); err != nil {
		t.Fatal(err)
	}

	recovered, err := reopened.DeletionRecord(ctx)

	if err != nil {
		t.Fatal(err)
	}

	if recovered.Authentication !=
		original.Authentication {

		t.Fatal("audit record changed after reopen")
	}
}

func TestAuditKeyReplacementRejected(t *testing.T) {
	s, _, _, _ := lifecycleFixture(t)

	replacement, err := GenerateKey()

	if err != nil {
		t.Fatal(err)
	}

	if err := s.ConfigureAuditKey(
		replacement,
	); err == nil {
		t.Fatal("unsafe audit key replacement accepted")
	}

	if err := s.ConfigureAuditKey(
		s.auditKey,
	); err != nil {
		t.Fatal("same-key configuration not idempotent")
	}
}

func TestAuditForgedPendingCannotResume(t *testing.T) {
	s, ctx, metadata, now := lifecycleFixture(t)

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

	// Create a legitimate pending receipt.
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

	// Replace it with an unsigned forged receipt.
	encoded, err := json.Marshal(receipt)

	if err != nil {
		t.Fatal(err)
	}

	if err := os.WriteFile(
		s.receiptPath(id),
		encoded,
		0600,
	); err != nil {
		t.Fatal(err)
	}

	report, err := s.SweepExpired(
		context.Background(), false,
	)

	if err != nil {
		t.Fatal(err)
	}

	if report.Resumed != 0 || report.Failed == 0 {
		t.Fatal("forged pending receipt accepted")
	}

	if _, err := os.Stat(
		filepath.Join(retired, "data.enc"),
	); err != nil {
		t.Fatal("retired object removed without authentication")
	}
}

func TestAuditReceiptContainsNoEnvelope(t *testing.T) {
	s, ctx, metadata, now := lifecycleFixture(t)

	*now = metadata.ExpiresAt

	if _, err := s.DeleteExpired(ctx); err != nil {
		t.Fatal(err)
	}

	id, _ := contextIdentity(ctx)

	encoded, err := os.ReadFile(
		s.receiptPath(id),
	)

	if err != nil {
		t.Fatal(err)
	}

	for _, forbidden := range [][]byte{
		[]byte(`"key_envelope"`),
		[]byte(`"ciphertext"`),
		[]byte(`"nonce"`),
	} {
		if bytes.Contains(encoded, forbidden) {
			t.Fatal("key envelope leaked into audit record")
		}
	}
}

func TestAuditDryRunWithoutKey(t *testing.T) {
	s, _, metadata, now := lifecycleFixture(t)

	*now = metadata.ExpiresAt.Add(time.Second)

	s.auditConfigured = false
	s.auditKey = Key{}

	report, err := s.SweepExpired(
		context.Background(), true,
	)

	if err != nil {
		t.Fatal(err)
	}

	if report.Eligible != 1 ||
		report.Deleted != 0 ||
		report.Failed != 0 {

		t.Fatal("dry run should remain read-only")
	}
}
