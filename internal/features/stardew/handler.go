package stardew

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/ziyuanhe/flight/internal/httpapi"
	"github.com/ziyuanhe/flight/internal/platform/auth"
)

const routePrefix = "/api/v1/stardew"

// Handler exposes the companion API under /api/v1/stardew. Reading the state
// is public; every change requires the owner session.
type Handler struct {
	service *Service
	auth    *auth.SessionManager
	now     func() time.Time
}

// NewHandler creates the stardew HTTP handler.
func NewHandler(service *Service, manager *auth.SessionManager) *Handler {
	return &Handler{service: service, auth: manager, now: time.Now}
}

// ServeHTTP routes stardew requests.
func (h *Handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	path := strings.Trim(strings.TrimPrefix(r.URL.Path, routePrefix), "/")
	isOwner := h.auth.IsOwner(r, h.now())
	if path == "state" && r.Method == http.MethodGet {
		h.respond(w, r, isOwner, http.StatusOK, func() (State, error) { return h.service.State(r.Context()) })
		return
	}
	if !isOwner {
		httpapi.WriteError(w, http.StatusUnauthorized, "owner_required", "Owner authentication is required.")
		return
	}

	if path == "tasks/tree" && r.Method == http.MethodPost {
		var request TaskNode
		if decodeJSON(w, r, &request) {
			h.respond(w, r, true, http.StatusCreated, func() (State, error) {
				_, state, err := h.service.AddTaskTree(r.Context(), nil, request)
				return state, err
			})
		}
		return
	}

	collection, idPart, hasID := strings.Cut(path, "/")
	var id int64
	if hasID {
		var ok bool
		if id, ok = parseID(w, idPart); !ok {
			return
		}
	}
	ctx := r.Context()
	switch {
	case path == "date" && r.Method == http.MethodPut:
		var request Date
		if decodeJSON(w, r, &request) {
			h.respond(w, r, true, http.StatusOK, func() (State, error) { return h.service.SetDate(ctx, request) })
		}
	case path == "collected" && r.Method == http.MethodPut:
		var request struct {
			Key       string `json:"key"`
			Collected bool   `json:"collected"`
		}
		if decodeJSON(w, r, &request) {
			h.respond(w, r, true, http.StatusOK, func() (State, error) { return h.service.SetCollected(ctx, request.Key, request.Collected) })
		}

	case path == "tasks" && r.Method == http.MethodPost:
		var request struct {
			Title    string `json:"title"`
			ParentID *int64 `json:"parentId"`
		}
		if decodeJSON(w, r, &request) {
			h.respond(w, r, true, http.StatusCreated, func() (State, error) { return h.service.AddTask(ctx, request.ParentID, request.Title) })
		}
	case collection == "tasks" && hasID && r.Method == http.MethodPatch:
		var request struct {
			Title    *string `json:"title"`
			Done     *bool   `json:"done"`
			Assignee *int    `json:"assignee"`
		}
		if decodeJSON(w, r, &request) {
			h.respond(w, r, true, http.StatusOK, func() (State, error) {
				return h.service.UpdateTask(ctx, id, TaskPatch{Title: request.Title, Done: request.Done, Assignee: request.Assignee})
			})
		}
	case collection == "tasks" && hasID && r.Method == http.MethodDelete:
		h.respond(w, r, true, http.StatusOK, func() (State, error) { return h.service.DeleteTask(ctx, id) })

	case path == "clips" && r.Method == http.MethodPost:
		var request clipRequest
		if decodeJSON(w, r, &request) {
			h.respond(w, r, true, http.StatusCreated, func() (State, error) { return h.service.AddClip(ctx, request.Label, request.Content) })
		}
	case collection == "clips" && hasID && r.Method == http.MethodPut:
		var request clipRequest
		if decodeJSON(w, r, &request) {
			h.respond(w, r, true, http.StatusOK, func() (State, error) { return h.service.UpdateClip(ctx, id, request.Label, request.Content) })
		}
	case collection == "clips" && hasID && r.Method == http.MethodDelete:
		h.respond(w, r, true, http.StatusOK, func() (State, error) { return h.service.DeleteClip(ctx, id) })

	case path == "events" && r.Method == http.MethodPost:
		var request eventRequest
		if decodeJSON(w, r, &request) {
			h.respond(w, r, true, http.StatusCreated, func() (State, error) { return h.service.AddEvent(ctx, request.event(0)) })
		}
	case collection == "events" && hasID && r.Method == http.MethodPut:
		var request eventRequest
		if decodeJSON(w, r, &request) {
			h.respond(w, r, true, http.StatusOK, func() (State, error) { return h.service.UpdateEvent(ctx, request.event(id)) })
		}
	case collection == "events" && hasID && r.Method == http.MethodDelete:
		h.respond(w, r, true, http.StatusOK, func() (State, error) { return h.service.DeleteEvent(ctx, id) })

	default:
		http.NotFound(w, r)
	}
}

