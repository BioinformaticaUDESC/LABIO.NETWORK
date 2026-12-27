package operationintent

import (
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"strings"
	"testing"
	"time"
)

func fixture(t *testing.T) (
	Intent,
	ed25519.PublicKey,
	ed25519.PrivateKey,
	time.Time,
) {
	t.Helper()

	public, private, err := ed25519.GenerateKey(rand.Reader)

	if err != nil {
		t.Fatal(err)
	}

	operation, err := NewOperationID()

	if err != nil {
		t.Fatal(err)
	}

	reservation, err := NewOperationID()

	if err != nil {
		t.Fatal(err)
	}

	now := time.Now().UTC().Truncate(time.Second)

	data := []byte("synthetic-object")
	digest := sha256.Sum256(data)

	intent := Intent{
		Version:          Version,
		Issuer:           Issuer,
		OperationID:      operation,
		ReservationID:    reservation,
		Subject:          "researcher-1",
		OwnerID:          "owner-1",
		ProjectID:        "project-1",
		ObjectID:         "object-1",
		NodeID:           "node-1",
		Action:           Upload,
		ExpectedSHA256:   hex.EncodeToString(digest[:]),
		ExpectedBytes:    uint64(len(data)),
		MaxBytes:         1024,
		RetentionSeconds: 30 * 86400,
		PricingVersion:   "experimental-v1",
		IssuedAt:         now.Unix(),
		ExpiresAt:        now.Add(time.Hour).Unix(),
	}

	return intent, public, private, now
}

func TestSignedIntent(t *testing.T) {
	intent, public, private, now := fixture(t)

	signed, err := Sign(private, intent)

	if err != nil {
		t.Fatal(err)
	}

	verified, err := Verify(public, signed, now)

	if err != nil || verified != intent {
		t.Fatal("verification failed", err)
	}
}

func TestExpiredIntent(t *testing.T) {
	intent, public, private, now := fixture(t)

	signed, err := Sign(private, intent)

	if err != nil {
		t.Fatal(err)
	}

	_, err = Verify(public, signed, now.Add(2*time.Hour))

	if !errors.Is(err, ErrExpired) {
		t.Fatal("expired intent accepted", err)
	}
}

func TestWrongSigningKey(t *testing.T) {
	intent, _, private, now := fixture(t)

	wrong, _, err := ed25519.GenerateKey(rand.Reader)

	if err != nil {
		t.Fatal(err)
	}

	signed, err := Sign(private, intent)

	if err != nil {
		t.Fatal(err)
	}

	if _, err := Verify(wrong, signed, now); err == nil {
		t.Fatal("wrong signing key accepted")
	}
}

func TestTamperedIntent(t *testing.T) {
	intent, public, private, now := fixture(t)

	signed, err := Sign(private, intent)

	if err != nil {
		t.Fatal(err)
	}

	parts := strings.Split(signed, ".")

	first := byte('A')

	if parts[0][0] == first {
		first = 'B'
	}

	changed := string(first) + parts[0][1:] + "." + parts[1]

	if _, err := Verify(public, changed, now); err == nil {
		t.Fatal("tampered intent accepted")
	}
}

func TestUploadBinding(t *testing.T) {
	intent, _, _, _ := fixture(t)

	if err := intent.CheckUpload(
		intent.ExpectedBytes,
		intent.ExpectedSHA256,
		intent.RetentionSeconds,
	); err != nil {
		t.Fatal(err)
	}
}

func TestChangedSizeRejected(t *testing.T) {
	intent, _, _, _ := fixture(t)

	if err := intent.CheckUpload(
		intent.ExpectedBytes+1,
		intent.ExpectedSHA256,
		intent.RetentionSeconds,
	); !errors.Is(err, ErrPayload) {
		t.Fatal("changed size accepted")
	}
}

func TestChangedDigestRejected(t *testing.T) {
	intent, _, _, _ := fixture(t)

	if err := intent.CheckUpload(
		intent.ExpectedBytes,
		strings.Repeat("a", 64),
		intent.RetentionSeconds,
	); !errors.Is(err, ErrPayload) {
		t.Fatal("changed digest accepted")
	}
}

func TestChangedRetentionRejected(t *testing.T) {
	intent, _, _, _ := fixture(t)

	if err := intent.CheckUpload(
		intent.ExpectedBytes,
		intent.ExpectedSHA256,
		intent.RetentionSeconds+86400,
	); !errors.Is(err, ErrPayload) {
		t.Fatal("changed retention accepted")
	}
}

