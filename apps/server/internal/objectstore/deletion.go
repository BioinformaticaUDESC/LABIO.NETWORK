package objectstore

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"time"

	"github.com/BioinformaticaUDESC/labio-server/internal/state"
)

type DeletionStatus string

const (
	DeletionPending  DeletionStatus = "DELETION_PENDING"
	DeletionComplete DeletionStatus = "DELETED"
)

var (
	ErrObjectActive = errors.New(
		"active object cannot be deleted by expiration",
	)

	ErrObjectDeleted = errors.New(
		"object identifier has been retired",
	)
)

type DeletionReceipt struct {
	AuditVersion   int    `json:"audit_version"`
	Authentication string `json:"authentication"`

	Version int `json:"version"`

	ObjectIdentity string `json:"object_identity"`

	Context KeyContext `json:"context"`

	Status DeletionStatus `json:"status"`

	Reason string `json:"reason"`

	ExpiresAt time.Time `json:"expires_at"`

	RequestedAt time.Time `json:"requested_at"`

	DeletedAt *time.Time `json:"deleted_at,omitempty"`

	EncryptedBytes uint64 `json:"encrypted_bytes"`
}

type SweepReport struct {
	DryRun bool `json:"dry_run"`

	Examined int `json:"examined"`
	Active   int `json:"active"`
	Eligible int `json:"eligible"`
	Deleted  int `json:"deleted"`
	Resumed  int `json:"resumed"`
	Failed   int `json:"failed"`

	Errors []string `json:"errors,omitempty"`
}

func validObjectIdentity(id string) bool {
	if len(id) != 64 {
		return false
	}

	decoded, err := hex.DecodeString(id)

	return err == nil &&
		len(decoded) == 32 &&
		hex.EncodeToString(decoded) == id
}

func (s *Store) receiptDirectory() string {
	return filepath.Join(
		filepath.Dir(s.root),
		"deletion-receipts",
	)
}

func (s *Store) receiptPath(id string) string {
	return filepath.Join(
		s.receiptDirectory(),
		id+".json",
	)
}

func ensurePrivateDirectory(path string) error {
	if err := os.MkdirAll(path, 0700); err != nil {
		return err
	}

	info, err := os.Lstat(path)

	if err != nil {
		return err
	}

	if !info.IsDir() ||
		info.Mode().Perm() != 0700 {

		return errors.New(
			"invalid private lifecycle directory",
		)
	}

	return nil
}

func (s *Store) saveReceipt(
	receipt DeletionReceipt,
) error {
	if !s.auditConfigured {
		return ErrAuditUnavailable
	}

	if err := authenticateReceipt(
		&receipt, s.auditKey,
	); err != nil {
		return err
	}

	if !validObjectIdentity(
		receipt.ObjectIdentity,
	) {
		return errors.New(
			"invalid deletion identity",
		)
	}

	if err := ensurePrivateDirectory(
		s.receiptDirectory(),
	); err != nil {
		return err
	}

	encoded, err := json.MarshalIndent(
		receipt, "", "  ",
	)

	if err != nil {
		return err
	}

	encoded = append(encoded, '\n')

	if len(encoded) > MaxMetadataBytes {
		return errors.New(
			"deletion receipt too large",
		)
	}

	return state.AtomicWrite(
		s.receiptPath(receipt.ObjectIdentity),
		encoded,
		0600,
	)
}

func readBoundedRegularFile(
	path string,
) ([]byte, error) {

	info, err := os.Lstat(path)

	if err != nil {
		return nil, err
	}

	if !info.Mode().IsRegular() ||
		info.Size() > MaxMetadataBytes {

		return nil, errors.New(
			"invalid lifecycle metadata file",
		)
	}

	file, err := os.Open(path)

	if err != nil {
		return nil, err
	}

	defer file.Close()

	data, err := io.ReadAll(
		io.LimitReader(
			file, MaxMetadataBytes+1,
		),
	)

	if err != nil {
		return nil, err
	}

	if len(data) > MaxMetadataBytes {
		return nil, errors.New(
			"lifecycle metadata exceeds limit",
		)
	}

	return data, nil
}

