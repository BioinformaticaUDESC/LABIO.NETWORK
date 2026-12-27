package objectstore

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"os"
	"testing"
	"time"
)

func streamExpectation(
	data []byte,
) UploadExpectation {

	sum := sha256.Sum256(data)

	return UploadExpectation{
		Bytes:           uint64(len(data)),
		SHA256:          hex.EncodeToString(sum[:]),
		AuthorizedUntil: time.Now().Add(time.Hour),
	}
}

func assertStreamAbsent(
	t *testing.T,
	s *Store,
	ctx KeyContext,
) {
	t.Helper()

	if _, err := s.Stat(ctx); !errors.Is(
		err, ErrObjectNotFound,
	) {
		t.Fatalf("unexpected object state: %v", err)
	}

	entries, err := os.ReadDir(s.root)

	if err != nil {
		t.Fatal(err)
	}

	if len(entries) != 0 {
		t.Fatalf("unexpected residual files: %v", entries)
	}
}

func TestVerifiedStreamingRoundTrip(t *testing.T) {
	s, ctx := storeFixture(t)

	data := bytes.Repeat(
		[]byte("ACGTACGT"),
		ChunkSize/4,
	)

	expected := streamExpectation(data)

	m, err := s.PutVerified(
		context.Background(),
		ctx,
		bytes.NewReader(data),
		24*time.Hour,
		expected,
	)

	if err != nil {
		t.Fatal(err)
	}

	if m.SHA256 != expected.SHA256 ||
		m.PlaintextBytes != expected.Bytes ||
		m.Chunks < 2 {
		t.Fatalf("invalid metadata: %+v", m)
	}

	path := recoveryPath(t)

	if _, err := s.RecoverToFile(ctx, path); err != nil {
		t.Fatal(err)
	}

	recovered, err := os.ReadFile(path)

	if err != nil {
		t.Fatal(err)
	}

	if !bytes.Equal(data, recovered) {
		t.Fatal("recovered data differs")
	}
}

func TestVerifiedStreamingWrongDigest(t *testing.T) {
	s, ctx := storeFixture(t)

	data := []byte("ACGT")
	expected := streamExpectation([]byte("TGCA"))

	_, err := s.PutVerified(
		context.Background(), ctx,
		bytes.NewReader(data),
		time.Hour, expected,
	)

	if !errors.Is(err, ErrStreamDigest) {
		t.Fatalf("expected digest rejection: %v", err)
	}

	assertStreamAbsent(t, s, ctx)
}

func TestVerifiedStreamingTruncated(t *testing.T) {
	s, ctx := storeFixture(t)

	expected := streamExpectation([]byte("ACGTACGT"))

	_, err := s.PutVerified(
		context.Background(), ctx,
		bytes.NewReader([]byte("ACGT")),
		time.Hour, expected,
	)

	if !errors.Is(err, ErrStreamSize) {
		t.Fatalf("expected size rejection: %v", err)
	}

	assertStreamAbsent(t, s, ctx)
}

func TestVerifiedStreamingOversized(t *testing.T) {
	s, ctx := storeFixture(t)

	expected := streamExpectation([]byte("ACGT"))

	_, err := s.PutVerified(
		context.Background(), ctx,
		bytes.NewReader([]byte("ACGTACGT")),
		time.Hour, expected,
	)

	if !errors.Is(err, ErrStreamSize) {
		t.Fatalf("expected size rejection: %v", err)
	}

	assertStreamAbsent(t, s, ctx)
}

func TestVerifiedStreamingEmpty(t *testing.T) {
	s, ctx := storeFixture(t)

	expected := streamExpectation(nil)

	m, err := s.PutVerified(
		context.Background(), ctx,
		bytes.NewReader(nil),
		time.Hour, expected,
	)

	if err != nil {
		t.Fatal(err)
	}

	if m.PlaintextBytes != 0 ||
		m.SHA256 != expected.SHA256 {
		t.Fatal("invalid empty object metadata")
	}
}

