package objectstore

import (
	"bytes"
	"crypto/sha256"
	"errors"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"
)

func lifecycleFixture(t *testing.T) (
	*Store,
	KeyContext,
	Metadata,
	*time.Time,
) {
	t.Helper()

	store, ctx := storeFixture(t)

	auditKey, err := GenerateKey()

	if err != nil {
		t.Fatal(err)
	}

	if err := store.ConfigureAuditKey(
		auditKey,
	); err != nil {
		t.Fatal(err)
	}

	now := time.Now().UTC().Truncate(
		time.Second,
	)

	store.now = func() time.Time {
		return now
	}

	metadata, err := store.Put(
		ctx,
		bytes.NewReader(
			[]byte("LABIO-SYNTHETIC-OBJECT"),
		),
		30*24*time.Hour,
	)

	if err != nil {
		t.Fatal(err)
	}

	return store, ctx, metadata, &now
}

func TestLifecycleActive(t *testing.T) {
	store, ctx, _, _ := lifecycleFixture(t)

	info, err := store.Lifecycle(ctx, 0)

	if err != nil {
		t.Fatal(err)
	}

	if info.Status != LifecycleActive ||
		!info.RenewalAllowed ||
		info.DeletionEligible {

		t.Fatal("invalid active lifecycle")
	}
}

func TestLifecycleExpiring(t *testing.T) {
	store, ctx, metadata, now :=
		lifecycleFixture(t)

	*now = metadata.ExpiresAt.Add(
		-48 * time.Hour,
	)

	info, err := store.Lifecycle(ctx, 0)

	if err != nil {
		t.Fatal(err)
	}

	if info.Status != LifecycleExpiring ||
		!info.RenewalAllowed ||
		info.DeletionEligible {

		t.Fatal("invalid expiring lifecycle")
	}

	if info.RemainingSeconds != 172800 {
		t.Fatal("incorrect remaining time")
	}
}

func TestLifecycleExpiredBoundary(t *testing.T) {
	store, ctx, metadata, now :=
		lifecycleFixture(t)

	*now = metadata.ExpiresAt

	info, err := store.Lifecycle(ctx, 0)

	if err != nil {
		t.Fatal(err)
	}

	if info.Status != LifecycleExpired ||
		info.RenewalAllowed ||
		!info.DeletionEligible ||
		info.RemainingSeconds != 0 {

		t.Fatal("invalid expired lifecycle")
	}
}

func TestLifecycleCustomWarning(t *testing.T) {
	store, ctx, metadata, now :=
		lifecycleFixture(t)

	*now = metadata.ExpiresAt.Add(
		-48 * time.Hour,
	)

	info, err := store.Lifecycle(
		ctx, 24*time.Hour,
	)

	if err != nil {
		t.Fatal(err)
	}

	if info.Status != LifecycleActive {
		t.Fatal("custom warning ignored")
	}
}

func TestLifecycleInvalidWarning(t *testing.T) {
	store, ctx, _, _ := lifecycleFixture(t)

	for _, warning := range []time.Duration{
		-time.Hour,
		MaxRetention + time.Hour,
	} {
		if _, err := store.Lifecycle(
			ctx, warning,
		); err == nil {
			t.Fatal("invalid warning accepted")
		}
	}
}

func TestLifecycleRenewal(t *testing.T) {
	store, ctx, original, _ :=
		lifecycleFixture(t)

	expiration := original.ExpiresAt.Add(
		90 * 24 * time.Hour,
	)

	renewed, err := store.RenewUntil(
		ctx, expiration,
	)

	if err != nil {
		t.Fatal(err)
	}

	if !renewed.ExpiresAt.Equal(expiration) ||
		!renewed.CreatedAt.Equal(original.CreatedAt) ||
		renewed.SHA256 != original.SHA256 ||
		renewed.Envelope != original.Envelope ||
		renewed.Authentication == original.Authentication {

		t.Fatal("invalid renewal metadata")
	}

	current, err := store.Stat(ctx)

	if err != nil {
		t.Fatal(err)
	}

	if !current.ExpiresAt.Equal(expiration) {
		t.Fatal("renewal not persisted")
	}
}

