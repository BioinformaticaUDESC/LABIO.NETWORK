package storagehttp

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"time"

	"github.com/BioinformaticaUDESC/labio-server/internal/globalledger"
	"github.com/BioinformaticaUDESC/labio-server/internal/objectstore"
	"github.com/BioinformaticaUDESC/labio-server/internal/operationintent"
	"github.com/BioinformaticaUDESC/labio-server/internal/replay"
	"github.com/BioinformaticaUDESC/labio-server/internal/storageauth"
)

// WithGlobalOperations is the experimental strict
// HTTP entrypoint. All mutations require both an
// access capability and a signed operation intent.
func WithGlobalOperations(
	handler *Handler,
	ledger *globalledger.Ledger,
) (http.Handler, error) {

	if handler == nil || ledger == nil {
		return nil, errors.New("missing global operation configuration")
	}

	return http.HandlerFunc(func(
		w http.ResponseWriter,
		r *http.Request,
	) {
		handler.serveHTTP(w, r, nil, ledger)
	}), nil
}

func (h *Handler) globalMutation(
	w http.ResponseWriter,
	r *http.Request,
	claims storageauth.Claims,
	ctx objectstore.KeyContext,
	ledger *globalledger.Ledger,
) {

	headers := r.Header.Values("X-Labio-Operation-Intent")

	if len(headers) != 1 {
		fail(w, http.StatusUnauthorized,
			"signed operation intent required")
		return
	}

	action := operationintent.Upload
	limit := MaxUploadBytes

	if claims.Permission == storageauth.Renew {
		action = operationintent.Renew
		limit = MaxJSONBytes
	}

	authorization, err := ledger.Authorize(
		headers[0],
		operationintent.Scope{
			Subject:   claims.Subject,
			OwnerID:   ctx.OwnerID,
			ProjectID: ctx.ProjectID,
			ObjectID:  ctx.ObjectID,
			NodeID:    h.audience,
			Action:    action,
		},
		h.now(),
	)

	if err != nil {
		fail(w, http.StatusUnauthorized,
			"operation intent denied")
		return
	}

	intent := authorization.Intent()

	// Global uploads use the verified streaming path.
	// Renewal requests retain their bounded JSON path.
	if action == operationintent.Upload {
		h.globalStreamingUpload(
			w, r, claims, ctx, ledger, authorization,
		)
		return
	}

	if r.ContentLength < 0 {
		fail(w, http.StatusLengthRequired,
			"content length required")
		return
	}

	if r.ContentLength > limit {
		fail(w, http.StatusRequestEntityTooLarge,
			"request exceeds experimental limit")
		return
	}

	if len(r.Header.Values("Content-Type")) != 1 ||
		len(r.Header.Values("X-Labio-Retention-Seconds")) > 1 {

		fail(w, http.StatusBadRequest,
			"ambiguous request headers")
		return
	}

	if action == operationintent.Upload {
		if r.Header.Get("Content-Type") !=
			"application/octet-stream" {

			fail(w, http.StatusUnsupportedMediaType,
				"binary upload required")
			return
		}

		if uint64(r.ContentLength) != intent.ExpectedBytes {
			fail(w, http.StatusBadRequest,
				"unauthorized payload size")
			return
		}
	} else {
		if r.Header.Get("Content-Type") != "application/json" {
			fail(w, http.StatusUnsupportedMediaType,
				"JSON required")
			return
		}
	}

	original := r.Body
	defer original.Close()

	body, err := io.ReadAll(
		io.LimitReader(original, limit+1),
	)

	if err != nil ||
		int64(len(body)) != r.ContentLength ||
		int64(len(body)) > limit ||
		r.Context().Err() != nil {

		fail(w, http.StatusBadRequest,
			"invalid request body")
		return
	}

	defer clear(body)

	var expiration time.Time

	if action == operationintent.Upload {

		retention := intent.RetentionSeconds

		if supplied := r.Header.Get(
			"X-Labio-Retention-Seconds",
		); supplied != "" {

			retention, err = strconv.ParseInt(
				supplied, 10, 64,
			)

			if err != nil {
				fail(w, http.StatusBadRequest,
					"invalid retention")
				return
			}
		}

		digest := sha256.Sum256(body)

		if err := intent.CheckUpload(
			uint64(len(body)),
			hex.EncodeToString(digest[:]),
			retention,
		); err != nil {

			fail(w, http.StatusBadRequest,
				"payload differs from signed intent")
			return
		}

	} else {

		decoder := json.NewDecoder(bytes.NewReader(body))
		decoder.DisallowUnknownFields()

		var request retentionRequest

		if err := decoder.Decode(&request); err != nil {
			fail(w, http.StatusBadRequest,
				"invalid renewal request")
			return
		}

		var extra any

		if err := decoder.Decode(&extra); err != io.EOF {
			fail(w, http.StatusBadRequest,
				"invalid renewal request")
			return
		}

		expiration = request.ExpiresAt

		if expiration.IsZero() ||
			expiration.Nanosecond() != 0 ||
			expiration.Unix() != intent.RenewalExpiresAt {

			fail(w, http.StatusBadRequest,
				"unauthorized renewal expiration")
			return
		}
	}

	// Recheck both authorization lifetimes after
	// receiving and validating the request body.
	now := h.now()

	if now.Unix() >= claims.ExpiresAt ||
		now.Unix() >= intent.ExpiresAt ||
		r.Context().Err() != nil {

		fail(w, http.StatusUnauthorized,
			"authorization expired")
		return
	}

	record, cached, err := ledger.Begin(
		authorization, now,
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
		w.Header().Set(
			"Content-Type", "application/json",
		)

		w.Header().Set(
			"X-Labio-Idempotent-Replay", "true",
		)

		w.Header().Set(
			"X-Labio-Operation-ID", intent.OperationID,
		)

		w.WriteHeader(record.HTTPStatus)
		_, _ = w.Write(record.Response)
		return
	}

	recorder := httptest.NewRecorder()

	if action == operationintent.Upload {

		metadata, err := h.store.Put(
			ctx,
			bytes.NewReader(body),
			time.Duration(intent.RetentionSeconds)*
				time.Second,
		)

		if err != nil {
			storeError(recorder, err)
		} else {
			respond(
				recorder,
				http.StatusCreated,
				publicMetadata(metadata),
			)
		}

	} else {

		metadata, err := h.store.Stat(ctx)

		if err != nil {
			storeError(recorder, err)

		} else if err := intent.CheckRenewal(
			metadata.PlaintextBytes,
			metadata.SHA256,
			expiration,
		); err != nil {

			fail(recorder, http.StatusConflict,
				"object differs from signed intent")

		} else {

			renewed, err := h.store.RenewUntil(
				ctx, expiration,
			)

			if err != nil {
				storeError(recorder, err)
			} else {
				respond(
					recorder,
					http.StatusOK,
					publicMetadata(renewed),
				)
			}
		}
	}

	if recorder.Code >= 200 && recorder.Code < 300 {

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
	}

	w.Header().Set(
		"Content-Type", "application/json",
	)

	w.Header().Set(
		"X-Labio-Operation-ID", intent.OperationID,
	)

	w.WriteHeader(recorder.Code)
	_, _ = w.Write(recorder.Body.Bytes())
}
