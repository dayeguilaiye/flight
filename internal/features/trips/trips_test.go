package trips

import (
	"context"
	"encoding/json"
	"fmt"
	"maps"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/ziyuanhe/flight/internal/httpapi"
	"github.com/ziyuanhe/flight/internal/platform/auth"
	"github.com/ziyuanhe/flight/internal/platform/database"
)

// All durations in this file are made up; see the package comment.

func newTestHandler(t *testing.T) (*Handler, *http.Cookie, *database.DB) {
	t.Helper()
	ctx := context.Background()
	db, err := database.Open(ctx, t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	if err := database.ApplyMigrations(ctx, db, Migrations()); err != nil {
		t.Fatal(err)
	}
	manager := auth.NewSessionManager("password", "master-key-for-tests")
	recorder := httptest.NewRecorder()
	manager.SetOwnerCookieSecure(recorder, time.Now(), false)
	cookies := recorder.Result().Cookies()
	if len(cookies) == 0 {
		t.Fatal("owner cookie was not set")
	}
	return NewHandler(NewSQLiteRepository(db), manager), cookies[0], db
}

// serve also checks that no response, successful or not, may be cached.
func serve(t *testing.T, handler http.Handler, cookie *http.Cookie, method, path, body string) *httptest.ResponseRecorder {
	t.Helper()
	request := httptest.NewRequest(method, path, strings.NewReader(body))
	if cookie != nil {
		request.AddCookie(cookie)
	}
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	if got := recorder.Header().Get("Cache-Control"); got != "no-store" {
		t.Fatalf("%s %s Cache-Control = %q", method, path, got)
	}
	return recorder
}

func wantMinutes(t *testing.T, recorder *httptest.ResponseRecorder, want Minutes) {
	t.Helper()
	var payload struct {
		Minutes Minutes `json:"minutes"`
	}
	if err := json.Unmarshal(recorder.Body.Bytes(), &payload); err != nil {
		t.Fatal(err)
	}
	if recorder.Code != http.StatusOK || !maps.Equal(payload.Minutes, want) {
		t.Fatalf("status = %d body = %s, want minutes %v", recorder.Code, recorder.Body, want)
	}
}

func wantError(t *testing.T, recorder *httptest.ResponseRecorder, status int, code, field string) {
	t.Helper()
	var payload struct {
		Error httpapi.PublicError `json:"error"`
	}
	if err := json.Unmarshal(recorder.Body.Bytes(), &payload); err != nil {
		t.Fatal(err)
	}
	if recorder.Code != status || payload.Error.Code != code || payload.Error.Field != field || payload.Error.Message == "" {
		t.Fatalf("status = %d body = %s, want %d %s field %q", recorder.Code, recorder.Body, status, code, field)
	}
}

// entries builds a body with count distinct keys under one prefix.
func entries(prefix string, count int) string {
	parts := make([]string, count)
	for i := range parts {
		parts[i] = fmt.Sprintf(`"%s/%d":11`, prefix, i)
	}
	return `{"minutes":{` + strings.Join(parts, ",") + `}}`
}

func TestHandlerRequiresOwner(t *testing.T) {
	handler, cookie, _ := newTestHandler(t)
	wantMinutes(t, serve(t, handler, cookie, http.MethodPut, departureMinutesPath, `{"minutes":{"a/b":11}}`), Minutes{"a/b": 11})

	for _, request := range []struct{ method, path, body string }{
		{http.MethodGet, departureMinutesPath, ""},
		{http.MethodPut, departureMinutesPath, `{"minutes":{"a/b":22}}`},
		{http.MethodPut, departureMinutesPath, `not json`},
		{http.MethodDelete, departureMinutesPath, ""},
		{http.MethodGet, "/api/v1/trips/other", ""},
	} {
		wantError(t, serve(t, handler, nil, request.method, request.path, request.body), http.StatusUnauthorized, "owner_required", "")
	}
	wantMinutes(t, serve(t, handler, cookie, http.MethodGet, departureMinutesPath, ""), Minutes{"a/b": 11})
}

func TestHandlerSavesAndMerges(t *testing.T) {
	handler, cookie, _ := newTestHandler(t)

	recorder := serve(t, handler, cookie, http.MethodGet, departureMinutesPath, "")
	if recorder.Code != http.StatusOK || recorder.Body.String() != "{\"minutes\":{}}\n" {
		t.Fatalf("empty state = %d %s", recorder.Code, recorder.Body)
	}

	first := Minutes{"ctu-fly/go/taxi": 11, "tfu-pickup/after": 22}
	wantMinutes(t, serve(t, handler, cookie, http.MethodPut, departureMinutesPath, `{"minutes":{"ctu-fly/go/taxi":11,"tfu-pickup/after":22}}`), first)
	wantMinutes(t, serve(t, handler, cookie, http.MethodGet, departureMinutesPath, ""), first)

	merged := Minutes{"ctu-fly/go/taxi": 33, "tfu-pickup/after": 22, "a/b/c/d": 0, "a/b": 1440}
	wantMinutes(t, serve(t, handler, cookie, http.MethodPut, departureMinutesPath, `{"minutes":{"ctu-fly/go/taxi":33,"a/b/c/d":0,"a/b":1440}}`), merged)
	wantMinutes(t, serve(t, handler, cookie, http.MethodGet, departureMinutesPath, ""), merged)
}

func TestHandlerValidation(t *testing.T) {
	const invalid = "departure_minutes_invalid"
	longestKey := "a/" + strings.Repeat("b", maxKeyLength-2)
	cases := []struct {
		name, body string
		// code is empty when the body must be accepted.
		code string
	}{
		{"malformed", `{"minutes":`, "invalid_json"},
		{"unknown field", `{"minutes":{"a/b":11},"extra":1}`, "invalid_json"},
		{"body too large", `{"minutes":{"a/b":11` + strings.Repeat(" ", 16<<10) + `}}`, "invalid_json"},
		{"missing minutes", `{}`, invalid},
		{"null minutes", `{"minutes":null}`, invalid},
		{"no entries", `{"minutes":{}}`, invalid},
		{"most entries", entries("a", maxEntriesPerSave), ""},
		{"too many entries", entries("a", maxEntriesPerSave+1), invalid},
		{"one segment", `{"minutes":{"a":11}}`, invalid},
		{"five segments", `{"minutes":{"a/b/c/d/e":11}}`, invalid},
		{"empty segment", `{"minutes":{"a//b":11}}`, invalid},
		{"trailing slash", `{"minutes":{"a/b/":11}}`, invalid},
		{"upper case", `{"minutes":{"a/B":11}}`, invalid},
		{"underscore", `{"minutes":{"a/b_c":11}}`, invalid},
		{"leading hyphen", `{"minutes":{"a/-b":11}}`, invalid},
		{"double hyphen", `{"minutes":{"a/b--c":11}}`, invalid},
		{"trailing newline", `{"minutes":{"a/b\n":11}}`, invalid},
		{"longest key", `{"minutes":{"` + longestKey + `":11}}`, ""},
		{"key too long", `{"minutes":{"` + longestKey + `b":11}}`, invalid},
		{"negative", `{"minutes":{"a/b":-1}}`, invalid},
		{"over a day", `{"minutes":{"a/b":1441}}`, invalid},
		{"fraction", `{"minutes":{"a/b":1.5}}`, invalid},
		{"string", `{"minutes":{"a/b":"11"}}`, invalid},
		{"null value", `{"minutes":{"a/b":null}}`, invalid},
		{"one bad entry", `{"minutes":{"a/b":11,"a/c":-1}}`, invalid},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			handler, cookie, _ := newTestHandler(t)
			recorder := serve(t, handler, cookie, http.MethodPut, departureMinutesPath, tc.body)
			if tc.code == "" {
				if recorder.Code != http.StatusOK {
					t.Fatalf("status = %d body = %s", recorder.Code, recorder.Body)
				}
				return
			}
			field := ""
			if tc.code == invalid {
				field = "minutes"
			}
			wantError(t, recorder, http.StatusBadRequest, tc.code, field)
			wantMinutes(t, serve(t, handler, cookie, http.MethodGet, departureMinutesPath, ""), Minutes{})
		})
	}
}

