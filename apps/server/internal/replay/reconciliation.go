package replay

import (
	"context"
	"errors"
	"io"
	"os"
	"strings"
	"time"
)

const (
	DefaultPendingTimeout = 15 * time.Minute
	MaxInspectionBatch    = 1000

	ReconciliationRequired = "RECONCILIATION_REQUIRED"
	IntegrityFailure       = "INTEGRITY_FAILURE"
)

type Inspection struct {
	TokenID                string `json:"token_id"`
	Fingerprint            string `json:"fingerprint,omitempty"`
	Status                 string `json:"status"`
	StartedAt              int64  `json:"started_at,omitempty"`
	FinishedAt             int64  `json:"finished_at,omitempty"`
	ExpiresAt              int64  `json:"expires_at,omitempty"`
	AgeSeconds             int64  `json:"age_seconds,omitempty"`
	AuthorizationExpired   bool   `json:"authorization_expired"`
	RequiresReconciliation bool   `json:"requires_reconciliation"`
}

type InspectionReport struct {
	Examined               int          `json:"examined"`
	Pending                int          `json:"pending"`
	Completed              int          `json:"completed"`
	ReconciliationRequired int          `json:"reconciliation_required"`
	IntegrityFailures      int          `json:"integrity_failures"`
	Truncated              bool         `json:"truncated"`
	Records                []Inspection `json:"records"`
}

func validateTimeout(timeout time.Duration) (
	time.Duration, error,
) {
	if timeout == 0 {
		return DefaultPendingTimeout, nil
	}

	if timeout < time.Minute ||
		timeout > 30*24*time.Hour {
		return 0, ErrInvalid
	}

	return timeout, nil
}

func inspectRecord(
	record Record,
	now time.Time,
	timeout time.Duration,
) Inspection {

	age := now.Unix() - record.StartedAt

	if age < 0 {
		age = 0
	}

	result := Inspection{
		TokenID:              record.Operation.TokenID,
		Fingerprint:          record.Operation.Fingerprint,
		Status:               record.Status,
		StartedAt:            record.StartedAt,
		FinishedAt:           record.FinishedAt,
		ExpiresAt:            record.Operation.ExpiresAt,
		AgeSeconds:           age,
		AuthorizationExpired: now.Unix() >= record.Operation.ExpiresAt,
	}

	if record.Status == Pending &&
		age >= int64(timeout/time.Second) {

		result.Status = ReconciliationRequired
		result.RequiresReconciliation = true
	}

	return result
}

// Inspect verifies a persisted operation without
// changing its state or executing side effects.
func (l *Ledger) Inspect(
	tokenID string,
	now time.Time,
	timeout time.Duration,
) (Inspection, error) {

	timeout, err := validateTimeout(timeout)

	if err != nil {
		return Inspection{}, err
	}

	l.mu.Lock()
	defer l.mu.Unlock()

	record, err := l.load(tokenID)

	if err != nil {
		return Inspection{}, err
	}

	return inspectRecord(record, now, timeout), nil
}

// InspectOperations performs a bounded read-only
// inspection. It does not complete, retry or delete
// any operation.
func (l *Ledger) InspectOperations(
	ctx context.Context,
	now time.Time,
	timeout time.Duration,
	limit int,
) (InspectionReport, error) {

	report := InspectionReport{
		Records: make([]Inspection, 0),
	}

	timeout, err := validateTimeout(timeout)

	if err != nil {
		return report, err
	}

	if limit < 1 || limit > MaxInspectionBatch {
		return report, ErrInvalid
	}

	directory, err := os.Open(l.directory)

	if err != nil {
		return report, err
	}

	defer directory.Close()

	scanned := 0

	for {
		if err := ctx.Err(); err != nil {
			return report, err
		}

		entries, readErr := directory.ReadDir(64)

		for _, entry := range entries {
			if err := ctx.Err(); err != nil {
				return report, err
			}

			scanned++

			if scanned > limit {
				report.Truncated = true
				return report, nil
			}

			name := entry.Name()

			if !strings.HasSuffix(name, ".json") {
				continue
			}

			id := strings.TrimSuffix(name, ".json")

			report.Examined++

			inspection, err := l.Inspect(
				id, now, timeout,
			)

			if err != nil {
				if errors.Is(err, os.ErrNotExist) {
					continue
				}

				report.IntegrityFailures++

				report.Records = append(
					report.Records,
					Inspection{
						TokenID:                id,
						Status:                 IntegrityFailure,
						RequiresReconciliation: true,
					},
				)

				continue
			}

			switch inspection.Status {
			case Pending:
				report.Pending++

			case Completed:
				report.Completed++

			case ReconciliationRequired:
				report.Pending++
				report.ReconciliationRequired++
			}

			report.Records = append(
				report.Records, inspection,
			)
		}

		if errors.Is(readErr, io.EOF) {
			return report, nil
		}

		if readErr != nil {
			return report, readErr
		}
	}
}
