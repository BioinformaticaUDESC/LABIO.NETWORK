package remote

import "testing"

func TestStorePersistsMapping(t *testing.T) {
	dir := t.TempDir()
	s, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	if err := s.Put(Mapping{RemoteJobID: "r1", LocalJobID: "l1", Accepted: true}); err != nil {
		t.Fatal(err)
	}
	s2, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	got, ok := s2.Get("r1")
	if !ok || got.LocalJobID != "l1" || !got.Accepted {
		t.Fatalf("unexpected: %#v %v", got, ok)
	}
}
