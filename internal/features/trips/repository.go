package trips

import (
	"context"
	"time"
)

// Repository persists departure minutes.
type Repository interface {
	// List returns every saved key; the map is empty, never nil, without data.
	List(ctx context.Context) (Minutes, error)
	// Save upserts the given keys atomically, keeps all others, and returns the
	// full saved map. It returns errMinutesInvalid, saving nothing, when the
	// result would exceed maxSavedKeys.
	Save(ctx context.Context, minutes Minutes, at time.Time) (Minutes, error)
}
