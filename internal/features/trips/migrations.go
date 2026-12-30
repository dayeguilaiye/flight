package trips

import "github.com/ziyuanhe/flight/internal/platform/database"

// Migrations returns this feature's schema changes for the application-level
// migration coordinator.
func Migrations() []database.Migration {
	return []database.Migration{{
		Name: "trips.0001_departure_minutes",
		SQL: `
CREATE TABLE trips_departure_minutes (
    step_key TEXT PRIMARY KEY,
    minutes INTEGER NOT NULL CHECK (minutes BETWEEN 0 AND 1440),
    updated_at TEXT NOT NULL
);
`,
	}}
}
