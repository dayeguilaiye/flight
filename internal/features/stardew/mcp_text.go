package stardew

import (
	"fmt"
	"strings"
)

// The MCP tools answer in Simplified Chinese: the game data is Chinese and the
// text is read by a model that talks to a Chinese-speaking player.

func seasonName(season Season) string {
	switch season {
	case Spring:
		return "春季"
	case Summer:
		return "夏季"
	case Fall:
		return "秋季"
	default:
		return "冬季"
	}
}

func dateText(date Date) string {
	weekdays := [...]string{"一", "二", "三", "四", "五", "六", "日"}
	return fmt.Sprintf("第 %d 年 %s %d 日（星期%s）", date.Year, seasonName(date.Season), date.Day, weekdays[(date.Day-1)%len(weekdays)])
}

// playerName returns "" for a task that was not given to anyone.
func playerName(assignee int) string {
	switch assignee {
	case 1:
		return "蓝色玩家"
	case 2:
		return "红色玩家"
	case 3:
		return "黄色玩家"
	case 4:
		return "紫色玩家"
	default:
		return ""
	}
}

// oneLine keeps stored text from breaking the line-based output.
func oneLine(text string) string {
	return strings.NewReplacer("\r\n", " ", "\n", " ", "\r", " ").Replace(text)
}

// taskTree indexes the flat task list of a State by parent.
type taskTree struct {
	byID     map[int64]Task
	children map[int64][]Task
	roots    []Task
}

// newTaskTree relies on tasks being in id order, as Repository.Load returns them.
func newTaskTree(tasks []Task) taskTree {
	tree := taskTree{byID: make(map[int64]Task, len(tasks)), children: map[int64][]Task{}}
	for _, task := range tasks {
		tree.byID[task.ID] = task
		if task.ParentID == nil {
			tree.roots = append(tree.roots, task)
		} else {
			tree.children[*task.ParentID] = append(tree.children[*task.ParentID], task)
		}
	}
	return tree
}

// rootOf returns the id of the root task above id, or id itself for a root.
func (t taskTree) rootOf(id int64) int64 {
	for t.byID[id].ParentID != nil {
		id = *t.byID[id].ParentID
	}
	return id
}

// descendants returns the ids of every task below id.
func (t taskTree) descendants(id int64) []int64 {
	var ids []int64
	for _, child := range t.children[id] {
		ids = append(append(ids, child.ID), t.descendants(child.ID)...)
	}
	return ids
}

func (t taskTree) allDone(id int64) bool {
	if !t.byID[id].Done {
		return false
	}
	for _, child := range t.children[id] {
		if !t.allDone(child.ID) {
			return false
		}
	}
	return true
}

func taskLine(task Task) string {
	box := "[ ]"
	if task.Done {
		box = "[x]"
	}
	line := fmt.Sprintf("- %s #%d %s", box, task.ID, oneLine(task.Title))
	if player := playerName(task.Assignee); player != "" {
		line += " @" + player
	}
	return line
}

// outline renders a task and everything below it, one line per task.
func (t taskTree) outline(id int64) []string {
	lines := []string{taskLine(t.byID[id])}
	for _, child := range t.children[id] {
		for _, line := range t.outline(child.ID) {
			lines = append(lines, "  "+line)
		}
	}
	return lines
}

// overview renders every root task; finished ones are folded into one line.
func (t taskTree) overview() []string {
	var lines []string
	for _, root := range t.roots {
		if !t.allDone(root.ID) {
			lines = append(lines, t.outline(root.ID)...)
			continue
		}
		line := taskLine(root)
		if count := len(t.descendants(root.ID)); count > 0 {
			line += fmt.Sprintf("（连同 %d 个子任务都已完成）", count)
		}
		lines = append(lines, line)
	}
	return lines
}

func eventLines(events []Event) []string {
	var lines []string
	for _, event := range events {
		line := fmt.Sprintf("- %s %d 日：%s", seasonName(event.Season), event.Day, oneLine(event.Title))
		if event.Note != "" {
			line += " — " + oneLine(event.Note)
		}
		lines = append(lines, line)
	}
	return lines
}

func qualityText(quality itemQuality) string {
	switch quality {
	case qualitySilver:
		return "（银星）"
	case qualityGold:
		return "（金星）"
	default:
		return ""
	}
}

