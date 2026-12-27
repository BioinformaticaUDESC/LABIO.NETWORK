package storagepilot

import (
	"bytes"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"github.com/BioinformaticaUDESC/labio-server/internal/operationintent"
	"github.com/BioinformaticaUDESC/labio-server/internal/storageauth"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestPersistentHTTP(t *testing.T) {
	dir := t.TempDir()
	root := filepath.Join(dir, "storage")
	key := make([]byte, 32)
	rand.Read(key)
	kp := filepath.Join(dir, "root.key")
	if e := os.WriteFile(kp, key, 0600); e != nil {
		t.Fatal(e)
	}
	a, ap, _ := ed25519.GenerateKey(rand.Reader)
	b, bp, _ := ed25519.GenerateKey(rand.Reader)
	c := Config{Root: root, RootKeyFile: kp, AccessPublicKey: hex.EncodeToString(a), IntentPublicKey: hex.EncodeToString(b), Audience: "node-1"}
	p, e := Open(c)
	if e != nil {
		t.Fatal(e)
	}
	defer func() { p.Close() }()
	if other, e := Open(c); e == nil {
		other.Close()
		t.Fatal("second process admitted")
	}
	now := time.Now().UTC()
	data := []byte("synthetic scientific data for pilot")
	token := func(permission storageauth.Permission, owner string) string {
		id, _ := storageauth.NewTokenID()
		s, e := storageauth.Sign(ap, storageauth.Claims{Version: storageauth.TokenVersion, Issuer: storageauth.Issuer, Audience: c.Audience, Subject: "researcher-1", OwnerID: owner, ProjectID: "project-1", ObjectID: "object-1", Permission: permission, IssuedAt: now.Unix(), NotBefore: now.Unix(), ExpiresAt: now.Add(time.Minute).Unix(), TokenID: id})
		if e != nil {
			t.Fatal(e)
		}
		return s
	}
	op, _ := operationintent.NewOperationID()
	res, _ := operationintent.NewOperationID()
	digest := sha256.Sum256(data)
	intent, e := operationintent.Sign(bp, operationintent.Intent{Version: operationintent.Version, Issuer: operationintent.Issuer, OperationID: op, ReservationID: res, Subject: "researcher-1", OwnerID: "owner-1", ProjectID: "project-1", ObjectID: "object-1", NodeID: c.Audience, Action: operationintent.Upload, ExpectedSHA256: hex.EncodeToString(digest[:]), ExpectedBytes: uint64(len(data)), MaxBytes: 1024, RetentionSeconds: 3600, PricingVersion: "experimental-v1", IssuedAt: now.Unix(), ExpiresAt: now.Add(time.Hour).Unix()})
	if e != nil {
		t.Fatal(e)
	}
	send := func(method, tok string, body []byte) *httptest.ResponseRecorder {
		path := "/v1/storage/objects/owner-1/project-1/object-1"
		if method == http.MethodGet {
			path += "/download"
		}
		r := httptest.NewRequest(method, path, bytes.NewReader(body))
		r.Header.Set("Authorization", "Bearer "+tok)
		r.Header.Set("Content-Type", "application/octet-stream")
		r.Header.Set("X-Labio-Operation-Intent", intent)
		r.Header.Set("X-Labio-Retention-Seconds", "3600")
		w := httptest.NewRecorder()
		p.Handler.ServeHTTP(w, r)
		return w
	}
	if w := send(http.MethodPut, "", data); w.Code != 401 {
		t.Fatal(w.Code, w.Body.String())
	}
	if w := send(http.MethodPut, token(storageauth.Write, "owner-1"), data); w.Code != 201 {
		t.Fatal(w.Code, w.Body.String())
	}
	if e = p.Close(); e != nil {
		t.Fatal(e)
	}
	p, e = Open(c)
	if e != nil {
		t.Fatal(e)
	}
	if w := send(http.MethodGet, token(storageauth.Read, "owner-1"), nil); w.Code != 200 || !bytes.Equal(w.Body.Bytes(), data) {
		t.Fatal(w.Code, w.Body.String())
	}
	if w := send(http.MethodGet, token(storageauth.Read, "owner-2"), nil); w.Code != 401 {
		t.Fatal(w.Code, w.Body.String())
	}
	if w := send(http.MethodPut, token(storageauth.Write, "owner-1"), data); w.Code != 201 || w.Header().Get("X-Labio-Idempotent-Replay") != "true" {
		t.Fatal(w.Code, w.Body.String())
	}
}
