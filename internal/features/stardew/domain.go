// Package stardew implements the Stardew Valley companion: Community Center
// progress, a task tree, a clipboard, calendar notes and the in-game date.
// Anyone may read the state; only the instance owner may change it, through the
// site or through the MCP endpoint, which has its own access token. Game
// reference data (bundles, crops) lives in the frontend; the bundle catalog is
// mirrored here for the MCP tools.
package stardew

import (
	"errors"
	"regexp"
	"strings"
	"unicode/utf8"
)

const (
	// DaysPerSeason is the length of every in-game season.
	DaysPerSeason = 28
	// MaxYear bounds the in-game year.
	MaxYear = 999
	// MaxTaskDepth is the deepest allowed task nesting; a root task has depth 1.
	MaxTaskDepth = 6
	// MaxPlayers is how many co-op players a task can be assigned to; they are numbered from 1.
	MaxPlayers = 4
	// MaxTreeNodes bounds how many tasks one task tree request may create.
	MaxTreeNodes = 60
	// Text limits, in characters (runes).
	MaxTitleLength   = 120
	MaxNoteLength    = 500
	MaxLabelLength   = 60
	MaxContentLength = 2000
	maxItemKeyLength = 120
)

// Season is one of the four in-game seasons.
type Season string

const (
	Spring Season = "spring"
	Summer Season = "summer"
	Fall   Season = "fall"
	Winter Season = "winter"
)

func (s Season) valid() bool {
	return s == Spring || s == Summer || s == Fall || s == Winter
}

// Date is the in-game day the save has reached.
type Date struct {
	Year   int    `json:"year"`
	Season Season `json:"season"`
	Day    int    `json:"day"`
}

func (d Date) validate() error {
	if d.Year < 1 || d.Year > MaxYear || !d.Season.valid() || d.Day < 1 || d.Day > DaysPerSeason {
		return errDateInvalid
	}
	return nil
}

// Task is one node of the task tree. ParentID is nil for a root task. A done
// task never has an open descendant. Assignee is the player (1 to MaxPlayers)
// the task was given to, or 0 when it was not given to anyone: such a task
// belongs to whoever the nearest assigned task above it belongs to.
type Task struct {
	ID       int64  `json:"id"`
	ParentID *int64 `json:"parentId"`
	Title    string `json:"title"`
	Done     bool   `json:"done"`
	Assignee int    `json:"assignee"`
}

// Clip is a saved snippet meant to be copied, such as a host address.
type Clip struct {
	ID      int64  `json:"id"`
	Label   string `json:"label"`
	Content string `json:"content"`
}

// Event is a note pinned to a day of a season; it recurs every year.
type Event struct {
	ID     int64  `json:"id"`
	Season Season `json:"season"`
	Day    int    `json:"day"`
	Title  string `json:"title"`
	Note   string `json:"note"`
}

// State is the complete view returned by every stardew endpoint.
type State struct {
	CanEdit   bool     `json:"canEdit"`
	Date      Date     `json:"date"`
	Collected []string `json:"collected"`
	Tasks     []Task   `json:"tasks"`
	Clips     []Clip   `json:"clips"`
	Events    []Event  `json:"events"`
}

// TaskNode is a task to create together with its subtasks, in order. Assignee
// means the same as in Task.
type TaskNode struct {
	Title    string     `json:"title"`
	Assignee int        `json:"assignee"`
	Children []TaskNode `json:"children"`
}

// height is the number of levels in the tree, the node itself included.
func (n TaskNode) height() int {
	deepest := 0
	for _, child := range n.Children {
		deepest = max(deepest, child.height())
	}
	return deepest + 1
}

// TaskPatch changes a task; nil fields are left alone.
type TaskPatch struct {
	Title    *string
	Done     *bool
	Assignee *int
}

// fieldError is a validation failure tied to one request field.
type fieldError struct {
	cause error
	field string
	max   int
}