// itemText names an item with what the bundle asks for, leaving out what goes
// without saying: a single one, any quality, any season.
func itemText(item *catalogItem) string {
	text := item.Name
	if item.Quantity > 1 {
		text += fmt.Sprintf(" ×%d", item.Quantity)
	}
	text += qualityText(item.Quality)
	if !anySeason(item.Seasons) {
		var seasons []string
		for _, season := range item.Seasons {
			seasons = append(seasons, strings.TrimSuffix(seasonName(season), "季"))
		}
		text += " [" + strings.Join(seasons, "/") + "]"
	}
	return text
}

func anySeason(seasons []Season) bool {
	return len(seasons) == 4
}

func collectedText(collected bool) string {
	if collected {
		return "已交"
	}
	return "还没交"
}

func bundleLine(bundle *catalogBundle, collected collectedKeys) string {
	var open []string
	for _, item := range bundle.Items {
		if !collected[item.key] {
			open = append(open, itemText(item))
		}
	}
	progress := bundle.progress(collected)
	line := fmt.Sprintf("- %s：已交 %d/%d", bundle.Name, progress, bundle.Slots)
	if len(bundle.Items) > bundle.Slots {
		return line + fmt.Sprintf("，再交 %d 样，可选：%s", bundle.Slots-progress, strings.Join(open, "、"))
	}
	return line + "。还没交：" + strings.Join(open, "、")
}

func roomLines(room *catalogRoom, collected collectedKeys) []string {
	if room.complete(collected) {
		return []string{fmt.Sprintf("### %s（已全部完成）", room.Name)}
	}
	lines := []string{fmt.Sprintf("### %s（奖励：%s）", room.Name, room.Reward)}
	var completed []string
	for _, bundle := range room.Bundles {
		if bundle.complete(collected) {
			completed = append(completed, bundle.Name)
		} else {
			lines = append(lines, bundleLine(bundle, collected))
		}
	}
	if len(completed) > 0 {
		lines = append(lines, "- 已完成："+strings.Join(completed, "、"))
	}
	return lines
}

// stateText is the whole answer of get_state. Clips are left out: they hold
// things like host addresses, which the model has no use for.
func stateText(state State, catalog *bundleCatalog) string {
	orElse := func(lines []string, placeholder string) []string {
		if len(lines) == 0 {
			return []string{placeholder}
		}
		return lines
	}
	lines := []string{"当前日期：" + dateText(state.Date), "", "## 任务"}
	if len(state.Tasks) > 0 {
		lines = append(lines, "[ ] 未完成，[x] 已完成，# 后面是任务 id。")
	}
	lines = append(lines, orElse(newTaskTree(state.Tasks).overview(), "（还没有任务）")...)
	lines = append(lines, "", "## 日历备注")
	lines = append(lines, orElse(eventLines(state.Events), "（没有备注）")...)

	collected := newCollectedKeys(state.Collected)
	completed, total := 0, 0
	var rooms []string
	for _, room := range catalog.Rooms {
		for _, bundle := range room.Bundles {
			total++
			if bundle.complete(collected) {
				completed++
			}
		}
		rooms = append(rooms, roomLines(room, collected)...)
	}
	lines = append(lines, "", fmt.Sprintf("## 社区中心收集包（已完成 %d/%d 个）", completed, total))
	return strings.Join(append(lines, rooms...), "\n")
}

// entryText describes one bundle item in full, for lookup_item.
func entryText(entry catalogEntry, collected collectedKeys) string {
	seasons := "全年"
	if !anySeason(entry.item.Seasons) {
		var names []string
		for _, season := range entry.item.Seasons {
			names = append(names, seasonName(season))
		}
		seasons = strings.Join(names, "、")
	}
	lines := []string{
		fmt.Sprintf("%s —— %s · %s（已交 %d/%d）", entry.item.Name, entry.room.Name, entry.bundle.Name, entry.bundle.progress(collected), entry.bundle.Slots),
		"状态：" + collectedText(collected[entry.item.key]),
		fmt.Sprintf("需要：%d 个%s，季节：%s", entry.item.Quantity, qualityText(entry.item.Quality), seasons),
		"获得：" + entry.item.Source,
	}
	for _, tip := range entry.item.Tips {
		lines = append(lines, "- "+tip)
	}
	return strings.Join(append(lines, "key："+entry.item.key), "\n")
}

// candidateLines lists the items a caller has to choose from.
func candidateLines(candidates []catalogEntry, collected collectedKeys) []string {
	var lines []string
	for _, entry := range candidates {
		lines = append(lines, fmt.Sprintf("  - %s：%s，%s，key：%s", entry.bundle.Name, itemText(entry.item), collectedText(collected[entry.item.key]), entry.item.key))
	}
	return lines
}
