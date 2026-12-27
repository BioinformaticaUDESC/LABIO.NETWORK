package objectstore

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
	"testing"
)

func vaultFixture(t *testing.T) (
	*PersistentKeyManager,
	string,
	Key,
) {
	t.Helper()

	dir := t.TempDir()

	if err := os.Chmod(dir, 0700); err != nil {
		t.Fatal(err)
	}

	root, err := GenerateKey()

	if err != nil {
		t.Fatal(err)
	}

	path := filepath.Join(dir, "vault.json")

	manager, err := CreatePersistentKeyManager(
		path, root, "kek-v1",
	)

	if err != nil {
		t.Fatal(err)
	}

	return manager, path, root
}

func TestVaultReopen(t *testing.T) {
	manager, path, root := vaultFixture(t)

	_, ctx, dek := keyFixture(t)

	envelope, err := manager.Wrap(ctx, dek)

	if err != nil {
		t.Fatal(err)
	}

	reopened, err := OpenPersistentKeyManager(
		path, root,
	)

	if err != nil {
		t.Fatal(err)
	}

	recovered, err := reopened.Unwrap(
		ctx, envelope,
	)

	if err != nil || recovered != dek {
		t.Fatal("persistent key recovery failed", err)
	}
}

func TestVaultWrongRootRejected(t *testing.T) {
	_, path, _ := vaultFixture(t)

	wrong, err := GenerateKey()

	if err != nil {
		t.Fatal(err)
	}

	if _, err := OpenPersistentKeyManager(
		path, wrong,
	); err == nil {
		t.Fatal("incorrect root key accepted")
	}
}

func TestVaultMissingDoesNotInitialize(t *testing.T) {
	_, path, root := vaultFixture(t)

	missing := path + ".missing"

	if _, err := OpenPersistentKeyManager(
		missing, root,
	); err == nil {
		t.Fatal("missing vault accepted")
	}

	if _, err := os.Stat(missing); !os.IsNotExist(err) {
		t.Fatal("missing vault recreated")
	}
}

func TestVaultNoOverwrite(t *testing.T) {
	_, path, root := vaultFixture(t)

	before, err := os.ReadFile(path)

	if err != nil {
		t.Fatal(err)
	}

	if _, err := CreatePersistentKeyManager(
		path, root, "replacement",
	); err == nil {
		t.Fatal("existing vault overwritten")
	}

	after, err := os.ReadFile(path)

	if err != nil ||
		!bytes.Equal(before, after) {
		t.Fatal("existing vault modified")
	}
}

func TestVaultTamperingRejected(t *testing.T) {
	_, path, root := vaultFixture(t)

	encoded, err := os.ReadFile(path)

	if err != nil {
		t.Fatal(err)
	}

	var envelope vaultEnvelope

	if err := json.Unmarshal(
		encoded, &envelope,
	); err != nil {
		t.Fatal(err)
	}

	data := []byte(envelope.Ciphertext)

	if data[0] == 'A' {
		data[0] = 'B'
	} else {
		data[0] = 'A'
	}

	envelope.Ciphertext = string(data)

	modified, err := json.Marshal(envelope)

	if err != nil {
		t.Fatal(err)
	}

	if err := os.WriteFile(
		path, modified, 0600,
	); err != nil {
		t.Fatal(err)
	}

	if _, err := OpenPersistentKeyManager(
		path, root,
	); err == nil {
		t.Fatal("tampered vault accepted")
	}
}

func TestVaultPermissions(t *testing.T) {
	_, path, root := vaultFixture(t)

	if err := os.Chmod(path, 0644); err != nil {
		t.Fatal(err)
	}

	if _, err := OpenPersistentKeyManager(
		path, root,
	); err == nil {
		t.Fatal("unsafe permissions accepted")
	}
}

func TestVaultRotationSurvivesReopen(t *testing.T) {
	manager, path, root := vaultFixture(t)

	_, ctx, dek := keyFixture(t)

	old, err := manager.Wrap(ctx, dek)

	if err != nil {
		t.Fatal(err)
	}

	if err := manager.Rotate(
		"kek-v2",
	); err != nil {
		t.Fatal(err)
	}

	if manager.ActiveKeyID() != "kek-v2" {
		t.Fatal("rotation failed")
	}

	rotated, err := manager.Rewrap(
		ctx, old,
	)

	if err != nil {
		t.Fatal(err)
	}

	reopened, err := OpenPersistentKeyManager(
		path, root,
	)

	if err != nil {
		t.Fatal(err)
	}

	if reopened.ActiveKeyID() != "kek-v2" {
		t.Fatal("rotation was not persisted")
	}

	for _, envelope := range []KeyEnvelope{
		old, rotated,
	} {
		recovered, err := reopened.Unwrap(
			ctx, envelope,
		)

		if err != nil || recovered != dek {
			t.Fatal("key recovery failed", err)
		}
	}
}

func TestVaultDuplicateRotationRejected(t *testing.T) {
	manager, _, _ := vaultFixture(t)

	if err := manager.Rotate(
		"kek-v1",
	); err == nil {
		t.Fatal("duplicate key identifier accepted")
	}

	if manager.ActiveKeyID() != "kek-v1" {
		t.Fatal("active key changed")
	}
}

func TestVaultConcurrentOperations(t *testing.T) {
	manager, path, root := vaultFixture(t)

	_, ctx, dek := keyFixture(t)

	var wg sync.WaitGroup

	for i := 0; i < 16; i++ {
		wg.Add(1)

		go func() {
			defer wg.Done()

			envelope, err := manager.Wrap(
				ctx, dek,
			)

			if err != nil {
				t.Error(err)
				return
			}

			recovered, err := manager.Unwrap(
				ctx, envelope,
			)

			if err != nil || recovered != dek {
				t.Error(
					"concurrent recovery failed",
					err,
				)
			}
		}()
	}

	if err := manager.Rotate(
		"kek-v2",
	); err != nil {
		t.Fatal(err)
	}

	wg.Wait()

	reopened, err := OpenPersistentKeyManager(
		path, root,
	)

	if err != nil {
		t.Fatal(err)
	}

	if reopened.ActiveKeyID() != "kek-v2" {
		t.Fatal("rotation not persisted")
	}
}

func TestVaultObjectRecoveryAfterReopen(t *testing.T) {
	manager, path, root := vaultFixture(t)

	_, ctx, _ := keyFixture(t)

	dir := t.TempDir()

	if err := os.Chmod(dir, 0700); err != nil {
		t.Fatal(err)
	}

	store, err := NewStore(dir, manager)

	if err != nil {
		t.Fatal(err)
	}

	input := bytes.Repeat(
		[]byte("LABIO-SYNTHETIC-ACGT\n"),
		300000,
	)

	original, err := store.Put(
		ctx, bytes.NewReader(input), 0,
	)

	if err != nil {
		t.Fatal(err)
	}

	if err := manager.Rotate(
		"kek-v2",
	); err != nil {
		t.Fatal(err)
	}

	reopened, err := OpenPersistentKeyManager(
		path, root,
	)

	if err != nil {
		t.Fatal(err)
	}

	recoveredStore, err := NewStore(
		dir, reopened,
	)

	if err != nil {
		t.Fatal(err)
	}

	destination := recoveryPath(t)

	metadata, err := recoveredStore.RecoverToFile(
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
		metadata.SHA256 != original.SHA256 {

		t.Fatal(
			"persistent object recovery failed",
		)
	}
}
