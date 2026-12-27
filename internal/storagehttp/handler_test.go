package storagehttp

import (
	"bytes"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/BioinformaticaUDESC/labio-server/internal/objectstore"
	"github.com/BioinformaticaUDESC/labio-server/internal/storageauth"
)

const route = "/v1/storage/objects/owner-1/project-1/object-1"

type fixture struct {
	handler *Handler
	private ed25519.PrivateKey
	now     time.Time
}

func newFixture(t *testing.T) fixture {
	t.Helper()

	public, private, err :=
		ed25519.GenerateKey(rand.Reader)

	if err != nil {
		t.Fatal(err)
	}

	kek, err := objectstore.GenerateKey()

	if err != nil {
		t.Fatal(err)
	}

	keys, err := objectstore.NewMemoryKeyManager(
		"test-key", kek,
	)

	if err != nil {
		t.Fatal(err)
	}

	root := t.TempDir()
	temporary := t.TempDir()

	for _, directory := range []string{
		root, temporary,
	} {
		if err := os.Chmod(directory, 0700); err != nil {
			t.Fatal(err)
		}
	}

	store, err := objectstore.NewStore(root, keys)

	if err != nil {
		t.Fatal(err)
	}

	handler, err := New(
		store, public, "node-1", temporary,
	)

	if err != nil {
		t.Fatal(err)
	}

	now := time.Now().UTC().Truncate(time.Second)

	handler.now = func() time.Time {
		return now
	}

	return fixture{handler, private, now}
}

func (f fixture) token(
	t *testing.T,
	permission storageauth.Permission,
) string {
	t.Helper()

	id, err := storageauth.NewTokenID()

	if err != nil {
		t.Fatal(err)
	}

	token, err := storageauth.Sign(
		f.private,
		storageauth.Claims{
			Version:    storageauth.TokenVersion,
			Issuer:     storageauth.Issuer,
			Audience:   "node-1",
			Subject:    "researcher-1",
			OwnerID:    "owner-1",
			ProjectID:  "project-1",
			ObjectID:   "object-1",
			Permission: permission,
			IssuedAt:   f.now.Unix(),
			NotBefore:  f.now.Unix(),
			ExpiresAt: f.now.Add(
				2 * time.Minute,
			).Unix(),
			TokenID: id,
		},
	)

	if err != nil {
		t.Fatal(err)
	}

	return token
}

func (f fixture) request(
	method, path, token, contentType string,
	body []byte,
) *httptest.ResponseRecorder {

	request := httptest.NewRequest(
		method, path, bytes.NewReader(body),
	)

	if token != "" {
		request.Header.Set(
			"Authorization", "Bearer "+token,
		)
	}

	if contentType != "" {
		request.Header.Set(
			"Content-Type", contentType,
		)
	}

	response := httptest.NewRecorder()

	f.handler.ServeHTTP(response, request)

	return response
}

func (f fixture) upload(
	t *testing.T,
	data []byte,
) *httptest.ResponseRecorder {

	t.Helper()

	response := f.request(
		http.MethodPut,
		route,
		f.token(t, storageauth.Write),
		"application/octet-stream",
		data,
	)

	if response.Code != http.StatusCreated {
		t.Fatalf("upload failed: %d %s",
			response.Code, response.Body.String())
	}

	return response
}

func TestHTTPUploadDownload(t *testing.T) {
	f := newFixture(t)

	data := []byte("LABIO-SYNTHETIC-FASTQ")

	f.upload(t, data)

	response := f.request(
		http.MethodGet,
		route+"/download",
		f.token(t, storageauth.Read),
		"", nil,
	)

	if response.Code != http.StatusOK ||
		!bytes.Equal(response.Body.Bytes(), data) {

		t.Fatal("download failed")
	}

	if response.Header().Get("X-Labio-SHA256") == "" {
		t.Fatal("digest missing")
	}

	entries, err := os.ReadDir(
		f.handler.temporaryDirectory,
	)

	if err != nil || len(entries) != 0 {
		t.Fatal("temporary recovery not cleaned")
	}
}

func TestHTTPMissingAuthorization(t *testing.T) {
	f := newFixture(t)

	response := f.request(
		http.MethodGet, route, "", "", nil,
	)

	if response.Code != http.StatusUnauthorized {
		t.Fatal("unauthenticated access accepted")
	}
}

func TestHTTPWrongPermission(t *testing.T) {
	f := newFixture(t)

	response := f.request(
		http.MethodPut,
		route,
		f.token(t, storageauth.Read),
		"application/octet-stream",
		[]byte("denied"),
	)

	if response.Code != http.StatusUnauthorized {
		t.Fatal("permission bypass")
	}
}

func TestHTTPOwnerIsolation(t *testing.T) {
	f := newFixture(t)

	f.upload(t, []byte("private"))

	response := f.request(
		http.MethodGet,
		strings.Replace(route, "owner-1", "owner-2", 1),
		f.token(t, storageauth.Stat),
		"", nil,
	)

	if response.Code != http.StatusUnauthorized {
		t.Fatal("owner isolation failed")
	}
}

