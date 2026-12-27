package objectstore

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
)

const AuditVersion = 1

var ErrAuditUnavailable = errors.New(
	"lifecycle audit authentication unavailable",
)

// ConfigureAuditKey installs an independent audit
// key before lifecycle operations are enabled.
//
// The caller must securely persist and provision
// this key outside the object storage directory.
func (s *Store) ConfigureAuditKey(key Key) error {
	if key == (Key{}) {
		return ErrAuditUnavailable
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	if s.auditConfigured {
		if s.auditKey == key {
			return nil
		}

		return errors.New(
			"audit key replacement requires migration",
		)
	}

	s.auditKey = key
	s.auditConfigured = true

	return nil
}

func receiptMAC(
	receipt DeletionReceipt,
	key Key,
) ([]byte, error) {

	if key == (Key{}) {
		return nil, ErrAuditUnavailable
	}

	receipt.Authentication = ""

	encoded, err := json.Marshal(receipt)

	if err != nil {
		return nil, err
	}

	mac := hmac.New(sha256.New, key[:])

	_, _ = mac.Write(
		[]byte("LABIO-DELETION-RECEIPT-V1"),
	)

	_, _ = mac.Write(encoded)

	return mac.Sum(nil), nil
}

func authenticateReceipt(
	receipt *DeletionReceipt,
	key Key,
) error {

	receipt.AuditVersion = AuditVersion

	tag, err := receiptMAC(
		*receipt, key,
	)

	if err != nil {
		return err
	}

	receipt.Authentication = hex.EncodeToString(tag)

	return nil
}

func verifyReceiptAuthentication(
	receipt DeletionReceipt,
	key Key,
) error {

	if receipt.AuditVersion != AuditVersion {
		return errors.New(
			"unsupported or unsigned audit record",
		)
	}

	if len(receipt.Authentication) != 64 {
		return errors.New(
			"invalid audit authentication length",
		)
	}

	supplied, err := hex.DecodeString(
		receipt.Authentication,
	)

	if err != nil {
		return err
	}

	expected, err := receiptMAC(
		receipt, key,
	)

	if err != nil {
		return err
	}

	if !hmac.Equal(supplied, expected) {
		return errors.New(
			"deletion receipt authentication failed",
		)
	}

	return nil
}
