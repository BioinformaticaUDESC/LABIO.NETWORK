package config

import "testing"

func TestProfiles(t *testing.T) {
	for _, p := range []string{"paused", "compute", "storage", "full", "bad"} {
		for _, enabled := range []bool{false, true} {
			c := Default()
			c.Profile = p
			c.LocalCompute = enabled
			want := p != "bad" && (!enabled || p == "compute" || p == "full")
			if (c.ValidateProfile() == nil) != want {
				t.Fatalf("profile %s enabled %v", p, enabled)
			}
			if c.ComputeEnabled() != (enabled && (p == "compute" || p == "full")) {
				t.Fatal("compute gate")
			}
		}
	}
	c := Default()
	c.ListenAddress = "0.0.0.0:8787"
	if c.ValidateProfile() == nil {
		t.Fatal("public listener accepted")
	}
}
