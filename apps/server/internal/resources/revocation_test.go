package resources

import (
	"reflect"
	"testing"
)

func TestOwnerRevocationPersists(t *testing.T) {
	dir := t.TempDir()

	owner := authorizedPolicy()

	if err := Save(dir, owner); err != nil {
		t.Fatal(err)
	}

	if err := Save(dir, Policy{}); err != nil {
		t.Fatal(err)
	}

	revoked, err := Load(dir)

	if err != nil {
		t.Fatal(err)
	}

	if !reflect.DeepEqual(revoked, Policy{}) {
		t.Fatal("owner revocation did not persist")
	}

	effective, err := EffectivePolicy(
		revoked,
		&owner,
		authorizationHardware(),
	)

	if err != nil {
		t.Fatal(err)
	}

	if effective.Configured ||
		effective.GPUEnabled ||
		effective.CPUThreads != 0 ||
		effective.MemoryBytes != 0 ||
		effective.StorageBytes != 0 {

		t.Fatal("central policy reactivated revoked authorization")
	}
}
