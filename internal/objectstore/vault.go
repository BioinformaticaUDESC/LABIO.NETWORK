package objectstore

import (
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sync"

	"github.com/BioinformaticaUDESC/labio-server/internal/state"
)

const (
	VaultVersion  = 1
	MaxVaultBytes = 1024 * 1024
	MaxVaultKeys  = 256
)

type vaultPayload struct {
	Active string         `json:"active"`
	Keys   map[string]Key `json:"keys"`
}

type vaultEnvelope struct {
	Version    int    `json:"version"`
	Algorithm  string `json:"algorithm"`
	Nonce      string `json:"nonce"`
	Ciphertext string `json:"ciphertext"`
}

// PersistentKeyManager stores KEKs in an encrypted
// vault. The root key must be supplied externally.
//
// Experimental single-process implementation.
// Do not use for real production data yet.
type PersistentKeyManager struct {
	mu sync.RWMutex

	path string
	root Key

	manager *MemoryKeyManager
}

func vaultAAD() []byte {
	return []byte(
		"LABIO-KEY-VAULT-V1:AES-256-GCM",
	)
}

func validateVaultPayload(
	payload vaultPayload,
) error {

	if len(payload.Keys) == 0 ||
		len(payload.Keys) > MaxVaultKeys {

		return errors.New(
			"invalid vault key count",
		)
	}

	if _, ok := payload.Keys[payload.Active]; !ok {
		return errors.New(
			"active vault key unavailable",
		)
	}

	seen := make(map[Key]bool)

	for id, key := range payload.Keys {
		if !validKeyIdentifier(id) ||
			key == (Key{}) ||
			seen[key] {

			return errors.New(
				"invalid or duplicate vault key",
			)
		}

		seen[key] = true
	}

	return nil
}

func encodeVault(
	payload vaultPayload,
	root Key,
) ([]byte, error) {

	if root == (Key{}) {
		return nil, errors.New(
			"invalid root key",
		)
	}

	if err := validateVaultPayload(
		payload,
	); err != nil {
		return nil, err
	}

	for _, key := range payload.Keys {
		if key == root {
			return nil, errors.New(
				"root key cannot be used as KEK",
			)
		}
	}

	plaintext, err := json.Marshal(payload)

	if err != nil {
		return nil, err
	}

	defer clear(plaintext)

	aead, err := newAEAD(root)

	if err != nil {
		return nil, err
	}

	nonce := make([]byte, aead.NonceSize())

	if _, err := io.ReadFull(
		rand.Reader, nonce,
	); err != nil {
		return nil, err
	}

	ciphertext := aead.Seal(
		nil,
		nonce,
		plaintext,
		vaultAAD(),
	)

	envelope := vaultEnvelope{
		Version:   VaultVersion,
		Algorithm: "AES-256-GCM",
		Nonce: base64.StdEncoding.EncodeToString(
			nonce,
		),
		Ciphertext: base64.StdEncoding.EncodeToString(
			ciphertext,
		),
	}

	encoded, err := json.MarshalIndent(
		envelope, "", "  ",
	)

	if err != nil {
		return nil, err
	}

	if len(encoded) > MaxVaultBytes {
		return nil, errors.New(
			"vault exceeds size limit",
		)
	}

	return append(encoded, '\n'), nil
}