func (e *fieldError) Error() string { return e.field + ": " + e.cause.Error() }
func (e *fieldError) Unwrap() error { return e.cause }

// Domain errors. The handler maps each to a stable public error code.
var (
	errDateInvalid     = errors.New("date is outside the game calendar")
	errItemKeyInvalid  = errors.New("item key is malformed")
	errTextRequired    = errors.New("text is required")
	errTextTooLong     = errors.New("text is too long")
	errParentMissing   = errors.New("parent task does not exist")
	errTaskTooDeep     = errors.New("task nesting is too deep")
	errAssigneeInvalid = errors.New("assignee is not a player")
	errTreeInvalid     = errors.New("task tree is too deep or too large")
	errNotFound        = errors.New("resource not found")
)

var itemKeyPattern = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*(?:/[a-z0-9]+(?:-[a-z0-9]+)*){2}$`)

// validItemKey reports whether key looks like "room/bundle/item". The site
// owns the catalog, so only the shape is checked here.
func validItemKey(key string) bool {
	return len(key) <= maxItemKeyLength && itemKeyPattern.MatchString(key)
}

// cleanText trims value and enforces max; an empty result is an error when
// required is set.
func cleanText(field, value string, max int, required bool) (string, error) {
	value = strings.TrimSpace(value)
	if value == "" && required {
		return "", &fieldError{cause: errTextRequired, field: field}
	}
	if utf8.RuneCountInString(value) > max {
		return "", &fieldError{cause: errTextTooLong, field: field, max: max}
	}
	return value, nil
}

func cleanClip(label, content string) (Clip, error) {
	label, err := cleanText("label", label, MaxLabelLength, true)
	if err != nil {
		return Clip{}, err
	}
	// Content keeps inner whitespace and newlines: it is copied verbatim.
	content = strings.Trim(content, "\r\n")
	if strings.TrimSpace(content) == "" {
		return Clip{}, &fieldError{cause: errTextRequired, field: "content"}
	}
	if utf8.RuneCountInString(content) > MaxContentLength {
		return Clip{}, &fieldError{cause: errTextTooLong, field: "content", max: MaxContentLength}
	}
	return Clip{Label: label, Content: content}, nil
}

func cleanEvent(event Event) (Event, error) {
	if !event.Season.valid() || event.Day < 1 || event.Day > DaysPerSeason {
		return Event{}, errDateInvalid
	}
	title, err := cleanText("title", event.Title, MaxTitleLength, true)
	if err != nil {
		return Event{}, err
	}
	note, err := cleanText("note", event.Note, MaxNoteLength, false)
	if err != nil {
		return Event{}, err
	}
	event.Title, event.Note = title, note
	return event, nil
}

// cleanTree trims every title in a task tree, checks the assignees and checks
// that the tree fits:
// at most MaxTaskDepth levels including the root, and at most MaxTreeNodes tasks.
func cleanTree(root TaskNode) (TaskNode, error) {
	count := 0
	var clean func(node TaskNode, depth int) (TaskNode, error)
	clean = func(node TaskNode, depth int) (TaskNode, error) {
		count++
		if depth > MaxTaskDepth || count > MaxTreeNodes {
			return TaskNode{}, errTreeInvalid
		}
		title, err := cleanText("title", node.Title, MaxTitleLength, true)
		if err != nil {
			return TaskNode{}, err
		}
		if node.Assignee < 0 || node.Assignee > MaxPlayers {
			return TaskNode{}, errAssigneeInvalid
		}
		cleaned := TaskNode{Title: title, Assignee: node.Assignee, Children: make([]TaskNode, 0, len(node.Children))}
		for _, child := range node.Children {
			child, err := clean(child, depth+1)
			if err != nil {
				return TaskNode{}, err
			}
			cleaned.Children = append(cleaned.Children, child)
		}
		return cleaned, nil
	}
	return clean(root, 1)
}
