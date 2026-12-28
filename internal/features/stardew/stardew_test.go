package stardew

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/ziyuanhe/flight/internal/httpapi"
	"github.com/ziyuanhe/flight/internal/platform/auth"
	"github.com/ziyuanhe/flight/internal/platform/database"
)

func newTestService(t *testing.T) *Service {
	t.Helper()
	ctx := context.Background()
	db, err := database.Open(ctx, t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	if err := database.ApplyMigrations(ctx, db, Migrations()); err != nil {
		t.Fatal(err)
	}
	return NewService(NewSQLiteRepository(db))
}

func TestValidItemKey(t *testing.T) {
	cases := map[string]bool{
		"crafts-room/spring-foraging/wild-horseradish": true,
		"vault/vault-2500/gold-2500":                   true,
		"crafts-room/spring-foraging":                  false,
		"crafts-room/spring-foraging/a/b":              false,
		"Crafts/x/y":                                   false,
		"a//b":                                         false,
		"a/b/c-":                                       false,
		"a/b/" + strings.Repeat("c", 200):              false,
		"":                                             false,
	}
	for key, want := range cases {
		if got := validItemKey(key); got != want {
			t.Errorf("validItemKey(%q) = %v, want %v", key, got, want)
		}
	}
}

func TestDateValidation(t *testing.T) {
	cases := []struct {
		date Date
		ok   bool
	}{
		{Date{Year: 1, Season: Spring, Day: 1}, true},
		{Date{Year: 3, Season: Winter, Day: 28}, true},
		{Date{Year: 1, Season: Spring, Day: 29}, false},
		{Date{Year: 1, Season: Spring, Day: 0}, false},
		{Date{Year: 0, Season: Spring, Day: 1}, false},
		{Date{Year: 1, Season: "monsoon", Day: 1}, false},
	}
	for _, tc := range cases {
		if err := tc.date.validate(); (err == nil) != tc.ok {
			t.Errorf("validate(%+v) = %v, want ok=%v", tc.date, err, tc.ok)
		}
	}
}

func taskByTitle(t *testing.T, state State, title string) Task {
	t.Helper()
	for _, task := range state.Tasks {
		if task.Title == title {
			return task
		}
	}
	t.Fatalf("task %q not found in %+v", title, state.Tasks)
	return Task{}
}

func TestTaskCompletionRules(t *testing.T) {
	ctx := context.Background()
	service := newTestService(t)
	yes, no := true, false

	state, err := service.AddTask(ctx, nil, "  酿酒  ")
	if err != nil {
		t.Fatal(err)
	}
	wine := taskByTitle(t, state, "酿酒")
	state, _ = service.AddTask(ctx, &wine.ID, "做酒桶")
	keg := taskByTitle(t, state, "做酒桶")
	state, _ = service.AddTask(ctx, &keg.ID, "砍树拿木材")
	wood := taskByTitle(t, state, "砍树拿木材")
	state, _ = service.AddTask(ctx, &wine.ID, "种啤酒花")
	hops := taskByTitle(t, state, "种啤酒花")

	// Finishing a subtask leaves its parent open.
	state, err = service.UpdateTask(ctx, wood.ID, TaskPatch{Done: &yes})
	if err != nil {
		t.Fatal(err)
	}
	if !taskByTitle(t, state, "砍树拿木材").Done || taskByTitle(t, state, "做酒桶").Done || taskByTitle(t, state, "酿酒").Done {
		t.Fatalf("subtask completion leaked upward: %+v", state.Tasks)
	}

	// Finishing a parent finishes the whole subtree.
	state, err = service.UpdateTask(ctx, wine.ID, TaskPatch{Done: &yes})
	if err != nil {
		t.Fatal(err)
	}
	for _, task := range state.Tasks {
		if !task.Done {
			t.Fatalf("task %q stayed open after its root was completed", task.Title)
		}
	}

	// Reopening a subtask reopens the tasks above it, not its siblings.
	state, err = service.UpdateTask(ctx, wood.ID, TaskPatch{Done: &no})
	if err != nil {
		t.Fatal(err)
	}
	if taskByTitle(t, state, "砍树拿木材").Done || taskByTitle(t, state, "做酒桶").Done || taskByTitle(t, state, "酿酒").Done || !taskByTitle(t, state, "种啤酒花").Done {
		t.Fatalf("reopen did not follow the ancestor chain: %+v", state.Tasks)
	}

	// A new subtask under a finished task reopens that task.
	state, _ = service.AddTask(ctx, &hops.ID, "买种子")
	if taskByTitle(t, state, "种啤酒花").Done {
		t.Fatalf("finished parent stayed done after gaining an open subtask")
	}

	// Rename and delete with cascade.
	renamed := "做 3 个酒桶"
	state, err = service.UpdateTask(ctx, keg.ID, TaskPatch{Title: &renamed})
	if err != nil || taskByTitle(t, state, renamed).ID != keg.ID {
		t.Fatalf("rename failed: %v %+v", err, state.Tasks)
	}
	state, err = service.DeleteTask(ctx, wine.ID)
	if err != nil || len(state.Tasks) != 0 {
		t.Fatalf("delete did not cascade: %v %+v", err, state.Tasks)
	}
	if _, err := service.DeleteTask(ctx, wine.ID); !errors.Is(err, errNotFound) {
		t.Fatalf("second delete error = %v", err)
	}
}

func TestTaskParentRules(t *testing.T) {
	ctx := context.Background()
	service := newTestService(t)

	missing := int64(42)
	if _, err := service.AddTask(ctx, &missing, "孤儿"); !errors.Is(err, errParentMissing) {
		t.Fatalf("missing parent error = %v", err)
	}
	if _, err := service.AddTask(ctx, nil, "   "); !errors.Is(err, errTextRequired) {
		t.Fatalf("blank title error = %v", err)
	}

	var parent *int64
	for depth := 1; depth <= MaxTaskDepth; depth++ {
		state, err := service.AddTask(ctx, parent, "层")
		if err != nil {
			t.Fatalf("depth %d: %v", depth, err)
		}
		id := state.Tasks[len(state.Tasks)-1].ID
		parent = &id
	}
	if _, err := service.AddTask(ctx, parent, "太深"); !errors.Is(err, errTaskTooDeep) {
		t.Fatalf("too deep error = %v", err)
	}
}

func TestCollectedClipsEventsAndDate(t *testing.T) {
	ctx := context.Background()
	service := newTestService(t)

	state, err := service.State(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if state.Date != (Date{Year: 1, Season: Spring, Day: 1}) || state.Collected == nil || state.Tasks == nil || state.Clips == nil || state.Events == nil {
		t.Fatalf("initial state = %+v", state)
	}

	const key = "pantry/spring-crops/parsnip"
	for range 2 { // marking twice is harmless
		if state, err = service.SetCollected(ctx, key, true); err != nil {
			t.Fatal(err)
		}
	}
	if len(state.Collected) != 1 || state.Collected[0] != key {
		t.Fatalf("collected = %v", state.Collected)
	}
	if state, err = service.SetCollected(ctx, key, false); err != nil || len(state.Collected) != 0 {
		t.Fatalf("uncollect: %v %v", err, state.Collected)
	}
	if _, err := service.SetCollected(ctx, "nope", true); !errors.Is(err, errItemKeyInvalid) {
		t.Fatalf("bad key error = %v", err)
	}

	state, err = service.AddClip(ctx, " 主机 IP ", "\n192.168.1.20:24642\n")
	if err != nil || state.Clips[0].Label != "主机 IP" || state.Clips[0].Content != "192.168.1.20:24642" {
		t.Fatalf("add clip: %v %+v", err, state.Clips)
	}
	state, err = service.UpdateClip(ctx, state.Clips[0].ID, "主机", "10.0.0.2")
	if err != nil || state.Clips[0].Content != "10.0.0.2" {
		t.Fatalf("update clip: %v %+v", err, state.Clips)
	}
	if _, err := service.AddClip(ctx, "空", "  \n "); !errors.Is(err, errTextRequired) {
		t.Fatalf("blank content error = %v", err)
	}
	if _, err := service.UpdateClip(ctx, 999, "x", "y"); !errors.Is(err, errNotFound) {
		t.Fatalf("missing clip error = %v", err)
	}
	if state, err = service.DeleteClip(ctx, state.Clips[0].ID); err != nil || len(state.Clips) != 0 {
		t.Fatalf("delete clip: %v %+v", err, state.Clips)
	}

	if _, err = service.AddEvent(ctx, Event{Season: Fall, Day: 16, Title: "星露谷展览会"}); err != nil {
		t.Fatal(err)
	}
	state, err = service.AddEvent(ctx, Event{Season: Spring, Day: 13, Title: "买草莓种子", Note: "复活节摊位"})
	if err != nil {
		t.Fatal(err)
	}
	if len(state.Events) != 2 || state.Events[0].Season != Spring || state.Events[1].Season != Fall {
		t.Fatalf("events are not in calendar order: %+v", state.Events)
	}
	if _, err := service.AddEvent(ctx, Event{Season: Spring, Day: 29, Title: "x"}); !errors.Is(err, errDateInvalid) {
		t.Fatalf("day 29 error = %v", err)
	}
	moved := state.Events[0]
	moved.Day, moved.Title = 14, "种草莓"
	if state, err = service.UpdateEvent(ctx, moved); err != nil || state.Events[0].Day != 14 || state.Events[0].Title != "种草莓" {
		t.Fatalf("update event: %v %+v", err, state.Events)
	}
	if state, err = service.DeleteEvent(ctx, moved.ID); err != nil || len(state.Events) != 1 {
		t.Fatalf("delete event: %v %+v", err, state.Events)
	}

	state, err = service.SetDate(ctx, Date{Year: 2, Season: Summer, Day: 9})
	if err != nil || state.Date != (Date{Year: 2, Season: Summer, Day: 9}) {
		t.Fatalf("set date: %v %+v", err, state.Date)
	}
	if _, err := service.SetDate(ctx, Date{Year: 2, Season: Summer, Day: 30}); !errors.Is(err, errDateInvalid) {
		t.Fatalf("day 30 error = %v", err)
	}
}

func newTestHandler(t *testing.T) (*Handler, *http.Cookie) {
	t.Helper()
	manager := auth.NewSessionManager("password", "master-key-for-tests")
	handler := NewHandler(newTestService(t), manager)
	recorder := httptest.NewRecorder()
	manager.SetOwnerCookieSecure(recorder, time.Now(), false)
	cookies := recorder.Result().Cookies()
	if len(cookies) == 0 {
		t.Fatal("owner cookie was not set")
	}
	return handler, cookies[0]
}

func serve(handler http.Handler, cookie *http.Cookie, method, path, body string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(method, path, bytes.NewBufferString(body))
	if cookie != nil {
		request.AddCookie(cookie)
	}
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	return recorder
}

func decodeState(t *testing.T, recorder *httptest.ResponseRecorder) State {
	t.Helper()
	var state State
	if err := json.Unmarshal(recorder.Body.Bytes(), &state); err != nil {
		t.Fatalf("decode state: %v (%s)", err, recorder.Body)
	}
	return state
}

func decodePublicError(t *testing.T, recorder *httptest.ResponseRecorder) httpapi.PublicError {
	t.Helper()
	var payload struct {
		Error httpapi.PublicError `json:"error"`
	}
	if err := json.Unmarshal(recorder.Body.Bytes(), &payload); err != nil {
		t.Fatal(err)
	}
	return payload.Error
}

func TestHandlerGuestsReadButCannotWrite(t *testing.T) {
	handler, cookie := newTestHandler(t)

	recorder := serve(handler, nil, http.MethodGet, "/api/v1/stardew/state", "")
	if recorder.Code != http.StatusOK || decodeState(t, recorder).CanEdit {
		t.Fatalf("guest state: status = %d body = %s", recorder.Code, recorder.Body)
	}
	if !strings.Contains(recorder.Body.String(), `"collected":[]`) || !strings.Contains(recorder.Body.String(), `"tasks":[]`) {
		t.Fatalf("empty lists must encode as arrays: %s", recorder.Body)
	}
	recorder = serve(handler, cookie, http.MethodGet, "/api/v1/stardew/state", "")
	if recorder.Code != http.StatusOK || !decodeState(t, recorder).CanEdit {
		t.Fatalf("owner state: status = %d body = %s", recorder.Code, recorder.Body)
	}

	writes := []struct{ method, path, body string }{
		{http.MethodPut, "/api/v1/stardew/date", `{"year":1,"season":"spring","day":2}`},
		{http.MethodPut, "/api/v1/stardew/collected", `{"key":"a/b/c","collected":true}`},
		{http.MethodPost, "/api/v1/stardew/tasks", `{"title":"x"}`},
		{http.MethodPatch, "/api/v1/stardew/tasks/1", `{"done":true}`},
		{http.MethodDelete, "/api/v1/stardew/tasks/1", ""},
		{http.MethodPost, "/api/v1/stardew/clips", `{"label":"x","content":"y"}`},
		{http.MethodPut, "/api/v1/stardew/clips/1", `{"label":"x","content":"y"}`},
		{http.MethodDelete, "/api/v1/stardew/clips/1", ""},
		{http.MethodPost, "/api/v1/stardew/events", `{"season":"spring","day":1,"title":"x"}`},
		{http.MethodPut, "/api/v1/stardew/events/1", `{"season":"spring","day":1,"title":"x"}`},
		{http.MethodDelete, "/api/v1/stardew/events/1", ""},
	}
	for _, write := range writes {
		recorder := serve(handler, nil, write.method, write.path, write.body)
		if recorder.Code != http.StatusUnauthorized || decodePublicError(t, recorder).Code != "owner_required" {
			t.Errorf("%s %s as guest: status = %d body = %s", write.method, write.path, recorder.Code, recorder.Body)
		}
	}
}

func TestHandlerContract(t *testing.T) {
	handler, cookie := newTestHandler(t)

	recorder := serve(handler, cookie, http.MethodPost, "/api/v1/stardew/tasks", `{"title":"酿酒"}`)
	if recorder.Code != http.StatusCreated {
		t.Fatalf("create task status = %d body = %s", recorder.Code, recorder.Body)
	}
	state := decodeState(t, recorder)
	if len(state.Tasks) != 1 || state.Tasks[0].ParentID != nil || !state.CanEdit {
		t.Fatalf("state = %+v", state)
	}
	recorder = serve(handler, cookie, http.MethodPost, "/api/v1/stardew/tasks", `{"title":"做酒桶","parentId":1}`)
	if recorder.Code != http.StatusCreated {
		t.Fatalf("create subtask status = %d body = %s", recorder.Code, recorder.Body)
	}
	recorder = serve(handler, cookie, http.MethodPatch, "/api/v1/stardew/tasks/1", `{"done":true}`)
	state = decodeState(t, recorder)
	if recorder.Code != http.StatusOK || len(state.Tasks) != 2 || !state.Tasks[1].Done || *state.Tasks[1].ParentID != 1 {
		t.Fatalf("complete parent: status = %d state = %+v", recorder.Code, state)
	}

	recorder = serve(handler, cookie, http.MethodPut, "/api/v1/stardew/collected", `{"key":"pantry/animal/duck-egg","collected":true}`)
	if recorder.Code != http.StatusOK || len(decodeState(t, recorder).Collected) != 1 {
		t.Fatalf("collect: status = %d body = %s", recorder.Code, recorder.Body)
	}
	recorder = serve(handler, cookie, http.MethodPut, "/api/v1/stardew/date", `{"year":1,"season":"summer","day":12}`)
	if recorder.Code != http.StatusOK || decodeState(t, recorder).Date.Season != Summer {
		t.Fatalf("date: status = %d body = %s", recorder.Code, recorder.Body)
	}

	failures := []struct {
		method, path, body string
		status             int
		code, field        string
	}{
		{http.MethodPut, "/api/v1/stardew/date", `{"year":1,"season":"spring","day":30}`, http.StatusBadRequest, "stardew_date_invalid", ""},
		{http.MethodPut, "/api/v1/stardew/collected", `{"key":"bad key","collected":true}`, http.StatusBadRequest, "stardew_item_key_invalid", "key"},
		{http.MethodPost, "/api/v1/stardew/tasks", `{"title":" "}`, http.StatusBadRequest, "stardew_text_required", "title"},
		{http.MethodPost, "/api/v1/stardew/tasks", `{"title":"x","parentId":99}`, http.StatusBadRequest, "stardew_parent_missing", "parentId"},
		{http.MethodPost, "/api/v1/stardew/clips", `{"label":"` + strings.Repeat("长", MaxLabelLength+1) + `","content":"y"}`, http.StatusBadRequest, "stardew_text_too_long", "label"},
		{http.MethodPost, "/api/v1/stardew/events", `{"season":"spring","day":1,"title":""}`, http.StatusBadRequest, "stardew_text_required", "title"},
		{http.MethodPatch, "/api/v1/stardew/tasks/99", `{"done":true}`, http.StatusNotFound, "not_found", ""},
		{http.MethodDelete, "/api/v1/stardew/clips/abc", ``, http.StatusBadRequest, "invalid_id", ""},
		{http.MethodPost, "/api/v1/stardew/tasks", `{"title":"x","extra":1}`, http.StatusBadRequest, "invalid_json", ""},
	}
	for _, failure := range failures {
		recorder := serve(handler, cookie, failure.method, failure.path, failure.body)
		publicError := decodePublicError(t, recorder)
		if recorder.Code != failure.status || publicError.Code != failure.code || publicError.Field != failure.field {
			t.Errorf("%s %s %s: status = %d error = %+v", failure.method, failure.path, failure.body, recorder.Code, publicError)
		}
	}

	recorder = serve(handler, cookie, http.MethodPost, "/api/v1/stardew/clips", `{"label":"x","content":"`+strings.Repeat("y", MaxContentLength+1)+`"}`)
	if publicError := decodePublicError(t, recorder); publicError.Code != "stardew_text_too_long" || publicError.Params["max"].(float64) != MaxContentLength {
		t.Fatalf("long content error = %+v", publicError)
	}
	if recorder := serve(handler, cookie, http.MethodGet, "/api/v1/stardew/nope", ""); recorder.Code != http.StatusNotFound {
		t.Fatalf("unknown route status = %d", recorder.Code)
	}
}

func TestTaskAssignment(t *testing.T) {
	service := newTestService(t)
	ctx := context.Background()

	state, err := service.AddTask(ctx, nil, "酿酒")
	if err != nil {
		t.Fatal(err)
	}
	parent := state.Tasks[0].ID
	if state.Tasks[0].Assignee != 0 {
		t.Fatalf("a new task is assigned to %d, want nobody", state.Tasks[0].Assignee)
	}
	state, err = service.AddTask(ctx, &parent, "做酒桶")
	if err != nil {
		t.Fatal(err)
	}
	child := state.Tasks[1].ID

	// Assigning the parent stores nothing on the subtask: it follows the parent until it is given away itself.
	two := 2
	state, err = service.UpdateTask(ctx, parent, TaskPatch{Assignee: &two})
	if err != nil {
		t.Fatal(err)
	}
	if state.Tasks[0].Assignee != 2 || state.Tasks[1].Assignee != 0 {
		t.Fatalf("after assigning the parent: %+v", state.Tasks)
	}
	four := 4
	state, err = service.UpdateTask(ctx, child, TaskPatch{Assignee: &four})
	if err != nil {
		t.Fatal(err)
	}
	if state.Tasks[0].Assignee != 2 || state.Tasks[1].Assignee != 4 {
		t.Fatalf("after assigning the subtask: %+v", state.Tasks)
	}
	nobody := 0
	if state, err = service.UpdateTask(ctx, parent, TaskPatch{Assignee: &nobody}); err != nil || state.Tasks[0].Assignee != 0 {
		t.Fatalf("unassign: err = %v tasks = %+v", err, state.Tasks)
	}

	for _, invalid := range []int{-1, MaxPlayers + 1} {
		if _, err := service.UpdateTask(ctx, parent, TaskPatch{Assignee: &invalid}); !errors.Is(err, errAssigneeInvalid) {
			t.Fatalf("assignee %d: err = %v, want errAssigneeInvalid", invalid, err)
		}
	}
	if _, err := service.UpdateTask(ctx, 999, TaskPatch{Assignee: &two}); !errors.Is(err, errNotFound) {
		t.Fatalf("missing task: err = %v, want errNotFound", err)
	}
}

func TestAddTaskTree(t *testing.T) {
	ctx := context.Background()
	service := newTestService(t)

	id, state, err := service.AddTaskTree(ctx, nil, TaskNode{Title: " 种杨桃 ", Children: []TaskNode{
		{Title: "解锁沙漠", Children: []TaskNode{{Title: "修好巴士"}}},
		{Title: "买种子"},
		{Title: "种下去"},
	}})
	if err != nil {
		t.Fatal(err)
	}
	if len(state.Tasks) != 5 {
		t.Fatalf("tasks = %+v", state.Tasks)
	}
	root := taskByTitle(t, state, "种杨桃")
	if root.ParentID != nil || root.ID != id {
		t.Fatalf("returned id %d, root = %+v", id, root)
	}
	desert := taskByTitle(t, state, "解锁沙漠")
	if *desert.ParentID != root.ID || *taskByTitle(t, state, "修好巴士").ParentID != desert.ID || *taskByTitle(t, state, "种下去").ParentID != root.ID {
		t.Fatalf("tree shape is wrong: %+v", state.Tasks)
	}
	// Children keep their order.
	var children []string
	for _, task := range state.Tasks {
		if task.ParentID != nil && *task.ParentID == root.ID {
			children = append(children, task.Title)
		}
	}
	if strings.Join(children, ",") != "解锁沙漠,买种子,种下去" {
		t.Fatalf("children order = %v", children)
	}

	// Depth: MaxTaskDepth levels fit, one more does not.
	deep := TaskNode{Title: "叶"}
	for range MaxTaskDepth - 1 {
		deep = TaskNode{Title: "层", Children: []TaskNode{deep}}
	}
	if _, _, err := service.AddTaskTree(ctx, nil, deep); err != nil {
		t.Fatalf("depth %d: %v", MaxTaskDepth, err)
	}
	if _, _, err := service.AddTaskTree(ctx, nil, TaskNode{Title: "太深", Children: []TaskNode{deep}}); !errors.Is(err, errTreeInvalid) {
		t.Fatalf("too deep error = %v", err)
	}

	// Size: MaxTreeNodes tasks fit, one more does not.
	wide := TaskNode{Title: "根"}
	for range MaxTreeNodes - 1 {
		wide.Children = append(wide.Children, TaskNode{Title: "子"})
	}
	before := len(state.Tasks)
	if _, state, err = service.AddTaskTree(ctx, nil, wide); err != nil {
		t.Fatalf("%d nodes: %v", MaxTreeNodes, err)
	}
	wide.Children = append(wide.Children, TaskNode{Title: "多"})
	if _, _, err := service.AddTaskTree(ctx, nil, wide); !errors.Is(err, errTreeInvalid) {
		t.Fatalf("too many error = %v", err)
	}

	// A blank title anywhere rejects the whole tree and stores nothing.
	count := len(state.Tasks)
	if count <= before {
		t.Fatalf("wide tree was not stored")
	}
	if _, _, err := service.AddTaskTree(ctx, nil, TaskNode{Title: "根", Children: []TaskNode{{Title: "  "}}}); !errors.Is(err, errTextRequired) {
		t.Fatalf("blank child error = %v", err)
	}
	if state, _ = service.State(ctx); len(state.Tasks) != count {
		t.Fatalf("a rejected tree left %d tasks behind", len(state.Tasks)-count)
	}
}

func TestHandlerTaskTree(t *testing.T) {
	handler, cookie := newTestHandler(t)

	if recorder := serve(handler, nil, http.MethodPost, "/api/v1/stardew/tasks/tree", `{"title":"x","children":[]}`); recorder.Code != http.StatusUnauthorized {
		t.Fatalf("guest tree status = %d", recorder.Code)
	}
	recorder := serve(handler, cookie, http.MethodPost, "/api/v1/stardew/tasks/tree", `{"title":"种杨桃","children":[{"title":"买种子","children":[]},{"title":"种下去"}]}`)
	if recorder.Code != http.StatusCreated {
		t.Fatalf("tree status = %d body = %s", recorder.Code, recorder.Body)
	}
	if state := decodeState(t, recorder); len(state.Tasks) != 3 || !state.CanEdit || *state.Tasks[2].ParentID != state.Tasks[0].ID {
		t.Fatalf("tree state = %+v", state)
	}

	tooMany := `{"title":"根","children":[` + strings.TrimSuffix(strings.Repeat(`{"title":"子"},`, MaxTreeNodes), ",") + `]}`
	recorder = serve(handler, cookie, http.MethodPost, "/api/v1/stardew/tasks/tree", tooMany)
	publicError := decodePublicError(t, recorder)
	if recorder.Code != http.StatusBadRequest || publicError.Code != "stardew_task_tree_invalid" || publicError.Params["maxNodes"].(float64) != MaxTreeNodes {
		t.Fatalf("too many: status = %d error = %+v", recorder.Code, publicError)
	}
	recorder = serve(handler, cookie, http.MethodPost, "/api/v1/stardew/tasks/tree", `{"title":"根","children":[{"title":""}]}`)
	if publicError := decodePublicError(t, recorder); recorder.Code != http.StatusBadRequest || publicError.Code != "stardew_text_required" || publicError.Field != "title" {
		t.Fatalf("blank child: status = %d error = %+v", recorder.Code, publicError)
	}
	recorder = serve(handler, cookie, http.MethodPost, "/api/v1/stardew/tasks/tree", `{"title":"根","steps":[]}`)
	if decodePublicError(t, recorder).Code != "invalid_json" {
		t.Fatalf("unknown field: body = %s", recorder.Body)
	}
}

func TestAddTaskTreeUnderParent(t *testing.T) {
	ctx := context.Background()
	service := newTestService(t)
	yes := true

	rootID, _, err := service.AddTaskTree(ctx, nil, TaskNode{Title: "种杨桃", Assignee: 2, Children: []TaskNode{{Title: "解锁沙漠"}, {Title: "买种子"}}})
	if err != nil {
		t.Fatal(err)
	}
	state, err := service.UpdateTask(ctx, rootID, TaskPatch{Done: &yes})
	if err != nil {
		t.Fatal(err)
	}
	desert := taskByTitle(t, state, "解锁沙漠")

	id, state, err := service.AddTaskTree(ctx, &desert.ID, TaskNode{Title: "修巴士", Children: []TaskNode{{Title: "攒钱", Assignee: 4}}})
	if err != nil {
		t.Fatal(err)
	}
	bus := taskByTitle(t, state, "修巴士")
	if bus.ID != id || *bus.ParentID != desert.ID || bus.Assignee != 0 {
		t.Fatalf("returned id %d, task = %+v", id, bus)
	}
	if money := taskByTitle(t, state, "攒钱"); *money.ParentID != bus.ID || money.Assignee != 4 || taskByTitle(t, state, "种杨桃").Assignee != 2 {
		t.Fatalf("assignees or shape are wrong: %+v", state.Tasks)
	}
	// The tasks above the new subtask are open again; the sibling stays done.
	if taskByTitle(t, state, "解锁沙漠").Done || taskByTitle(t, state, "种杨桃").Done || !taskByTitle(t, state, "买种子").Done {
		t.Fatalf("ancestors were not reopened: %+v", state.Tasks)
	}

	// The parent is at depth 2: a tree of MaxTaskDepth-2 levels fits, one more does not.
	fits := TaskNode{Title: "叶"}
	for range MaxTaskDepth - 3 {
		fits = TaskNode{Title: "层", Children: []TaskNode{fits}}
	}
	if _, _, err = service.AddTaskTree(ctx, &desert.ID, fits); err != nil {
		t.Fatalf("tree at the depth limit: %v", err)
	}
	if state, err = service.UpdateTask(ctx, rootID, TaskPatch{Done: &yes}); err != nil {
		t.Fatal(err)
	}
	count := len(state.Tasks)
	if _, _, err := service.AddTaskTree(ctx, &desert.ID, TaskNode{Title: "多一层", Children: []TaskNode{fits}}); !errors.Is(err, errTaskTooDeep) {
		t.Fatalf("too deep error = %v", err)
	}
	missing := int64(999)
	if _, _, err := service.AddTaskTree(ctx, &missing, TaskNode{Title: "孤儿"}); !errors.Is(err, errParentMissing) {
		t.Fatalf("missing parent error = %v", err)
	}
	for _, invalid := range []int{-1, MaxPlayers + 1} {
		if _, _, err := service.AddTaskTree(ctx, nil, TaskNode{Title: "根", Children: []TaskNode{{Title: "子", Assignee: invalid}}}); !errors.Is(err, errAssigneeInvalid) {
			t.Fatalf("assignee %d error = %v", invalid, err)
		}
	}
	// Rejected trees change nothing, the finished parent included.
	if state, err = service.State(ctx); err != nil || len(state.Tasks) != count || !taskByTitle(t, state, "解锁沙漠").Done {
		t.Fatalf("a rejected tree left traces: %v %+v", err, state.Tasks)
	}
}
