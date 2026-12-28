package stardew

import (
	"context"
	"time"
)

// Service validates companion changes and always answers with the full state.
type Service struct {
	repository Repository
	now        func() time.Time
}

// NewService creates a stardew service.
func NewService(repository Repository) *Service {
	return &Service{repository: repository, now: time.Now}
}

// State loads the complete state for a reader.
func (s *Service) State(ctx context.Context) (State, error) {
	return s.repository.Load(ctx)
}

// SetDate moves the save to an in-game day.
func (s *Service) SetDate(ctx context.Context, date Date) (State, error) {
	if err := date.validate(); err != nil {
		return State{}, err
	}
	return s.after(ctx, s.repository.SetDate(ctx, date))
}

// SetCollected marks or unmarks one bundle item.
func (s *Service) SetCollected(ctx context.Context, key string, collected bool) (State, error) {
	if !validItemKey(key) {
		return State{}, errItemKeyInvalid
	}
	return s.after(ctx, s.repository.SetCollected(ctx, key, collected, s.now()))
}

// AddTask creates a root task, or a subtask when parentID is set.
func (s *Service) AddTask(ctx context.Context, parentID *int64, title string) (State, error) {
	title, err := cleanText("title", title, MaxTitleLength, true)
	if err != nil {
		return State{}, err
	}
	return s.after(ctx, s.repository.CreateTask(ctx, parentID, title, s.now()))
}

// AddTaskTree creates a task with all its subtasks at once, under parentID when
// it is set, and also returns the id of the task at the top of the new tree.
func (s *Service) AddTaskTree(ctx context.Context, parentID *int64, root TaskNode) (int64, State, error) {
	root, err := cleanTree(root)
	if err != nil {
		return 0, State{}, err
	}
	id, err := s.repository.CreateTaskTree(ctx, parentID, root, s.now())
	state, err := s.after(ctx, err)
	return id, state, err
}

// UpdateTask renames a task, changes its completion and/or gives it to a player.
func (s *Service) UpdateTask(ctx context.Context, id int64, patch TaskPatch) (State, error) {
	if patch.Title != nil {
		title, err := cleanText("title", *patch.Title, MaxTitleLength, true)
		if err != nil {
			return State{}, err
		}
		if err := s.repository.RenameTask(ctx, id, title); err != nil {
			return State{}, err
		}
	}
	if patch.Assignee != nil && (*patch.Assignee < 0 || *patch.Assignee > MaxPlayers) {
		return State{}, errAssigneeInvalid
	}
	if patch.Done != nil {
		if err := s.repository.SetTaskDone(ctx, id, *patch.Done); err != nil {
			return State{}, err
		}
	}
	if patch.Assignee != nil {
		if err := s.repository.AssignTask(ctx, id, *patch.Assignee); err != nil {
			return State{}, err
		}
	}
	return s.State(ctx)
}

// DeleteTask removes a task and its subtasks.
func (s *Service) DeleteTask(ctx context.Context, id int64) (State, error) {
	return s.after(ctx, s.repository.DeleteTask(ctx, id))
}

// AddClip saves a clipboard entry.
func (s *Service) AddClip(ctx context.Context, label, content string) (State, error) {
	clip, err := cleanClip(label, content)
	if err != nil {
		return State{}, err
	}
	return s.after(ctx, s.repository.CreateClip(ctx, clip, s.now()))
}

// UpdateClip replaces a clipboard entry.
func (s *Service) UpdateClip(ctx context.Context, id int64, label, content string) (State, error) {
	clip, err := cleanClip(label, content)
	if err != nil {
		return State{}, err
	}
	clip.ID = id
	return s.after(ctx, s.repository.UpdateClip(ctx, clip))
}

// DeleteClip removes a clipboard entry.
func (s *Service) DeleteClip(ctx context.Context, id int64) (State, error) {
	return s.after(ctx, s.repository.DeleteClip(ctx, id))
}

// AddEvent pins a note to a day of a season.
func (s *Service) AddEvent(ctx context.Context, event Event) (State, error) {
	event, err := cleanEvent(event)
	if err != nil {
		return State{}, err
	}
	return s.after(ctx, s.repository.CreateEvent(ctx, event, s.now()))
}

// UpdateEvent replaces a calendar note; event.ID selects it.
func (s *Service) UpdateEvent(ctx context.Context, event Event) (State, error) {
	event, err := cleanEvent(event)
	if err != nil {
		return State{}, err
	}
	return s.after(ctx, s.repository.UpdateEvent(ctx, event))
}

// DeleteEvent removes a calendar note.
func (s *Service) DeleteEvent(ctx context.Context, id int64) (State, error) {
	return s.after(ctx, s.repository.DeleteEvent(ctx, id))
}

func (s *Service) after(ctx context.Context, err error) (State, error) {
	if err != nil {
		return State{}, err
	}
	return s.State(ctx)
}
