package objectstore

import (
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"strings"
	"sync"
)

const EnvelopeVersion = 1

type KeyContext struct {
	OwnerID   string `json:"owner_id"`
	ProjectID string `json:"project_id"`
	ObjectID  string `json:"object_id"`
}

type KeyEnvelope struct {
	Version    int    `json:"version"`
	Algorithm  string `json:"algorithm"`
	KeyID      string `json:"key_id"`
	Nonce      string `json:"nonce"`
	Ciphertext string `json:"ciphertext"`
}

// KeyManager defines the interface for future
// local, institutional or external KMS providers.
type KeyManager interface {
	Wrap(KeyContext, Key) (KeyEnvelope, error)
	Unwrap(KeyContext, KeyEnvelope) (Key, error)
}

// MemoryKeyManager is an experimental implementation.
// Keys exist only in process memory.
// It must not be used for persistent production data.
type MemoryKeyManager struct {
	mu     sync.RWMutex
	keys   map[string]Key
	active string
}

func validKeyIdentifier(id string) bool {
	if len(id) == 0 || len(id) > 128 {
		return false
	}

	for _, c := range id {
		if !(c >= 'a' && c <= 'z') &&
			!(c >= 'A' && c <= 'Z') &&
			!(c >= '0' && c <= '9') &&
			c != '-' && c != '_' && c != '.' {
			return false
		}
	}

	return true
}

func validateKeyContext(ctx KeyContext) error {
	for _, value := range []string{
		ctx.OwnerID,
		ctx.ProjectID,
		ctx.ObjectID,
	} {
		if strings.TrimSpace(value) == "" ||
			len(value) > 1024 {
			return errors.New("invalid key context")
		}
	}

	return nil
}

func envelopeAAD(
	ctx KeyContext,
	keyID string,
) ([]byte, error) {

	if err := validateKeyContext(ctx); err != nil {
		return nil, err
	}

	if !validKeyIdentifier(keyID) {
		return nil, errors.New("invalid key identifier")
	}

	return json.Marshal(struct {
		Domain    string     `json:"domain"`
		Version   int        `json:"version"`
		Algorithm string     `json:"algorithm"`
		KeyID     string     `json:"key_id"`
		Context   KeyContext `json:"context"`
	}{
		Domain:    "LABIO-OBJECT-KEY",
		Version:   EnvelopeVersion,
		Algorithm: "AES-256-GCM",
		KeyID:     keyID,
		Context:   ctx,
	})
}

func NewMemoryKeyManager(
	keyID string,
	key Key,
) (*MemoryKeyManager, error) {

	if !validKeyIdentifier(keyID) ||
		key == (Key{}) {
		return nil, errors.New("invalid master key")
	}

	return &MemoryKeyManager{
		keys: map[string]Key{
			keyID: key,
		},
		active: keyID,
	}, nil
}

// AddKey adds a new KEK without overwriting
// an existing key identifier.
func (m *MemoryKeyManager) AddKey(
	keyID string,
	key Key,
	activate bool,
) error {

	if !validKeyIdentifier(keyID) ||
		key == (Key{}) {
		return errors.New("invalid master key")
	}

	m.mu.Lock()
	defer m.mu.Unlock()

	if _, exists := m.keys[keyID]; exists {
		return errors.New("key identifier already exists")
	}

	for _, existing := range m.keys {
		if existing == key {
			return errors.New("master key already exists")
		}
	}

	m.keys[keyID] = key

	if activate {
		m.active = keyID
	}

	return nil
}

func (m *MemoryKeyManager) ActiveKeyID() string {
	m.mu.RLock()
	defer m.mu.RUnlock()

	return m.active
}

func (m *MemoryKeyManager) Wrap(
	ctx KeyContext,
	dek Key,
) (KeyEnvelope, error) {

	var result KeyEnvelope

	if dek == (Key{}) {
		return result, errors.New("invalid object key")
	}

	m.mu.RLock()

	keyID := m.active
	kek, exists := m.keys[keyID]

	m.mu.RUnlock()

	if !exists {
		return result, errors.New("active master key unavailable")
	}

	aad, err := envelopeAAD(ctx, keyID)

	if err != nil {
		return result, err
	}

	aead, err := newAEAD(kek)

	if err != nil {
		return result, err
	}

	nonce := make([]byte, aead.NonceSize())

	if _, err := io.ReadFull(
		rand.Reader, nonce,
	); err != nil {
		return result, err
	}

	sealed := aead.Seal(
		nil, nonce, dek[:], aad,
	)

	return KeyEnvelope{
		Version:    EnvelopeVersion,
		Algorithm:  "AES-256-GCM",
		KeyID:      keyID,
		Nonce:      base64.StdEncoding.EncodeToString(nonce),
		Ciphertext: base64.StdEncoding.EncodeToString(sealed),
	}, nil
}

func (m *MemoryKeyManager) Unwrap(
	ctx KeyContext,
	envelope KeyEnvelope,
) (Key, error) {

	var result Key

	if envelope.Version != EnvelopeVersion ||
		envelope.Algorithm != "AES-256-GCM" {
		return result, errors.New("unsupported key envelope")
	}

	aad, err := envelopeAAD(
		ctx, envelope.KeyID,
	)

	if err != nil {
		return result, err
	}

	m.mu.RLock()
	kek, exists := m.keys[envelope.KeyID]
	m.mu.RUnlock()

	if !exists {
		return result, errors.New("master key unavailable")
	}

	aead, err := newAEAD(kek)

	if err != nil {
		return result, err
	}

	expectedNonce := base64.StdEncoding.EncodedLen(
		aead.NonceSize(),
	)

	expectedCiphertext := base64.StdEncoding.EncodedLen(
		KeySize + aead.Overhead(),
	)

	if len(envelope.Nonce) != expectedNonce ||
		len(envelope.Ciphertext) != expectedCiphertext {
		return result, errors.New("invalid envelope length")
	}

	nonce, err := base64.StdEncoding.Strict().
		DecodeString(envelope.Nonce)

	if err != nil ||
		len(nonce) != aead.NonceSize() {
		return result, errors.New("invalid envelope nonce")
	}

	sealed, err := base64.StdEncoding.Strict().
		DecodeString(envelope.Ciphertext)

	if err != nil ||
		len(sealed) != KeySize+aead.Overhead() {
		return result, errors.New("invalid wrapped key")
	}

	plaintext, err := aead.Open(
		nil, nonce, sealed, aad,
	)

	if err != nil {
		return result, errors.New("key authentication failed")
	}

	defer clear(plaintext)

	if len(plaintext) != KeySize {
		return result, errors.New("invalid object key size")
	}

	copy(result[:], plaintext)

	if result == (Key{}) {
		return Key{}, errors.New("invalid object key")
	}

	return result, nil
}

// Rewrap changes the KEK protecting an object key.
// The encrypted scientific object remains unchanged.
func (m *MemoryKeyManager) Rewrap(
	ctx KeyContext,
	envelope KeyEnvelope,
) (KeyEnvelope, error) {

	dek, err := m.Unwrap(ctx, envelope)

	if err != nil {
		return KeyEnvelope{}, err
	}

	defer clear(dek[:])

	return m.Wrap(ctx, dek)
}
