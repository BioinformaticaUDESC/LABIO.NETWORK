package operationintent

import (
	"bytes"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"strings"
	"time"
)

const (
	Version = 1
	Issuer  = "labio-central"
	Domain  = "LABIO-STORAGE-INTENT-V1\x00"

	Upload = "UPLOAD"
	Renew  = "RENEW"

	MaxLifetime                = 24 * time.Hour
	MaxObjectBytes      uint64 = 64 * 1024 * 1024 * 1024
	MinRetentionSeconds int64  = 3600
	MaxRetentionSeconds int64  = 3650 * 86400

	MaxSignedBytes = 16384
)

var (
	ErrInvalid   = errors.New("invalid operation intent")
	ErrSignature = errors.New("invalid intent signature")
	ErrExpired   = errors.New("operation intent expired")
	ErrScope     = errors.New("operation scope mismatch")
	ErrPayload   = errors.New("operation payload mismatch")
)

type Intent struct {
	Version int    `json:"version"`
	Issuer  string `json:"issuer"`

	OperationID   string `json:"operation_id"`
	ReservationID string `json:"reservation_id"`

	Subject   string `json:"subject"`
	OwnerID   string `json:"owner_id"`
	ProjectID string `json:"project_id"`
	ObjectID  string `json:"object_id"`
	NodeID    string `json:"node_id"`

	Action string `json:"action"`

	ExpectedSHA256 string `json:"expected_sha256"`
	ExpectedBytes  uint64 `json:"expected_bytes"`
	MaxBytes       uint64 `json:"max_bytes"`

	RetentionSeconds int64 `json:"retention_seconds"`
	RenewalExpiresAt int64 `json:"renewal_expires_at,omitempty"`

	PricingVersion string `json:"pricing_version"`

	IssuedAt  int64 `json:"issued_at"`
	ExpiresAt int64 `json:"expires_at"`
}

type Scope struct {
	Subject   string
	OwnerID   string
	ProjectID string
	ObjectID  string
	NodeID    string
	Action    string
}

func NewOperationID() (string, error) {
	var data [16]byte

	if _, err := rand.Read(data[:]); err != nil {
		return "", err
	}

	return hex.EncodeToString(data[:]), nil
}

func validHex(value string, size int) bool {
	if len(value) != size*2 {
		return false
	}

	decoded, err := hex.DecodeString(value)

	return err == nil &&
		len(decoded) == size &&
		hex.EncodeToString(decoded) == value
}

func validIdentifier(value string) bool {
	if len(value) < 1 || len(value) > 128 {
		return false
	}

	if value == "." || value == ".." {
		return false
	}

	for _, c := range value {
		switch {
		case c >= 'a' && c <= 'z':
		case c >= 'A' && c <= 'Z':
		case c >= '0' && c <= '9':
		case c == '-', c == '_', c == '.':
		default:
			return false
		}
	}

	return true
}

func (i Intent) Validate() error {
	if i.Version != Version ||
		i.Issuer != Issuer ||
		!validHex(i.OperationID, 16) ||
		!validHex(i.ReservationID, 16) ||
		!validHex(i.ExpectedSHA256, 32) {

		return ErrInvalid
	}

	for _, value := range []string{
		i.Subject,
		i.OwnerID,
		i.ProjectID,
		i.ObjectID,
		i.NodeID,
		i.PricingVersion,
	} {
		if !validIdentifier(value) {
			return ErrInvalid
		}
	}

	if i.MaxBytes == 0 ||
		i.MaxBytes > MaxObjectBytes ||
		i.ExpectedBytes > i.MaxBytes {

		return ErrInvalid
	}

	if i.IssuedAt <= 0 ||
		i.ExpiresAt <= i.IssuedAt ||
		i.ExpiresAt-i.IssuedAt >
			int64(MaxLifetime/time.Second) {

		return ErrInvalid
	}

	switch i.Action {
	case Upload:
		if i.RetentionSeconds < MinRetentionSeconds ||
			i.RetentionSeconds > MaxRetentionSeconds ||
			i.RenewalExpiresAt != 0 {

			return ErrInvalid
		}

	case Renew:
		if i.RetentionSeconds != 0 ||
			i.RenewalExpiresAt <= i.IssuedAt ||
			i.RenewalExpiresAt-i.IssuedAt >
				MaxRetentionSeconds {

			return ErrInvalid
		}

	default:
		return ErrInvalid
	}

	return nil
}

