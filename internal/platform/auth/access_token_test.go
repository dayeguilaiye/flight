package auth

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestAccessToken(t *testing.T) {
	const secret = "a-test-token-that-is-long-enough-1234"
	for _, test := range []struct {
		name          string
		secret        string
		header, value string
		want          bool
	}{
		{"bearer", secret, "Authorization", "Bearer " + secret, true},
		{"lower-case scheme", secret, "Authorization", "bearer " + secret, true},
		{"extra spaces", secret, "Authorization", "Bearer   " + secret + " ", true},
		{"api key", secret, "X-API-Key", secret, true},
		{"wrong bearer", secret, "Authorization", "Bearer wrong", false},
		{"wrong api key", secret, "X-API-Key", "wrong", false},
		{"scheme only", secret, "Authorization", "Bearer", false},
		{"no scheme", secret, "Authorization", secret, false},
		{"basic", secret, "Authorization", "Basic " + secret, false},
		{"missing", secret, "", "", false},
		{"disabled, missing", "", "", "", false},
		{"disabled, empty bearer", "", "Authorization", "Bearer ", false},
		{"disabled, any key", "", "X-API-Key", secret, false},
	} {
		t.Run(test.name, func(t *testing.T) {
			token := NewAccessToken(test.secret)
			if token.Enabled() != (test.secret != "") {
				t.Fatalf("Enabled() = %v", token.Enabled())
			}
			request := httptest.NewRequest(http.MethodPost, "/", nil)
			if test.header != "" {
				request.Header.Set(test.header, test.value)
			}
			if got := token.Matches(request); got != test.want {
				t.Fatalf("Matches() = %v, want %v", got, test.want)
			}
		})
	}
}
