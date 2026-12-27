package api

import (
	"github.com/BioinformaticaUDESC/labio-server/internal/config"
	"net/http/httptest"
	"testing"
)

func TestStorageProfileBlocksCompute(t *testing.T) {
	c := config.Default()
	c.Profile = "storage"
	c.DataDir = t.TempDir()
	h := Server{Config: c}.Handler()
	for _, p := range []string{"/v1/containers/fastp/pull", "/v1/self-test/fastp", "/v1/registration/start", "/v1/registration/poll"} {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("POST", p, nil))
		if w.Code != 403 {
			t.Fatalf("%s: %d", p, w.Code)
		}
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("GET", "/v1/capabilities", nil))
	if w.Code != 200 {
		t.Fatal(w.Code)
	}
}
