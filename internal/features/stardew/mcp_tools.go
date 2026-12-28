package stardew

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strings"
)

// maxLookupResults bounds how many similar items one lookup describes.
const maxLookupResults = 12

// toolFailure is an error text written for the model: in Chinese, and saying
// what to do next.
type toolFailure string

func (f toolFailure) Error() string { return string(f) }

// mcpTools implements the MCP tools on top of the service. Every error it
// returns is a toolFailure.
type mcpTools struct {
	service *Service
	catalog *bundleCatalog
}

type lookupItemInput struct {
	Name string `json:"name"`
}

type addTasksInput struct {
	Tasks    []taskInput `json:"tasks"`
	ParentID *int64      `json:"parent_id"`
}

type taskInput struct {
	Title    string      `json:"title"`
	Assignee int         `json:"assignee"`
	Subtasks []taskInput `json:"subtasks"`
}

func (t taskInput) node() TaskNode {
	node := TaskNode{Title: t.Title, Assignee: t.Assignee}
	for _, subtask := range t.Subtasks {
		node.Children = append(node.Children, subtask.node())
	}
	return node
}

type updateTasksInput struct {
	Updates []taskUpdateInput `json:"updates"`
}

// taskUpdateInput uses pointers to tell an absent field from a zero value.
type taskUpdateInput struct {
	ID       int64   `json:"id"`
	Title    *string `json:"title"`
	Done     *bool   `json:"done"`
	Assignee *int    `json:"assignee"`
}

type deleteTasksInput struct {
	IDs []int64 `json:"ids"`
}

type setCollectedInput struct {
	Items []collectedInput `json:"items"`
}

type collectedInput struct {
	Item      string `json:"item"`
	Bundle    string `json:"bundle"`
	Collected *bool  `json:"collected"`
}

type setDateInput struct {
	Year   int    `json:"year"`
	Season Season `json:"season"`
	Day    int    `json:"day"`
}

func (t *mcpTools) getState(ctx context.Context, _ struct{}) (string, error) {
	state, err := t.service.State(ctx)
	if err != nil {
		return "", explain(ctx, "get_state", 0, err)
	}
	return stateText(state, t.catalog), nil
}

func (t *mcpTools) lookupItem(ctx context.Context, input lookupItemInput) (string, error) {
	name := strings.TrimSpace(input.Name)
	if name == "" {
		return "", toolFailure("name 不能为空，写上要查的物品名")
	}
	state, err := t.service.State(ctx)
	if err != nil {
		return "", explain(ctx, "lookup_item", 0, err)
	}
	entries := t.catalog.search(name)
	if len(entries) == 0 {
		return fmt.Sprintf("没有收集包需要「%s」。", name), nil
	}
	collected := newCollectedKeys(state.Collected)
	var blocks []string
	for _, entry := range entries[:min(len(entries), maxLookupResults)] {
		blocks = append(blocks, entryText(entry, collected))
	}
	if rest := len(entries) - maxLookupResults; rest > 0 {
		blocks = append(blocks, fmt.Sprintf("还有 %d 项没有列出，把名字写得更完整再查。", rest))
	}
	return strings.Join(blocks, "\n\n"), nil
}

func (t *mcpTools) addTasks(ctx context.Context, input addTasksInput) (string, error) {
	var parentID int64
	if input.ParentID != nil {
		parentID = *input.ParentID
	}
	var created []int64
	var state State
	outlines := func() string {
		tree := newTaskTree(state.Tasks)
		var lines []string
		for _, id := range created {
			lines = append(lines, tree.outline(id)...)
		}
		return strings.Join(lines, "\n")
	}
	for i, task := range input.Tasks {
		id, next, err := t.service.AddTaskTree(ctx, input.ParentID, task.node())
		if err != nil {
			text := fmt.Sprintf("第 %d 个任务「%s」没有建成：%v", i+1, oneLine(task.Title), explain(ctx, "add_tasks", parentID, err))
			if rest := len(input.Tasks) - i - 1; rest > 0 {
				text += fmt.Sprintf("。它后面的 %d 个任务也没有建", rest)
			}
			if len(created) > 0 {
				text = "这些任务已经建好，不要重复新建：\n" + outlines() + "\n\n" + text
			}
			return "", toolFailure(text)
		}
		created, state = append(created, id), next
	}
	return "已新建：\n" + outlines(), nil
}

