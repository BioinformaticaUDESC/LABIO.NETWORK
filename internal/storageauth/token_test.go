package storageauth

import (
	"crypto/ed25519"
	"crypto/rand"
	"errors"
	"strings"
	"testing"
	"time"
)

func fixture(t *testing.T) (
	ed25519.PublicKey,
	ed25519.PrivateKey,
	Claims,
	Request,
	time.Time,
) {
	t.Helper()

	public, private, err :=
		ed25519.GenerateKey(rand.Reader)

	if err != nil {
		t.Fatal(err)
	}

	id, err := NewTokenID()

	if err != nil {
		t.Fatal(err)
	}

	now := time.Now().UTC().Truncate(time.Second)

	claims := Claims{
		Version:    TokenVersion,
		Issuer:     Issuer,
		Audience:   "storage-node-001",
		Subject:    "researcher-001",
		OwnerID:    "researcher-001",
		ProjectID:  "project-001",
		ObjectID:   "object-001",
		Permission: Read,
		IssuedAt:   now.Unix(),
		NotBefore:  now.Unix(),
		ExpiresAt:  now.Add(2 * time.Minute).Unix(),
		TokenID:    id,
	}

	request := Request{
		Audience:   claims.Audience,
		OwnerID:    claims.OwnerID,
		ProjectID:  claims.ProjectID,
		ObjectID:   claims.ObjectID,
		Permission: claims.Permission,
	}

	return public, private, claims, request, now
}

func mustSign(
	t *testing.T,
	key ed25519.PrivateKey,
	claims Claims,
) string {
	t.Helper()

	token, err := Sign(key, claims)

	if err != nil {
		t.Fatal(err)
	}

	return token
}

func TestValidAuthorization(t *testing.T) {
	pub, priv, claims, req, now := fixture(t)

	token := mustSign(t, priv, claims)

	verified, err := Verify(pub, token, req, now)

	if err != nil || verified != claims {
		t.Fatal("valid authorization rejected", err)
	}
}

func TestAuthorizationIsolation(t *testing.T) {
	pub, priv, claims, req, now := fixture(t)

	token := mustSign(t, priv, claims)

	cases := map[string]func(*Request){
		"node": func(r *Request) {
			r.Audience = "another-node"
		},
		"owner": func(r *Request) {
			r.OwnerID = "another-owner"
		},
		"project": func(r *Request) {
			r.ProjectID = "another-project"
		},
		"object": func(r *Request) {
			r.ObjectID = "another-object"
		},
		"permission": func(r *Request) {
			r.Permission = Write
		},
	}

	for name, mutate := range cases {
		t.Run(name, func(t *testing.T) {
			other := req
			mutate(&other)

			_, err := Verify(pub, token, other, now)

			if !errors.Is(err, ErrUnauthorized) {
				t.Fatal("scope bypass accepted")
			}
		})
	}
}

func TestExpiredAuthorization(t *testing.T) {
	pub, priv, claims, req, _ := fixture(t)

	token := mustSign(t, priv, claims)

	_, err := Verify(
		pub, token, req,
		time.Unix(claims.ExpiresAt, 0),
	)

	if !errors.Is(err, ErrUnauthorized) {
		t.Fatal("expired token accepted")
	}
}

func TestFutureAuthorization(t *testing.T) {
	pub, priv, claims, req, now := fixture(t)

	claims.NotBefore = now.Add(time.Minute).Unix()

	token := mustSign(t, priv, claims)

	if _, err := Verify(
		pub, token, req, now,
	); err == nil {
		t.Fatal("premature authorization accepted")
	}
}

func TestExcessiveLifetimeRejected(t *testing.T) {
	_, priv, claims, _, now := fixture(t)

	claims.ExpiresAt = now.Add(time.Hour).Unix()

	if _, err := Sign(priv, claims); err == nil {
		t.Fatal("excessive token lifetime accepted")
	}
}

func TestWrongSigningKey(t *testing.T) {
	_, priv, claims, req, now := fixture(t)

	wrong, _, err := ed25519.GenerateKey(rand.Reader)

	if err != nil {
		t.Fatal(err)
	}

	token := mustSign(t, priv, claims)

	if _, err := Verify(
		wrong, token, req, now,
	); err == nil {
		t.Fatal("wrong signing key accepted")
	}
}

func TestTamperedToken(t *testing.T) {
	pub, priv, claims, req, now := fixture(t)

	token := mustSign(t, priv, claims)

	parts := strings.SplitN(token, ".", 2)

	for i := range parts {
		changed := append([]string(nil), parts...)

		replacement := byte('A')

		if changed[i][0] == replacement {
			replacement = 'B'
		}

		changed[i] = string(replacement) +
			changed[i][1:]

		if _, err := Verify(
			pub,
			strings.Join(changed, "."),
			req,
			now,
		); err == nil {
			t.Fatal("tampered token accepted")
		}
	}
}

func TestInvalidIdentifiers(t *testing.T) {
	_, priv, claims, _, _ := fixture(t)

	for _, id := range []string{
		"",
		"../object",
		"..",
		".",
		"a/b",
		"a\\b",
		"a\x00b",
		strings.Repeat("x", 129),
	} {
		invalid := claims
		invalid.ObjectID = id

		if _, err := Sign(
			priv, invalid,
		); err == nil {
			t.Fatal("invalid identifier accepted")
		}
	}
}

func TestUnknownPermission(t *testing.T) {
	_, priv, claims, _, _ := fixture(t)

	claims.Permission = "object:*"

	if _, err := Sign(priv, claims); err == nil {
		t.Fatal("wildcard permission accepted")
	}
}

func TestMalformedTokens(t *testing.T) {
	pub, _, _, req, now := fixture(t)

	for _, token := range []string{
		"",
		".",
		"abc",
		"abc.def.ghi",
		"!!!!.!!!!",
		strings.Repeat("A", MaxTokenBytes+1),
	} {
		if _, err := Verify(
			pub, token, req, now,
		); err == nil {
			t.Fatal("malformed token accepted")
		}
	}
}

func TestMissingKeys(t *testing.T) {
	_, priv, claims, req, now := fixture(t)

	if _, err := Sign(nil, claims); err == nil {
		t.Fatal("missing private key accepted")
	}

	token := mustSign(t, priv, claims)

	if _, err := Verify(
		nil, token, req, now,
	); err == nil {
		t.Fatal("missing public key accepted")
	}
}

func TestDelegatedProjectAccess(t *testing.T) {
	pub, priv, claims, req, now := fixture(t)

	claims.Subject = "authorized-collaborator"

	token := mustSign(t, priv, claims)

	verified, err := Verify(pub, token, req, now)

	if err != nil {
		t.Fatal(err)
	}

	if verified.Subject == verified.OwnerID {
		t.Fatal("collaborator identity not preserved")
	}
}

func TestUniqueTokenIDs(t *testing.T) {
	seen := make(map[string]bool)

	for i := 0; i < 100; i++ {
		id, err := NewTokenID()

		if err != nil {
			t.Fatal(err)
		}

		if !validTokenID(id) || seen[id] {
			t.Fatal("invalid or repeated token ID")
		}

		seen[id] = true
	}
}
