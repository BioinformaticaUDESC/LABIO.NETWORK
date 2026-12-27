package storagehttp

import (
	"bytes"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/BioinformaticaUDESC/labio-server/internal/globalledger"
	"github.com/BioinformaticaUDESC/labio-server/internal/operationintent"
	"github.com/BioinformaticaUDESC/labio-server/internal/storageauth"
)

type globalFixture struct {
	fixture
	handler       http.Handler
	ledger        *globalledger.Ledger
	privateIntent ed25519.PrivateKey
	publicIntent  ed25519.PublicKey
	root          string
	key           [32]byte
}

func newGlobalFixture(t *testing.T) globalFixture {
	t.Helper()

	f := newFixture(t)

	public, private, err :=
		ed25519.GenerateKey(rand.Reader)

	if err != nil {
		t.Fatal(err)
	}

	var key [32]byte

	if _, err := rand.Read(key[:]); err != nil {
		t.Fatal(err)
	}

	root := t.TempDir()

	if err := os.Chmod(root, 0700); err != nil {
		t.Fatal(err)
	}

	ledger, err := globalledger.Open(
		root, key, public,
	)

	if err != nil {
		t.Fatal(err)
	}

	handler, err := WithGlobalOperations(
		f.handler, ledger,
	)

	if err != nil {
		t.Fatal(err)
	}

	return globalFixture{
		fixture:       f,
		handler:       handler,
		ledger:        ledger,
		privateIntent: private,
		publicIntent:  public,
		root:          root,
		key:           key,
	}
}

func (f globalFixture) intent(
	t *testing.T,
	data []byte,
) operationintent.Intent {

	t.Helper()

	operationID, err :=
		operationintent.NewOperationID()

	if err != nil {
		t.Fatal(err)
	}

	reservationID, err :=
		operationintent.NewOperationID()

	if err != nil {
		t.Fatal(err)
	}

	digest := sha256.Sum256(data)

	return operationintent.Intent{
		Version:          operationintent.Version,
		Issuer:           operationintent.Issuer,
		OperationID:      operationID,
		ReservationID:    reservationID,
		Subject:          "researcher-1",
		OwnerID:          "owner-1",
		ProjectID:        "project-1",
		ObjectID:         "object-1",
		NodeID:           "node-1",
		Action:           operationintent.Upload,
		ExpectedSHA256:   hex.EncodeToString(digest[:]),
		ExpectedBytes:    uint64(len(data)),
		MaxBytes:         1024,
		RetentionSeconds: 30 * 86400,
		PricingVersion:   "experimental-v1",
		IssuedAt:         f.now.Unix(),
		ExpiresAt:        f.now.Add(time.Hour).Unix(),
	}
}

func (f globalFixture) signed(
	t *testing.T,
	intent operationintent.Intent,
) string {

	t.Helper()

	signed, err := operationintent.Sign(
		f.privateIntent, intent,
	)

	if err != nil {
		t.Fatal(err)
	}

	return signed
}

func (f globalFixture) send(
	method, path, token, intent, contentType string,
	data []byte,
) *httptest.ResponseRecorder {

	request := httptest.NewRequest(
		method, path, bytes.NewReader(data),
	)

	request.Header.Set(
		"Authorization", "Bearer "+token,
	)

	request.Header.Set("Content-Type", contentType)

	if intent != "" {
		request.Header.Set(
			"X-Labio-Operation-Intent", intent,
		)
	}

	response := httptest.NewRecorder()

	f.handler.ServeHTTP(response, request)

	return response
}

func (f globalFixture) uploadGlobal(
	t *testing.T,
	intent operationintent.Intent,
	data []byte,
) *httptest.ResponseRecorder {

	return f.send(
		http.MethodPut,
		route,
		f.token(t, storageauth.Write),
		f.signed(t, intent),
		"application/octet-stream",
		data,
	)
}

func TestGlobalMissingIntent(t *testing.T) {
	f := newGlobalFixture(t)

	response := f.send(
		http.MethodPut, route,
		f.token(t, storageauth.Write),
		"",
		"application/octet-stream",
		[]byte("synthetic"),
	)

	if response.Code != http.StatusUnauthorized {
		t.Fatal("missing intent accepted")
	}
}

func TestGlobalCrossTokenRetry(t *testing.T) {
	f := newGlobalFixture(t)

	data := []byte("synthetic")
	intent := f.intent(t, data)

	first := f.uploadGlobal(t, intent, data)
	second := f.uploadGlobal(t, intent, data)

	if first.Code != http.StatusCreated ||
		second.Code != first.Code ||
		!bytes.Equal(
			first.Body.Bytes(), second.Body.Bytes(),
		) {

		t.Fatal("cross-token replay failed",
			first.Code, second.Code)
	}

	if second.Header().Get(
		"X-Labio-Idempotent-Replay",
	) != "true" {

		t.Fatal("replay indicator missing")
	}
}

func TestGlobalReauthorizedIntent(t *testing.T) {
	f := newGlobalFixture(t)

	data := []byte("synthetic")
	intent := f.intent(t, data)

	first := f.uploadGlobal(t, intent, data)

	if first.Code != http.StatusCreated {
		t.Fatal("upload failed", first.Body.String())
	}

	intent.IssuedAt -= 60
	intent.ExpiresAt += 60

	second := f.uploadGlobal(t, intent, data)

	if second.Code != http.StatusCreated ||
		second.Header().Get(
			"X-Labio-Idempotent-Replay",
		) != "true" {

		t.Fatal("reauthorization created new operation")
	}
}