func decodeVault(
	encoded []byte,
	root Key,
) (vaultPayload, error) {

	var payload vaultPayload

	if root == (Key{}) ||
		len(encoded) > MaxVaultBytes {

		return payload, errors.New(
			"invalid vault input",
		)
	}

	var envelope vaultEnvelope

	if err := json.Unmarshal(
		encoded, &envelope,
	); err != nil {
		return payload, err
	}

	if envelope.Version != VaultVersion ||
		envelope.Algorithm != "AES-256-GCM" {

		return payload, errors.New(
			"unsupported vault format",
		)
	}

	aead, err := newAEAD(root)

	if err != nil {
		return payload, err
	}

	nonce, err := base64.StdEncoding.Strict().
		DecodeString(envelope.Nonce)

	if err != nil ||
		len(nonce) != aead.NonceSize() {

		return payload, errors.New(
			"invalid vault nonce",
		)
	}

	ciphertext, err := base64.StdEncoding.Strict().
		DecodeString(envelope.Ciphertext)

	if err != nil ||
		len(ciphertext) < aead.Overhead() {

		return payload, errors.New(
			"invalid vault ciphertext",
		)
	}

	plaintext, err := aead.Open(
		nil,
		nonce,
		ciphertext,
		vaultAAD(),
	)

	if err != nil {
		return payload, errors.New(
			"vault authentication failed",
		)
	}

	defer clear(plaintext)

	if err := json.Unmarshal(
		plaintext, &payload,
	); err != nil {
		return vaultPayload{}, err
	}

	if err := validateVaultPayload(
		payload,
	); err != nil {
		return vaultPayload{}, err
	}

	for _, key := range payload.Keys {
		if key == root {
			return vaultPayload{}, errors.New(
				"root key reused as KEK",
			)
		}
	}

	return payload, nil
}

func privateVaultPath(
	path string,
) (string, error) {

	if path == "" {
		return "", errors.New(
			"missing vault path",
		)
	}

	path, err := filepath.Abs(path)

	if err != nil {
		return "", err
	}

	info, err := os.Lstat(
		filepath.Dir(path),
	)

	if err != nil {
		return "", err
	}

	if !info.IsDir() ||
		info.Mode().Perm() != 0700 {

		return "", errors.New(
			"vault parent must be private",
		)
	}

	return path, nil
}

func managerFromPayload(
	payload vaultPayload,
) (*MemoryKeyManager, error) {

	if err := validateVaultPayload(
		payload,
	); err != nil {
		return nil, err
	}

	manager, err := NewMemoryKeyManager(
		payload.Active,
		payload.Keys[payload.Active],
	)

	if err != nil {
		return nil, err
	}

	for id, key := range payload.Keys {
		if id == payload.Active {
			continue
		}

		if err := manager.AddKey(
			id, key, false,
		); err != nil {
			return nil, err
		}
	}

	return manager, nil
}

// CreatePersistentKeyManager explicitly creates
// a new vault. It never overwrites an existing vault.
func CreatePersistentKeyManager(
	path string,
	root Key,
	keyID string,
) (*PersistentKeyManager, error) {

	path, err := privateVaultPath(path)

	if err != nil {
		return nil, err
	}

	if root == (Key{}) ||
		!validKeyIdentifier(keyID) {

		return nil, errors.New(
			"invalid vault initialization",
		)
	}

	kek, err := GenerateKey()

	if err != nil {
		return nil, err
	}

	defer clear(kek[:])

	payload := vaultPayload{
		Active: keyID,
		Keys: map[string]Key{
			keyID: kek,
		},
	}

	encoded, err := encodeVault(
		payload, root,
	)

	if err != nil {
		return nil, err
	}

	manager, err := managerFromPayload(
		payload,
	)

	if err != nil {
		return nil, err
	}

	parent := filepath.Dir(path)

	temp, err := os.CreateTemp(
		parent, ".vault-",
	)

	if err != nil {
		return nil, err
	}

	defer os.Remove(temp.Name())
	defer temp.Close()

	if err := writeAll(
		temp, encoded,
	); err != nil {
		return nil, err
	}

	if err := temp.Sync(); err != nil {
		return nil, err
	}

	if err := temp.Close(); err != nil {
		return nil, err
	}

	// Exclusive publication without overwrite.
	if err := os.Link(
		temp.Name(), path,
	); err != nil {
		return nil, err
	}

	if err := syncDirectory(parent); err != nil {
		return nil, fmt.Errorf(
			"vault published but durability uncertain: %w",
			err,
		)
	}

	return &PersistentKeyManager{
		path:    path,
		root:    root,
		manager: manager,
	}, nil
}

