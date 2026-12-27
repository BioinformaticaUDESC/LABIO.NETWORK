package sharing

import (
	"testing"
	"time"
)

func TestAuthorization(t *testing.T) {
	now := time.Now()
	p := Policy{OwnerID: "owner", Consented: true, Mode: Network, Revision: 1}
	a := Principal{UserID: "researcher", Authenticated: true, ValidUntil: now.Add(time.Minute)}
	for _, tc := range []struct {
		name           string
		mode           Mode
		consent, auth  bool
		user           string
		org, groups    []string
		rev            uint64
		expired, allow bool
	}{
		{"network", Network, true, true, "researcher", nil, nil, 1, false, true},
		{"no consent", Network, false, true, "researcher", nil, nil, 1, false, false},
		{"anonymous", Network, true, false, "researcher", nil, nil, 1, false, false},
		{"private", Private, true, true, "researcher", nil, nil, 1, false, false},
		{"owner", Private, true, true, "owner", nil, nil, 1, false, true},
		{"paused owner", Paused, true, true, "owner", nil, nil, 1, false, false},
		{"institution", Institutional, true, true, "researcher", []string{"university"}, nil, 1, false, true},
		{"wrong institution", Institutional, true, true, "researcher", []string{"other"}, nil, 1, false, false},
		{"group", Groups, true, true, "researcher", nil, []string{"lab"}, 1, false, true},
		{"wrong group", Groups, true, true, "researcher", nil, []string{"other"}, 1, false, false},
		{"stale revision", Network, true, true, "researcher", nil, nil, 2, false, false},
		{"expired", Network, true, true, "researcher", nil, nil, 1, true, false},
		{"unknown", Mode("unknown"), true, true, "researcher", nil, nil, 1, false, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			q := p
			q.Mode = tc.mode
			q.Consented = tc.consent
			q.OrganizationID = "university"
			q.GroupIDs = []string{"lab"}
			b := a
			b.Authenticated = tc.auth
			b.UserID = tc.user
			b.OrganizationIDs = tc.org
			b.GroupIDs = tc.groups
			if tc.expired {
				b.ValidUntil = now
			}
			if (q.Authorize(b, tc.rev, now) == nil) != tc.allow {
				t.Fatal("unexpected decision")
			}
		})
	}
}
