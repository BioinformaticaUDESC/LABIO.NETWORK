package objectstore

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"sync"
	"testing"
)

func keyFixture(t *testing.T) (
	*MemoryKeyManager,
	KeyContext,
	Key,
) {
	t.Helper()

	kek, err := GenerateKey()
	if err != nil {
		t.Fatal(err)
	}

	manager, err := NewMemoryKeyManager(
		"master-v1", kek,
	)
	if err != nil {
		t.Fatal(err)
	}

	dek, err := GenerateKey()
	if err != nil {
		t.Fatal(err)
	}

	return manager, KeyContext{
		OwnerID:   "researcher-a",
		ProjectID: "project-a",
		ObjectID:  "object-a",
	}, dek
}

func TestKeyEnvelopeRoundTrip(t *testing.T) {
	m, ctx, dek := keyFixture(t)

	envelope, err := m.Wrap(ctx, dek)
	if err != nil {
		t.Fatal(err)
	}

	encoded, err := json.Marshal(envelope)
	if err != nil {
		t.Fatal(err)
	}

	if bytes.Contains(
		encoded,
		[]byte(base64.StdEncoding.EncodeToString(dek[:])),
	) {
		t.Fatal("plaintext key leaked")
	}

	var restored KeyEnvelope

	if err := json.Unmarshal(
		encoded, &restored,
	); err != nil {
		t.Fatal(err)
	}

	recovered, err := m.Unwrap(ctx, restored)

	if err != nil || recovered != dek {
		t.Fatal("key recovery failed", err)
	}
}

func TestEnvelopeOwnerIsolation(t *testing.T) {
	m, ctx, dek := keyFixture(t)

	envelope, err := m.Wrap(ctx, dek)
	if err != nil {
		t.Fatal(err)
	}

	ctx.OwnerID = "researcher-b"

	if _, err := m.Unwrap(
		ctx, envelope,
	); err == nil {
		t.Fatal("cross-owner key access accepted")
	}
}

func TestEnvelopeProjectIsolation(t *testing.T) {
	m, ctx, dek := keyFixture(t)

	envelope, err := m.Wrap(ctx, dek)
	if err != nil {
		t.Fatal(err)
	}

	ctx.ProjectID = "project-b"

	if _, err := m.Unwrap(
		ctx, envelope,
	); err == nil {
		t.Fatal("cross-project key access accepted")
	}
}

func TestEnvelopeObjectIsolation(t *testing.T) {
	m, ctx, dek := keyFixture(t)

	envelope, err := m.Wrap(ctx, dek)
	if err != nil {
		t.Fatal(err)
	}

	ctx.ObjectID = "object-b"

	if _, err := m.Unwrap(
		ctx, envelope,
	); err == nil {
		t.Fatal("cross-object key access accepted")
	}
}

func TestEnvelopeTamperingRejected(t *testing.T) {
	m, ctx, dek := keyFixture(t)

	envelope, err := m.Wrap(ctx, dek)
	if err != nil {
		t.Fatal(err)
	}

	raw, err := base64.StdEncoding.DecodeString(
		envelope.Ciphertext,
	)
	if err != nil {
		t.Fatal(err)
	}

	raw[0] ^= 1

	envelope.Ciphertext =
		base64.StdEncoding.EncodeToString(raw)

	if _, err := m.Unwrap(
		ctx, envelope,
	); err == nil {
		t.Fatal("modified envelope accepted")
	}
}

func TestEnvelopeUnknownKeyRejected(t *testing.T) {
	m, ctx, dek := keyFixture(t)

	envelope, err := m.Wrap(ctx, dek)
	if err != nil {
		t.Fatal(err)
	}

	envelope.KeyID = "unknown-key"

	if _, err := m.Unwrap(
		ctx, envelope,
	); err == nil {
		t.Fatal("unknown key accepted")
	}
}

func TestEnvelopeWrongMasterKey(t *testing.T) {
	m, ctx, dek := keyFixture(t)

	envelope, err := m.Wrap(ctx, dek)
	if err != nil {
		t.Fatal(err)
	}

	wrong, err := GenerateKey()
	if err != nil {
		t.Fatal(err)
	}

	other, err := NewMemoryKeyManager(
		envelope.KeyID, wrong,
	)
	if err != nil {
		t.Fatal(err)
	}

	if _, err := other.Unwrap(
		ctx, envelope,
	); err == nil {
		t.Fatal("incorrect master key accepted")
	}
}

func TestEnvelopeRotation(t *testing.T) {
	m, ctx, dek := keyFixture(t)

	old, err := m.Wrap(ctx, dek)
	if err != nil {
		t.Fatal(err)
	}

	next, err := GenerateKey()
	if err != nil {
		t.Fatal(err)
	}

	if err := m.AddKey(
		"master-v2", next, true,
	); err != nil {
		t.Fatal(err)
	}

	rotated, err := m.Rewrap(ctx, old)
	if err != nil {
		t.Fatal(err)
	}

	if rotated.KeyID != "master-v2" {
		t.Fatal("rotation failed")
	}

	for _, envelope := range []KeyEnvelope{
		old, rotated,
	} {
		recovered, err := m.Unwrap(ctx, envelope)

		if err != nil || recovered != dek {
			t.Fatal("rotation corrupted object key", err)
		}
	}
}

func TestDuplicateMasterKeyRejected(t *testing.T) {
	m, _, _ := keyFixture(t)

	key, err := GenerateKey()
	if err != nil {
		t.Fatal(err)
	}

	if err := m.AddKey(
		"master-v1", key, true,
	); err == nil {
		t.Fatal("master key overwritten")
	}

	if err := m.AddKey(
		"master-v2", key, true,
	); err != nil {
		t.Fatal(err)
	}

	if err := m.AddKey(
		"master-v3", key, true,
	); err == nil {
		t.Fatal("duplicate master key accepted")
	}
}

func TestEnvelopeConcurrentAccess(t *testing.T) {
	m, ctx, dek := keyFixture(t)

	var wg sync.WaitGroup

	for i := 0; i < 32; i++ {
		wg.Add(1)

		go func() {
			defer wg.Done()

			envelope, err := m.Wrap(ctx, dek)

			if err != nil {
				t.Error(err)
				return
			}

			recovered, err := m.Unwrap(
				ctx, envelope,
			)

			if err != nil || recovered != dek {
				t.Error("concurrent recovery failed", err)
			}
		}()
	}

	wg.Wait()
}

func TestEncryptedObjectWithEnvelope(t *testing.T) {
	m, ctx, _ := keyFixture(t)

	input := bytes.Repeat(
		[]byte("ACGT"), ChunkSize/2,
	)

	var encrypted bytes.Buffer

	dek, original, err := Encrypt(
		&encrypted,
		bytes.NewReader(input),
		ctx.ObjectID,
	)
	if err != nil {
		t.Fatal(err)
	}

	envelope, err := m.Wrap(ctx, dek)
	if err != nil {
		t.Fatal(err)
	}

	clear(dek[:])

	recoveredKey, err := m.Unwrap(ctx, envelope)
	if err != nil {
		t.Fatal(err)
	}

	var recovered bytes.Buffer

	result, err := Decrypt(
		&recovered,
		bytes.NewReader(encrypted.Bytes()),
		ctx.ObjectID,
		recoveredKey,
	)
	if err != nil {
		t.Fatal(err)
	}

	if result != original ||
		!bytes.Equal(input, recovered.Bytes()) {
		t.Fatal("encrypted object recovery failed")
	}
}
