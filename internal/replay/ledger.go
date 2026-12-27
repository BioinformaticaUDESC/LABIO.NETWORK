package replay

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"sync"
	"time"

	"github.com/BioinformaticaUDESC/labio-server/internal/state"
)

const (
	Version          = 1
	MaxRecordBytes   = 128 * 1024
	MaxResponseBytes = 32 * 1024

	Pending   = "PENDING"
	Completed = "COMPLETED"
)

var (
	ErrConflict  = errors.New("operation identity conflict")
	ErrPending   = errors.New("operation requires reconciliation")
	ErrIntegrity = errors.New("operation record integrity failure")
	ErrInvalid   = errors.New("invalid operation")
)

type Operation struct {
	TokenID     string `json:"token_id"`
	Fingerprint string `json:"fingerprint"`
	ExpiresAt   int64  `json:"expires_at"`
}

type Record struct {
	Version        int       `json:"version"`
	Operation      Operation `json:"operation"`
	Status         string    `json:"status"`
	StartedAt      int64     `json:"started_at"`
	FinishedAt     int64     `json:"finished_at,omitempty"`
	HTTPStatus     int       `json:"http_status,omitempty"`
	Response       []byte    `json:"response,omitempty"`
	Authentication string    `json:"authentication"`
}

type Ledger struct {
	mu        sync.Mutex
	directory string
	key       [32]byte
}

func Open(directory string, key [32]byte) (*Ledger, error) {
	if key == ([32]byte{}) ||
		!filepath.IsAbs(directory) {

		return nil, ErrInvalid
	}

	if err := os.MkdirAll(directory, 0700); err != nil {
		return nil, err
	}

	info, err := os.Lstat(directory)

	if err != nil {
		return nil, err
	}

	if !info.IsDir() || info.Mode().Perm() != 0700 {
		return nil, ErrInvalid
	}

	return &Ledger{
		directory: directory,
		key:       key,
	}, nil
}

func validHex(value string, size int) bool {
	if len(value) != size*2 {
		return false
	}

	decoded, err := hex.DecodeString(value)

	return err == nil &&
		len(decoded) == size &&
		hex.EncodeToString(decoded) == value
}

func validateOperation(op Operation) error {
	if !validHex(op.TokenID, 16) ||
		!validHex(op.Fingerprint, 32) ||
		op.ExpiresAt <= 0 {

		return ErrInvalid
	}

	return nil
}

func Fingerprint(parts ...[]byte) string {
	digest := sha256.New()

	for _, part := range parts {
		size, _ := json.Marshal(len(part))

		_, _ = digest.Write(size)
		_, _ = digest.Write([]byte{':'})
		_, _ = digest.Write(part)
	}

	return hex.EncodeToString(digest.Sum(nil))
}

func (l *Ledger) path(id string) string {
	return filepath.Join(l.directory, id+".json")
}

func (l *Ledger) mac(record Record) ([]byte, error) {
	record.Authentication = ""

	encoded, err := json.Marshal(record)

	if err != nil {
		return nil, err
	}

	mac := hmac.New(sha256.New, l.key[:])

	_, _ = mac.Write([]byte("LABIO-REPLAY-LEDGER-V1"))
	_, _ = mac.Write(encoded)

	return mac.Sum(nil), nil
}

func (l *Ledger) save(record Record) error {
	tag, err := l.mac(record)

	if err != nil {
		return err
	}

	record.Authentication = hex.EncodeToString(tag)

	encoded, err := json.Marshal(record)

	if err != nil {
		return err
	}

	if len(encoded) > MaxRecordBytes {
		return ErrInvalid
	}

	return state.AtomicWrite(
		l.path(record.Operation.TokenID),
		encoded,
		0600,
	)
}

func (l *Ledger) load(id string) (Record, error) {
	var record Record

	if !validHex(id, 16) {
		return record, ErrInvalid
	}

	path := l.path(id)

	info, err := os.Lstat(path)

	if err != nil {
		return record, err
	}

	if !info.Mode().IsRegular() ||
		info.Mode().Perm() != 0600 ||
		info.Size() > MaxRecordBytes {

		return record, ErrIntegrity
	}

	file, err := os.Open(path)

	if err != nil {
		return record, err
	}

	defer file.Close()

	data, err := io.ReadAll(
		io.LimitReader(file, MaxRecordBytes+1),
	)

	if err != nil {
		return record, err
	}

	if len(data) > MaxRecordBytes {
		return record, ErrIntegrity
	}

	if err := json.Unmarshal(data, &record); err != nil {
		return record, ErrIntegrity
	}

	if record.Version != Version ||
		record.Operation.TokenID != id ||
		validateOperation(record.Operation) != nil ||
		!validHex(record.Authentication, 32) {

		return record, ErrIntegrity
	}

	supplied, err := hex.DecodeString(
		record.Authentication,
	)

	if err != nil {
		return record, ErrIntegrity
	}

	expected, err := l.mac(record)

	if err != nil {
		return record, err
	}

	if !hmac.Equal(supplied, expected) {
		return record, ErrIntegrity
	}

	switch record.Status {
	case Pending:
		if record.FinishedAt != 0 ||
			record.HTTPStatus != 0 ||
			len(record.Response) != 0 {

			return record, ErrIntegrity
		}

	case Completed:
		if record.FinishedAt < record.StartedAt ||
			record.HTTPStatus < 200 ||
			record.HTTPStatus >= 300 ||
			len(record.Response) > MaxResponseBytes {

			return record, ErrIntegrity
		}

	default:
		return record, ErrIntegrity
	}

	return record, nil
}

// Begin reserves an operation before its side effects.
//
// A completed identical operation returns its stored
// response. An interrupted operation is never silently
// executed again.
func (l *Ledger) Begin(
	op Operation,
	now time.Time,
) (Record, bool, error) {

	var empty Record

	if err := validateOperation(op); err != nil {
		return empty, false, err
	}

	if now.Unix() >= op.ExpiresAt {
		return empty, false, ErrInvalid
	}

	l.mu.Lock()
	defer l.mu.Unlock()

	existing, err := l.load(op.TokenID)

	if err == nil {
		if existing.Operation != op {
			return empty, false, ErrConflict
		}

		if existing.Status == Completed {
			return existing, true, nil
		}

		return empty, false, ErrPending
	}

	if !errors.Is(err, os.ErrNotExist) {
		return empty, false, err
	}

	record := Record{
		Version:   Version,
		Operation: op,
		Status:    Pending,
		StartedAt: now.Unix(),
	}

	if err := l.save(record); err != nil {
		return empty, false, err
	}

	return record, false, nil
}

func (l *Ledger) Complete(
	op Operation,
	status int,
	response []byte,
	now time.Time,
) error {

	if err := validateOperation(op); err != nil {
		return err
	}

	if status < 200 || status >= 300 ||
		len(response) > MaxResponseBytes {

		return ErrInvalid
	}

	l.mu.Lock()
	defer l.mu.Unlock()

	record, err := l.load(op.TokenID)

	if err != nil {
		return err
	}

	if record.Operation != op {
		return ErrConflict
	}

	if record.Status == Completed {
		if record.HTTPStatus == status &&
			hmac.Equal(record.Response, response) {

			return nil
		}

		return ErrConflict
	}

	if now.Unix() < record.StartedAt {
		return ErrInvalid
	}

	record.Status = Completed
	record.FinishedAt = now.Unix()
	record.HTTPStatus = status
	record.Response = append([]byte(nil), response...)

	return l.save(record)
}
