package stardew

import (
	"context"
	"time"
)

// Repository persists the companion's data. Updates and deletes of a missing
// row return errNotFound.
type Repository interface {
	// Load returns everything except State.CanEdit.
	Load(ctx context.Context) (State, error)
	SetDate(ctx context.Context, date Date) error
	SetCollected(ctx context.Context, key string, collected bool, at time.Time) error

	// CreateTask returns errParentMissing or errTaskTooDeep for a bad parent.
	// A new subtask reopens its ancestors.
	CreateTask(ctx context.Context, parentID *int64, title string, at time.Time) error
	// CreateTaskTree adds a task and its descendants in one transaction, keeping
	// the order of the children, and returns the id of the top task. A parent is
	// treated as in CreateTask, with the height of the whole tree counted.
	CreateTaskTree(ctx context.Context, parentID *int64, root TaskNode, at time.Time) (int64, error)
	RenameTask(ctx context.Context, id int64, title string) error
	// SetTaskDone completes a task with its whole subtree, or reopens a task
	// together with its ancestors.
	SetTaskDone(ctx context.Context, id int64, done bool) error
	// AssignTask gives a task to a player, or to nobody with 0.
	AssignTask(ctx context.Context, id int64, assignee int) error
	// DeleteTask removes a task and its subtree.
	DeleteTask(ctx context.Context, id int64) error

	CreateClip(ctx context.Context, clip Clip, at time.Time) error
	UpdateClip(ctx context.Context, clip Clip) error
	DeleteClip(ctx context.Context, id int64) error

	CreateEvent(ctx context.Context, event Event, at time.Time) error
	UpdateEvent(ctx context.Context, event Event) error
	DeleteEvent(ctx context.Context, id int64) error
}
