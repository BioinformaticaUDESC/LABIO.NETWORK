package objectstore

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sync"
	"time"

	"github.com/BioinformaticaUDESC/labio-server/internal/state"
)

const (
	DefaultRetention = 30 * 24 * time.Hour
	MinRetention     = time.Hour
	MaxRetention     = 3650 * 24 * time.Hour
	MaxMetadataBytes = 64 * 1024
)

var (
	ErrObjectExists   = errors.New("object already exists")
	ErrObjectExpired  = errors.New("object has expired")
	ErrObjectNotFound = errors.New("object not found")
)

type Store struct {
	auditKey        Key
	auditConfigured bool

	root string
	keys KeyManager

	mu sync.Mutex

	now func() time.Time
}

// NewStore is intended for trusted experimental
// directories and a single controlling process.
//
// Production requires a durable KMS, filesystem
// isolation, quotas and authenticated API access.
func NewStore(
	root string,
	keys KeyManager,
) (*Store, error) {

	if root == "" || keys == nil {
		return nil, errors.New(
			"storage root and key manager required",
		)
	}

	root, err := filepath.Abs(root)

	if err != nil {
		return nil, err
	}

	if err := os.MkdirAll(root, 0700); err != nil {
		return nil, err
	}

	info, err := os.Lstat(root)

	if err != nil {
		return nil, err
	}

	if !info.IsDir() ||
		info.Mode().Perm() != 0700 {
		return nil, errors.New(
			"storage root must be a private directory",
		)
	}

	objects := filepath.Join(root, "objects")

	if err := os.MkdirAll(objects, 0700); err != nil {
		return nil, err
	}

	info, err = os.Lstat(objects)

	if err != nil {
		return nil, err
	}

	if !info.IsDir() ||
		info.Mode().Perm() != 0700 {
		return nil, errors.New(
			"objects directory must be private",
		)
	}

	return &Store{
		root: objects,
		keys: keys,
		now:  time.Now,
	}, nil
}

func contextIdentity(
	ctx KeyContext,
) (string, error) {

	if err := validateKeyContext(ctx); err != nil {
		return "", err
	}

	encoded, err := json.Marshal(ctx)

	if err != nil {
		return "", err
	}

	sum := sha256.Sum256(encoded)

	return hex.EncodeToString(sum[:]), nil
}

func normalizeRetention(
	retention time.Duration,
) (time.Duration, error) {

	if retention == 0 {
		retention = DefaultRetention
	}

	if retention < MinRetention ||
		retention > MaxRetention ||
		retention%time.Second != 0 {

		return 0, errors.New(
			"invalid retention duration",
		)
	}

	return retention, nil
}

func syncDirectory(path string) error {
	f, err := os.Open(path)

	if err != nil {
		return err
	}

	defer f.Close()

	return f.Sync()
}

// Put encrypts the input directly into a private
// staging directory before publishing the object.
func (s *Store) Put(
	ctx KeyContext,
	src io.Reader,
	retention time.Duration,
) (Metadata, error) {
	return s.put(ctx, src, retention, nil)
}

