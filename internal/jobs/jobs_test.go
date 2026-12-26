package jobs

import "testing"

func TestValidID(t *testing.T) {
	good := []string{"selftest-fastp-20260916T012152Z", "job-123"}
	bad := []string{"", ".", "..", "../x", "a/b"}
	for _, s := range good {
		if !validID(s) {
			t.Fatalf("expected valid: %q", s)
		}
	}
	for _, s := range bad {
		if validID(s) {
			t.Fatalf("expected invalid: %q", s)
		}
	}
}
