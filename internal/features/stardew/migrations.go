package stardew

import "github.com/ziyuanhe/flight/internal/platform/database"

// Migrations returns this feature's schema changes for the application-level
// migration coordinator.
func Migrations() []database.Migration {
	return []database.Migration{{
		Name: "stardew.0001_initial",
		SQL: `
CREATE TABLE stardew_date (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    year INTEGER NOT NULL,
    season TEXT NOT NULL,
    day INTEGER NOT NULL
);

CREATE TABLE stardew_collected (
    item_key TEXT PRIMARY KEY,
    collected_at TEXT NOT NULL
);

CREATE TABLE stardew_tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    parent_id INTEGER REFERENCES stardew_tasks(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);
CREATE INDEX stardew_tasks_parent_idx ON stardew_tasks(parent_id);

CREATE TABLE stardew_clips (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    label TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE stardew_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    season TEXT NOT NULL,
    day INTEGER NOT NULL,
    title TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);
`,
	}, {
		Name: "stardew.0002_task_assignee",
		// 0 means the task was not given to anyone.
		SQL: `ALTER TABLE stardew_tasks ADD COLUMN assignee INTEGER NOT NULL DEFAULT 0;`,
	}}
}
