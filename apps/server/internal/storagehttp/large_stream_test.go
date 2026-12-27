package storagehttp

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"runtime"
	"testing"
	"time"

	"github.com/BioinformaticaUDESC/labio-server/internal/operationintent"
	"github.com/BioinformaticaUDESC/labio-server/internal/storageauth"
)

// Generates deterministic synthetic bytes without
// allocating a buffer proportional to object size.
type syntheticStream struct {
	remaining uint64
	position  uint64
}

func (s *syntheticStream) Read(
	p []byte,
) (int, error) {

	if s.remaining == 0 {
		return 0, io.EOF
	}

	if uint64(len(p)) > s.remaining {
		p = p[:int(s.remaining)]
	}

	for i := range p {
		p[i] = byte(
			(s.position + uint64(i)) % 251,
		)
	}

	n := len(p)

	s.position += uint64(n)
	s.remaining -= uint64(n)

	return n, nil
}

func syntheticDigest(
	t *testing.T,
	size uint64,
) string {

	t.Helper()

	hash := sha256.New()

	n, err := io.CopyBuffer(
		hash,
		&syntheticStream{remaining: size},
		make([]byte, 256*1024),
	)

	if err != nil || uint64(n) != size {
		t.Fatalf("synthetic digest failed: %v", err)
	}

	return hex.EncodeToString(hash.Sum(nil))
}

func largeIntent(
	t *testing.T,
	f globalFixture,
	size uint64,
) operationintent.Intent {

	t.Helper()

	intent := f.intent(t, nil)

	intent.ExpectedBytes = size
	intent.MaxBytes = size
	intent.ExpectedSHA256 = syntheticDigest(t, size)

	return intent
}

func sendLargeStream(
	t *testing.T,
	f globalFixture,
	intent operationintent.Intent,
	reader io.Reader,
) *httptest.ResponseRecorder {

	t.Helper()

	request := httptest.NewRequest(
		http.MethodPut,
		route,
		reader,
	)

	request.ContentLength = int64(intent.ExpectedBytes)

	request.Header.Set(
		"Authorization",
		"Bearer "+f.token(t, storageauth.Write),
	)

	request.Header.Set(
		"Content-Type",
		"application/octet-stream",
	)

	request.Header.Set(
		"X-Labio-Operation-Intent",
		f.signed(t, intent),
	)

	response := httptest.NewRecorder()

	f.handler.ServeHTTP(response, request)

	return response
}

func verifyLargeMetadata(
	t *testing.T,
	response *httptest.ResponseRecorder,
	intent operationintent.Intent,
) {

	t.Helper()

	if response.Code != http.StatusCreated {
		t.Fatalf(
			"upload failed: %d %s",
			response.Code,
			response.Body.String(),
		)
	}

	var metadata struct {
		PlaintextBytes uint64 `json:"plaintext_bytes"`
		SHA256         string `json:"sha256"`
	}

	if err := json.Unmarshal(
		response.Body.Bytes(), &metadata,
	); err != nil {
		t.Fatal(err)
	}

	if metadata.PlaintextBytes != intent.ExpectedBytes ||
		metadata.SHA256 != intent.ExpectedSHA256 {

		t.Fatalf("metadata mismatch: %+v", metadata)
	}
}

func TestLargeStream128MiB(t *testing.T) {
	f := newGlobalFixture(t)

	const size uint64 = 128 * 1024 * 1024

	intent := largeIntent(t, f, size)

	start := time.Now()

	response := sendLargeStream(
		t, f, intent,
		&syntheticStream{remaining: size},
	)

	verifyLargeMetadata(t, response, intent)

	t.Logf(
		"size_mib=128 elapsed=%s throughput_mib_s=%.2f",
		time.Since(start),
		128/time.Since(start).Seconds(),
	)
}

func TestLargeStream256MiB(t *testing.T) {
	f := newGlobalFixture(t)

	const size uint64 = 256 * 1024 * 1024

	intent := largeIntent(t, f, size)

	runtime.GC()

	var before, after runtime.MemStats

	runtime.ReadMemStats(&before)

	start := time.Now()

	response := sendLargeStream(
		t, f, intent,
		&syntheticStream{remaining: size},
	)

	runtime.ReadMemStats(&after)

	verifyLargeMetadata(t, response, intent)

	t.Logf(
		"size_mib=256 elapsed=%s throughput_mib_s=%.2f",
		time.Since(start),
		256/time.Since(start).Seconds(),
	)

	t.Logf(
		"heap_before_mib=%.2f heap_after_mib=%.2f total_allocated_mib=%.2f",
		float64(before.HeapAlloc)/(1024*1024),
		float64(after.HeapAlloc)/(1024*1024),
		float64(after.TotalAlloc-before.TotalAlloc)/(1024*1024),
	)
}