func TestHandlerCapsSavedKeys(t *testing.T) {
	handler, cookie, _ := newTestHandler(t)
	for batch := range maxSavedKeys / maxEntriesPerSave {
		recorder := serve(t, handler, cookie, http.MethodPut, departureMinutesPath, entries(fmt.Sprintf("batch-%d", batch), maxEntriesPerSave))
		if recorder.Code != http.StatusOK {
			t.Fatalf("batch %d = %d %s", batch, recorder.Code, recorder.Body)
		}
	}

	// The new key does not fit, so the overwrite beside it must roll back too.
	recorder := serve(t, handler, cookie, http.MethodPut, departureMinutesPath, `{"minutes":{"batch-0/0":22,"one/more":22}}`)
	wantError(t, recorder, http.StatusBadRequest, "departure_minutes_invalid", "minutes")

	// Overwriting alone still works when the table is full.
	recorder = serve(t, handler, cookie, http.MethodPut, departureMinutesPath, `{"minutes":{"batch-0/1":33}}`)
	var payload struct {
		Minutes Minutes `json:"minutes"`
	}
	if err := json.Unmarshal(recorder.Body.Bytes(), &payload); err != nil {
		t.Fatal(err)
	}
	if recorder.Code != http.StatusOK || len(payload.Minutes) != maxSavedKeys || payload.Minutes["batch-0/0"] != 11 || payload.Minutes["batch-0/1"] != 33 {
		t.Fatalf("status = %d, %d keys, batch-0/0 = %d, batch-0/1 = %d", recorder.Code, len(payload.Minutes), payload.Minutes["batch-0/0"], payload.Minutes["batch-0/1"])
	}
}

func TestHandlerRejectsOtherRoutes(t *testing.T) {
	handler, cookie, _ := newTestHandler(t)
	for _, method := range []string{http.MethodPost, http.MethodDelete} {
		recorder := serve(t, handler, cookie, method, departureMinutesPath, `{}`)
		wantError(t, recorder, http.StatusMethodNotAllowed, "method_not_allowed", "")
		if got := recorder.Header().Get("Allow"); got != "GET, PUT" {
			t.Fatalf("Allow = %q", got)
		}
	}
	wantError(t, serve(t, handler, cookie, http.MethodGet, "/api/v1/trips/other", ""), http.StatusNotFound, "not_found", "")
}

func TestHandlerHidesInternalFailure(t *testing.T) {
	handler, cookie, db := newTestHandler(t)
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	wantError(t, serve(t, handler, cookie, http.MethodGet, departureMinutesPath, ""), http.StatusInternalServerError, "internal_error", "")
	wantError(t, serve(t, handler, cookie, http.MethodPut, departureMinutesPath, `{"minutes":{"a/b":11}}`), http.StatusInternalServerError, "internal_error", "")
}
