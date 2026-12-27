package storagehttp

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"time"

	"github.com/BioinformaticaUDESC/labio-server/internal/capacity"
	"github.com/BioinformaticaUDESC/labio-server/internal/globalledger"
	"github.com/BioinformaticaUDESC/labio-server/internal/objectstore"
	"github.com/BioinformaticaUDESC/labio-server/internal/operationintent"
	"github.com/BioinformaticaUDESC/labio-server/internal/replay"
	"github.com/BioinformaticaUDESC/labio-server/internal/storageauth"
)

const MaxGlobalUploadBytes int64 = int64(objectstore.MaxVerifiedObjectBytes)

func uploadDeadline(
	claims storageauth.Claims,
	intent operationintent.Intent,
) time.Time {

	deadline := time.Unix(claims.ExpiresAt, 0)

	signedDeadline := time.Unix(intent.ExpiresAt, 0)

	if signedDeadline.Before(deadline) {
		deadline = signedDeadline
	}

	return deadline
}

// Verify a completed-operation retry without buffering
// the complete request body or modifying the object.
func verifyRetryStream(
	ctx context.Context,
	source io.Reader,
	expected uint64,
	digest string,
) error {

	if source == nil ||
		expected > objectstore.MaxVerifiedObjectBytes {
		return objectstore.ErrStreamSize
	}

	hash := sha256.New()

	buffer := make([]byte, 256*1024)
	defer clear(buffer)

	reader := io.LimitReader(
		source, int64(expected)+1,
	)

	var total uint64

	for {
		if err := ctx.Err(); err != nil {
			return err
		}

		n, err := reader.Read(buffer)

		if n > 0 {
			total += uint64(n)

			if total > expected {
				return objectstore.ErrStreamSize
			}

			_, _ = hash.Write(buffer[:n])
		}

		if err == io.EOF {
			break
		}

		if err != nil {
			return err
		}

		if n == 0 {
			return io.ErrNoProgress
		}
	}

	if err := ctx.Err(); err != nil {
		return err
	}

	if total != expected {
		return objectstore.ErrStreamSize
	}

	if hex.EncodeToString(hash.Sum(nil)) != digest {
		return objectstore.ErrStreamDigest
	}

	return nil
}

