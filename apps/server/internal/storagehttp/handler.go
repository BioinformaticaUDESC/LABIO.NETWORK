package storagehttp

import (
	"crypto/ed25519"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/BioinformaticaUDESC/labio-server/internal/globalledger"
	"github.com/BioinformaticaUDESC/labio-server/internal/objectstore"
	"github.com/BioinformaticaUDESC/labio-server/internal/replay"
	"github.com/BioinformaticaUDESC/labio-server/internal/storageauth"
)

const (
	MaxUploadBytes int64 = 64 * 1024 * 1024
	MaxJSONBytes   int64 = 4096
)

type Handler struct {
	capacity           *CapacityConfig
	store              *objectstore.Store
	publicKey          ed25519.PublicKey
	audience           string
	temporaryDirectory string
	now                func() time.Time
	slots              chan struct{}
}

type retentionRequest struct {
	ExpiresAt time.Time `json:"expires_at"`
}

type objectResponse struct {
	OwnerID        string    `json:"owner_id"`
	ProjectID      string    `json:"project_id"`
	ObjectID       string    `json:"object_id"`
	CreatedAt      time.Time `json:"created_at"`
	ExpiresAt      time.Time `json:"expires_at"`
	PlaintextBytes uint64    `json:"plaintext_bytes"`
	EncryptedBytes uint64    `json:"encrypted_bytes"`
	SHA256         string    `json:"sha256"`
}

func publicMetadata(
	metadata objectstore.Metadata,
) objectResponse {
	return objectResponse{
		OwnerID:        metadata.Context.OwnerID,
		ProjectID:      metadata.Context.ProjectID,
		ObjectID:       metadata.Context.ObjectID,
		CreatedAt:      metadata.CreatedAt,
		ExpiresAt:      metadata.ExpiresAt,
		PlaintextBytes: metadata.PlaintextBytes,
		EncryptedBytes: metadata.EncryptedBytes,
		SHA256:         metadata.SHA256,
	}
}

func New(
	store *objectstore.Store,
	publicKey ed25519.PublicKey,
	audience string,
	temporaryDirectory string,
) (*Handler, error) {

	if store == nil ||
		len(publicKey) != ed25519.PublicKeySize ||
		audience == "" ||
		!filepath.IsAbs(temporaryDirectory) {

		return nil, errors.New(
			"invalid storage HTTP configuration",
		)
	}

	info, err := os.Lstat(temporaryDirectory)

	if err != nil {
		return nil, err
	}

	if !info.IsDir() ||
		info.Mode().Perm() != 0700 {

		return nil, errors.New(
			"temporary directory must be private",
		)
	}

	return &Handler{
		store: store,
		publicKey: append(
			ed25519.PublicKey(nil), publicKey...,
		),
		audience:           audience,
		temporaryDirectory: temporaryDirectory,
		now:                time.Now,
		slots:              make(chan struct{}, 2),
	}, nil
}

func respond(
	w http.ResponseWriter,
	status int,
	value any,
) {
	w.Header().Set(
		"Content-Type", "application/json",
	)

	w.WriteHeader(status)

	_ = json.NewEncoder(w).Encode(value)
}

func fail(
	w http.ResponseWriter,
	status int,
	message string,
) {
	respond(w, status, map[string]string{
		"error": message,
	})
}

func storeError(
	w http.ResponseWriter,
	err error,
) {
	switch {
	case errors.Is(err, objectstore.ErrObjectNotFound):
		fail(w, http.StatusNotFound, "object not found")

	case errors.Is(err, objectstore.ErrObjectExpired):
		fail(w, http.StatusGone, "object expired")

	case errors.Is(err, objectstore.ErrObjectDeleted):
		fail(w, http.StatusGone, "object retired")

	case errors.Is(err, os.ErrNotExist):
		fail(w, http.StatusNotFound, "object not found")

	default:
		fail(w, http.StatusInternalServerError,
			"storage operation failed")
	}
}

func permissionFor(
	method, action string,
) (storageauth.Permission, bool) {

	switch {
	case method == http.MethodPut && action == "":
		return storageauth.Write, true

	case method == http.MethodGet && action == "":
		return storageauth.Stat, true

	case method == http.MethodGet && action == "download":
		return storageauth.Read, true

	case method == http.MethodPatch && action == "retention":
		return storageauth.Renew, true

	case method == http.MethodGet && action == "lifecycle":
		return storageauth.Lifecycle, true

	case method == http.MethodGet && action == "audit":
		return storageauth.Audit, true

	default:
		return "", false
	}
}