type clipRequest struct {
	Label   string `json:"label"`
	Content string `json:"content"`
}

type eventRequest struct {
	Season Season `json:"season"`
	Day    int    `json:"day"`
	Title  string `json:"title"`
	Note   string `json:"note"`
}

func (r eventRequest) event(id int64) Event {
	return Event{ID: id, Season: r.Season, Day: r.Day, Title: r.Title, Note: r.Note}
}

func (h *Handler) respond(w http.ResponseWriter, r *http.Request, canEdit bool, status int, run func() (State, error)) {
	state, err := run()
	if err != nil {
		writeDomainError(w, r, err)
		return
	}
	state.CanEdit = canEdit
	httpapi.WriteJSON(w, status, state)
}

func decodeJSON(w http.ResponseWriter, r *http.Request, target any) bool {
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 32<<10))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(target); err != nil {
		httpapi.WriteError(w, http.StatusBadRequest, "invalid_json", "The request is invalid.")
		return false
	}
	return true
}

func parseID(w http.ResponseWriter, value string) (int64, bool) {
	id, err := strconv.ParseInt(value, 10, 64)
	if err != nil || id < 1 {
		httpapi.WriteError(w, http.StatusBadRequest, "invalid_id", "The resource id is invalid.")
		return 0, false
	}
	return id, true
}

func writeDomainError(w http.ResponseWriter, r *http.Request, err error) {
	var field *fieldError
	switch {
	case errors.Is(err, errNotFound):
		httpapi.WriteError(w, http.StatusNotFound, "not_found", "The resource was not found.")
	case errors.Is(err, errDateInvalid):
		httpapi.WritePublicError(w, http.StatusBadRequest, httpapi.PublicError{
			Code: "stardew_date_invalid", Message: "The date is outside the game calendar.",
			Params: map[string]any{"days": DaysPerSeason},
		})
	case errors.Is(err, errItemKeyInvalid):
		httpapi.WritePublicError(w, http.StatusBadRequest, httpapi.PublicError{Code: "stardew_item_key_invalid", Message: "The item key is malformed.", Field: "key"})
	case errors.Is(err, errAssigneeInvalid):
		httpapi.WritePublicError(w, http.StatusBadRequest, httpapi.PublicError{
			Code: "stardew_assignee_invalid", Message: "The assignee is not a player.", Field: "assignee",
			Params: map[string]any{"max": MaxPlayers},
		})
	case errors.Is(err, errParentMissing):
		httpapi.WritePublicError(w, http.StatusBadRequest, httpapi.PublicError{Code: "stardew_parent_missing", Message: "The parent task does not exist.", Field: "parentId"})
	case errors.Is(err, errTaskTooDeep):
		httpapi.WritePublicError(w, http.StatusBadRequest, httpapi.PublicError{
			Code: "stardew_task_too_deep", Message: "Tasks cannot be nested any deeper.", Field: "parentId",
			Params: map[string]any{"max": MaxTaskDepth},
		})
	case errors.Is(err, errTreeInvalid):
		httpapi.WritePublicError(w, http.StatusBadRequest, httpapi.PublicError{
			Code: "stardew_task_tree_invalid", Message: "The task tree is too deep or has too many tasks.", Field: "children",
			Params: map[string]any{"maxDepth": MaxTaskDepth, "maxNodes": MaxTreeNodes},
		})
	case errors.As(err, &field) && errors.Is(err, errTextRequired):
		httpapi.WritePublicError(w, http.StatusBadRequest, httpapi.PublicError{Code: "stardew_text_required", Message: "This field is required.", Field: field.field})
	case errors.As(err, &field) && errors.Is(err, errTextTooLong):
		httpapi.WritePublicError(w, http.StatusBadRequest, httpapi.PublicError{
			Code: "stardew_text_too_long", Message: "This field is too long.", Field: field.field,
			Params: map[string]any{"max": field.max},
		})
	default:
		slog.ErrorContext(r.Context(), "stardew request failed", "method", r.Method, "path", r.URL.Path, "error", err)
		httpapi.WriteError(w, http.StatusInternalServerError, "internal_error", "The request could not be completed.")
	}
}
