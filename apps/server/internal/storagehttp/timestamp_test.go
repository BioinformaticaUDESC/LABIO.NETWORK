package storagehttp

import (
	"encoding/json"
	"net/http"
	"testing"
	"time"
)

func TestGlobalCanonicalTimestamps(t *testing.T) {
	f := newGlobalFixture(t)

	data := []byte("synthetic-timestamp-validation")
	intent := f.intent(t, data)

	response := f.uploadGlobal(t, intent, data)

	if response.Code != http.StatusCreated {
		t.Fatalf(
			"upload failed: %d %s",
			response.Code,
			response.Body.String(),
		)
	}

	var metadata struct {
		CreatedAt time.Time `json:"created_at"`
		ExpiresAt time.Time `json:"expires_at"`
	}

	if err := json.Unmarshal(
		response.Body.Bytes(),
		&metadata,
	); err != nil {
		t.Fatal(err)
	}

	if metadata.CreatedAt.IsZero() ||
		metadata.ExpiresAt.IsZero() {
		t.Fatal("missing timestamps")
	}

	if metadata.CreatedAt.Nanosecond() != 0 ||
		metadata.ExpiresAt.Nanosecond() != 0 {
		t.Fatal("noncanonical timestamps")
	}

	if metadata.CreatedAt.Location() != time.UTC ||
		metadata.ExpiresAt.Location() != time.UTC {
		t.Fatal("timestamps must use UTC")
	}

	expected := metadata.CreatedAt.Add(
		time.Duration(intent.RetentionSeconds) *
			time.Second,
	)

	if !expected.Equal(metadata.ExpiresAt) {
		t.Fatal("retention duration mismatch")
	}
}