func TestVerifiedStreamingCancelled(t *testing.T) {
	s, ctx := storeFixture(t)

	request, cancel := context.WithCancel(
		context.Background(),
	)

	cancel()

	data := []byte("ACGT")

	_, err := s.PutVerified(
		request, ctx,
		bytes.NewReader(data),
		time.Hour, streamExpectation(data),
	)

	if !errors.Is(err, context.Canceled) {
		t.Fatalf("expected cancellation: %v", err)
	}

	assertStreamAbsent(t, s, ctx)
}

type streamHookReader struct {
	reader io.Reader
	hook   func()
}

func (r *streamHookReader) Read(
	p []byte,
) (int, error) {
	n, err := r.reader.Read(p)

	if r.hook != nil {
		r.hook()
		r.hook = nil
	}

	return n, err
}

func TestVerifiedStreamingMidTransferCancellation(
	t *testing.T,
) {
	s, ctx := storeFixture(t)

	request, cancel := context.WithCancel(
		context.Background(),
	)
	defer cancel()

	data := bytes.Repeat([]byte("A"), ChunkSize+1)

	source := &streamHookReader{
		reader: bytes.NewReader(data),
		hook:   cancel,
	}

	_, err := s.PutVerified(
		request, ctx, source,
		time.Hour, streamExpectation(data),
	)

	if !errors.Is(err, context.Canceled) {
		t.Fatalf("expected cancellation: %v", err)
	}

	assertStreamAbsent(t, s, ctx)
}

func TestVerifiedStreamingExpiredAuthorization(
	t *testing.T,
) {
	s, ctx := storeFixture(t)

	data := []byte("ACGT")
	expected := streamExpectation(data)

	expected.AuthorizedUntil = time.Now().Add(
		-time.Hour,
	)

	_, err := s.PutVerified(
		context.Background(), ctx,
		bytes.NewReader(data),
		time.Hour, expected,
	)

	if !errors.Is(err, ErrStreamAuthorization) {
		t.Fatalf("expected authorization rejection: %v", err)
	}

	assertStreamAbsent(t, s, ctx)
}

func TestVerifiedStreamingExpiresDuringTransfer(
	t *testing.T,
) {
	s, ctx := storeFixture(t)

	now := time.Now()
	s.now = func() time.Time { return now }

	data := []byte("ACGT")
	expected := streamExpectation(data)

	expected.AuthorizedUntil = now.Add(time.Minute)

	source := &streamHookReader{
		reader: bytes.NewReader(data),
		hook: func() {
			now = now.Add(2 * time.Minute)
		},
	}

	_, err := s.PutVerified(
		context.Background(), ctx, source,
		time.Hour, expected,
	)

	if !errors.Is(err, ErrStreamAuthorization) {
		t.Fatalf("expected expiration: %v", err)
	}

	assertStreamAbsent(t, s, ctx)
}

func TestVerifiedStreamingLimit(t *testing.T) {
	s, ctx := storeFixture(t)

	expected := streamExpectation(nil)
	expected.Bytes = MaxVerifiedObjectBytes + 1

	_, err := s.PutVerified(
		context.Background(), ctx,
		bytes.NewReader(nil),
		time.Hour, expected,
	)

	if !errors.Is(err, ErrStreamSize) {
		t.Fatalf("expected limit rejection: %v", err)
	}

	assertStreamAbsent(t, s, ctx)
}

func TestVerifiedStreamingDuplicate(t *testing.T) {
	s, ctx := storeFixture(t)

	data := []byte("ACGT")
	expected := streamExpectation(data)

	for i := 0; i < 2; i++ {
		_, err := s.PutVerified(
			context.Background(), ctx,
			bytes.NewReader(data),
			time.Hour, expected,
		)

		if i == 0 && err != nil {
			t.Fatal(err)
		}

		if i == 1 && !errors.Is(err, ErrObjectExists) {
			t.Fatalf("expected duplicate rejection: %v", err)
		}
	}
}