func (s *Store) loadReceipt(
	id string,
) (DeletionReceipt, error) {

	var receipt DeletionReceipt

	if !validObjectIdentity(id) {
		return receipt, errors.New(
			"invalid deletion identity",
		)
	}

	encoded, err := readBoundedRegularFile(
		s.receiptPath(id),
	)

	if err != nil {
		return receipt, err
	}

	if err := json.Unmarshal(
		encoded, &receipt,
	); err != nil {
		return receipt, err
	}

	if !s.auditConfigured {
		return receipt, ErrAuditUnavailable
	}

	if err := verifyReceiptAuthentication(
		receipt, s.auditKey,
	); err != nil {
		return receipt, err
	}

	derived, err := contextIdentity(
		receipt.Context,
	)

	if err != nil ||
		derived != id ||
		receipt.ObjectIdentity != id ||
		receipt.Version != 1 ||
		receipt.Reason != "RETENTION_EXPIRED" ||
		receipt.RequestedAt.IsZero() ||
		receipt.RequestedAt.Before(receipt.ExpiresAt) {

		return receipt, errors.New(
			"invalid deletion receipt",
		)
	}

	switch receipt.Status {
	case DeletionPending:
		if receipt.DeletedAt != nil {
			return receipt, errors.New(
				"inconsistent pending receipt",
			)
		}

	case DeletionComplete:
		if receipt.DeletedAt == nil ||
			receipt.DeletedAt.Before(
				receipt.RequestedAt,
			) {

			return receipt, errors.New(
				"inconsistent completed receipt",
			)
		}

	default:
		return receipt, errors.New(
			"invalid deletion status",
		)
	}

	return receipt, nil
}

// removeRetiredDirectory only removes the two known
// object files from an already retired directory.
// Unexpected files cause a failure rather than
// recursive deletion.
func removeRetiredDirectory(path string) error {
	info, err := os.Lstat(path)

	if errors.Is(err, os.ErrNotExist) {
		return nil
	}

	if err != nil {
		return err
	}

	if !info.IsDir() ||
		info.Mode().Perm() != 0700 {

		return errors.New(
			"invalid retired object directory",
		)
	}

	entries, err := os.ReadDir(path)

	if err != nil {
		return err
	}

	for _, entry := range entries {
		if entry.Name() != "data.enc" &&
			entry.Name() != "metadata.json" {

			return errors.New(
				"unexpected file in retired object",
			)
		}

		info, err := entry.Info()

		if err != nil {
			return err
		}

		if !info.Mode().IsRegular() {
			return errors.New(
				"unexpected retired file type",
			)
		}
	}

	// Remove wrapped DEK metadata first.
	for _, name := range []string{
		"metadata.json",
		"data.enc",
	} {
		err := os.Remove(
			filepath.Join(path, name),
		)

		if err != nil &&
			!errors.Is(err, os.ErrNotExist) {

			return err
		}
	}

	if err := syncDirectory(path); err != nil {
		return err
	}

	return os.Remove(path)
}

// finishDeletion operates only on the retired
// directory, never on an active object path.
func (s *Store) finishDeletion(
	receipt DeletionReceipt,
) (DeletionReceipt, error) {

	id := receipt.ObjectIdentity

	if !validObjectIdentity(id) {
		return receipt, errors.New(
			"invalid retired identity",
		)
	}

	retired := filepath.Join(
		s.root, ".deleting-"+id,
	)

	if err := removeRetiredDirectory(
		retired,
	); err != nil {
		return receipt, err
	}

	if err := syncDirectory(s.root); err != nil {
		return receipt, err
	}

	now := s.now().UTC()

	if now.Before(receipt.RequestedAt) {
		now = receipt.RequestedAt
	}

	receipt.Status = DeletionComplete
	receipt.DeletedAt = &now

	if err := authenticateReceipt(
		&receipt, s.auditKey,
	); err != nil {
		return receipt, err
	}

	if err := s.saveReceipt(receipt); err != nil {
		return receipt, err
	}

	return receipt, nil
}

