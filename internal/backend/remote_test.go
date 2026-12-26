package backend

import (
	"crypto/sha256"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestUploadRemoteFile(t *testing.T) {
	want := []byte("LABIO object upload\n")
	wantSum := fmt.Sprintf("%x", sha256.Sum256(want))
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPut {
			t.Errorf("method=%s", r.Method)
			http.Error(w, "bad", 405)
			return
		}
		b, _ := io.ReadAll(r.Body)
		if string(b) != string(want) {
			t.Errorf("payload=%q", b)
		}
		if r.Header.Get("X-LABIO-SHA256") != wantSum {
			t.Errorf("sha header=%s", r.Header.Get("X-LABIO-SHA256"))
		}
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()
	dir := t.TempDir()
	path := filepath.Join(dir, "result.txt")
	if err := os.WriteFile(path, want, 0o640); err != nil {
		t.Fatal(err)
	}
	got, err := New("http://unused").UploadRemoteFile(srv.URL, path)
	if err != nil {
		t.Fatal(err)
	}
	if got.SizeBytes != int64(len(want)) || got.SHA256 != wantSum {
		t.Fatalf("bad upload metadata: %+v", got)
	}
}
