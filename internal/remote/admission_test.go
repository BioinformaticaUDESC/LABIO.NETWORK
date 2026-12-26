package remote

import "testing"

func TestExperimentalRemoteAdmissionDisabled(t *testing.T) {
	if newRemoteJobsEnabled() {
		t.Fatal("experimental remote admission must remain disabled")
	}
}
