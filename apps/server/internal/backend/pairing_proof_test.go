package backend

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestPairingProofHeader(t *testing.T) {
	proof := strings.Repeat("a", 64)
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer "+proof || strings.Contains(r.URL.RawQuery, proof) {
			t.Error("proof must only travel in authorization header")
		}
		w.Write([]byte(`{"status":"pending"}`))
	}))
	defer s.Close()
	r, e := New(s.URL).RegisterStatus("device", "code", proof)
	if e != nil || r.Status != "pending" {
		t.Fatal(r, e)
	}
}
