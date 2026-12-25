package storage

import "testing"

func TestPathWithin(t *testing.T) {
	cases := []struct {
		path, root string
		want       bool
	}{
		{"/mnt/labio", "/mnt", true},
		{"/mnt", "/mnt", true},
		{"/mnt2/labio", "/mnt", false},
		{"/var/lib/labio", "/", true},
	}
	for _, tc := range cases {
		if got := pathWithin(tc.path, tc.root); got != tc.want {
			t.Fatalf("pathWithin(%q,%q)=%v want %v", tc.path, tc.root, got, tc.want)
		}
	}
}

func TestRoleRoundTrip(t *testing.T) {
	dir := t.TempDir()
	roleDir := t.TempDir()
	if _, err := SaveRole(dir, "cache", roleDir); err != nil {
		t.Fatal(err)
	}
	roles, err := LoadRoles(dir)
	if err != nil {
		t.Fatal(err)
	}
	if roles["cache"].Path == "" {
		t.Fatal("cache role was not persisted")
	}
	if err := ClearRole(dir, "cache"); err != nil {
		t.Fatal(err)
	}
	roles, err = LoadRoles(dir)
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := roles["cache"]; ok {
		t.Fatal("cache role was not cleared")
	}
}

func TestInvalidRole(t *testing.T) {
	if _, err := SaveRole(t.TempDir(), "banana", t.TempDir()); err == nil {
		t.Fatal("expected invalid role error")
	}
}

func TestVerifyRejectsUUIDMismatch(t *testing.T) {
	path := t.TempDir()
	st := Verify(Selection{Path: path, FSUUID: "definitely-not-the-current-uuid", Device: "/dev/fake"})
	if st.Ready {
		t.Fatal("expected UUID mismatch to make storage not ready")
	}
}
