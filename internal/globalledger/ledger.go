package globalledger

import (
	"crypto/ed25519"
	"errors"
	"math"
	"path/filepath"
	"time"

	"github.com/BioinformaticaUDESC/labio-server/internal/operationintent"
	"github.com/BioinformaticaUDESC/labio-server/internal/replay"
)

type Ledger struct {
	records   *replay.Ledger
	publicKey ed25519.PublicKey
}

type Authorization struct {
	intent    operationintent.Intent
	operation replay.Operation
	ledger    *Ledger
}

func Open(
	root string,
	key [32]byte,
	publicKey ed25519.PublicKey,
) (*Ledger, error) {

	if len(publicKey) != ed25519.PublicKeySize {
		return nil, errors.New("invalid intent verification key")
	}

	if !filepath.IsAbs(root) {
		return nil, errors.New("absolute ledger path required")
	}

	records, err := replay.Open(
		filepath.Join(root, "global-operations-v1"),
		key,
	)

	if err != nil {
		return nil, err
	}

	return &Ledger{
		records: records,
		publicKey: append(
			ed25519.PublicKey(nil), publicKey...,
		),
	}, nil
}

func (l *Ledger) Authorize(
	signed string,
	scope operationintent.Scope,
	now time.Time,
) (Authorization, error) {

	intent, err := operationintent.Verify(
		l.publicKey, signed, now,
	)

	if err != nil {
		return Authorization{}, err
	}

	if err := intent.CheckScope(scope); err != nil {
		return Authorization{}, err
	}

	fingerprint, err := intent.Fingerprint()

	if err != nil {
		return Authorization{}, err
	}

	return Authorization{
		intent: intent,
		ledger: l,
		operation: replay.Operation{
			TokenID:     intent.OperationID,
			Fingerprint: fingerprint,

			// Persistent operation identity must not
			// change when authorization is renewed.
			// Actual authorization expiry is checked
			// separately before every reservation.
			ExpiresAt: math.MaxInt64,
		},
	}, nil
}

func (a Authorization) Intent() operationintent.Intent {
	return a.intent
}

func (l *Ledger) Begin(
	authorization Authorization,
	now time.Time,
) (replay.Record, bool, error) {

	if authorization.ledger != l {
		return replay.Record{}, false, replay.ErrInvalid
	}

	if now.Unix() < authorization.intent.IssuedAt ||
		now.Unix() >= authorization.intent.ExpiresAt {

		return replay.Record{}, false,
			operationintent.ErrExpired
	}

	return l.records.Begin(
		authorization.operation, now,
	)
}

func (l *Ledger) Complete(
	authorization Authorization,
	status int,
	response []byte,
	now time.Time,
) error {

	if authorization.ledger != l {
		return replay.ErrInvalid
	}

	return l.records.Complete(
		authorization.operation,
		status,
		response,
		now,
	)
}
