package storageauth

import (
	"bytes"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"strings"
	"time"
)

const (
	Issuer        = "labio-backend"
	TokenVersion  = 1
	MaxTokenBytes = 8192
	MaxLifetime   = 5 * time.Minute
)

type Permission string

const (
	Write     Permission = "object:write"
	Read      Permission = "object:read"
	Stat      Permission = "object:stat"
	Renew     Permission = "object:renew"
	Lifecycle Permission = "object:lifecycle"
	Audit     Permission = "object:audit"
)

var ErrUnauthorized = errors.New(
	"storage authorization denied",
)

type Claims struct {
	Version int    `json:"version"`
	Issuer  string `json:"iss"`

	Audience string `json:"aud"`
	Subject  string `json:"sub"`

	OwnerID   string `json:"owner_id"`
	ProjectID string `json:"project_id"`
	ObjectID  string `json:"object_id"`

	Permission Permission `json:"permission"`

	IssuedAt  int64 `json:"iat"`
	NotBefore int64 `json:"nbf"`
	ExpiresAt int64 `json:"exp"`

	TokenID string `json:"jti"`
}

type Request struct {
	Audience   string
	OwnerID    string
	ProjectID  string
	ObjectID   string
	Permission Permission
}

func validIdentifier(value string) bool {
	if len(value) < 1 || len(value) > 128 {
		return false
	}

	for _, c := range value {
		valid := (c >= 'a' && c <= 'z') ||
			(c >= 'A' && c <= 'Z') ||
			(c >= '0' && c <= '9') ||
			c == '-' ||
			c == '_' ||
			c == '.'

		if !valid {
			return false
		}
	}

	return value != "." && value != ".."
}

func validPermission(p Permission) bool {
	switch p {
	case Write, Read, Stat, Renew, Lifecycle, Audit:
		return true
	default:
		return false
	}
}

func validTokenID(id string) bool {
	if len(id) != 32 {
		return false
	}

	raw, err := hex.DecodeString(id)

	return err == nil &&
		len(raw) == 16 &&
		hex.EncodeToString(raw) == id
}

func validateClaims(c Claims) error {
	if c.Version != TokenVersion ||
		c.Issuer != Issuer ||
		!validPermission(c.Permission) ||
		!validTokenID(c.TokenID) {

		return ErrUnauthorized
	}

	for _, id := range []string{
		c.Audience,
		c.Subject,
		c.OwnerID,
		c.ProjectID,
		c.ObjectID,
	} {
		if !validIdentifier(id) {
			return ErrUnauthorized
		}
	}

	if c.IssuedAt <= 0 ||
		c.NotBefore < c.IssuedAt ||
		c.ExpiresAt <= c.NotBefore ||
		c.ExpiresAt-c.IssuedAt >
			int64(MaxLifetime/time.Second) {

		return ErrUnauthorized
	}

	return nil
}

func signingMessage(payload []byte) []byte {
	domain := []byte("LABIO-STORAGE-AUTH-V1\x00")

	result := make(
		[]byte, 0, len(domain)+len(payload),
	)

	result = append(result, domain...)
	result = append(result, payload...)

	return result
}

func NewTokenID() (string, error) {
	var raw [16]byte

	if _, err := rand.Read(raw[:]); err != nil {
		return "", err
	}

	return hex.EncodeToString(raw[:]), nil
}

// Sign is intended for trusted backend issuers.
// It does not authenticate users or grant permissions.
func Sign(
	privateKey ed25519.PrivateKey,
	claims Claims,
) (string, error) {

	if len(privateKey) != ed25519.PrivateKeySize {
		return "", ErrUnauthorized
	}

	if err := validateClaims(claims); err != nil {
		return "", err
	}

	payload, err := json.Marshal(claims)

	if err != nil {
		return "", err
	}

	signature := ed25519.Sign(
		privateKey,
		signingMessage(payload),
	)

	encoding := base64.RawURLEncoding

	token := encoding.EncodeToString(payload) +
		"." +
		encoding.EncodeToString(signature)

	if len(token) > MaxTokenBytes {
		return "", ErrUnauthorized
	}

	return token, nil
}

func Verify(
	publicKey ed25519.PublicKey,
	token string,
	request Request,
	now time.Time,
) (Claims, error) {

	var empty Claims

	if len(publicKey) != ed25519.PublicKeySize ||
		len(token) == 0 ||
		len(token) > MaxTokenBytes ||
		strings.Count(token, ".") != 1 {

		return empty, ErrUnauthorized
	}

	parts := strings.SplitN(token, ".", 2)

	encoding := base64.RawURLEncoding.Strict()

	payload, err := encoding.DecodeString(parts[0])

	if err != nil {
		return empty, ErrUnauthorized
	}

	signature, err := encoding.DecodeString(parts[1])

	if err != nil ||
		len(signature) != ed25519.SignatureSize {

		return empty, ErrUnauthorized
	}

	if !ed25519.Verify(
		publicKey,
		signingMessage(payload),
		signature,
	) {
		return empty, ErrUnauthorized
	}

	decoder := json.NewDecoder(
		bytes.NewReader(payload),
	)

	decoder.DisallowUnknownFields()

	var claims Claims

	if err := decoder.Decode(&claims); err != nil {
		return empty, ErrUnauthorized
	}

	var extra any

	if err := decoder.Decode(&extra); err != io.EOF {
		return empty, ErrUnauthorized
	}

	if err := validateClaims(claims); err != nil {
		return empty, ErrUnauthorized
	}

	// Reject ambiguous and noncanonical payloads.
	canonical, err := json.Marshal(claims)

	if err != nil || !bytes.Equal(payload, canonical) {
		return empty, ErrUnauthorized
	}

	timestamp := now.Unix()

	if timestamp < claims.IssuedAt ||
		timestamp < claims.NotBefore ||
		timestamp >= claims.ExpiresAt {

		return empty, ErrUnauthorized
	}

	if claims.Audience != request.Audience ||
		claims.OwnerID != request.OwnerID ||
		claims.ProjectID != request.ProjectID ||
		claims.ObjectID != request.ObjectID ||
		claims.Permission != request.Permission {

		return empty, ErrUnauthorized
	}

	return claims, nil
}
