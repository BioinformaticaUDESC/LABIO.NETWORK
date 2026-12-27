package storagehttp

import (
	"errors"
	"net/http"
	"time"
)

const MaxUploadTransportDuration = 5 * time.Minute

// applyUploadReadDeadline limits the transport read
// lifetime to the authorization and experimental
// maximum transfer duration.
func applyUploadReadDeadline(
	w http.ResponseWriter,
	duration time.Duration,
) (func(), error) {

	if duration <= 0 {
		return nil, errors.New("invalid upload duration")
	}

	if duration > MaxUploadTransportDuration {
		duration = MaxUploadTransportDuration
	}

	controller := http.NewResponseController(w)

	err := controller.SetReadDeadline(
		time.Now().Add(duration),
	)

	if errors.Is(err, http.ErrNotSupported) {
		// In-memory test recorders do not implement
		// transport deadlines. Production listeners
		// must independently enforce read timeouts.
		return func() {}, nil
	}

	if err != nil {
		return nil, err
	}

	return func() {
		_ = controller.SetReadDeadline(time.Time{})
	}, nil
}