func (h *Handler) ServeHTTP(
	w http.ResponseWriter,
	r *http.Request,
) {
	h.serveHTTP(w, r, nil, nil)
}

func (h *Handler) serveHTTP(
	w http.ResponseWriter,
	r *http.Request,
	ledger *replay.Ledger,
	global *globalledger.Ledger,
) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Referrer-Policy", "no-referrer")

	const prefix = "/v1/storage/objects/"

	if !strings.HasPrefix(r.URL.Path, prefix) {
		fail(w, http.StatusNotFound, "route not found")
		return
	}

	// Reject encoded path variants and query parameters.
	if r.URL.RawPath != "" || r.URL.RawQuery != "" {
		fail(w, http.StatusBadRequest, "invalid route")
		return
	}

	parts := strings.Split(
		strings.TrimPrefix(r.URL.Path, prefix), "/",
	)

	if len(parts) != 3 && len(parts) != 4 {
		fail(w, http.StatusNotFound, "route not found")
		return
	}

	action := ""

	if len(parts) == 4 {
		action = parts[3]

		if action == "" {
			fail(w, http.StatusNotFound, "route not found")
			return
		}
	}

	permission, ok := permissionFor(
		r.Method, action,
	)

	if !ok {
		fail(w, http.StatusMethodNotAllowed,
			"operation not allowed")
		return
	}

	ctx := objectstore.KeyContext{
		OwnerID:   parts[0],
		ProjectID: parts[1],
		ObjectID:  parts[2],
	}

	headers := r.Header.Values("Authorization")

	if len(headers) != 1 ||
		!strings.HasPrefix(headers[0], "Bearer ") {

		fail(w, http.StatusUnauthorized,
			"authorization required")
		return
	}

	token := strings.TrimPrefix(
		headers[0], "Bearer ",
	)

	claims, err := storageauth.Verify(
		h.publicKey,
		token,
		storageauth.Request{
			Audience:   h.audience,
			OwnerID:    ctx.OwnerID,
			ProjectID:  ctx.ProjectID,
			ObjectID:   ctx.ObjectID,
			Permission: permission,
		},
		h.now(),
	)

	if err != nil {
		fail(w, http.StatusUnauthorized,
			"authorization denied")
		return
	}

	select {
	case h.slots <- struct{}{}:
		defer func() { <-h.slots }()

	default:
		fail(w, http.StatusServiceUnavailable,
			"storage busy")
		return
	}

	if r.Context().Err() != nil {
		return
	}

	if global != nil &&
		(permission == storageauth.Write ||
			permission == storageauth.Renew) {

		h.globalMutation(w, r, claims, ctx, global)
		return
	}

	if ledger != nil &&
		(permission == storageauth.Write ||
			permission == storageauth.Renew) {

		h.protectedMutation(
			w, r, claims, ledger,
			func(target http.ResponseWriter) {
				if permission == storageauth.Write {
					h.upload(target, r, ctx)
				} else {
					h.renew(target, r, ctx)
				}
			},
		)

		return
	}

	switch permission {
	case storageauth.Write:
		h.upload(w, r, ctx)

	case storageauth.Read:
		h.download(w, r, ctx)

	case storageauth.Stat:
		metadata, err := h.store.Stat(ctx)

		if err != nil {
			storeError(w, err)
			return
		}

		respond(w, http.StatusOK,
			publicMetadata(metadata))

	case storageauth.Renew:
		h.renew(w, r, ctx)

	case storageauth.Lifecycle:
		info, err := h.store.Lifecycle(ctx, 0)

		if err != nil {
			storeError(w, err)
			return
		}

		respond(w, http.StatusOK, info)

	case storageauth.Audit:
		receipt, err := h.store.DeletionRecord(ctx)

		if err != nil {
			storeError(w, err)
			return
		}

		respond(w, http.StatusOK, receipt)
	}
}