func (s *Store) deleteExpiredLocked(
	ctx KeyContext,
) (DeletionReceipt, error) {
	if !s.auditConfigured {
		return DeletionReceipt{}, ErrAuditUnavailable
	}

	var empty DeletionReceipt

	id, err := contextIdentity(ctx)

	if err != nil {
		return empty, err
	}

	active := filepath.Join(s.root, id)

	retired := filepath.Join(
		s.root, ".deleting-"+id,
	)

	previous, err := s.loadReceipt(id)

	if err == nil {
		if previous.Context != ctx {
			return empty, errors.New(
				"deletion context mismatch",
			)
		}

		if previous.Status == DeletionComplete {
			return previous, nil
		}

		_, activeErr := os.Lstat(active)
		_, retiredErr := os.Lstat(retired)

		// Resume only an already retired object.
		if errors.Is(activeErr, os.ErrNotExist) {
			if retiredErr != nil &&
				!errors.Is(
					retiredErr, os.ErrNotExist,
				) {
				return empty, retiredErr
			}

			return s.finishDeletion(previous)
		}

		if activeErr != nil {
			return empty, activeErr
		}

		if retiredErr == nil {
			return empty, errors.New(
				"conflicting active and retired objects",
			)
		}

		if !errors.Is(
			retiredErr, os.ErrNotExist,
		) {
			return empty, retiredErr
		}

		// A pending receipt alone never authorizes
		// deletion of an active directory.
		// Authenticate and recheck expiry below.

	} else if !errors.Is(err, os.ErrNotExist) {
		return empty, err
	}

	metadata, dek, directory, err := s.load(ctx)

	defer clear(dek[:])

	if err != nil {
		return empty, err
	}

	now := s.now().UTC()

	if !metadata.Expired(now) {
		return empty, ErrObjectActive
	}

	if _, err := os.Lstat(retired); err == nil {
		return empty, errors.New(
			"retired directory already exists",
		)
	} else if !errors.Is(err, os.ErrNotExist) {
		return empty, err
	}

	receipt := DeletionReceipt{
		Version:        1,
		ObjectIdentity: id,
		Context:        ctx,
		Status:         DeletionPending,
		Reason:         "RETENTION_EXPIRED",
		ExpiresAt:      metadata.ExpiresAt,
		RequestedAt:    now,
		EncryptedBytes: metadata.EncryptedBytes,
	}

	// Persist intent before removing availability.
	if err := s.saveReceipt(receipt); err != nil {
		return empty, err
	}

	if err := os.Rename(
		directory, retired,
	); err != nil {
		return receipt, err
	}

	if err := syncDirectory(s.root); err != nil {
		return receipt, err
	}

	return s.finishDeletion(receipt)
}

// DeleteExpired is idempotent for completed deletions.
// It never deletes an authenticated active object.
func (s *Store) DeleteExpired(
	ctx KeyContext,
) (DeletionReceipt, error) {

	s.mu.Lock()
	defer s.mu.Unlock()

	return s.deleteExpiredLocked(ctx)
}

func (s *Store) DeletionRecord(
	ctx KeyContext,
) (DeletionReceipt, error) {

	s.mu.Lock()
	defer s.mu.Unlock()

	id, err := contextIdentity(ctx)

	if err != nil {
		return DeletionReceipt{}, err
	}

	receipt, err := s.loadReceipt(id)

	if err != nil {
		return DeletionReceipt{}, err
	}

	if receipt.Context != ctx {
		return DeletionReceipt{}, errors.New(
			"deletion context mismatch",
		)
	}

	return receipt, nil
}

func (s *Store) contextFromDirectory(
	id string,
) (KeyContext, error) {

	var empty KeyContext

	if !validObjectIdentity(id) {
		return empty, errors.New(
			"invalid object directory identity",
		)
	}

	directory := filepath.Join(s.root, id)

	info, err := os.Lstat(directory)

	if err != nil {
		return empty, err
	}

	if !info.IsDir() {
		return empty, errors.New(
			"invalid object directory",
		)
	}

	encoded, err := readBoundedRegularFile(
		filepath.Join(
			directory, "metadata.json",
		),
	)

	if err != nil {
		return empty, err
	}

	var metadata Metadata

	if err := json.Unmarshal(
		encoded, &metadata,
	); err != nil {
		return empty, err
	}

	derived, err := contextIdentity(
		metadata.Context,
	)

	if err != nil || derived != id {
		return empty, errors.New(
			"directory context mismatch",
		)
	}

	// Context is untrusted until s.load verifies
	// its envelope and metadata authentication.
	return metadata.Context, nil
}

