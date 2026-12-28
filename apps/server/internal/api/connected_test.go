package api

import (
	"github.com/BioinformaticaUDESC/labio-server/internal/config"
	"github.com/BioinformaticaUDESC/labio-server/internal/state"
	"net/http/httptest"
	"testing"
)

func TestConnectedAdmin(t *testing.T) {
	c := config.Default()
	c.Profile = "full"
	c.NetworkEnabled = true
	c.DataDir = t.TempDir()
	if e := state.EnsureAdminSecret(c.DataDir); e != nil {
		t.Fatal(e)
	}
	key, e := state.ReadSecret(c.DataDir, "admin.secret")
	if e != nil {
		t.Fatal(e)
	}
	h := Server{Config: c}.Handler()
	for _, v := range []struct {
		method, path, token string
		code                int
	}{{"GET", "/v1/capabilities", "", 200}, {"GET", "/v1/registration", "", 401}, {"POST", "/v1/registration/start", "bad", 401}, {"DELETE", "/v1/registration", "", 401}, {"GET", "/v1/registration", key, 200}, {"PUT", "/v1/resources", key, 403}} {
		r := httptest.NewRequest(v.method, v.path, nil)
		if v.token != "" {
			r.Header.Set("Authorization", "Bearer "+v.token)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != v.code {
			t.Fatalf("%s %s: %d want %d", v.method, v.path, w.Code, v.code)
		}
	}
}
