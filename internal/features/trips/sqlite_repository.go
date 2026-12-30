package trips

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"github.com/ziyuanhe/flight/internal/platform/database"
)

// SQLiteRepository stores departure minutes in the shared SQLite database.
type SQLiteRepository struct {
	db *database.DB
}

// NewSQLiteRepository creates a repository on the shared database handle.
func NewSQLiteRepository(db *database.DB) *SQLiteRepository {
	return &SQLiteRepository{db: db}
}

// List returns every saved key.
func (r *SQLiteRepository) List(ctx context.Context) (Minutes, error) {
	return listMinutes(ctx, r.db)
}

// Save upserts the given keys in one transaction and returns the full map.
func (r *SQLiteRepository) Save(ctx context.Context, minutes Minutes, at time.Time) (Minutes, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, fmt.Errorf("begin transaction: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	updatedAt := at.UTC().Format(time.RFC3339Nano)
	for key, value := range minutes {
		if _, err := tx.ExecContext(ctx, `
INSERT INTO trips_departure_minutes (step_key, minutes, updated_at)
VALUES (?, ?, ?)
ON CONFLICT (step_key) DO UPDATE SET minutes = excluded.minutes, updated_at = excluded.updated_at`,
			key, value, updatedAt); err != nil {
			return nil, fmt.Errorf("upsert departure minutes: %w", err)
		}
	}
	saved, err := listMinutes(ctx, tx)
	if err != nil {
		return nil, err
	}
	if len(saved) > maxSavedKeys {
		return nil, errMinutesInvalid
	}
	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("commit transaction: %w", err)
	}
	return saved, nil
}

// queryer is satisfied by both the database handle and a transaction.
type queryer interface {
	QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error)
}

func listMinutes(ctx context.Context, q queryer) (Minutes, error) {
	rows, err := q.QueryContext(ctx, `SELECT step_key, minutes FROM trips_departure_minutes`)
	if err != nil {
		return nil, fmt.Errorf("list departure minutes: %w", err)
	}
	defer rows.Close()

	minutes := Minutes{}
	for rows.Next() {
		var key string
		var value int
		if err := rows.Scan(&key, &value); err != nil {
			return nil, fmt.Errorf("scan departure minutes: %w", err)
		}
		minutes[key] = value
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate departure minutes: %w", err)
	}
	return minutes, nil
}