func (h *Handler) globalStreamingUpload(
	w http.ResponseWriter,
	r *http.Request,
	claims storageauth.Claims,
	ctx objectstore.KeyContext,
	ledger *globalledger.Ledger,
	authorization globalledger.Authorization,
) {

	intent := authorization.Intent()

	if r.Body == nil {
		fail(w, http.StatusBadRequest,
			"missing upload body")
		return
	}

	defer r.Body.Close()

	if r.ContentLength < 0 {
		fail(w, http.StatusLengthRequired,
			"content length required")
		return
	}

	if r.ContentLength > MaxGlobalUploadBytes {
		fail(w, http.StatusRequestEntityTooLarge,
			"upload exceeds experimental limit")
		return
	}

	if uint64(r.ContentLength) != intent.ExpectedBytes ||
		uint64(r.ContentLength) > intent.MaxBytes {

		fail(w, http.StatusBadRequest,
			"unauthorized payload size")
		return
	}

	if len(r.Header.Values("Content-Type")) != 1 ||
		r.Header.Get("Content-Type") !=
			"application/octet-stream" {

		fail(w, http.StatusUnsupportedMediaType,
			"binary upload required")
		return
	}

	if len(r.Header.Values(
		"X-Labio-Retention-Seconds",
	)) > 1 {
		fail(w, http.StatusBadRequest,
			"ambiguous retention header")
		return
	}

	retention := intent.RetentionSeconds

	if supplied := r.Header.Get(
		"X-Labio-Retention-Seconds",
	); supplied != "" {

		value, err := strconv.ParseInt(
			supplied, 10, 64,
		)

		if err != nil || value != retention {
			fail(w, http.StatusBadRequest,
				"unauthorized retention")
			return
		}
	}

	deadline := uploadDeadline(claims, intent)

	if !h.now().Before(deadline) {
		fail(w, http.StatusUnauthorized,
			"authorization expired")
		return
	}

	duration := deadline.Sub(h.now())

	releaseDeadline, err := applyUploadReadDeadline(
		w, duration,
	)

	if err != nil {
		fail(w, http.StatusServiceUnavailable,
			"upload transport unavailable")
		return
	}

	defer releaseDeadline()

	if duration > MaxUploadTransportDuration {
		duration = MaxUploadTransportDuration
	}

	// The transport must enforce read deadlines.
	// Context cancellation alone cannot interrupt
	// every arbitrary blocked reader.
	requestContext, cancel := context.WithTimeout(
		r.Context(),
		duration,
	)
	defer cancel()

	record, cached, err := ledger.Begin(
		authorization, h.now(),
	)

	if err != nil {
		switch {
		case errors.Is(err, replay.ErrConflict):
			fail(w, http.StatusConflict,
				"global operation conflict")

		case errors.Is(err, replay.ErrPending):
			fail(w, http.StatusConflict,
				"operation requires reconciliation")

		case errors.Is(err, operationintent.ErrExpired):
			fail(w, http.StatusUnauthorized,
				"operation intent expired")

		default:
			fail(w, http.StatusServiceUnavailable,
				"global ledger unavailable")
		}

		return
	}

	if cached {
		err := verifyRetryStream(
			requestContext,
			r.Body,
			intent.ExpectedBytes,
			intent.ExpectedSHA256,
		)

		if err != nil {
			fail(w, http.StatusBadRequest,
				"retry payload differs from signed intent")
			return
		}

		if !h.now().Before(deadline) {
			fail(w, http.StatusUnauthorized,
				"authorization expired")
			return
		}

		w.Header().Set(
			"Content-Type", "application/json",
		)

		w.Header().Set(
			"X-Labio-Idempotent-Replay", "true",
		)

		w.Header().Set(
			"X-Labio-Operation-ID",
			intent.OperationID,
		)

		w.WriteHeader(record.HTTPStatus)
		_, _ = w.Write(record.Response)
		return
	}

	var reservation capacity.Reservation
	if h.capacity != nil {
		reservation, err = h.reserveUpload(intent)
		if err != nil {
			if errors.Is(err, capacity.ErrQuota) || errors.Is(err, capacity.ErrInsufficient) {
				fail(w, http.StatusInsufficientStorage, "storage capacity denied")
			} else {
				fail(w, http.StatusServiceUnavailable, "reservation unavailable")
			}
			return
		}
	}
	metadata, err := h.store.PutVerified(
		requestContext,
		ctx,
		r.Body,
		time.Duration(retention)*time.Second,
		objectstore.UploadExpectation{
			Bytes:           intent.ExpectedBytes,
			SHA256:          intent.ExpectedSHA256,
			AuthorizedUntil: deadline,
		},
	)

	if err != nil {
		switch {
		case errors.Is(err, objectstore.ErrStreamSize),
			errors.Is(err, objectstore.ErrStreamDigest):

			fail(w, http.StatusBadRequest,
				"payload differs from signed intent")

		case errors.Is(err, objectstore.ErrStreamAuthorization),
			errors.Is(err, context.DeadlineExceeded):

			fail(w, http.StatusUnauthorized,
				"upload authorization expired")

		case errors.Is(err, objectstore.ErrObjectExists):
			fail(w, http.StatusConflict,
				"object already exists")

		case errors.Is(err, context.Canceled):
			fail(w, http.StatusRequestTimeout,
				"upload cancelled")

		default:
			storeError(w, err)
		}

		// Leave the operation pending.
		// Do not silently retry a mutation whose
		// durable publication state may be uncertain.
		return
	}

	// Keep the full conservative allowance charged until deletion reconciliation exists.
	if h.capacity != nil {
		if err := h.capacity.Ledger.Commit(reservation.ID, reservation.ReservedBytes, h.now()); err != nil {
			fail(w, http.StatusServiceUnavailable, "capacity reconciliation required")
			return
		}
	}
	recorder := httptest.NewRecorder()

	respond(
		recorder,
		http.StatusCreated,
		publicMetadata(metadata),
	)

	if err := ledger.Complete(
		authorization,
		recorder.Code,
		recorder.Body.Bytes(),
		h.now(),
	); err != nil {

		fail(w, http.StatusServiceUnavailable,
			"operation requires reconciliation")
		return
	}

	w.Header().Set(
		"Content-Type", "application/json",
	)

	w.Header().Set(
		"X-Labio-Operation-ID",
		intent.OperationID,
	)

	w.WriteHeader(recorder.Code)
	_, _ = w.Write(recorder.Body.Bytes())
}