// OpenPersistentKeyManager never creates a new
// vault if the expected vault is missing.
func OpenPersistentKeyManager(
	path string,
	root Key,
) (*PersistentKeyManager, error) {

	path, err := privateVaultPath(path)

	if err != nil {
		return nil, err
	}

	info, err := os.Lstat(path)

	if err != nil {
		return nil, err
	}

	if !info.Mode().IsRegular() ||
		info.Mode().Perm() != 0600 ||
		info.Size() > MaxVaultBytes {

		return nil, errors.New(
			"invalid vault file or permissions",
		)
	}

	file, err := os.Open(path)

	if err != nil {
		return nil, err
	}

	defer file.Close()

	encoded, err := io.ReadAll(
		io.LimitReader(
			file, MaxVaultBytes+1,
		),
	)

	if err != nil {
		return nil, err
	}

	payload, err := decodeVault(
		encoded, root,
	)

	if err != nil {
		return nil, err
	}

	manager, err := managerFromPayload(
		payload,
	)

	if err != nil {
		return nil, err
	}

	return &PersistentKeyManager{
		path:    path,
		root:    root,
		manager: manager,
	}, nil
}

func (p *PersistentKeyManager) Wrap(
	ctx KeyContext,
	dek Key,
) (KeyEnvelope, error) {

	p.mu.RLock()
	defer p.mu.RUnlock()

	if p.manager == nil {
		return KeyEnvelope{}, errors.New(
			"vault unavailable",
		)
	}

	return p.manager.Wrap(ctx, dek)
}

func (p *PersistentKeyManager) Unwrap(
	ctx KeyContext,
	envelope KeyEnvelope,
) (Key, error) {

	p.mu.RLock()
	defer p.mu.RUnlock()

	if p.manager == nil {
		return Key{}, errors.New(
			"vault unavailable",
		)
	}

	return p.manager.Unwrap(
		ctx, envelope,
	)
}

func (p *PersistentKeyManager) ActiveKeyID() string {
	p.mu.RLock()
	defer p.mu.RUnlock()

	if p.manager == nil {
		return ""
	}

	return p.manager.ActiveKeyID()
}

func (p *PersistentKeyManager) Rewrap(
	ctx KeyContext,
	envelope KeyEnvelope,
) (KeyEnvelope, error) {

	p.mu.RLock()
	defer p.mu.RUnlock()

	if p.manager == nil {
		return KeyEnvelope{}, errors.New(
			"vault unavailable",
		)
	}

	return p.manager.Rewrap(
		ctx, envelope,
	)
}

// Rotate creates and persists a new KEK.
// Existing KEKs remain available for older objects.
func (p *PersistentKeyManager) Rotate(
	keyID string,
) error {

	p.mu.Lock()
	defer p.mu.Unlock()

	if p.manager == nil {
		return errors.New(
			"vault unavailable",
		)
	}

	if !validKeyIdentifier(keyID) {
		return errors.New(
			"invalid key identifier",
		)
	}

	payload := vaultPayload{
		Active: keyID,
		Keys:   make(map[string]Key),
	}

	p.manager.mu.RLock()

	for id, key := range p.manager.keys {
		payload.Keys[id] = key
	}

	p.manager.mu.RUnlock()

	if _, exists := payload.Keys[keyID]; exists {
		return errors.New(
			"key identifier already exists",
		)
	}

	if len(payload.Keys) >= MaxVaultKeys {
		return errors.New(
			"vault key limit reached",
		)
	}

	key, err := GenerateKey()

	if err != nil {
		return err
	}

	defer clear(key[:])

	payload.Keys[keyID] = key

	encoded, err := encodeVault(
		payload, p.root,
	)

	if err != nil {
		return err
	}

	next, err := managerFromPayload(
		payload,
	)

	if err != nil {
		return err
	}

	if err := state.AtomicWrite(
		p.path, encoded, 0600,
	); err != nil {

		// Persistence may be uncertain after rename.
		// Fail closed until the vault is reopened.
		p.manager = nil

		return fmt.Errorf(
			"vault rotation persistence failed: %w",
			err,
		)
	}

	p.manager = next

	return nil
}

var _ KeyManager = (*PersistentKeyManager)(nil)