func (i Intent) CheckScope(scope Scope) error {
	if i.Subject != scope.Subject ||
		i.OwnerID != scope.OwnerID ||
		i.ProjectID != scope.ProjectID ||
		i.ObjectID != scope.ObjectID ||
		i.NodeID != scope.NodeID ||
		i.Action != scope.Action {

		return ErrScope
	}

	return nil
}

func (i Intent) CheckUpload(
	size uint64,
	digest string,
	retentionSeconds int64,
) error {

	if i.Action != Upload ||
		size != i.ExpectedBytes ||
		size > i.MaxBytes ||
		digest != i.ExpectedSHA256 ||
		retentionSeconds != i.RetentionSeconds {

		return ErrPayload
	}

	return nil
}

func (i Intent) CheckRenewal(
	size uint64,
	digest string,
	expiresAt time.Time,
) error {

	if i.Action != Renew ||
		size != i.ExpectedBytes ||
		digest != i.ExpectedSHA256 ||
		expiresAt.Nanosecond() != 0 ||
		expiresAt.Unix() != i.RenewalExpiresAt {

		return ErrPayload
	}

	return nil
}

func (i Intent) Fingerprint() (string, error) {
	if err := i.Validate(); err != nil {
		return "", err
	}

	// Exclude authorization timestamps so a renewed
	// intent can retain the same operation identity.
	i.IssuedAt = 0
	i.ExpiresAt = 0

	encoded, err := json.Marshal(i)

	if err != nil {
		return "", err
	}

	digest := sha256.Sum256(
		append([]byte(Domain), encoded...),
	)

	return hex.EncodeToString(digest[:]), nil
}

func Sign(
	private ed25519.PrivateKey,
	intent Intent,
) (string, error) {

	if len(private) != ed25519.PrivateKeySize {
		return "", ErrInvalid
	}

	if err := intent.Validate(); err != nil {
		return "", err
	}

	payload, err := json.Marshal(intent)

	if err != nil {
		return "", err
	}

	signature := ed25519.Sign(
		private,
		append([]byte(Domain), payload...),
	)

	encoding := base64.RawURLEncoding

	return encoding.EncodeToString(payload) +
		"." +
		encoding.EncodeToString(signature), nil
}

func Verify(
	public ed25519.PublicKey,
	signed string,
	now time.Time,
) (Intent, error) {

	var empty Intent

	if len(public) != ed25519.PublicKeySize ||
		len(signed) == 0 ||
		len(signed) > MaxSignedBytes {

		return empty, ErrInvalid
	}

	parts := strings.Split(signed, ".")

	if len(parts) != 2 {
		return empty, ErrInvalid
	}

	encoding := base64.RawURLEncoding.Strict()

	payload, err := encoding.DecodeString(parts[0])

	if err != nil {
		return empty, ErrInvalid
	}

	signature, err := encoding.DecodeString(parts[1])

	if err != nil ||
		len(signature) != ed25519.SignatureSize {

		return empty, ErrInvalid
	}

	if !ed25519.Verify(
		public,
		append([]byte(Domain), payload...),
		signature,
	) {
		return empty, ErrSignature
	}

	decoder := json.NewDecoder(bytes.NewReader(payload))
	decoder.DisallowUnknownFields()

	var intent Intent

	if err := decoder.Decode(&intent); err != nil {
		return empty, ErrInvalid
	}

	var extra any

	if err := decoder.Decode(&extra); err != io.EOF {
		return empty, ErrInvalid
	}

	// Require canonical encoding to reject duplicate
	// JSON keys and ambiguous representations.
	canonical, err := json.Marshal(intent)

	if err != nil || !bytes.Equal(canonical, payload) {
		return empty, ErrInvalid
	}

	if err := intent.Validate(); err != nil {
		return empty, err
	}

	if now.Unix() < intent.IssuedAt {
		return empty, ErrInvalid
	}

	if now.Unix() >= intent.ExpiresAt {
		return empty, ErrExpired
	}

	return intent, nil
}
