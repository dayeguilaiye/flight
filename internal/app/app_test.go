package app

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/ziyuanhe/flight/internal/config"
)

func TestStardewMCPRoute(t *testing.T) {
	const token = "a-test-token-that-is-long-enough-1234"
	application, err := New(context.Background(), config.Config{
		DataDir: t.TempDir(), AdminPassword: "password", MasterKey: "a-master-key-that-is-long-enough", MCPToken: token,
	}, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = application.Close() })

	for _, test := range []struct {
		method, path, authorization string
		status                      int
		want                        string
	}{
		{http.MethodPost, "/api/v1/stardew/mcp", "Bearer " + token, http.StatusOK, `"get_state"`},
		{http.MethodPost, "/api/v1/stardew/mcp", "", http.StatusUnauthorized, "mcp_token_required"},
		{http.MethodGet, "/api/v1/stardew/state", "", http.StatusOK, `"canEdit":false`},
		// The token opens nothing but the MCP endpoint.
		{http.MethodPost, "/api/v1/stardew/tasks", "Bearer " + token, http.StatusUnauthorized, "owner_required"},
	} {
		request := httptest.NewRequest(test.method, test.path, strings.NewReader(`{"jsonrpc":"2.0","id":1,"method":"tools/list"}`))
		request.Header.Set("Content-Type", "application/json")
		request.Header.Set("Accept", "application/json, text/event-stream")
		if test.authorization != "" {
			request.Header.Set("Authorization", test.authorization)
		}
		recorder := httptest.NewRecorder()
		application.server.Handler.ServeHTTP(recorder, request)
		if recorder.Code != test.status || !strings.Contains(recorder.Body.String(), test.want) {
			t.Errorf("%s %s: status = %d body = %s", test.method, test.path, recorder.Code, recorder.Body)
		}
	}
}