func (t *mcpTools) updateTasks(ctx context.Context, input updateTasksInput) (string, error) {
	var state State
	updated := map[int64]bool{}
	var failures []string
	for i, update := range input.Updates {
		if update.Title == nil && update.Done == nil && update.Assignee == nil {
			failures = append(failures, fmt.Sprintf("- 第 %d 项（#%d）：只写了 id，title、done、assignee 至少再填一个", i+1, update.ID))
			continue
		}
		next, err := t.service.UpdateTask(ctx, update.ID, TaskPatch{Title: update.Title, Done: update.Done, Assignee: update.Assignee})
		if err != nil {
			failures = append(failures, fmt.Sprintf("- 第 %d 项（#%d）：%v", i+1, update.ID, explain(ctx, "update_tasks", update.ID, err)))
			continue
		}
		state, updated[update.ID] = next, true
	}

	var lines []string
	if len(updated) > 0 {
		lines = append(lines, fmt.Sprintf("已修改 %d 个任务。现在是：", len(updated)))
		tree := newTaskTree(state.Tasks)
		touched := map[int64]bool{}
		for id := range updated {
			touched[tree.rootOf(id)] = true
		}
		for _, root := range tree.roots {
			if touched[root.ID] {
				lines = append(lines, tree.outline(root.ID)...)
			}
		}
	}
	return report(lines, failures)
}

func (t *mcpTools) deleteTasks(ctx context.Context, input deleteTasksInput) (string, error) {
	state, err := t.service.State(ctx)
	if err != nil {
		return "", explain(ctx, "delete_tasks", 0, err)
	}
	tree := newTaskTree(state.Tasks)
	removed := map[int64]bool{}
	var lines, failures []string
	for i, id := range input.IDs {
		if removed[id] {
			continue
		}
		if _, err := t.service.DeleteTask(ctx, id); err != nil {
			failures = append(failures, fmt.Sprintf("- 第 %d 项（#%d）：%v", i+1, id, explain(ctx, "delete_tasks", id, err)))
			continue
		}
		removed[id] = true
		subtasks := 0
		for _, below := range tree.descendants(id) {
			if !removed[below] {
				removed[below] = true
				subtasks++
			}
		}
		line := fmt.Sprintf("- #%d %s", id, oneLine(tree.byID[id].Title))
		if subtasks > 0 {
			line += fmt.Sprintf("（连同 %d 个子任务）", subtasks)
		}
		lines = append(lines, line)
	}
	if len(lines) > 0 {
		lines = append([]string{"已删除："}, lines...)
	}
	return report(lines, failures)
}

func (t *mcpTools) setCollected(ctx context.Context, input setCollectedInput) (string, error) {
	state, err := t.service.State(ctx)
	if err != nil {
		return "", explain(ctx, "set_collected", 0, err)
	}
	collected := newCollectedKeys(state.Collected)
	var lines, failures []string
	for _, entry := range input.Items {
		want := entry.Collected == nil || *entry.Collected
		found := t.catalog.resolve(entry.Item, entry.Bundle, collected, want)
		if found.match == nil {
			failures = append(failures, unresolvedText(entry, found, collected))
			continue
		}
		room, bundle, item := found.match.room, found.match.bundle, found.match.item
		if collected[item.key] == want {
			lines = append(lines, fmt.Sprintf("- %s：本来就是%s。%s %d/%d", item.Name, collectedAsText(want), bundle.Name, bundle.progress(collected), bundle.Slots))
			continue
		}
		next, err := t.service.SetCollected(ctx, item.key, want)
		if err != nil {
			failures = append(failures, fmt.Sprintf("- %s：%v", item.Name, explain(ctx, "set_collected", 0, err)))
			continue
		}
		wasComplete := bundle.complete(collected)
		collected = newCollectedKeys(next.Collected)
		change := "已改回未交"
		if want {
			change = "已记为已交"
		}
		line := fmt.Sprintf("- %s：%s。%s %d/%d", item.Name, change, bundle.Name, bundle.progress(collected), bundle.Slots)
		if !wasComplete && bundle.complete(collected) {
			line += "，这个收集包集齐了"
			if room.complete(collected) {
				line += "，" + room.Name + "全部完成"
			}
		}
		lines = append(lines, line)
	}
	return report(lines, failures)
}

