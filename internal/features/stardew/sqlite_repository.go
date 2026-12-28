package stardew

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"github.com/ziyuanhe/flight/internal/platform/database"
)

// SQLiteRepository stores companion data in the shared SQLite database.
type SQLiteRepository struct {
	db *database.DB
}

// NewSQLiteRepository creates a repository on the shared database handle.
func NewSQLiteRepository(db *database.DB) *SQLiteRepository {
	return &SQLiteRepository{db: db}
}

// seasonOrder sorts events in calendar order.
const seasonOrder = `CASE season WHEN 'spring' THEN 0 WHEN 'summer' THEN 1 WHEN 'fall' THEN 2 ELSE 3 END`

// Load reads the whole state. A save that never set a date starts on
// Spring 1 of year 1.
func (r *SQLiteRepository) Load(ctx context.Context) (State, error) {
	state := State{
		Date:      Date{Year: 1, Season: Spring, Day: 1},
		Collected: []string{},
		Tasks:     []Task{},
		Clips:     []Clip{},
		Events:    []Event{},
	}

	var season string
	err := r.db.QueryRowContext(ctx, `SELECT year, season, day FROM stardew_date WHERE id = 1`).Scan(&state.Date.Year, &season, &state.Date.Day)
	if err == nil {
		state.Date.Season = Season(season)
	} else if !errors.Is(err, sql.ErrNoRows) {
		return State{}, fmt.Errorf("load date: %w", err)
	}

	err = r.each(ctx, `SELECT item_key FROM stardew_collected ORDER BY item_key`, func(rows *sql.Rows) error {
		var key string
		if err := rows.Scan(&key); err != nil {
			return err
		}
		state.Collected = append(state.Collected, key)
		return nil
	})
	if err != nil {
		return State{}, fmt.Errorf("load collected items: %w", err)
	}

	err = r.each(ctx, `SELECT id, parent_id, title, done, assignee FROM stardew_tasks ORDER BY id`, func(rows *sql.Rows) error {
		var task Task
		var parentID sql.NullInt64
		if err := rows.Scan(&task.ID, &parentID, &task.Title, &task.Done, &task.Assignee); err != nil {
			return err
		}
		if parentID.Valid {
			task.ParentID = &parentID.Int64
		}
		state.Tasks = append(state.Tasks, task)
		return nil
	})
	if err != nil {
		return State{}, fmt.Errorf("load tasks: %w", err)
	}

	err = r.each(ctx, `SELECT id, label, content FROM stardew_clips ORDER BY id`, func(rows *sql.Rows) error {
		var clip Clip
		if err := rows.Scan(&clip.ID, &clip.Label, &clip.Content); err != nil {
			return err
		}
		state.Clips = append(state.Clips, clip)
		return nil
	})
	if err != nil {
		return State{}, fmt.Errorf("load clips: %w", err)
	}

	err = r.each(ctx, `SELECT id, season, day, title, note FROM stardew_events ORDER BY `+seasonOrder+`, day, id`, func(rows *sql.Rows) error {
		var event Event
		var season string
		if err := rows.Scan(&event.ID, &season, &event.Day, &event.Title, &event.Note); err != nil {
			return err
		}
		event.Season = Season(season)
		state.Events = append(state.Events, event)
		return nil
	})
	if err != nil {
		return State{}, fmt.Errorf("load events: %w", err)
	}
	return state, nil
}

// SetDate stores the in-game date.
func (r *SQLiteRepository) SetDate(ctx context.Context, date Date) error {
	_, err := r.db.ExecContext(ctx, `
INSERT INTO stardew_date (id, year, season, day) VALUES (1, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET year = excluded.year, season = excluded.season, day = excluded.day`,
		date.Year, string(date.Season), date.Day)
	if err != nil {
		return fmt.Errorf("set date: %w", err)
	}
	return nil
}