func TestLifecycleRenewalPreservesCiphertext(
	t *testing.T,
) {
	store, ctx, original, _ :=
		lifecycleFixture(t)

	path := filepath.Join(
		objectDirectory(t, store, ctx),
		"data.enc",
	)

	before, err := os.ReadFile(path)

	if err != nil {
		t.Fatal(err)
	}

	_, err = store.RenewUntil(
		ctx,
		original.ExpiresAt.Add(
			30*24*time.Hour,
		),
	)

	if err != nil {
		t.Fatal(err)
	}

	after, err := os.ReadFile(path)

	if err != nil {
		t.Fatal(err)
	}

	if sha256.Sum256(before) !=
		sha256.Sum256(after) {

		t.Fatal("ciphertext changed during renewal")
	}
}

func TestLifecycleExpiredRenewalRejected(
	t *testing.T,
) {
	store, ctx, original, now :=
		lifecycleFixture(t)

	*now = original.ExpiresAt

	_, err := store.RenewUntil(
		ctx,
		original.ExpiresAt.Add(
			30*24*time.Hour,
		),
	)

	if !errors.Is(err, ErrObjectExpired) {
		t.Fatal("expired object revived")
	}
}

func TestLifecycleShorteningRejected(t *testing.T) {
	store, ctx, original, _ :=
		lifecycleFixture(t)

	for _, expiration := range []time.Time{
		original.ExpiresAt,
		original.ExpiresAt.Add(-time.Hour),
	} {
		if _, err := store.RenewUntil(
			ctx, expiration,
		); err == nil {
			t.Fatal("invalid shortening accepted")
		}
	}
}

func TestLifecycleRetentionLimit(t *testing.T) {
	store, ctx, original, _ :=
		lifecycleFixture(t)

	_, err := store.RenewUntil(
		ctx,
		original.CreatedAt.Add(
			MaxRetention+time.Hour,
		),
	)

	if err == nil {
		t.Fatal("maximum retention exceeded")
	}
}

func TestLifecycleRecoveryAfterRenewal(t *testing.T) {
	store, ctx, original, now :=
		lifecycleFixture(t)

	renewed, err := store.RenewUntil(
		ctx,
		original.ExpiresAt.Add(
			30*24*time.Hour,
		),
	)

	if err != nil {
		t.Fatal(err)
	}

	*now = original.ExpiresAt.Add(
		24 * time.Hour,
	)

	destination := recoveryPath(t)

	recovered, err := store.RecoverToFile(
		ctx, destination,
	)

	if err != nil {
		t.Fatal(err)
	}

	if recovered.SHA256 != original.SHA256 ||
		!recovered.ExpiresAt.Equal(
			renewed.ExpiresAt,
		) {

		t.Fatal("renewed object recovery failed")
	}
}

func TestLifecycleWrongOwnerRejected(t *testing.T) {
	store, ctx, original, _ :=
		lifecycleFixture(t)

	ctx.OwnerID = "another-researcher"

	_, err := store.RenewUntil(
		ctx,
		original.ExpiresAt.Add(
			30*24*time.Hour,
		),
	)

	if !errors.Is(err, ErrObjectNotFound) {
		t.Fatal("incorrect owner accepted")
	}
}

func TestLifecycleConcurrentRenewal(t *testing.T) {
	store, ctx, original, _ :=
		lifecycleFixture(t)

	expiration := original.ExpiresAt.Add(
		30 * 24 * time.Hour,
	)

	var wg sync.WaitGroup

	results := make(chan error, 8)

	for i := 0; i < 8; i++ {
		wg.Add(1)

		go func() {
			defer wg.Done()

			_, err := store.RenewUntil(
				ctx, expiration,
			)

			results <- err
		}()
	}

	wg.Wait()
	close(results)

	successes := 0

	for err := range results {
		if err == nil {
			successes++
		}
	}

	if successes != 1 {
		t.Fatalf(
			"expected one renewal, got %d",
			successes,
		)
	}

	current, err := store.Stat(ctx)

	if err != nil {
		t.Fatal(err)
	}

	if !current.ExpiresAt.Equal(expiration) {
		t.Fatal("concurrent renewal corrupted state")
	}
}

func TestLifecycleExpiredObjectStillStored(
	t *testing.T,
) {
	store, ctx, metadata, now :=
		lifecycleFixture(t)

	*now = metadata.ExpiresAt

	info, err := store.Lifecycle(ctx, 0)

	if err != nil {
		t.Fatal(err)
	}

	if !info.DeletionEligible {
		t.Fatal("expired object not eligible")
	}

	path := filepath.Join(
		objectDirectory(t, store, ctx),
		"data.enc",
	)

	if _, err := os.Stat(path); err != nil {
		t.Fatal(
			"V13.1 must not physically delete objects",
			err,
		)
	}
}