func TestGlobalChangedReservation(t *testing.T) {
	f := newGlobalFixture(t)

	data := []byte("synthetic")
	intent := f.intent(t, data)

	first := f.uploadGlobal(t, intent, data)

	if first.Code != http.StatusCreated {
		t.Fatal("upload failed")
	}

	intent.ReservationID = strings.Repeat("ab", 16)

	second := f.uploadGlobal(t, intent, data)

	if second.Code != http.StatusConflict {
		t.Fatal("changed reservation accepted")
	}
}

func TestGlobalChangedPayload(t *testing.T) {
	f := newGlobalFixture(t)

	intent := f.intent(t, []byte("original"))

	response := f.uploadGlobal(
		t, intent, []byte("modified"),
	)

	if response.Code != http.StatusBadRequest {
		t.Fatal("unauthorized digest accepted")
	}
}

func TestGlobalChangedSize(t *testing.T) {
	f := newGlobalFixture(t)

	intent := f.intent(t, []byte("original"))

	response := f.uploadGlobal(
		t, intent, []byte("different-size"),
	)

	if response.Code != http.StatusBadRequest {
		t.Fatal("unauthorized size accepted")
	}
}

func TestGlobalWrongSubject(t *testing.T) {
	f := newGlobalFixture(t)

	data := []byte("synthetic")
	intent := f.intent(t, data)

	intent.Subject = "another-researcher"

	response := f.uploadGlobal(t, intent, data)

	if response.Code != http.StatusUnauthorized {
		t.Fatal("subject isolation failed")
	}
}

func TestGlobalWrongNode(t *testing.T) {
	f := newGlobalFixture(t)

	data := []byte("synthetic")
	intent := f.intent(t, data)

	intent.NodeID = "another-node"

	response := f.uploadGlobal(t, intent, data)

	if response.Code != http.StatusUnauthorized {
		t.Fatal("node isolation failed")
	}
}

func TestGlobalExpiredIntent(t *testing.T) {
	f := newGlobalFixture(t)

	data := []byte("synthetic")
	intent := f.intent(t, data)

	intent.IssuedAt -= 3600
	intent.ExpiresAt = f.now.Unix() - 1

	response := f.uploadGlobal(t, intent, data)

	if response.Code != http.StatusUnauthorized {
		t.Fatal("expired intent accepted")
	}
}

func TestGlobalPersistence(t *testing.T) {
	f := newGlobalFixture(t)

	data := []byte("synthetic")
	intent := f.intent(t, data)

	first := f.uploadGlobal(t, intent, data)

	if first.Code != http.StatusCreated {
		t.Fatal("upload failed")
	}

	reopened, err := globalledger.Open(
		f.root, f.key, f.publicIntent,
	)

	if err != nil {
		t.Fatal(err)
	}

	f.handler, err = WithGlobalOperations(
		f.fixture.handler, reopened,
	)

	if err != nil {
		t.Fatal(err)
	}

	second := f.uploadGlobal(t, intent, data)

	if second.Code != http.StatusCreated ||
		second.Header().Get(
			"X-Labio-Idempotent-Replay",
		) != "true" {

		t.Fatal("persistent global replay failed")
	}
}

func TestGlobalRenewalRetry(t *testing.T) {
	f := newGlobalFixture(t)

	data := []byte("synthetic")

	first := f.uploadGlobal(
		t, f.intent(t, data), data,
	)

	if first.Code != http.StatusCreated {
		t.Fatal("upload failed")
	}

	var metadata objectResponse

	if err := json.Unmarshal(
		first.Body.Bytes(), &metadata,
	); err != nil {
		t.Fatal(err)
	}

	intent := f.intent(t, data)

	intent.Action = operationintent.Renew
	intent.RetentionSeconds = 0

	expiration := metadata.ExpiresAt.
		Add(30 * 24 * time.Hour).
		Truncate(time.Second)

	intent.RenewalExpiresAt = expiration.Unix()

	body, err := json.Marshal(
		retentionRequest{ExpiresAt: expiration},
	)

	if err != nil {
		t.Fatal(err)
	}

	execute := func() *httptest.ResponseRecorder {
		return f.send(
			http.MethodPatch,
			route+"/retention",
			f.token(t, storageauth.Renew),
			f.signed(t, intent),
			"application/json",
			body,
		)
	}

	a := execute()
	b := execute()

	if a.Code != http.StatusOK ||
		b.Code != http.StatusOK ||
		!bytes.Equal(a.Body.Bytes(), b.Body.Bytes()) {

		t.Fatal("renewal replay failed",
			a.Code, a.Body.String(),
			b.Code, b.Body.String())
	}

	if b.Header().Get(
		"X-Labio-Idempotent-Replay",
	) != "true" {

		t.Fatal("renewal executed twice")
	}
}

func TestGlobalUnauthorizedRetention(t *testing.T) {
	f := newGlobalFixture(t)

	data := []byte("synthetic")
	intent := f.intent(t, data)

	request := httptest.NewRequest(
		http.MethodPut,
		route,
		bytes.NewReader(data),
	)

	request.Header.Set(
		"Authorization",
		"Bearer "+f.token(t, storageauth.Write),
	)

	request.Header.Set(
		"X-Labio-Operation-Intent",
		f.signed(t, intent),
	)

	request.Header.Set(
		"Content-Type",
		"application/octet-stream",
	)

	request.Header.Set(
		"X-Labio-Retention-Seconds",
		"86400",
	)

	response := httptest.NewRecorder()

	f.handler.ServeHTTP(response, request)

	if response.Code != http.StatusBadRequest {
		t.Fatal("unauthorized retention accepted")
	}
}
