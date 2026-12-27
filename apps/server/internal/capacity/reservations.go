package capacity

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"regexp"
	"sync"
	"time"

	"github.com/BioinformaticaUDESC/labio-server/internal/state"
)

const (
	Reserved        = "RESERVED"
	Committed       = "COMMITTED"
	Released        = "RELEASED"
	MaxReservations = 10000
)

var (
	ErrConflict   = errors.New("reservation conflict")
	ErrQuota      = errors.New("storage quota exceeded")
	ErrTransition = errors.New("invalid reservation transition")
	ErrLedger     = errors.New("invalid reservation ledger")
	ErrMissing    = errors.New("reservation not found")
)

var identifier = regexp.MustCompile(
	`^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$`,
)

type Reservation struct {
	ID        string `json:"id"`
	OwnerID   string `json:"owner_id"`
	ProjectID string `json:"project_id"`
	ObjectID  string `json:"object_id"`

	PlaintextBytes uint64 `json:"plaintext_bytes"`
	ReservedBytes  uint64 `json:"reserved_bytes"`
	CommittedBytes uint64 `json:"committed_bytes"`

	Status string `json:"status"`

	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

type Quotas struct {
	OwnerBytes   uint64
	ProjectBytes uint64
}

type Ledger struct {
	mu      sync.Mutex
	path    string
	records map[string]Reservation
	failed  bool
}

func validReservation(r Reservation) bool {
	return identifier.MatchString(r.ID) &&
		identifier.MatchString(r.OwnerID) &&
		identifier.MatchString(r.ProjectID) &&
		identifier.MatchString(r.ObjectID)
}

func OpenLedger(path string) (*Ledger, error) {
	if !filepath.IsAbs(path) {
		return nil, ErrLedger
	}

	parent := filepath.Dir(path)

	if err := os.MkdirAll(parent, 0700); err != nil {
		return nil, err
	}

	info, err := os.Lstat(parent)

	if err != nil || !info.IsDir() ||
		info.Mode().Perm()&0077 != 0 {
		return nil, ErrLedger
	}

	l := &Ledger{
		path:    path,
		records: make(map[string]Reservation),
	}

	info, err = os.Lstat(path)

	if errors.Is(err, os.ErrNotExist) {
		if err := l.save(l.records); err != nil {
			return nil, err
		}
		return l, nil
	}

	if err != nil || !info.Mode().IsRegular() ||
		info.Mode().Perm()&0077 != 0 ||
		info.Size() > 32*1024*1024 {
		return nil, ErrLedger
	}

	data, err := os.ReadFile(path)

	if err != nil {
		return nil, err
	}

	if err := json.Unmarshal(data, &l.records); err != nil {
		return nil, ErrLedger
	}

	if l.records == nil ||
		len(l.records) > MaxReservations {
		return nil, ErrLedger
	}

	for id, r := range l.records {
		expected, err := EstimateEncryptedBytes(
			r.PlaintextBytes,
		)

		if err != nil ||
			id != r.ID ||
			!validReservation(r) ||
			r.ReservedBytes != expected ||
			r.CreatedAt.IsZero() ||
			r.UpdatedAt.Before(r.CreatedAt) {
			return nil, ErrLedger
		}

		switch r.Status {
		case Reserved:
			if r.CommittedBytes != 0 {
				return nil, ErrLedger
			}
		case Committed:
			if r.CommittedBytes == 0 ||
				r.CommittedBytes > r.ReservedBytes {
				return nil, ErrLedger
			}
		case Released:
			if r.CommittedBytes != 0 {
				return nil, ErrLedger
			}
		default:
			return nil, ErrLedger
		}
	}

	return l, nil
}

func (l *Ledger) save(
	records map[string]Reservation,
) error {
	data, err := json.MarshalIndent(records, "", "  ")

	if err != nil {
		return err
	}

	return state.AtomicWrite(l.path, data, 0600)
}

func (l *Ledger) replace(r Reservation) error {
	next := make(map[string]Reservation, len(l.records)+1)

	for id, item := range l.records {
		next[id] = item
	}

	next[r.ID] = r

	if err := l.save(next); err != nil {
		// A failed durable write may have an uncertain
		// outcome. Require reopening before further use.
		l.failed = true
		return err
	}

	l.records = next

	return nil
}

func accounted(r Reservation) uint64 {
	switch r.Status {
	case Reserved:
		return r.ReservedBytes
	case Committed:
		return r.CommittedBytes
	default:
		return 0
	}
}

func (l *Ledger) totals(
	owner, project string,
) (reserved, committed, ownerUsed, projectUsed uint64, err error) {

	for _, r := range l.records {
		n := accounted(r)

		switch r.Status {
		case Reserved:
			reserved, err = checkedAdd(reserved, n)
		case Committed:
			committed, err = checkedAdd(committed, n)
		}

		if err != nil {
			return
		}

		if r.OwnerID == owner {
			ownerUsed, err = checkedAdd(ownerUsed, n)

			if err != nil {
				return
			}

			if r.ProjectID == project {
				projectUsed, err = checkedAdd(projectUsed, n)

				if err != nil {
					return
				}
			}
		}
	}

	return
}

// Reserve serializes admission within one ledger instance.
// The filesystem probe runs inside the admission lock.
func (l *Ledger) Reserve(
	r Reservation,
	p Policy,
	q Quotas,
	volume string,
	now time.Time,
) (Reservation, error) {

	l.mu.Lock()
	defer l.mu.Unlock()

	if l.failed {
		return Reservation{}, ErrLedger
	}

	if !validReservation(r) || now.IsZero() {
		return Reservation{}, ErrInvalid
	}

	if !p.Enabled {
		return Reservation{}, ErrDisabled
	}

	if previous, exists := l.records[r.ID]; exists {
		if previous.OwnerID != r.OwnerID ||
			previous.ProjectID != r.ProjectID ||
			previous.ObjectID != r.ObjectID ||
			previous.PlaintextBytes != r.PlaintextBytes ||
			previous.Status == Released {
			return Reservation{}, ErrConflict
		}

		return previous, nil
	}

	if len(l.records) >= MaxReservations {
		return Reservation{}, ErrLedger
	}

	for _, previous := range l.records {
		if previous.OwnerID == r.OwnerID &&
			previous.ProjectID == r.ProjectID &&
			previous.ObjectID == r.ObjectID &&
			previous.Status != Released {
			return Reservation{}, ErrConflict
		}
	}

	reserved, committed, ownerUsed, projectUsed, err :=
		l.totals(r.OwnerID, r.ProjectID)

	if err != nil {
		return Reservation{}, err
	}

	fs, err := InspectFilesystem(volume)

	if err != nil {
		return Reservation{}, err
	}

	admission, err := Admit(p, Usage{
		PhysicalTotalBytes:     fs.TotalBytes,
		PhysicalAvailableBytes: fs.AvailableBytes,
		CommittedBytes:         committed,
		ReservedBytes:          reserved,
	}, r.PlaintextBytes)

	if err != nil {
		return Reservation{}, err
	}

	ownerNext, err := checkedAdd(
		ownerUsed, admission.RequiredBytes,
	)

	if err != nil {
		return Reservation{}, err
	}

	projectNext, err := checkedAdd(
		projectUsed, admission.RequiredBytes,
	)

	if err != nil {
		return Reservation{}, err
	}

	// Zero quotas deny new allocations.
	if ownerNext > q.OwnerBytes ||
		projectNext > q.ProjectBytes {
		return Reservation{}, ErrQuota
	}

	r.ReservedBytes = admission.RequiredBytes
	r.CommittedBytes = 0
	r.Status = Reserved
	r.CreatedAt = now.UTC()
	r.UpdatedAt = r.CreatedAt

	if err := l.replace(r); err != nil {
		return Reservation{}, err
	}

	return r, nil
}

func (l *Ledger) Commit(
	id string,
	actualBytes uint64,
	now time.Time,
) error {

	l.mu.Lock()
	defer l.mu.Unlock()

	if l.failed {
		return ErrLedger
	}

	r, exists := l.records[id]

	if !exists {
		return ErrMissing
	}

	if r.Status == Committed {
		if r.CommittedBytes == actualBytes {
			return nil
		}
		return ErrConflict
	}

	if r.Status != Reserved ||
		actualBytes == 0 ||
		actualBytes > r.ReservedBytes ||
		now.Before(r.UpdatedAt) {
		return ErrTransition
	}

	r.Status = Committed
	r.CommittedBytes = actualBytes
	r.UpdatedAt = now.UTC()

	return l.replace(r)
}

// Release only cancels an uncommitted reservation.
// Committed objects require verified deletion evidence.
func (l *Ledger) Release(
	id string,
	now time.Time,
) error {

	l.mu.Lock()
	defer l.mu.Unlock()

	if l.failed {
		return ErrLedger
	}

	r, exists := l.records[id]

	if !exists {
		return ErrMissing
	}

	if r.Status == Released {
		return nil
	}

	if r.Status != Reserved ||
		now.Before(r.UpdatedAt) {
		return ErrTransition
	}

	r.Status = Released
	r.CommittedBytes = 0
	r.UpdatedAt = now.UTC()

	return l.replace(r)
}

func (l *Ledger) Get(id string) (Reservation, error) {
	l.mu.Lock()
	defer l.mu.Unlock()

	if l.failed {
		return Reservation{}, ErrLedger
	}

	r, exists := l.records[id]

	if !exists {
		return Reservation{}, ErrMissing
	}

	return r, nil
}
