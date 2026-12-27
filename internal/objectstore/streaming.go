package objectstore

import (
	"context"
	"encoding/hex"
	"errors"
	"io"
	"time"
)

const MaxVerifiedObjectBytes uint64 = 16 * 1024 * 1024 * 1024

var (
	ErrStreamSize = errors.New(
		"stream differs from authorized size",
	)
	ErrStreamDigest = errors.New(
		"stream differs from authorized SHA-256",
	)
	ErrStreamAuthorization = errors.New(
		"stream authorization expired",
	)
)

type UploadExpectation struct {
	Bytes           uint64
	SHA256          string
	AuthorizedUntil time.Time
}

func (e UploadExpectation) Validate() error {
	if e.Bytes > MaxVerifiedObjectBytes {
		return ErrStreamSize
	}

	decoded, err := hex.DecodeString(e.SHA256)

	if err != nil ||
		len(decoded) != 32 ||
		hex.EncodeToString(decoded) != e.SHA256 {
		return ErrStreamDigest
	}

	if e.AuthorizedUntil.IsZero() {
		return ErrStreamAuthorization
	}

	return nil
}

type verifiedReader struct {
	ctx       context.Context
	source    io.Reader
	remaining uint64
}

func (r *verifiedReader) Read(p []byte) (int, error) {
	if err := r.ctx.Err(); err != nil {
		return 0, err
	}

	if len(p) == 0 {
		return 0, nil
	}

	if r.remaining == 0 {
		var extra [1]byte

		n, err := io.ReadFull(r.source, extra[:])

		if n != 0 {
			return 0, ErrStreamSize
		}

		return 0, err
	}

	if uint64(len(p)) > r.remaining {
		p = p[:int(r.remaining)]
	}

	n, err := r.source.Read(p)

	if n < 0 || n > len(p) {
		return 0, errors.New("invalid reader result")
	}

	r.remaining -= uint64(n)

	if err == io.EOF && r.remaining != 0 {
		return n, ErrStreamSize
	}

	if err == nil && n == 0 {
		return 0, io.ErrNoProgress
	}

	return n, err
}

// PutVerified encrypts incrementally and publishes only
// after verifying the authorized size, digest and lifetime.
func (s *Store) PutVerified(
	requestContext context.Context,
	objectContext KeyContext,
	source io.Reader,
	retention time.Duration,
	expectation UploadExpectation,
) (Metadata, error) {

	if requestContext == nil || source == nil {
		return Metadata{}, errors.New(
			"missing streaming input",
		)
	}

	if err := expectation.Validate(); err != nil {
		return Metadata{}, err
	}

	checkAuthorization := func() error {
		if err := requestContext.Err(); err != nil {
			return err
		}

		if !s.now().Before(expectation.AuthorizedUntil) {
			return ErrStreamAuthorization
		}

		return nil
	}

	if err := checkAuthorization(); err != nil {
		return Metadata{}, err
	}

	reader := &verifiedReader{
		ctx:       requestContext,
		source:    source,
		remaining: expectation.Bytes,
	}

	verify := func(result CryptoResult) error {
		if err := checkAuthorization(); err != nil {
			return err
		}

		if result.PlaintextBytes != expectation.Bytes ||
			reader.remaining != 0 {
			return ErrStreamSize
		}

		if result.SHA256 != expectation.SHA256 {
			return ErrStreamDigest
		}

		return nil
	}

	return s.put(
		objectContext,
		reader,
		retention,
		verify,
	)
}
