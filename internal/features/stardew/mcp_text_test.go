package stardew

import (
	"strings"
	"testing"
)

func assertContains(t *testing.T, text string, parts ...string) {
	t.Helper()
	for _, part := range parts {
		if !strings.Contains(text, part) {
			t.Errorf("missing %q in:\n%s", part, text)
		}
	}
}

func TestDateText(t *testing.T) {
	for want, date := range map[string]Date{
		"第 1 年 春季 1 日（星期一）":  {Year: 1, Season: Spring, Day: 1},
		"第 1 年 夏季 12 日（星期五）": {Year: 1, Season: Summer, Day: 12},
		"第 2 年 秋季 3 日（星期三）":  {Year: 2, Season: Fall, Day: 3},
		"第 9 年 冬季 28 日（星期日）": {Year: 9, Season: Winter, Day: 28},
	} {
		if got := dateText(date); got != want {
			t.Errorf("dateText(%+v) = %q, want %q", date, got, want)
		}
	}
}

func TestItemText(t *testing.T) {
	all := []Season{Spring, Summer, Fall, Winter}
	for want, item := range map[string]*catalogItem{
		"椰子":              {Name: "椰子", Quantity: 1, Seasons: all},
		"木材 ×99":          {Name: "木材", Quantity: 99, Seasons: all},
		"果酒（银星）":          {Name: "果酒", Quantity: 1, Quality: qualitySilver, Seasons: all},
		"玉米 ×5（金星） [夏/秋]": {Name: "玉米", Quantity: 5, Quality: qualityGold, Seasons: []Season{Summer, Fall}},
	} {
		if got := itemText(item); got != want {
			t.Errorf("itemText = %q, want %q", got, want)
		}
	}
}

func TestStateText(t *testing.T) {
	catalog := newTestCatalog(t)
	id := func(value int64) *int64 { return &value }
	state := State{
		Date: Date{Year: 1, Season: Summer, Day: 12},
		Tasks: []Task{
			{ID: 1, Title: "修桥", Done: true},
			{ID: 2, ParentID: id(1), Title: "木材", Done: true},
			{ID: 3, ParentID: id(2), Title: "砍树", Done: true},
			{ID: 4, Title: "买背包", Done: true, Assignee: 3},
			{ID: 5, Title: "修好\n温室", Assignee: 1},
			{ID: 6, ParentID: id(5), Title: "春季作物", Done: true},
		},
		Events: []Event{{Season: Summer, Day: 16, Title: "交鱼", Note: "带上\n河豚"}, {Season: Fall, Day: 1, Title: "播种"}},
		Clips:  []Clip{{Label: "主机", Content: "10.0.0.2"}},
		Collected: []string{
			"boiler-room/blacksmiths/copper-bar", "boiler-room/blacksmiths/iron-bar", "boiler-room/blacksmiths/gold-bar",
			"boiler-room/geologists/quartz", "boiler-room/geologists/earth-crystal", "boiler-room/geologists/frozen-tear", "boiler-room/geologists/fire-quartz",
			"boiler-room/adventurers/slime", "boiler-room/adventurers/bat-wing",
			"crafts-room/exotic-foraging/coconut",
			"crafts-room/summer-foraging/grape", "crafts-room/summer-foraging/spice-berry", "crafts-room/summer-foraging/sweet-pea",
			"gone/from/catalog",
		},
	}
	text := stateText(state, catalog)
	assertContains(t, text,
		"当前日期：第 1 年 夏季 12 日（星期五）\n\n## 任务\n[ ] 未完成，[x] 已完成，# 后面是任务 id。\n"+
			"- [x] #1 修桥（连同 2 个子任务都已完成）\n- [x] #4 买背包 @黄色玩家\n- [ ] #5 修好 温室 @蓝色玩家\n  - [x] #6 春季作物\n\n",
		"## 日历备注\n- 夏季 16 日：交鱼 — 带上 河豚\n- 秋季 1 日：播种\n\n",
		"## 社区中心收集包（已完成 4/31 个）\n### 工艺室（奖励：修好山区通往采石场的桥）\n- 春季采集收集包：已交 0/4。还没交：野山葵 [春]、",
		"- 异国情调采集收集包：已交 1/5，再交 4 样，可选：仙人掌果子、",
		"- 已完成：夏季采集收集包\n",
		"### 锅炉房（已全部完成）\n### 布告栏（奖励：",
	)
	for _, absent := range []string{"砍树", "10.0.0.2", "铁匠的收集包"} {
		if strings.Contains(text, absent) {
			t.Errorf("unexpected %q in:\n%s", absent, text)
		}
	}
	assertContains(t, stateText(State{Date: Date{Year: 1, Season: Spring, Day: 1}}, catalog), "## 任务\n（还没有任务）\n\n## 日历备注\n（没有备注）\n\n")
}