func TestHTTPMetadataDoesNotExposeKeys(t *testing.T) {
	f := newFixture(t)

	upload := f.upload(t, []byte("private"))

	response := f.request(
		http.MethodGet,
		route,
		f.token(t, storageauth.Stat),
		"", nil,
	)

	if response.Code != http.StatusOK {
		t.Fatal("metadata request failed")
	}

	for _, body := range []string{
		upload.Body.String(),
		response.Body.String(),
	} {
		for _, forbidden := range []string{
			"envelope",
			"ciphertext",
			"nonce",
			"authentication",
			"key_id",
		} {
			if strings.Contains(body, forbidden) {
				t.Fatal("internal key metadata exposed")
			}
		}
	}
}

func TestHTTPExpiredToken(t *testing.T) {
	f := newFixture(t)

	token := f.token(t, storageauth.Stat)

	f.handler.now = func() time.Time {
		return f.now.Add(3 * time.Minute)
	}

	response := f.request(
		http.MethodGet, route, token, "", nil,
	)

	if response.Code != http.StatusUnauthorized {
		t.Fatal("expired token accepted")
	}
}

func TestHTTPUploadLimit(t *testing.T) {
	f := newFixture(t)

	request := httptest.NewRequest(
		http.MethodPut, route,
		bytes.NewReader([]byte("test")),
	)

	request.ContentLength = MaxUploadBytes + 1

	request.Header.Set(
		"Authorization",
		"Bearer "+f.token(t, storageauth.Write),
	)

	request.Header.Set(
		"Content-Type", "application/octet-stream",
	)

	response := httptest.NewRecorder()

	f.handler.ServeHTTP(response, request)

	if response.Code != http.StatusRequestEntityTooLarge {
		t.Fatal("upload limit not enforced")
	}
}

func TestHTTPIncompleteUpload(t *testing.T) {
	f := newFixture(t)

	request := httptest.NewRequest(
		http.MethodPut, route,
		bytes.NewReader([]byte("test")),
	)

	request.ContentLength = 100

	request.Header.Set(
		"Authorization",
		"Bearer "+f.token(t, storageauth.Write),
	)

	request.Header.Set(
		"Content-Type", "application/octet-stream",
	)

	response := httptest.NewRecorder()

	f.handler.ServeHTTP(response, request)

	if response.Code != http.StatusBadRequest {
		t.Fatal("incomplete upload accepted")
	}

	check := f.request(
		http.MethodGet, route,
		f.token(t, storageauth.Stat),
		"", nil,
	)

	if check.Code != http.StatusNotFound {
		t.Fatal("incomplete object published")
	}
}

func TestHTTPLifecycle(t *testing.T) {
	f := newFixture(t)

	f.upload(t, []byte("retention"))

	response := f.request(
		http.MethodGet,
		route+"/lifecycle",
		f.token(t, storageauth.Lifecycle),
		"", nil,
	)

	if response.Code != http.StatusOK {
		t.Fatal("lifecycle request failed")
	}

	var info objectstore.LifecycleInfo

	if err := json.Unmarshal(
		response.Body.Bytes(), &info,
	); err != nil {
		t.Fatal(err)
	}

	if info.Status != objectstore.LifecycleActive {
		t.Fatal("incorrect lifecycle status")
	}
}

func TestHTTPRenewal(t *testing.T) {
	f := newFixture(t)

	upload := f.upload(t, []byte("retention"))

	var original objectResponse

	if err := json.Unmarshal(
		upload.Body.Bytes(), &original,
	); err != nil {
		t.Fatal(err)
	}

	expiration := original.ExpiresAt.Add(
		30 * 24 * time.Hour,
	)

	body, err := json.Marshal(
		retentionRequest{ExpiresAt: expiration},
	)

	if err != nil {
		t.Fatal(err)
	}

	response := f.request(
		http.MethodPatch,
		route+"/retention",
		f.token(t, storageauth.Renew),
		"application/json",
		body,
	)

	if response.Code != http.StatusOK {
		t.Fatalf("renewal failed: %d %s",
			response.Code, response.Body.String())
	}

	var renewed objectResponse

	if err := json.Unmarshal(
		response.Body.Bytes(), &renewed,
	); err != nil {
		t.Fatal(err)
	}

	if !renewed.ExpiresAt.Equal(expiration) ||
		renewed.SHA256 != original.SHA256 {

		t.Fatal("invalid renewal")
	}
}

func TestHTTPUnsupportedOperation(t *testing.T) {
	f := newFixture(t)

	response := f.request(
		http.MethodDelete, route,
		f.token(t, storageauth.Write),
		"", nil,
	)

	if response.Code != http.StatusMethodNotAllowed {
		t.Fatal("unsupported deletion accepted")
	}
}

func TestHTTPNoCache(t *testing.T) {
	f := newFixture(t)

	response := f.request(
		http.MethodGet, route, "", "", nil,
	)

	if response.Header().Get("Cache-Control") != "no-store" {
		t.Fatal("cache protection missing")
	}
}

func TestHTTPDuplicateAuthorizationRejected(t *testing.T) {
	f := newFixture(t)

	request := httptest.NewRequest(
		http.MethodGet, route, nil,
	)

	token := "Bearer " + f.token(t, storageauth.Stat)

	request.Header.Add("Authorization", token)
	request.Header.Add("Authorization", token)

	response := httptest.NewRecorder()

	f.handler.ServeHTTP(response, request)

	if response.Code != http.StatusUnauthorized {
		t.Fatal("ambiguous authorization accepted")
	}
}