// SetCollected marks or unmarks a bundle item. Both directions are idempotent.
func (r *SQLiteRepository) SetCollected(ctx context.Context, key string, collected bool, at time.Time) error {
	var err error
	if collected {
		_, err = r.db.ExecContext(ctx, `INSERT INTO stardew_collected (item_key, collected_at) VALUES (?, ?) ON CONFLICT(item_key) DO NOTHING`, key, formatTime(at))
	} else {
		_, err = r.db.ExecContext(ctx, `DELETE FROM stardew_collected WHERE item_key = ?`, key)
	}
	if err != nil {
		return fmt.Errorf("set collected: %w", err)
	}
	return nil
}

// ancestorsOf selects a task and every task above it.
const ancestorsOf = `
WITH RECURSIVE chain(id, parent_id) AS (
    SELECT id, parent_id FROM stardew_tasks WHERE id = ?
    UNION ALL
    SELECT t.id, t.parent_id FROM stardew_tasks t JOIN chain c ON t.id = c.parent_id
)`

// subtreeOf selects a task and every task below it.
const subtreeOf = `
WITH RECURSIVE subtree(id) AS (
    SELECT id FROM stardew_tasks WHERE id = ?
    UNION ALL
    SELECT t.id FROM stardew_tasks t JOIN subtree s ON t.parent_id = s.id
)`

