package remote

// Remote execution remains disabled during development
// of the authorization, isolation and storage layers.
//
// No environment variable or central policy can enable
// new remote work in this experimental build.
func newRemoteJobsEnabled() bool {
	return false
}
