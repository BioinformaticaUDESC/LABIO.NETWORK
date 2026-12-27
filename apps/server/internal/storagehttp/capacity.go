package storagehttp

import (
	"errors"
	"github.com/BioinformaticaUDESC/labio-server/internal/capacity"
	"github.com/BioinformaticaUDESC/labio-server/internal/globalledger"
	"github.com/BioinformaticaUDESC/labio-server/internal/operationintent"
	"net/http"
)

// CapacityConfig is trusted local configuration, never request data.
type CapacityConfig struct {
	Ledger *capacity.Ledger
	Policy capacity.Policy
	Quotas func(owner, project string) (capacity.Quotas, error)
}

// WithCapacityOperations is an experimental single-process entrypoint.
// Use one ledger exclusively for one store. Legacy handlers must not be exposed.
func WithCapacityOperations(h *Handler, operations *globalledger.Ledger, c CapacityConfig) (http.Handler, error) {
	if h == nil || operations == nil || c.Ledger == nil || c.Quotas == nil || !c.Policy.Enabled || c.Policy.Validate() != nil {
		return nil, errors.New("invalid capacity configuration")
	}
	clone := *h
	clone.capacity = &c
	return WithGlobalOperations(&clone, operations)
}

func (h *Handler) reserveUpload(i operationintent.Intent) (capacity.Reservation, error) {
	c := h.capacity
	q, err := c.Quotas(i.OwnerID, i.ProjectID)
	if err != nil {
		return capacity.Reservation{}, err
	}
	r, err := c.Ledger.Reserve(capacity.Reservation{ID: i.ReservationID, OwnerID: i.OwnerID, ProjectID: i.ProjectID, ObjectID: i.ObjectID, PlaintextBytes: i.ExpectedBytes}, c.Policy, q, h.store.CapacityPath(), h.now())
	if err == nil && r.Status != capacity.Reserved {
		return capacity.Reservation{}, capacity.ErrConflict
	}
	return r, err
}
