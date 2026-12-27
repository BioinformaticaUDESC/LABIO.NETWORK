// Package storagepilot wires the experimental single-process storage stack.
package storagepilot

import (
	"context"
	"crypto/ed25519"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"syscall"
	"time"

	"github.com/BioinformaticaUDESC/labio-server/internal/capacity"
	"github.com/BioinformaticaUDESC/labio-server/internal/globalledger"
	"github.com/BioinformaticaUDESC/labio-server/internal/objectstore"
	"github.com/BioinformaticaUDESC/labio-server/internal/storagehttp"
)

type Config struct {
	Root            string `json:"root"`
	RootKeyFile     string `json:"root_key_file"`
	AccessPublicKey string `json:"access_public_key_hex"`
	IntentPublicKey string `json:"intent_public_key_hex"`
	Audience        string `json:"audience"`
	SharedMiB       uint64 `json:"shared_mib"`
	OwnerMiB        uint64 `json:"owner_mib"`
	ProjectMiB      uint64 `json:"project_mib"`
}
type Pilot struct {
	Handler http.Handler
	store   *objectstore.Store
	ledger  *capacity.Ledger
	lock    *os.File
}

func privateDir(p string) error {
	if !filepath.IsAbs(p) || filepath.Clean(p) != p {
		return errors.New("absolute clean storage path required")
	}
	if err := os.MkdirAll(p, 0700); err != nil {
		return err
	}
	i, err := os.Lstat(p)
	if err != nil {
		return err
	}
	real, err := filepath.EvalSymlinks(p)
	if err != nil {
		return err
	}
	if !i.IsDir() || i.Mode().Perm() != 0700 || real != p {
		return errors.New("private non-symlink directory required")
	}
	return nil
}
func Open(c Config) (*Pilot, error) {
	if c.SharedMiB == 0 && c.OwnerMiB == 0 && c.ProjectMiB == 0 {
		c.SharedMiB, c.OwnerMiB, c.ProjectMiB = 512, 256, 128
	}
	if c.ProjectMiB == 0 || c.ProjectMiB > c.OwnerMiB || c.OwnerMiB > c.SharedMiB || c.SharedMiB > 1048576 {
		return nil, errors.New("invalid storage quota hierarchy")
	}

	if c.Audience == "" {
		return nil, errors.New("storage audience required")
	}
	a, e := hex.DecodeString(c.AccessPublicKey)
	if e != nil || len(a) != 32 {
		return nil, errors.New("invalid access public key")
	}
	b, e := hex.DecodeString(c.IntentPublicKey)
	if e != nil || len(b) != 32 || hmac.Equal(a, b) {
		return nil, errors.New("distinct intent public key required")
	}
	if !filepath.IsAbs(c.RootKeyFile) {
		return nil, errors.New("absolute key path required")
	}
	i, e := os.Lstat(c.RootKeyFile)
	if e != nil {
		return nil, e
	}
	if !i.Mode().IsRegular() || i.Mode().Perm() != 0600 || i.Size() != 32 {
		return nil, errors.New("root key must be private 32-byte file")
	}
	raw, e := os.ReadFile(c.RootKeyFile)
	if e != nil {
		return nil, e
	}
	if len(raw) != 32 {
		return nil, errors.New("invalid root key length")
	}
	var root objectstore.Key
	copy(root[:], raw)
	if root == (objectstore.Key{}) {
		return nil, errors.New("zero root key")
	}
	if e = privateDir(c.Root); e != nil {
		return nil, e
	}
	lock, e := os.OpenFile(filepath.Join(c.Root, "pilot.lock"), os.O_CREATE|os.O_RDWR|syscall.O_NOFOLLOW, 0600)
	if e != nil {
		return nil, e
	}
	ok := false
	defer func() {
		if !ok {
			lock.Close()
		}
	}()
	if e = syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); e != nil {
		return nil, e
	}
	for _, d := range []string{"objects", "temporary", "vault", "ledger"} {
		if e = privateDir(filepath.Join(c.Root, d)); e != nil {
			return nil, e
		}
	}
	derive := func(label string) (k [32]byte) {
		h := hmac.New(sha256.New, root[:])
		h.Write([]byte("LABIO-STORAGE-PILOT-V1:" + label))
		copy(k[:], h.Sum(nil))
		return
	}
	path := filepath.Join(c.Root, "vault", "keys.json")
	var keys *objectstore.PersistentKeyManager
	if _, e = os.Lstat(path); os.IsNotExist(e) {
		keys, e = objectstore.CreatePersistentKeyManager(path, root, "pilot-v1")
	} else if e == nil {
		keys, e = objectstore.OpenPersistentKeyManager(path, root)
	}
	if e != nil {
		return nil, e
	}
	store, e := objectstore.NewStore(filepath.Join(c.Root, "objects"), keys)
	if e != nil {
		return nil, e
	}
	if e = store.ConfigureAuditKey(derive("audit")); e != nil {
		return nil, e
	}
	operations, e := globalledger.Open(filepath.Join(c.Root, "ledger"), derive("operations"), ed25519.PublicKey(b))
	if e != nil {
		return nil, e
	}
	ledger, e := capacity.OpenLedger(filepath.Join(c.Root, "ledger", "capacity.json"))
	if e != nil {
		return nil, e
	}
	h, e := storagehttp.New(store, ed25519.PublicKey(a), c.Audience, filepath.Join(c.Root, "temporary"))
	if e != nil {
		return nil, e
	}
	handler, e := storagehttp.WithCapacityOperations(h, operations, storagehttp.CapacityConfig{Ledger: ledger, Policy: capacity.Policy{Enabled: true, SharedBytes: c.SharedMiB * capacity.MiB, MinimumPhysicalFreeBytes: capacity.GiB}, Quotas: func(string, string) (capacity.Quotas, error) {
		return capacity.Quotas{OwnerBytes: c.OwnerMiB * capacity.MiB, ProjectBytes: c.ProjectMiB * capacity.MiB}, nil
	}})
	if e != nil {
		return nil, e
	}
	ok = true
	return &Pilot{Handler: handler, store: store, ledger: ledger, lock: lock}, nil
}
func (p *Pilot) Close() error { return p.lock.Close() }
func (p *Pilot) Run(ctx context.Context) {
	_ = p.store.RunLifecycle(ctx, time.Minute, false, func(report objectstore.SweepReport, e error) {
		if e != nil {
			log.Printf("storage lifecycle error: %v", e)
		}
		n, err := p.ledger.ReconcileDeleted(p.store)
		if err != nil {
			log.Printf("storage quota reconciliation error: %v", err)
		}
		if n > 0 || report.Deleted > 0 || report.Resumed > 0 {
			log.Printf("storage lifecycle deleted=%d resumed=%d quota_released=%d", report.Deleted, report.Resumed, n)
		}
	})
}
