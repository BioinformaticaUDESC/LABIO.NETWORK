package objectstore

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"
)

func storeFixture(t *testing.T) (
	*Store,
	KeyContext,
) {
	t.Helper()

	manager, ctx, _ := keyFixture(t)

	root := t.TempDir()

	if err := os.Chmod(root, 0700); err != nil {
		t.Fatal(err)
	}

	store, err := NewStore(root, manager)

	if err != nil {
		t.Fatal(err)
	}

	return store, ctx
}

func recoveryPath(t *testing.T) string {
	t.Helper()

	dir := t.TempDir()

	if err := os.Chmod(dir, 0700); err != nil {
		t.Fatal(err)
	}

	return filepath.Join(dir, "recovered.dat")
}

func objectDirectory(
	t *testing.T,
	s *Store,
	ctx KeyContext,
) string {
	t.Helper()

	id, err := contextIdentity(ctx)

	if err != nil {
		t.Fatal(err)
	}

	return filepath.Join(s.root, id)
}

func TestStoreRoundTrip(t *testing.T) {
	s, ctx := storeFixture(t)

	input := bytes.Repeat(
		[]byte("SYNTHETIC-ACGT-1234\n"),
		500000,
	)

	m, err := s.Put(
		ctx,
		bytes.NewReader(input),
		7*24*time.Hour,
	)

	if err != nil {
		t.Fatal(err)
	}

	if m.PlaintextBytes != uint64(len(input)) ||
		m.EncryptedBytes <= m.PlaintextBytes ||
		m.Chunks < 2 {
		t.Fatal("invalid storage metadata")
	}

	ciphertext, err := os.ReadFile(
		filepath.Join(
			objectDirectory(t, s, ctx),
			"data.enc",
		),
	)

	if err != nil {
		t.Fatal(err)
	}

	if bytes.Contains(
		ciphertext,
		[]byte("SYNTHETIC-ACGT-1234"),
	) {
		t.Fatal("plaintext observed in ciphertext")
	}

	destination := recoveryPath(t)

	recovered, err := s.RecoverToFile(
		ctx, destination,
	)

	if err != nil {
		t.Fatal(err)
	}

	output, err := os.ReadFile(destination)

	if err != nil {
		t.Fatal(err)
	}

	if !bytes.Equal(input, output) ||
		recovered.SHA256 != m.SHA256 {
		t.Fatal("recovery mismatch")
	}

	info, err := os.Stat(destination)

	if err != nil {
		t.Fatal(err)
	}

	if info.Mode().Perm() != 0600 {
		t.Fatal("unsafe recovery permissions")
	}
}

func TestStoreDuplicateRejected(t *testing.T) {
	s, ctx := storeFixture(t)

	original, err := s.Put(
		ctx,
		bytes.NewReader([]byte("original")),
		0,
	)

	if err != nil {
		t.Fatal(err)
	}

	_, err = s.Put(
		ctx,
		bytes.NewReader([]byte("replacement")),
		0,
	)

	if !errors.Is(err, ErrObjectExists) {
		t.Fatal("duplicate object accepted")
	}

	current, err := s.Stat(ctx)

	if err != nil ||
		current.SHA256 != original.SHA256 {
		t.Fatal("original object changed")
	}
}

func TestStoreContextSeparation(t *testing.T) {
	s, ctx := storeFixture(t)

	_, err := s.Put(
		ctx,
		bytes.NewReader([]byte("private")),
		0,
	)

	if err != nil {
		t.Fatal(err)
	}

	other := ctx
	other.OwnerID = "researcher-b"

	if _, err := s.Stat(other); !errors.Is(err, ErrObjectNotFound) {
		t.Fatal("incorrect owner context accepted")
	}

	other = ctx
	other.ProjectID = "project-b"

	if _, err := s.Stat(other); !errors.Is(err, ErrObjectNotFound) {
		t.Fatal("incorrect project context accepted")
	}
}

func TestStoreDefaultRetention(t *testing.T) {
	s, ctx := storeFixture(t)

	m, err := s.Put(
		ctx, bytes.NewReader(nil), 0,
	)

	if err != nil {
		t.Fatal(err)
	}

	if m.ExpiresAt.Sub(m.CreatedAt) !=
		DefaultRetention {
		t.Fatal("incorrect default retention")
	}
}

func TestStoreInvalidRetention(t *testing.T) {
	s, ctx := storeFixture(t)

	for _, retention := range []time.Duration{
		-time.Hour,
		time.Minute,
		MaxRetention + time.Hour,
		time.Hour + time.Millisecond,
	} {
		if _, err := s.Put(
			ctx,
			bytes.NewReader(nil),
			retention,
		); err == nil {
			t.Fatal("invalid retention accepted")
		}
	}
}

func TestStoreExpiredObject(t *testing.T) {
	s, ctx := storeFixture(t)

	now := time.Now().UTC()

	s.now = func() time.Time {
		return now
	}

	m, err := s.Put(
		ctx,
		bytes.NewReader([]byte("temporary")),
		24*time.Hour,
	)

	if err != nil {
		t.Fatal(err)
	}

	now = m.ExpiresAt

	destination := recoveryPath(t)

	_, err = s.RecoverToFile(
		ctx, destination,
	)

	if !errors.Is(err, ErrObjectExpired) {
		t.Fatal("expired object recovered")
	}

	if _, err := os.Stat(destination); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("expired plaintext published")
	}
}

