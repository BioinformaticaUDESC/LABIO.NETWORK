package capacity

import (
	"github.com/BioinformaticaUDESC/labio-server/internal/objectstore"
	"time"
)

// ReconcileDeleted only releases committed capacity after the local store
// authenticates a completed deletion receipt and confirms absence of both paths.
func (l *Ledger) ReconcileDeleted(store *objectstore.Store) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.failed {
		return 0, ErrLedger
	}
	n := 0
	for _, r := range l.records {
		if r.Status != Committed {
			continue
		}
		ctx := objectstore.KeyContext{OwnerID: r.OwnerID, ProjectID: r.ProjectID, ObjectID: r.ObjectID}
		receipt, err := store.ConfirmedDeletion(ctx)
		if err != nil {
			return n, err
		}
		if receipt == nil {
			continue
		}
		if receipt.RequestedAt.Before(r.CreatedAt) {
			return n, ErrConflict
		}
		r.Status = Released
		r.CommittedBytes = 0
		r.UpdatedAt = time.Now().UTC()
		if r.UpdatedAt.Before(r.CreatedAt) {
			return n, ErrTransition
		}
		if err = l.replace(r); err != nil {
			return n, err
		}
		n++
	}
	return n, nil
}
