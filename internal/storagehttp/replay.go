package storagehttp

import (
	"bytes"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"

	"github.com/BioinformaticaUDESC/labio-server/internal/replay"
	"github.com/BioinformaticaUDESC/labio-server/internal/storageauth"
)

// WithReplayProtection wraps the experimental handler.
//
// All mutating requests must pass this wrapper.
// The unwrapped handler must not be exposed.
func WithReplayProtection(
	handler *Handler,
	ledger *replay.Ledger,
) (http.Handler, error) {

	if handler == nil || ledger == nil {
		return nil, errors.New("missing replay configuration")
	}

	return http.HandlerFunc(func(
		w http.ResponseWriter,
		r *http.Request,
	) {
		handler.serveProtected(w, r, ledger)
	}), nil
}

func (h *Handler) serveProtected(
	w http.ResponseWriter,
	r *http.Request,
	ledger *replay.Ledger,
) {
	h.serveHTTP(w, r, ledger, nil)
}

func (h *Handler) protectedMutation(
	w http.ResponseWriter,
	r *http.Request,
	claims storageauth.Claims,
	ledger *replay.Ledger,
	execute func(http.ResponseWriter),
) {
	limit := MaxJSONBytes

	if claims.Permission == storageauth.Write {
		limit = MaxUploadBytes
	}

	if r.ContentLength < 0 {
		fail(w, http.StatusLengthRequired,
			"content length required")
		return
	}

	if r.ContentLength > limit {
		fail(w, http.StatusRequestEntityTooLarge,
			"request exceeds limit")
		return
	}

	if len(r.Header.Values("Content-Type")) > 1 ||
		len(r.Header.Values("X-Labio-Retention-Seconds")) > 1 {

		fail(w, http.StatusBadRequest,
			"ambiguous request headers")
		return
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

	op := replay.Operation{
		TokenID:   claims.TokenID,
		ExpiresAt: claims.ExpiresAt,
		Fingerprint: replay.Fingerprint(
			[]byte(r.Header.Get("Authorization")),
			[]byte(r.Method),
			[]byte(r.URL.Path),
			[]byte(r.Header.Get("Content-Type")),
			[]byte(r.Header.Get("X-Labio-Retention-Seconds")),
			body,
		),
	}

	record, cached, err := ledger.Begin(op, h.now())

	if err != nil {
		switch {
		case errors.Is(err, replay.ErrConflict):
			fail(w, http.StatusConflict,
				"operation identity conflict")

		case errors.Is(err, replay.ErrPending):
			fail(w, http.StatusConflict,
				"operation requires reconciliation")

		case errors.Is(err, replay.ErrInvalid):
			fail(w, http.StatusUnauthorized,
				"operation authorization expired or invalid")

		default:
			fail(w, http.StatusServiceUnavailable,
				"operation ledger unavailable")
		}

		return
	}

	if cached {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("X-Labio-Idempotent-Replay", "true")
		w.WriteHeader(record.HTTPStatus)

		_, _ = w.Write(record.Response)
		return
	}

	r.Body = io.NopCloser(bytes.NewReader(body))

	// Mutating handlers return small JSON responses.
	recorder := httptest.NewRecorder()

	execute(recorder)

	if recorder.Code >= 200 && recorder.Code < 300 {
		if err := ledger.Complete(
			op,
			recorder.Code,
			recorder.Body.Bytes(),
			h.now(),
		); err != nil {

			fail(w, http.StatusServiceUnavailable,
				"operation requires reconciliation")
			return
		}
	}

	// Failed operations remain pending until their
	// side effects have been independently reconciled.
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(recorder.Code)

	_, _ = w.Write(recorder.Body.Bytes())
}