func (s *Store) put(
	ctx KeyContext,
	src io.Reader,
	retention time.Duration,
	verify func(CryptoResult) error,
) (Metadata, error) {

	var empty Metadata

	if src == nil {
		return empty, errors.New("missing object input")
	}

	id, err := contextIdentity(ctx)

	if err != nil {
		return empty, err
	}

	retention, err = normalizeRetention(retention)

	if err != nil {
		return empty, err
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	// Retired identifiers must never be reused.
	if _, err := os.Lstat(s.receiptPath(id)); err == nil {
		return empty, ErrObjectDeleted
	} else if !errors.Is(err, os.ErrNotExist) {
		return empty, err
	}

	if _, err := os.Lstat(filepath.Join(s.root, ".deleting-"+id)); err == nil {
		return empty, ErrObjectDeleted
	} else if !errors.Is(err, os.ErrNotExist) {
		return empty, err
	}

	destination := filepath.Join(s.root, id)

	if _, err := os.Lstat(destination); err == nil {
		return empty, ErrObjectExists
	} else if !errors.Is(err, os.ErrNotExist) {
		return empty, err
	}

	staging, err := os.MkdirTemp(
		s.root, ".upload-",
	)

	if err != nil {
		return empty, err
	}

	defer os.RemoveAll(staging)

	encryptedPath := filepath.Join(
		staging, "data.enc",
	)

	file, err := os.OpenFile(
		encryptedPath,
		os.O_WRONLY|os.O_CREATE|os.O_EXCL,
		0600,
	)

	if err != nil {
		return empty, err
	}

	defer file.Close()

	dek, result, err := Encrypt(file, src, id)

	if err != nil {
		return empty, err
	}

	defer clear(dek[:])

	if verify != nil {
		if err := verify(result); err != nil {
			return empty, err
		}
	}

	if err := file.Sync(); err != nil {
		return empty, err
	}

	info, err := file.Stat()

	if err != nil {
		return empty, err
	}

	if err := file.Close(); err != nil {
		return empty, err
	}

	envelope, err := s.keys.Wrap(ctx, dek)

	if err != nil {
		return empty, err
	}

	// Metadata v1 and signed operation intents use
	// whole-second retention and expiration timestamps.
	now := s.now().UTC().Truncate(time.Second)

	metadata := Metadata{
		Version:        MetadataVersion,
		Context:        ctx,
		PlaintextBytes: result.PlaintextBytes,
		EncryptedBytes: uint64(info.Size()),
		Chunks:         result.Chunks,
		SHA256:         result.SHA256,
		CreatedAt:      now,
		ExpiresAt:      now.Add(retention),
		RetentionSeconds: int64(
			retention / time.Second,
		),
		Envelope: envelope,
	}

	if err := signMetadata(
		&metadata, dek,
	); err != nil {
		return empty, err
	}

	encoded, err := json.MarshalIndent(
		metadata, "", "  ",
	)

	if err != nil {
		return empty, err
	}

	if len(encoded) > MaxMetadataBytes {
		return empty, errors.New(
			"metadata exceeds size limit",
		)
	}

	if err := state.AtomicWrite(
		filepath.Join(staging, "metadata.json"),
		append(encoded, '\n'),
		0600,
	); err != nil {
		return empty, err
	}

	if err := syncDirectory(staging); err != nil {
		return empty, err
	}

	// Revalidate cancellation and authorization immediately
	// before publishing the encrypted object.
	if verify != nil {
		if err := verify(result); err != nil {
			return empty, err
		}
	}

	// Under the single-process store lock, publish
	// ciphertext and metadata together.
	if err := os.Rename(
		staging, destination,
	); err != nil {
		return empty, err
	}

	if err := syncDirectory(s.root); err != nil {
		return empty, fmt.Errorf(
			"object published but durability uncertain: %w",
			err,
		)
	}

	return metadata, nil
}

func (s *Store) load(
	ctx KeyContext,
) (Metadata, Key, string, error) {

	var m Metadata
	var empty Key

	id, err := contextIdentity(ctx)

	if err != nil {
		return m, empty, "", err
	}

	directory := filepath.Join(s.root, id)

	info, err := os.Lstat(directory)

	if errors.Is(err, os.ErrNotExist) {
		return m, empty, "", ErrObjectNotFound
	}

	if err != nil {
		return m, empty, "", err
	}

	if !info.IsDir() {
		return m, empty, "", errors.New(
			"invalid object directory",
		)
	}

	path := filepath.Join(
		directory, "metadata.json",
	)

	info, err = os.Lstat(path)

	if err != nil {
		return m, empty, "", err
	}

	if !info.Mode().IsRegular() ||
		info.Size() > MaxMetadataBytes {

		return m, empty, "", errors.New(
			"invalid metadata file",
		)
	}

	f, err := os.Open(path)

	if err != nil {
		return m, empty, "", err
	}

	defer f.Close()

	encoded, err := io.ReadAll(
		io.LimitReader(f, MaxMetadataBytes+1),
	)

	if err != nil {
		return m, empty, "", err
	}

	if len(encoded) > MaxMetadataBytes {
		return m, empty, "", errors.New(
			"metadata exceeds size limit",
		)
	}

	if err := json.Unmarshal(encoded, &m); err != nil {
		return m, empty, "", err
	}

	if m.Context != ctx {
		return m, empty, "", errors.New(
			"object context mismatch",
		)
	}

	dek, err := s.keys.Unwrap(ctx, m.Envelope)

	if err != nil {
		return m, empty, "", err
	}

	if err := verifyMetadata(m, dek); err != nil {
		clear(dek[:])
		return m, empty, "", err
	}

	return m, dek, directory, nil
}

func (s *Store) Stat(
	ctx KeyContext,
) (Metadata, error) {

	s.mu.Lock()
	defer s.mu.Unlock()

	m, dek, _, err := s.load(ctx)

	defer clear(dek[:])

	if err != nil {
		return Metadata{}, err
	}

	return m, nil
}

// RecoverToFile publishes plaintext only after
// complete authentication and integrity verification.
//
// The caller must supply a trusted private destination.
// Existing destination files are never overwritten.
func (s *Store) RecoverToFile(
	ctx KeyContext,
	destination string,
) (Metadata, error) {

	var empty Metadata

	if destination == "" {
		return empty, errors.New(
			"missing recovery destination",
		)
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	m, dek, directory, err := s.load(ctx)

	defer clear(dek[:])

	if err != nil {
		return empty, err
	}

	if m.Expired(s.now()) {
		return empty, ErrObjectExpired
	}

	id, err := contextIdentity(ctx)

	if err != nil {
		return empty, err
	}

	encryptedPath := filepath.Join(
		directory, "data.enc",
	)

	info, err := os.Lstat(encryptedPath)

	if err != nil {
		return empty, err
	}

	if !info.Mode().IsRegular() ||
		uint64(info.Size()) != m.EncryptedBytes {

		return empty, errors.New(
			"encrypted object size mismatch",
		)
	}

	source, err := os.Open(encryptedPath)

	if err != nil {
		return empty, err
	}

	defer source.Close()

	destination, err = filepath.Abs(destination)

	if err != nil {
		return empty, err
	}

	parent := filepath.Dir(destination)

	parentInfo, err := os.Lstat(parent)

	if err != nil {
		return empty, err
	}

	if !parentInfo.IsDir() ||
		parentInfo.Mode().Perm() != 0700 {

		return empty, errors.New(
			"recovery directory must be private",
		)
	}

	if _, err := os.Lstat(destination); err == nil {
		return empty, ErrObjectExists
	} else if !errors.Is(err, os.ErrNotExist) {
		return empty, err
	}

	temp, err := os.CreateTemp(
		parent, ".recovery-",
	)

	if err != nil {
		return empty, err
	}

	defer os.Remove(temp.Name())
	defer temp.Close()

	result, err := Decrypt(
		temp, source, id, dek,
	)

	if err != nil {
		return empty, err
	}

	if result.SHA256 != m.SHA256 ||
		result.PlaintextBytes != m.PlaintextBytes ||
		result.Chunks != m.Chunks {

		return empty, errors.New(
			"recovered object integrity mismatch",
		)
	}

	if err := temp.Sync(); err != nil {
		return empty, err
	}

	if err := temp.Close(); err != nil {
		return empty, err
	}

	// Recheck expiry after potentially long recovery.
	if m.Expired(s.now()) {
		return empty, ErrObjectExpired
	}

	// Hard-link publication fails if destination
	// already exists, avoiding silent overwrite.
	if err := os.Link(
		temp.Name(), destination,
	); err != nil {
		return empty, err
	}

	if err := syncDirectory(parent); err != nil {
		return empty, fmt.Errorf(
			"recovery published but durability uncertain: %w",
			err,
		)
	}

	return m, nil
}

// CapacityPath identifies the object filesystem for trusted local admission.
func (s *Store) CapacityPath() string { return s.root }
