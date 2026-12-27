package storagehttp

import (
	"bytes"
	"crypto/rand"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"

	"github.com/BioinformaticaUDESC/labio-server/internal/replay"
	"github.com/BioinformaticaUDESC/labio-server/internal/storageauth"
)

func protectedFixture(t *testing.T) (
	fixture, http.Handler, *replay.Ledger,
) {
	t.Helper()

	f := newFixture(t)

	var key [32]byte

	if _, err := rand.Read(key[:]); err != nil {
		t.Fatal(err)
	}

	directory := t.TempDir()

	if err := os.Chmod(directory, 0700); err != nil {
		t.Fatal(err)
	}

	ledger, err := replay.Open(directory, key)

	if err != nil {
		t.Fatal(err)
	}

	handler, err := WithReplayProtection(f.handler, ledger)

	if err != nil {
		t.Fatal(err)
	}

	return f, handler, ledger
}

func protectedUpload(
	handler http.Handler,
	token string,
	body []byte,
) *httptest.ResponseRecorder {

	request := httptest.NewRequest(
		http.MethodPut, route, bytes.NewReader(body),
	)

	request.Header.Set(
		"Authorization", "Bearer "+token,
	)

	request.Header.Set(
		"Content-Type", "application/octet-stream",
	)

	response := httptest.NewRecorder()

	handler.ServeHTTP(response, request)

	return response
}

func TestProtectedHTTPIdenticalRetry(t *testing.T) {
	f, handler, _ := protectedFixture(t)

	token := f.token(t, storageauth.Write)
	data := []byte("synthetic payload")

	first := protectedUpload(handler, token, data)
	second := protectedUpload(handler, token, data)

	if first.Code != http.StatusCreated ||
		second.Code != first.Code ||
		!bytes.Equal(first.Body.Bytes(), second.Body.Bytes()) {

		t.Fatal("idempotent response failed",
			first.Code, second.Code)
	}

	if second.Header().Get("X-Labio-Idempotent-Replay") != "true" {
		t.Fatal("replay indicator missing")
	}
}

func TestProtectedHTTPChangedPayload(t *testing.T) {
	f, handler, _ := protectedFixture(t)

	token := f.token(t, storageauth.Write)

	first := protectedUpload(
		handler, token, []byte("original"),
	)

	if first.Code != http.StatusCreated {
		t.Fatal("initial upload failed")
	}

	second := protectedUpload(
		handler, token, []byte("modified"),
	)

	if second.Code != http.StatusConflict {
		t.Fatal("modified replay accepted")
	}
}

func TestProtectedHTTPUnauthorized(t *testing.T) {
	f, handler, _ := protectedFixture(t)

	response := protectedUpload(
		handler,
		f.token(t, storageauth.Read),
		[]byte("unauthorized"),
	)

	if response.Code != http.StatusUnauthorized {
		t.Fatal("authorization bypass")
	}
}

func TestProtectedHTTPMissingLedger(t *testing.T) {
	f := newFixture(t)

	if _, err := WithReplayProtection(f.handler, nil); err == nil {
		t.Fatal("missing ledger accepted")
	}
}

func TestProtectedHTTPFailedOperationNotRepeated(t *testing.T) {
	f, handler, _ := protectedFixture(t)

	token := f.token(t, storageauth.Write)

	execute := func() *httptest.ResponseRecorder {
		request := httptest.NewRequest(
			http.MethodPut,
			route,
			bytes.NewReader([]byte("synthetic")),
		)

		request.Header.Set(
			"Authorization", "Bearer "+token,
		)

		request.Header.Set(
			"Content-Type", "text/plain",
		)

		response := httptest.NewRecorder()
		handler.ServeHTTP(response, request)

		return response
	}

	first := execute()
	second := execute()

	if first.Code != http.StatusUnsupportedMediaType ||
		second.Code != http.StatusConflict {

		t.Fatal("failed operation was repeated",
			first.Code, second.Code)
	}
}
