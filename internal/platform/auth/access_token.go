package auth

import (
	"crypto/sha256"
	"crypto/subtle"
	"net/http"
	"strings"
)

// AccessToken guards one machine-facing endpoint with a fixed secret. It is
// separate from the owner session on purpose: a leaked token opens only the
// endpoint it was made for.
type AccessToken struct {
	enabled bool
	digest  [sha256.Size]byte
}

// NewAccessToken creates a token check; an empty secret disables it.
func NewAccessToken(secret string) *AccessToken {
	return &AccessToken{enabled: secret != "", digest: sha256.Sum256([]byte(secret))}
}

// Enabled reports whether a secret is configured.
func (t *AccessToken) Enabled() bool {
	return t.enabled
}

// Matches reports whether the request carries the secret, either as
// "Authorization: Bearer <secret>" or as "X-API-Key: <secret>". It is always
// false when no secret is configured.
func (t *AccessToken) Matches(r *http.Request) bool {
	if !t.enabled {
		return false
	}
	scheme, credentials, _ := strings.Cut(r.Header.Get("Authorization"), " ")
	if strings.EqualFold(scheme, "Bearer") && t.equals(strings.TrimSpace(credentials)) {
		return true
	}
	return t.equals(r.Header.Get("X-API-Key"))
}

// equals compares digests so that neither the length nor the content of the
// secret leaks through timing.
func (t *AccessToken) equals(attempt string) bool {
	attempted := sha256.Sum256([]byte(attempt))
	return subtle.ConstantTimeCompare(attempted[:], t.digest[:]) == 1
}