func TestScopeIsolation(t *testing.T) {
	intent, _, _, _ := fixture(t)

	scope := Scope{
		Subject:   intent.Subject,
		OwnerID:   intent.OwnerID,
		ProjectID: intent.ProjectID,
		ObjectID:  intent.ObjectID,
		NodeID:    intent.NodeID,
		Action:    intent.Action,
	}

	if err := intent.CheckScope(scope); err != nil {
		t.Fatal(err)
	}

	mutations := []func(*Scope){
		func(s *Scope) { s.Subject = "other" },
		func(s *Scope) { s.OwnerID = "other" },
		func(s *Scope) { s.ProjectID = "other" },
		func(s *Scope) { s.ObjectID = "other" },
		func(s *Scope) { s.NodeID = "other" },
		func(s *Scope) { s.Action = Renew },
	}

	for _, mutate := range mutations {
		changed := scope
		mutate(&changed)

		if err := intent.CheckScope(changed); err == nil {
			t.Fatal("scope bypass")
		}
	}
}

func TestStableOperationFingerprint(t *testing.T) {
	intent, _, _, _ := fixture(t)

	before, err := intent.Fingerprint()

	if err != nil {
		t.Fatal(err)
	}

	renewed := intent
	renewed.IssuedAt += 3600
	renewed.ExpiresAt += 3600

	after, err := renewed.Fingerprint()

	if err != nil || before != after {
		t.Fatal("operation identity changed", err)
	}
}

func TestEconomicFieldsBound(t *testing.T) {
	intent, _, _, _ := fixture(t)

	before, err := intent.Fingerprint()

	if err != nil {
		t.Fatal(err)
	}

	mutations := []func(*Intent){
		func(i *Intent) {
			i.ReservationID = strings.Repeat("ab", 16)
		},
		func(i *Intent) {
			i.PricingVersion = "experimental-v2"
		},
		func(i *Intent) {
			i.RetentionSeconds += 86400
		},
		func(i *Intent) {
			i.MaxBytes += 1024
		},
	}

	for _, mutate := range mutations {
		changed := intent
		mutate(&changed)

		after, err := changed.Fingerprint()

		if err != nil || before == after {
			t.Fatal("economic field not bound", err)
		}
	}
}

func TestRenewalBinding(t *testing.T) {
	intent, _, _, now := fixture(t)

	intent.Action = Renew
	intent.RetentionSeconds = 0
	intent.RenewalExpiresAt = now.Add(90 * 24 * time.Hour).Unix()

	if err := intent.Validate(); err != nil {
		t.Fatal(err)
	}

	expiration := time.Unix(intent.RenewalExpiresAt, 0)

	if err := intent.CheckRenewal(
		intent.ExpectedBytes,
		intent.ExpectedSHA256,
		expiration,
	); err != nil {
		t.Fatal(err)
	}

	if err := intent.CheckRenewal(
		intent.ExpectedBytes,
		intent.ExpectedSHA256,
		expiration.Add(time.Second),
	); !errors.Is(err, ErrPayload) {
		t.Fatal("unauthorized renewal accepted")
	}
}

func TestInvalidContract(t *testing.T) {
	intent, _, _, _ := fixture(t)

	mutations := []func(*Intent){
		func(i *Intent) { i.MaxBytes = 0 },
		func(i *Intent) { i.MaxBytes = MaxObjectBytes + 1 },
		func(i *Intent) { i.ExpectedBytes = i.MaxBytes + 1 },
		func(i *Intent) { i.RetentionSeconds = 1 },
		func(i *Intent) { i.ReservationID = "" },
		func(i *Intent) { i.ObjectID = "../outside" },
		func(i *Intent) { i.Action = "DELETE" },
		func(i *Intent) { i.ExpiresAt = i.IssuedAt },
		func(i *Intent) {
			i.ExpiresAt = i.IssuedAt + 86401
		},
	}

	for _, mutate := range mutations {
		changed := intent
		mutate(&changed)

		if err := changed.Validate(); err == nil {
			t.Fatal("invalid contract accepted", changed)
		}
	}
}

func TestUniqueOperationIDs(t *testing.T) {
	seen := make(map[string]bool)

	for n := 0; n < 100; n++ {
		id, err := NewOperationID()

		if err != nil || !validHex(id, 16) || seen[id] {
			t.Fatal("invalid operation identity", err)
		}

		seen[id] = true
	}
}

func TestFutureIntentRejected(t *testing.T) {
	intent, public, private, now := fixture(t)

	intent.IssuedAt += 60
	intent.ExpiresAt += 60

	signed, err := Sign(private, intent)

	if err != nil {
		t.Fatal(err)
	}

	if _, err := Verify(public, signed, now); err == nil {
		t.Fatal("future authorization accepted")
	}
}