func collectedAsText(collected bool) string {
	if collected {
		return "已交"
	}
	return "未交"
}

// unresolvedText says why an entry matched no single item and how to retry.
func unresolvedText(entry collectedInput, found resolution, collected collectedKeys) string {
	item, bundle := oneLine(strings.TrimSpace(entry.Item)), oneLine(strings.TrimSpace(entry.Bundle))
	switch {
	case item == "":
		return "- item 不能为空，写上物品名"
	case found.bundleMissed:
		return strings.Join(append([]string{fmt.Sprintf("- 「%s」里没有「%s」，需要它的是下面这些，用 bundle 写明是哪一个：", bundle, item)}, candidateLines(found.candidates, collected)...), "\n")
	case len(found.candidates) > 0:
		return strings.Join(append([]string{fmt.Sprintf("- 不止一个收集包需要「%s」，用 bundle 写明是哪一个：", item)}, candidateLines(found.candidates, collected)...), "\n")
	case len(found.suggestions) > 0:
		return fmt.Sprintf("- 没有收集包需要「%s」。名字相近的有：%s", item, strings.Join(found.suggestions, "、"))
	default:
		return fmt.Sprintf("- 没有收集包需要「%s」", item)
	}
}

func (t *mcpTools) setDate(ctx context.Context, input setDateInput) (string, error) {
	state, err := t.service.SetDate(ctx, Date(input))
	if err != nil {
		return "", explain(ctx, "set_date", 0, err)
	}
	lines := []string{"当前日期已设为：" + dateText(state.Date)}
	var today []Event
	for _, event := range state.Events {
		if event.Season == state.Date.Season && event.Day == state.Date.Day {
			today = append(today, event)
		}
	}
	if len(today) > 0 {
		lines = append(append(lines, "这一天的日历备注："), eventLines(today)...)
	}
	return strings.Join(lines, "\n"), nil
}

// report joins what was done with what was not. Any failure makes the whole
// answer a tool error, which still says what was done, so that a retry can be
// limited to the rest.
func report(done, failures []string) (string, error) {
	if len(failures) == 0 {
		return strings.Join(done, "\n"), nil
	}
	lines := done
	if len(lines) > 0 {
		lines = append(lines, "")
	}
	lines = append(append(lines, fmt.Sprintf("有 %d 项没有处理：", len(failures))), failures...)
	return "", toolFailure(strings.Join(lines, "\n"))
}

// explain translates a service error for the model. id is the task the call was
// about, or its parent when creating. An unexpected error is logged here and
// answered with a generic text.
func explain(ctx context.Context, operation string, id int64, err error) toolFailure {
	var field *fieldError
	switch {
	case errors.Is(err, errNotFound):
		return toolFailure(fmt.Sprintf("没有 id 为 %d 的任务，先调用 get_state 看最新的任务列表", id))
	case errors.Is(err, errParentMissing):
		return toolFailure(fmt.Sprintf("没有 id 为 %d 的上级任务，先调用 get_state 看最新的任务列表", id))
	case errors.Is(err, errTaskTooDeep):
		return toolFailure(fmt.Sprintf("挂到 #%d 下面就超过 %d 层了，减少子任务的层数，或者挂到更上层的任务下面", id, MaxTaskDepth))
	case errors.Is(err, errTreeInvalid):
		return toolFailure(fmt.Sprintf("一棵任务树最多 %d 层、%d 个任务，减少层数，或者拆成几个任务", MaxTaskDepth, MaxTreeNodes))
	case errors.Is(err, errAssigneeInvalid):
		return toolFailure(fmt.Sprintf("assignee 只能是 0–%d", MaxPlayers))
	case errors.Is(err, errDateInvalid):
		return toolFailure(fmt.Sprintf("日期不对：year 是 1–%d，season 是 spring、summer、fall 或 winter，day 是 1–%d", MaxYear, DaysPerSeason))
	case errors.As(err, &field) && errors.Is(err, errTextRequired):
		return toolFailure(field.field + " 不能为空，写上内容再试")
	case errors.As(err, &field) && errors.Is(err, errTextTooLong):
		return toolFailure(fmt.Sprintf("%s 最多 %d 个字，缩短再试", field.field, field.max))
	default:
		slog.ErrorContext(ctx, "stardew mcp tool failed", "operation", operation, "error", err)
		return "服务器出错了，稍后再试"
	}
}