// CreateTask adds a root task or a subtask.
func (r *SQLiteRepository) CreateTask(ctx context.Context, parentID *int64, title string, at time.Time) error {
	return r.inTx(ctx, func(tx *sql.Tx) error {
		if parentID != nil {
			if err := openParent(ctx, tx, *parentID, 1); err != nil {
				return err
			}
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO stardew_tasks (parent_id, title, created_at) VALUES (?, ?, ?)`, parentID, title, formatTime(at)); err != nil {
			return fmt.Errorf("create task: %w", err)
		}
		return nil
	})
}

// openParent checks that a tree of the given height fits under a task and
// reopens that task and its ancestors: a new open subtask means the tasks above
// it are open again.
func openParent(ctx context.Context, tx *sql.Tx, parentID int64, height int) error {
	var depth int
	if err := tx.QueryRowContext(ctx, ancestorsOf+` SELECT COUNT(*) FROM chain`, parentID).Scan(&depth); err != nil {
		return fmt.Errorf("measure task depth: %w", err)
	}
	if depth == 0 {
		return errParentMissing
	}
	if depth+height > MaxTaskDepth {
		return errTaskTooDeep
	}
	if _, err := tx.ExecContext(ctx, ancestorsOf+` UPDATE stardew_tasks SET done = 0 WHERE id IN (SELECT id FROM chain)`, parentID); err != nil {
		return fmt.Errorf("reopen ancestors: %w", err)
	}
	return nil
}

// CreateTaskTree adds a whole task tree; ids increase in depth-first order.
func (r *SQLiteRepository) CreateTaskTree(ctx context.Context, parentID *int64, root TaskNode, at time.Time) (int64, error) {
	created := formatTime(at)
	var rootID int64
	err := r.inTx(ctx, func(tx *sql.Tx) error {
		if parentID != nil {
			if err := openParent(ctx, tx, *parentID, root.height()); err != nil {
				return err
			}
		}
		var insert func(parentID *int64, node TaskNode) (int64, error)
		insert = func(parentID *int64, node TaskNode) (int64, error) {
			result, err := tx.ExecContext(ctx, `INSERT INTO stardew_tasks (parent_id, title, assignee, created_at) VALUES (?, ?, ?, ?)`, parentID, node.Title, node.Assignee, created)
			if err != nil {
				return 0, fmt.Errorf("create task tree: %w", err)
			}
			id, err := result.LastInsertId()
			if err != nil {
				return 0, fmt.Errorf("create task tree: %w", err)
			}
			for _, child := range node.Children {
				if _, err := insert(&id, child); err != nil {
					return 0, err
				}
			}
			return id, nil
		}
		var err error
		rootID, err = insert(parentID, root)
		return err
	})
	if err != nil {
		return 0, err
	}
	return rootID, nil
}

// RenameTask changes a task's title.
func (r *SQLiteRepository) RenameTask(ctx context.Context, id int64, title string) error {
	return r.execOne(ctx, "rename task", `UPDATE stardew_tasks SET title = ? WHERE id = ?`, title, id)
}

// SetTaskDone completes a subtree or reopens a task and its ancestors.
func (r *SQLiteRepository) SetTaskDone(ctx context.Context, id int64, done bool) error {
	query := ancestorsOf + ` UPDATE stardew_tasks SET done = 0 WHERE id IN (SELECT id FROM chain)`
	if done {
		query = subtreeOf + ` UPDATE stardew_tasks SET done = 1 WHERE id IN (SELECT id FROM subtree)`
	}
	return r.execOne(ctx, "set task done", query, id)
}

// DeleteTask removes a task; the foreign key cascade removes its subtree.
func (r *SQLiteRepository) AssignTask(ctx context.Context, id int64, assignee int) error {
	return r.execOne(ctx, "assign task", `UPDATE stardew_tasks SET assignee = ? WHERE id = ?`, assignee, id)
}

func (r *SQLiteRepository) DeleteTask(ctx context.Context, id int64) error {
	return r.execOne(ctx, "delete task", `DELETE FROM stardew_tasks WHERE id = ?`, id)
}

// CreateClip adds a clipboard entry.
func (r *SQLiteRepository) CreateClip(ctx context.Context, clip Clip, at time.Time) error {
	if _, err := r.db.ExecContext(ctx, `INSERT INTO stardew_clips (label, content, created_at) VALUES (?, ?, ?)`, clip.Label, clip.Content, formatTime(at)); err != nil {
		return fmt.Errorf("create clip: %w", err)
	}
	return nil
}

// UpdateClip replaces a clipboard entry's label and content.
func (r *SQLiteRepository) UpdateClip(ctx context.Context, clip Clip) error {
	return r.execOne(ctx, "update clip", `UPDATE stardew_clips SET label = ?, content = ? WHERE id = ?`, clip.Label, clip.Content, clip.ID)
}

// DeleteClip removes a clipboard entry.
func (r *SQLiteRepository) DeleteClip(ctx context.Context, id int64) error {
	return r.execOne(ctx, "delete clip", `DELETE FROM stardew_clips WHERE id = ?`, id)
}

// CreateEvent adds a calendar note.
func (r *SQLiteRepository) CreateEvent(ctx context.Context, event Event, at time.Time) error {
	if _, err := r.db.ExecContext(ctx, `INSERT INTO stardew_events (season, day, title, note, created_at) VALUES (?, ?, ?, ?, ?)`,
		string(event.Season), event.Day, event.Title, event.Note, formatTime(at)); err != nil {
		return fmt.Errorf("create event: %w", err)
	}
	return nil
}

// UpdateEvent replaces a calendar note.
func (r *SQLiteRepository) UpdateEvent(ctx context.Context, event Event) error {
	return r.execOne(ctx, "update event", `UPDATE stardew_events SET season = ?, day = ?, title = ?, note = ? WHERE id = ?`,
		string(event.Season), event.Day, event.Title, event.Note, event.ID)
}

// DeleteEvent removes a calendar note.
func (r *SQLiteRepository) DeleteEvent(ctx context.Context, id int64) error {
	return r.execOne(ctx, "delete event", `DELETE FROM stardew_events WHERE id = ?`, id)
}

// execOne runs a statement that must change at least one row.
func (r *SQLiteRepository) execOne(ctx context.Context, operation, query string, args ...any) error {
	result, err := r.db.ExecContext(ctx, query, args...)
	if err != nil {
		return fmt.Errorf("%s: %w", operation, err)
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return fmt.Errorf("%s: %w", operation, err)
	}
	if affected == 0 {
		return errNotFound
	}
	return nil
}

func (r *SQLiteRepository) each(ctx context.Context, query string, scan func(*sql.Rows) error) error {
	rows, err := r.db.QueryContext(ctx, query)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		if err := scan(rows); err != nil {
			return err
		}
	}
	return rows.Err()
}

func (r *SQLiteRepository) inTx(ctx context.Context, fn func(*sql.Tx) error) error {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin transaction: %w", err)
	}
	if err := fn(tx); err != nil {
		_ = tx.Rollback()
		return err
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit transaction: %w", err)
	}
	return nil
}

func formatTime(value time.Time) string {
	return value.UTC().Format(time.RFC3339Nano)
}
