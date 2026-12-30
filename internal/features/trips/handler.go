package trips

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/ziyuanhe/flight/internal/httpapi"
	"github.com/ziyuanhe/flight/internal/platform/auth"
)

const departureMinutesPath = "/api/v1/trips/departure-minutes"

// Handler exposes the owner-only trips API under /api/v1/trips.
type Handler struct {
	repository Repository
	auth       *auth.SessionManager
	now        func() time.Time
}

// NewHandler creates the trips HTTP handler.
func NewHandler(repository Repository, manager *auth.SessionManager) *Handler {
	return &Handler{repository: repository, auth: manager, now: time.Now}
}

// ServeHTTP routes trips requests. Every route requires the owner session, and
// the check comes first so that a guest learns nothing about what exists.
func (h *Handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if !h.auth.IsOwner(r, h.now()) {
		httpapi.WriteError(w, http.StatusUnauthorized, "owner_required", "Owner authentication is required.")
		return
	}
	if r.URL.Path != departureMinutesPath {
		httpapi.WriteError(w, http.StatusNotFound, "not_found", "The resource was not found.")
		return
	}
	switch r.Method {
	case http.MethodGet:
		saved, err := h.repository.List(r.Context())
		respond(w, r, saved, err)
	case http.MethodPut:
		h.save(w, r)
	default:
		w.Header().Set("Allow", "GET, PUT")
		httpapi.WriteError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Method not allowed.")
	}
}

func (h *Handler) save(w http.ResponseWriter, r *http.Request) {
	// Raw values let a wrong value type be reported as invalid minutes rather
	// than as malformed JSON.
	var request struct {
		Minutes map[string]json.RawMessage `json:"minutes"`
	}
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&request); err != nil {
		httpapi.WriteError(w, http.StatusBadRequest, "invalid_json", "The request is invalid.")
		return
	}
	minutes, err := parseMinutes(request.Minutes)
	if err != nil {
		respond(w, r, nil, err)
		return
	}
	saved, err := h.repository.Save(r.Context(), minutes, h.now())
	respond(w, r, saved, err)
}

func parseMinutes(raw map[string]json.RawMessage) (Minutes, error) {
	minutes := make(Minutes, len(raw))
	for key, value := range raw {
		// Atoi accepts only plain integers: not 1.5, "11" or null.
		parsed, err := strconv.Atoi(string(value))
		if err != nil {
			return nil, errMinutesInvalid
		}
		minutes[key] = parsed
	}
	return minutes, minutes.validate()
}

func respond(w http.ResponseWriter, r *http.Request, saved Minutes, err error) {
	switch {
	case err == nil:
		httpapi.WriteJSON(w, http.StatusOK, map[string]Minutes{"minutes": saved})
	case errors.Is(err, errMinutesInvalid):
		httpapi.WritePublicError(w, http.StatusBadRequest, httpapi.PublicError{Code: "departure_minutes_invalid", Message: "Departure minutes are invalid.", Field: "minutes"})
	default:
		slog.ErrorContext(r.Context(), "trips request failed", "method", r.Method, "path", r.URL.Path, "error", err)
		httpapi.WriteError(w, http.StatusInternalServerError, "internal_error", "The request could not be completed.")
	}
}
