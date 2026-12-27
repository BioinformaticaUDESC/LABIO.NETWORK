package storagehttp

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"testing"
	"time"

	"github.com/BioinformaticaUDESC/labio-server/internal/objectstore"
	"github.com/BioinformaticaUDESC/labio-server/internal/operationintent"
	"github.com/BioinformaticaUDESC/labio-server/internal/storageauth"
)

func streamingDigest(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func TestStreamingRetryValid(t *testing.T) {
	data := bytes.Repeat(
		[]byte("ACGT"),
		1024*1024,
	)

	err := verifyRetryStream(
		context.Background(),
		bytes.NewReader(data),
		uint64(len(data)),
		streamingDigest(data),
	)

	if err != nil {
		t.Fatal(err)
	}
}

func TestStreamingRetryWrongDigest(t *testing.T) {
	data := []byte("ACGT")

	err := verifyRetryStream(
		context.Background(),
		bytes.NewReader(data),
		uint64(len(data)),
		streamingDigest([]byte("TGCA")),
	)

	if !errors.Is(err, objectstore.ErrStreamDigest) {
		t.Fatalf("expected digest rejection: %v", err)
	}
}

func TestStreamingRetryTruncated(t *testing.T) {
	data := []byte("ACGT")

	err := verifyRetryStream(
		context.Background(),
		bytes.NewReader(data),
		8,
		streamingDigest(data),
	)

	if !errors.Is(err, objectstore.ErrStreamSize) {
		t.Fatalf("expected size rejection: %v", err)
	}
}

func TestStreamingRetryOversized(t *testing.T) {
	data := []byte("ACGTACGT")

	err := verifyRetryStream(
		context.Background(),
		bytes.NewReader(data),
		4,
		streamingDigest(data),
	)

	if !errors.Is(err, objectstore.ErrStreamSize) {
		t.Fatalf("expected size rejection: %v", err)
	}
}

func TestStreamingRetryEmpty(t *testing.T) {
	err := verifyRetryStream(
		context.Background(),
		bytes.NewReader(nil),
		0,
		streamingDigest(nil),
	)

	if err != nil {
		t.Fatal(err)
	}
}

func TestStreamingRetryCancelled(t *testing.T) {
	ctx, cancel := context.WithCancel(
		context.Background(),
	)
	cancel()

	err := verifyRetryStream(
		ctx,
		bytes.NewReader([]byte("ACGT")),
		4,
		streamingDigest([]byte("ACGT")),
	)

	if !errors.Is(err, context.Canceled) {
		t.Fatalf("expected cancellation: %v", err)
	}
}

type streamingBrokenReader struct{}

func (streamingBrokenReader) Read(
	[]byte,
) (int, error) {
	return 0, io.ErrUnexpectedEOF
}

func TestStreamingRetryReaderFailure(t *testing.T) {
	err := verifyRetryStream(
		context.Background(),
		streamingBrokenReader{},
		4,
		streamingDigest([]byte("ACGT")),
	)

	if !errors.Is(err, io.ErrUnexpectedEOF) {
		t.Fatalf("expected reader failure: %v", err)
	}
}

func TestStreamingAuthorizationDeadline(t *testing.T) {
	now := time.Now().Unix()

	claims := storageauth.Claims{
		ExpiresAt: now + 60,
	}

	intent := operationintent.Intent{
		ExpiresAt: now + 120,
	}

	if uploadDeadline(claims, intent).Unix() != now+60 {
		t.Fatal("capability deadline not enforced")
	}

	intent.ExpiresAt = now + 30

	if uploadDeadline(claims, intent).Unix() != now+30 {
		t.Fatal("intent deadline not enforced")
	}
}

func TestStreamingExperimentalLimit(t *testing.T) {
	if MaxGlobalUploadBytes != 16*1024*1024*1024 {
		t.Fatal("unexpected global upload limit")
	}

	if MaxUploadBytes != 64*1024*1024 {
		t.Fatal("legacy upload limit changed")
	}
}