func sweepFailure(
	report *SweepReport,
	id string,
	err error,
) {
	report.Failed++

	if len(report.Errors) < 100 {
		report.Errors = append(
			report.Errors,
			fmt.Sprintf("%s: %v", id, err),
		)
	}
}

// SweepExpired scans known object directories.
// Dry runs perform no deletion or receipt writes.
func (s *Store) SweepExpired(
	ctx context.Context,
	dryRun bool,
) (SweepReport, error) {

	report := SweepReport{
		DryRun: dryRun,
	}

	entries, err := os.ReadDir(s.root)

	if err != nil {
		return report, err
	}

	for _, entry := range entries {
		if err := ctx.Err(); err != nil {
			return report, err
		}

		id := entry.Name()

		if !validObjectIdentity(id) {
			continue
		}

		report.Examined++

		s.mu.Lock()

		objectCtx, err := s.contextFromDirectory(id)

		if err != nil {
			sweepFailure(&report, id, err)
			s.mu.Unlock()
			continue
		}

		metadata, dek, _, err := s.load(objectCtx)

		clear(dek[:])

		if err != nil {
			sweepFailure(&report, id, err)
			s.mu.Unlock()
			continue
		}

		if !metadata.Expired(s.now()) {
			report.Active++
			s.mu.Unlock()
			continue
		}

		report.Eligible++

		if !dryRun {
			_, err := s.deleteExpiredLocked(
				objectCtx,
			)

			if err != nil {
				sweepFailure(&report, id, err)
			} else {
				report.Deleted++
			}
		}

		s.mu.Unlock()
	}

	if dryRun {
		return report, nil
	}

	receipts, err := os.ReadDir(
		s.receiptDirectory(),
	)

	if errors.Is(err, os.ErrNotExist) {
		return report, nil
	}

	if err != nil {
		return report, err
	}

	for _, entry := range receipts {
		if err := ctx.Err(); err != nil {
			return report, err
		}

		name := entry.Name()

		if len(name) != 69 ||
			filepath.Ext(name) != ".json" {
			continue
		}

		id := name[:64]

		if !validObjectIdentity(id) {
			continue
		}

		s.mu.Lock()

		receipt, err := s.loadReceipt(id)

		if err != nil {
			sweepFailure(&report, id, err)
			s.mu.Unlock()
			continue
		}

		if receipt.Status == DeletionPending {
			_, err := s.deleteExpiredLocked(
				receipt.Context,
			)

			if err != nil {
				sweepFailure(&report, id, err)
			} else {
				report.Resumed++
			}
		}

		s.mu.Unlock()
	}

	return report, nil
}

// RunLifecycle is an opt-in background worker.
// It is not connected to the production service.
func (s *Store) RunLifecycle(
	ctx context.Context,
	interval time.Duration,
	dryRun bool,
	onReport func(SweepReport, error),
) error {

	if interval < time.Minute {
		return errors.New(
			"lifecycle interval below one minute",
		)
	}

	ticker := time.NewTicker(interval)

	defer ticker.Stop()

	for {
		if err := ctx.Err(); err != nil {
			return err
		}

		report, err := s.SweepExpired(
			ctx, dryRun,
		)

		if onReport != nil {
			onReport(report, err)
		}

		select {
		case <-ctx.Done():
			return ctx.Err()

		case <-ticker.C:
		}
	}
}

// ConfirmedDeletion authenticates the durable receipt and checks that neither
// the active nor retired directory remains. Missing receipts never authorize release.
func (s *Store) ConfirmedDeletion(ctx KeyContext) (*DeletionReceipt, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	id, err := contextIdentity(ctx)
	if err != nil {
		return nil, err
	}
	r, err := s.loadReceipt(id)
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if r.Context != ctx {
		return nil, errors.New("deletion context mismatch")
	}
	if r.Status != DeletionComplete {
		return nil, nil
	}
	for _, name := range []string{id, ".deleting-" + id} {
		_, err = os.Lstat(filepath.Join(s.root, name))
		if err == nil {
			return nil, errors.New("deleted object directory still exists")
		}
		if !errors.Is(err, os.ErrNotExist) {
			return nil, err
		}
	}
	return &r, nil
}