func TestLargeStreamReplay(t *testing.T) {
	f := newGlobalFixture(t)

	const size uint64 = 72 * 1024 * 1024

	intent := largeIntent(t, f, size)

	first := sendLargeStream(
		t, f, intent,
		&syntheticStream{remaining: size},
	)

	verifyLargeMetadata(t, first, intent)

	second := sendLargeStream(
		t, f, intent,
		&syntheticStream{remaining: size},
	)

	verifyLargeMetadata(t, second, intent)

	if second.Header().Get(
		"X-Labio-Idempotent-Replay",
	) != "true" {
		t.Fatal("large upload replay not recognized")
	}

	if first.Body.String() != second.Body.String() {
		t.Fatal("operation receipt changed")
	}
}

func TestLargeStreamTruncated(t *testing.T) {
	f := newGlobalFixture(t)

	const size uint64 = 72 * 1024 * 1024

	intent := largeIntent(t, f, size)

	response := sendLargeStream(
		t, f, intent,
		&syntheticStream{remaining: 1024 * 1024},
	)

	if response.Code != http.StatusBadRequest {
		t.Fatalf(
			"truncated upload not rejected: %d %s",
			response.Code,
			response.Body.String(),
		)
	}

	assertLargeObjectAbsent(t, f)
}

func TestLargeStreamWrongDigest(t *testing.T) {
	f := newGlobalFixture(t)

	const size uint64 = 72 * 1024 * 1024

	intent := largeIntent(t, f, size)

	intent.ExpectedSHA256 = syntheticDigest(t, 1)

	response := sendLargeStream(
		t, f, intent,
		&syntheticStream{remaining: size},
	)

	if response.Code != http.StatusBadRequest {
		t.Fatalf(
			"wrong digest not rejected: %d %s",
			response.Code,
			response.Body.String(),
		)
	}

	assertLargeObjectAbsent(t, f)
}

func assertLargeObjectAbsent(
	t *testing.T,
	f globalFixture,
) {
	t.Helper()

	request := httptest.NewRequest(
		http.MethodGet, route, nil,
	)

	request.Header.Set(
		"Authorization",
		"Bearer "+f.token(t, storageauth.Stat),
	)

	response := httptest.NewRecorder()

	f.handler.ServeHTTP(response, request)

	if response.Code != http.StatusNotFound {
		t.Fatalf(
			"unexpected object state: %d %s",
			response.Code,
			response.Body.String(),
		)
	}
}

func TestLargeStreamCancelled(t *testing.T) {
	ctx, cancel := context.WithCancel(
		context.Background(),
	)

	cancel()

	err := verifyRetryStream(
		ctx,
		&syntheticStream{remaining: 128 * 1024 * 1024},
		128*1024*1024,
		"",
	)

	if !errors.Is(err, context.Canceled) {
		t.Fatalf("cancellation failed: %v", err)
	}
}

type deadlineRecorder struct {
	*httptest.ResponseRecorder
	deadlines []time.Time
}

func (r *deadlineRecorder) SetReadDeadline(
	deadline time.Time,
) error {

	r.deadlines = append(r.deadlines, deadline)

	return nil
}

func TestTransportDeadline(t *testing.T) {
	recorder := &deadlineRecorder{
		ResponseRecorder: httptest.NewRecorder(),
	}

	start := time.Now()

	release, err := applyUploadReadDeadline(
		recorder, 30*time.Second,
	)

	if err != nil {
		t.Fatal(err)
	}

	if len(recorder.deadlines) != 1 {
		t.Fatal("read deadline not configured")
	}

	duration := recorder.deadlines[0].Sub(start)

	if duration < 29*time.Second ||
		duration > 31*time.Second {
		t.Fatal("unexpected read deadline")
	}

	release()

	if len(recorder.deadlines) != 2 ||
		!recorder.deadlines[1].IsZero() {
		t.Fatal("deadline not released")
	}
}

func TestTransportMaximumDuration(t *testing.T) {
	recorder := &deadlineRecorder{
		ResponseRecorder: httptest.NewRecorder(),
	}

	start := time.Now()

	release, err := applyUploadReadDeadline(
		recorder, time.Hour,
	)

	if err != nil {
		t.Fatal(err)
	}

	defer release()

	duration := recorder.deadlines[0].Sub(start)

	if duration > MaxUploadTransportDuration+
		time.Second {
		t.Fatal("transport duration exceeded")
	}
}

func TestTransportExpiredDuration(t *testing.T) {
	recorder := httptest.NewRecorder()

	if _, err := applyUploadReadDeadline(
		recorder, -time.Second,
	); err == nil {
		t.Fatal("expired duration accepted")
	}
}