func TestStoreMetadataTampering(t *testing.T) {
	s, ctx := storeFixture(t)

	m, err := s.Put(
		ctx,
		bytes.NewReader([]byte("protected")),
		24*time.Hour,
	)

	if err != nil {
		t.Fatal(err)
	}

	m.ExpiresAt = m.ExpiresAt.Add(
		365 * 24 * time.Hour,
	)

	encoded, err := json.Marshal(m)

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

	if _, err := s.Stat(ctx); err == nil {
		t.Fatal("tampered metadata accepted")
	}
}

func TestStoreCorruptionNoPublication(t *testing.T) {
	s, ctx := storeFixture(t)

	_, err := s.Put(
		ctx,
		bytes.NewReader(
			make([]byte, ChunkSize+100),
		),
		0,
	)

	if err != nil {
		t.Fatal(err)
	}

	path := filepath.Join(
		objectDirectory(t, s, ctx),
		"data.enc",
	)

	data, err := os.ReadFile(path)

	if err != nil {
		t.Fatal(err)
	}

	data[len(data)-1] ^= 1

	if err := os.WriteFile(
		path, data, 0600,
	); err != nil {
		t.Fatal(err)
	}

	destination := recoveryPath(t)

	if _, err := s.RecoverToFile(
		ctx, destination,
	); err == nil {
		t.Fatal("corrupted object recovered")
	}

	entries, err := os.ReadDir(
		filepath.Dir(destination),
	)

	if err != nil {
		t.Fatal(err)
	}

	if len(entries) != 0 {
		t.Fatal("partial plaintext leaked")
	}
}

func TestStoreNoRecoveryOverwrite(t *testing.T) {
	s, ctx := storeFixture(t)

	_, err := s.Put(
		ctx,
		bytes.NewReader([]byte("new")),
		0,
	)

	if err != nil {
		t.Fatal(err)
	}

	destination := recoveryPath(t)

	if err := os.WriteFile(
		destination,
		[]byte("existing"),
		0600,
	); err != nil {
		t.Fatal(err)
	}

	if _, err := s.RecoverToFile(
		ctx, destination,
	); err == nil {
		t.Fatal("existing file overwritten")
	}

	data, err := os.ReadFile(destination)

	if err != nil ||
		string(data) != "existing" {
		t.Fatal("existing file modified")
	}
}

type failingInput struct{}

func (failingInput) Read(
	p []byte,
) (int, error) {
	return 0, io.ErrUnexpectedEOF
}

type brokenInput struct{}

func (brokenInput) Read(
	p []byte,
) (int, error) {
	return 0, io.ErrClosedPipe
}

func TestStoreFailedUploadCleanup(t *testing.T) {
	s, ctx := storeFixture(t)

	if _, err := s.Put(
		ctx, brokenInput{}, 0,
	); err == nil {
		t.Fatal("failed upload accepted")
	}

	entries, err := os.ReadDir(s.root)

	if err != nil {
		t.Fatal(err)
	}

	if len(entries) != 0 {
		t.Fatal("failed upload left stored files")
	}
}

func TestStoreConcurrentDuplicate(t *testing.T) {
	s, ctx := storeFixture(t)

	var wg sync.WaitGroup

	results := make(chan error, 8)

	for i := 0; i < 8; i++ {
		wg.Add(1)

		go func() {
			defer wg.Done()

			_, err := s.Put(
				ctx,
				bytes.NewReader([]byte("data")),
				0,
			)

			results <- err
		}()
	}

	wg.Wait()
	close(results)

	successes := 0

	for err := range results {
		if err == nil {
			successes++
		} else if !errors.Is(
			err, ErrObjectExists,
		) {
			t.Fatal(err)
		}
	}

	if successes != 1 {
		t.Fatalf(
			"expected one successful upload, got %d",
			successes,
		)
	}
}

func TestStoreReopenWithSameKeys(t *testing.T) {
	s, ctx := storeFixture(t)

	original, err := s.Put(
		ctx,
		bytes.NewReader([]byte("persistent")),
		0,
	)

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

	recovered, err := reopened.Stat(ctx)

	if err != nil ||
		recovered.SHA256 != original.SHA256 {
		t.Fatal("stored object not recovered")
	}
}

func TestStoreUnavailableKeys(t *testing.T) {
	s, ctx := storeFixture(t)

	_, err := s.Put(
		ctx,
		bytes.NewReader([]byte("encrypted")),
		0,
	)

	if err != nil {
		t.Fatal(err)
	}

	key, err := GenerateKey()

	if err != nil {
		t.Fatal(err)
	}

	other, err := NewMemoryKeyManager(
		"different-master", key,
	)

	if err != nil {
		t.Fatal(err)
	}

	reopened, err := NewStore(
		filepath.Dir(s.root), other,
	)

	if err != nil {
		t.Fatal(err)
	}

	if _, err := reopened.Stat(ctx); err == nil {
		t.Fatal("object opened without original key")
	}
}