func (h *Handler) upload(
	w http.ResponseWriter,
	r *http.Request,
	ctx objectstore.KeyContext,
) {
	if r.Header.Get("Content-Type") !=
		"application/octet-stream" {

		fail(w, http.StatusUnsupportedMediaType,
			"binary upload required")
		return
	}

	if r.ContentLength < 0 {
		fail(w, http.StatusLengthRequired,
			"content length required")
		return
	}

	if r.ContentLength > MaxUploadBytes {
		fail(w, http.StatusRequestEntityTooLarge,
			"upload exceeds experimental limit")
		return
	}

	retention := time.Duration(0)

	if value := r.Header.Get(
		"X-Labio-Retention-Seconds",
	); value != "" {

		seconds, err := strconv.ParseInt(
			value, 10, 64,
		)

		if err != nil ||
			seconds < int64(
				objectstore.MinRetention/time.Second,
			) ||
			seconds > int64(
				objectstore.MaxRetention/time.Second,
			) {

			fail(w, http.StatusBadRequest,
				"invalid retention")
			return
		}

		retention = time.Duration(seconds) * time.Second
	}

	r.Body = http.MaxBytesReader(
		w, r.Body, MaxUploadBytes,
	)

	defer r.Body.Close()

	// Buffer only bounded experimental uploads.
	// Verify complete request before object publication.
	data, err := io.ReadAll(r.Body)

	if err != nil {
		var tooLarge *http.MaxBytesError

		if errors.As(err, &tooLarge) {
			fail(w, http.StatusRequestEntityTooLarge,
				"upload exceeds limit")
		} else {
			fail(w, http.StatusBadRequest,
				"incomplete upload")
		}

		return
	}

	defer clear(data)

	if int64(len(data)) != r.ContentLength ||
		r.Context().Err() != nil {

		fail(w, http.StatusBadRequest,
			"incomplete upload")
		return
	}

	metadata, err := h.store.Put(
		ctx,
		&byteReader{data: data},
		retention,
	)

	if err != nil {
		storeError(w, err)
		return
	}

	respond(w, http.StatusCreated,
		publicMetadata(metadata))
}

type byteReader struct {
	data   []byte
	offset int
}

func (r *byteReader) Read(p []byte) (int, error) {
	if r.offset >= len(r.data) {
		return 0, io.EOF
	}

	n := copy(p, r.data[r.offset:])
	r.offset += n

	return n, nil
}

func (h *Handler) download(
	w http.ResponseWriter,
	r *http.Request,
	ctx objectstore.KeyContext,
) {
	directory, err := os.MkdirTemp(
		h.temporaryDirectory, "recovery-",
	)

	if err != nil {
		fail(w, http.StatusInternalServerError,
			"recovery unavailable")
		return
	}

	destination := filepath.Join(
		directory, "payload",
	)

	defer os.Remove(directory)
	defer os.Remove(destination)

	metadata, err := h.store.RecoverToFile(
		ctx, destination,
	)

	if err != nil {
		storeError(w, err)
		return
	}

	file, err := os.Open(destination)

	if err != nil {
		fail(w, http.StatusInternalServerError,
			"recovery unavailable")
		return
	}

	defer file.Close()

	if r.Context().Err() != nil {
		return
	}

	w.Header().Set(
		"Content-Type",
		"application/octet-stream",
	)

	w.Header().Set(
		"Content-Disposition",
		`attachment; filename="labio-object.bin"`,
	)

	w.Header().Set(
		"Content-Length",
		strconv.FormatUint(metadata.PlaintextBytes, 10),
	)

	w.Header().Set(
		"X-Labio-SHA256", metadata.SHA256,
	)

	w.WriteHeader(http.StatusOK)

	_, _ = io.Copy(w, file)
}

func (h *Handler) renew(
	w http.ResponseWriter,
	r *http.Request,
	ctx objectstore.KeyContext,
) {
	if r.Header.Get("Content-Type") !=
		"application/json" {

		fail(w, http.StatusUnsupportedMediaType,
			"JSON required")
		return
	}

	r.Body = http.MaxBytesReader(
		w, r.Body, MaxJSONBytes,
	)

	defer r.Body.Close()

	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()

	var request retentionRequest

	if err := decoder.Decode(&request); err != nil {
		fail(w, http.StatusBadRequest,
			"invalid retention request")
		return
	}

	var extra any

	if err := decoder.Decode(&extra); err != io.EOF {
		fail(w, http.StatusBadRequest,
			"invalid retention request")
		return
	}

	if request.ExpiresAt.IsZero() {
		fail(w, http.StatusBadRequest,
			"expiration required")
		return
	}

	metadata, err := h.store.RenewUntil(
		ctx, request.ExpiresAt,
	)

	if err != nil {
		storeError(w, err)
		return
	}

	respond(w, http.StatusOK,
		publicMetadata(metadata))
}
