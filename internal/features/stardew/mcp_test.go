package stardew

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"github.com/ziyuanhe/flight/internal/platform/auth"
)

const testMCPToken = "a-test-token-that-is-long-enough-1234"

func newTestMCPServer(t *testing.T, secret string) (*httptest.Server, *Service) {
	t.Helper()
	service := newTestService(t)
	handler, err := NewMCPHandler(service, auth.NewAccessToken(secret))
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	return server, service
}

// headerTransport adds one header to every request, as an MCP client with a
// fixed credential does.
type headerTransport struct{ name, value string }

func (h headerTransport) RoundTrip(request *http.Request) (*http.Response, error) {
	request = request.Clone(request.Context())
	request.Header.Set(h.name, h.value)
	return http.DefaultTransport.RoundTrip(request)
}

func connectMCP(t *testing.T, endpoint, header, value string) (*mcp.ClientSession, error) {
	t.Helper()
	client := mcp.NewClient(&mcp.Implementation{Name: "test", Version: "1"}, nil)
	session, err := client.Connect(context.Background(), &mcp.StreamableClientTransport{
		Endpoint:   endpoint,
		HTTPClient: &http.Client{Transport: headerTransport{header, value}},
		MaxRetries: -1,
	}, nil)
	if err == nil {
		t.Cleanup(func() { _ = session.Close() })
	}
	return session, err
}

func newTestMCPSession(t *testing.T) (*mcp.ClientSession, *Service) {
	t.Helper()
	server, service := newTestMCPServer(t, testMCPToken)
	session, err := connectMCP(t, server.URL, "Authorization", "Bearer "+testMCPToken)
	if err != nil {
		t.Fatal(err)
	}
	return session, service
}

// callTool sends raw JSON arguments and returns the text of the answer.
func callTool(t *testing.T, session *mcp.ClientSession, name, arguments string) (string, bool) {
	t.Helper()
	result, err := session.CallTool(context.Background(), &mcp.CallToolParams{Name: name, Arguments: json.RawMessage(arguments)})
	if err != nil {
		t.Fatalf("%s %s: %v", name, arguments, err)
	}
	if len(result.Content) != 1 || result.StructuredContent != nil {
		t.Fatalf("%s: want exactly one text block, got %+v", name, result)
	}
	return result.Content[0].(*mcp.TextContent).Text, result.IsError
}

func mustCall(t *testing.T, session *mcp.ClientSession, name, arguments string) string {
	t.Helper()
	text, isError := callTool(t, session, name, arguments)
	if isError {
		t.Fatalf("%s %s failed: %s", name, arguments, text)
	}
	return text
}

func mustFail(t *testing.T, session *mcp.ClientSession, name, arguments string) string {
	t.Helper()
	text, isError := callTool(t, session, name, arguments)
	if !isError {
		t.Fatalf("%s %s did not fail: %s", name, arguments, text)
	}
	return text
}

func currentState(t *testing.T, service *Service) State {
	t.Helper()
	state, err := service.State(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	return state
}

func TestMCPAccess(t *testing.T) {
	const body = `{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}`
	service := newTestService(t)
	owner := auth.NewSessionManager("password", "master-key-for-tests")
	for _, test := range []struct {
		name, secret, method string
		header, value        string
		ownerCookie          bool
		status               int
	}{
		{name: "disabled", method: http.MethodPost, header: "Authorization", value: "Bearer " + testMCPToken, status: http.StatusNotFound},
		{name: "no token", secret: testMCPToken, method: http.MethodPost, status: http.StatusUnauthorized},
		{name: "no token, GET", secret: testMCPToken, method: http.MethodGet, status: http.StatusUnauthorized},
		{name: "wrong token", secret: testMCPToken, method: http.MethodPost, header: "Authorization", value: "Bearer nope", status: http.StatusUnauthorized},
		{name: "owner cookie", secret: testMCPToken, method: http.MethodPost, ownerCookie: true, status: http.StatusUnauthorized},
		{name: "bearer", secret: testMCPToken, method: http.MethodPost, header: "Authorization", value: "Bearer " + testMCPToken, status: http.StatusOK},
		{name: "api key", secret: testMCPToken, method: http.MethodPost, header: "X-API-Key", value: testMCPToken, status: http.StatusOK},
		{name: "GET", secret: testMCPToken, method: http.MethodGet, header: "X-API-Key", value: testMCPToken, status: http.StatusMethodNotAllowed},
	} {
		t.Run(test.name, func(t *testing.T) {
			handler, err := NewMCPHandler(service, auth.NewAccessToken(test.secret))
			if err != nil {
				t.Fatal(err)
			}
			request := httptest.NewRequest(test.method, "/api/v1/stardew/mcp", strings.NewReader(body))
			request.Header.Set("Content-Type", "application/json")
			request.Header.Set("Accept", "application/json, text/event-stream")
			if test.header != "" {
				request.Header.Set(test.header, test.value)
			}
			if test.ownerCookie {
				cookies := httptest.NewRecorder()
				owner.SetOwnerCookie(cookies, service.now())
				request.AddCookie(cookies.Result().Cookies()[0])
			}
			recorder := httptest.NewRecorder()
			handler.ServeHTTP(recorder, request)
			if recorder.Code != test.status {
				t.Fatalf("status = %d body = %s", recorder.Code, recorder.Body)
			}
			if test.status == http.StatusUnauthorized {
				if recorder.Header().Get("WWW-Authenticate") != "Bearer" || decodePublicError(t, recorder).Code != "mcp_token_required" {
					t.Fatalf("headers = %v body = %s", recorder.Header(), recorder.Body)
				}
			}
			if test.status == http.StatusOK && (recorder.Header().Get("Content-Type") != "application/json" || !strings.Contains(recorder.Body.String(), `"get_state"`)) {
				t.Fatalf("headers = %v body = %s", recorder.Header(), recorder.Body)
			}
		})
	}
}

func TestMCPClientAuthentication(t *testing.T) {
	server, _ := newTestMCPServer(t, testMCPToken)
	for header, value := range map[string]string{"Authorization": "Bearer " + testMCPToken, "X-API-Key": testMCPToken} {
		session, err := connectMCP(t, server.URL, header, value)
		if err != nil {
			t.Fatalf("%s: %v", header, err)
		}
		if info := session.InitializeResult(); info.ServerInfo.Name != "flight-stardew" || info.Instructions != mcpInstructions {
			t.Fatalf("initialize result = %+v", info)
		}
	}
	if _, err := connectMCP(t, server.URL, "X-API-Key", "nope"); err == nil {
		t.Fatal("a wrong key was accepted")
	}
}

func TestMCPToolList(t *testing.T) {
	session, _ := newTestMCPSession(t)
	list, err := session.ListTools(context.Background(), nil)
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, tool := range list.Tools {
		names = append(names, tool.Name)
		hints := tool.Annotations
		if hints == nil || tool.Title == "" || hints.Title != tool.Title || hints.OpenWorldHint == nil || *hints.OpenWorldHint {
			t.Errorf("%s: title = %q annotations = %+v", tool.Name, tool.Title, hints)
			continue
		}
		if readOnly := tool.Name == "get_state" || tool.Name == "lookup_item"; hints.ReadOnlyHint != readOnly {
			t.Errorf("%s: read-only hint = %v", tool.Name, hints.ReadOnlyHint)
		} else if !readOnly && (hints.DestructiveHint == nil || *hints.DestructiveHint != (tool.Name == "delete_tasks")) {
			t.Errorf("%s: destructive hint = %v", tool.Name, hints.DestructiveHint)
		}
		encoded, err := json.Marshal(tool.InputSchema)
		if err != nil {
			t.Fatal(err)
		}
		schema := string(encoded)
		if strings.Contains(schema, "$ref") || strings.Contains(schema, "$defs") || !strings.Contains(schema, `"properties"`) || !strings.Contains(schema, `"additionalProperties":false`) {
			t.Errorf("%s: schema = %s", tool.Name, schema)
		}
		if tool.Name == "add_tasks" && strings.Count(schema, `"subtasks"`) != MaxTaskDepth-1 {
			t.Errorf("add_tasks nests %d levels of subtasks", strings.Count(schema, `"subtasks"`))
		}
	}
	slices.Sort(names)
	if want := []string{"add_tasks", "delete_tasks", "get_state", "lookup_item", "set_collected", "set_date", "update_tasks"}; !slices.Equal(names, want) {
		t.Fatalf("tools = %v", names)
	}
}

func TestMCPTaskFlow(t *testing.T) {
	session, service := newTestMCPSession(t)

	assertContains(t, mustCall(t, session, "get_state", `{}`), "当前日期：第 1 年 春季 1 日（星期一）", "（还没有任务）", "（已完成 0/31 个）")

	text := mustCall(t, session, "add_tasks", `{"tasks":[{"title":"修好温室","assignee":1,"subtasks":[{"title":"春季作物","subtasks":[{"title":"种防风草"}]},{"title":"夏季作物"}]},{"title":"买背包"}]}`)
	if want := "已新建：\n- [ ] #1 修好温室 @蓝色玩家\n  - [ ] #2 春季作物\n    - [ ] #3 种防风草\n  - [ ] #4 夏季作物\n- [ ] #5 买背包"; text != want {
		t.Fatalf("add_tasks = %q", text)
	}

	text = mustCall(t, session, "add_tasks", `{"parent_id":4,"tasks":[{"title":"种蓝莓","assignee":2}]}`)
	if text != "已新建：\n- [ ] #6 种蓝莓 @红色玩家" {
		t.Fatalf("add_tasks under a parent = %q", text)
	}
	if blueberry := taskByTitle(t, currentState(t, service), "种蓝莓"); *blueberry.ParentID != 4 || blueberry.Assignee != 2 {
		t.Fatalf("stored task = %+v", blueberry)
	}

	text = mustCall(t, session, "update_tasks", `{"updates":[{"id":3,"done":true},{"id":4,"title":"夏季作物 4 种","assignee":4}]}`)
	if want := "已修改 2 个任务。现在是：\n- [ ] #1 修好温室 @蓝色玩家\n  - [ ] #2 春季作物\n    - [x] #3 种防风草\n  - [ ] #4 夏季作物 4 种 @紫色玩家\n    - [ ] #6 种蓝莓 @红色玩家"; text != want {
		t.Fatalf("update_tasks = %q", text)
	}
	text = mustFail(t, session, "update_tasks", `{"updates":[{"id":99,"done":true},{"id":5},{"id":5,"done":true},{"id":5,"title":"  "}]}`)
	assertContains(t, text, "已修改 1 个任务。现在是：\n- [x] #5 买背包\n", "有 3 项没有处理：",
		"- 第 1 项（#99）：没有 id 为 99 的任务，先调用 get_state", "- 第 2 项（#5）：只写了 id", "- 第 4 项（#5）：title 不能为空")
	state := currentState(t, service)
	if !taskByTitle(t, state, "种防风草").Done || !taskByTitle(t, state, "买背包").Done || taskByTitle(t, state, "夏季作物 4 种").Assignee != 4 {
		t.Fatalf("state after updates = %+v", state.Tasks)
	}

	text = mustFail(t, session, "delete_tasks", `{"ids":[2,3,99,5]}`)
	if want := "已删除：\n- #2 春季作物（连同 1 个子任务）\n- #5 买背包\n\n有 1 项没有处理：\n- 第 3 项（#99）：没有 id 为 99 的任务，先调用 get_state 看最新的任务列表"; text != want {
		t.Fatalf("delete_tasks = %q", text)
	}
	if text = mustCall(t, session, "delete_tasks", `{"ids":[6,1]}`); text != "已删除：\n- #6 种蓝莓\n- #1 修好温室（连同 1 个子任务）" {
		t.Fatalf("delete_tasks = %q", text)
	}
	if state := currentState(t, service); len(state.Tasks) != 0 {
		t.Fatalf("tasks left = %+v", state.Tasks)
	}
}

func TestMCPAddTasksFailures(t *testing.T) {
	session, service := newTestMCPSession(t)

	tooMany := `{"title":"太大","subtasks":[` + strings.TrimSuffix(strings.Repeat(`{"title":"子"},`, MaxTreeNodes), ",") + `]}`
	text := mustFail(t, session, "add_tasks", `{"tasks":[{"title":"第一个"},`+tooMany+`,{"title":"第三个"}]}`)
	assertContains(t, text, "这些任务已经建好，不要重复新建：\n- [ ] #1 第一个\n\n", "第 2 个任务「太大」没有建成：一棵任务树最多 6 层、60 个任务", "它后面的 1 个任务也没有建")
	if state := currentState(t, service); len(state.Tasks) != 1 {
		t.Fatalf("tasks = %+v", state.Tasks)
	}

	assertContains(t, mustFail(t, session, "add_tasks", `{"parent_id":99,"tasks":[{"title":"孤儿"}]}`), "没有 id 为 99 的上级任务，先调用 get_state")

	nested := `{"title":"叶"}`
	for range MaxTaskDepth - 1 {
		nested = `{"title":"层","subtasks":[` + nested + `]}`
	}
	assertContains(t, mustFail(t, session, "add_tasks", `{"parent_id":1,"tasks":[`+nested+`]}`), "挂到 #1 下面就超过 6 层了")
	mustCall(t, session, "add_tasks", `{"tasks":[`+nested+`]}`)

	// Arguments outside the schema never reach the service.
	for _, arguments := range []string{
		`{"tasks":[{"title":"层","subtasks":[` + nested + `]}]}`,
		`{"tasks":[]}`,
		`{"tasks":[{"title":"` + strings.Repeat("长", MaxTitleLength+1) + `"}]}`,
		`{"tasks":[{"title":"x","assignee":5}]}`,
		`{"tasks":[{"title":"x","steps":[]}]}`,
	} {
		assertContains(t, mustFail(t, session, "add_tasks", arguments), "参数不符合要求，什么都没有改。")
	}
	mustCall(t, session, "add_tasks", `{"tasks":[{"title":"`+strings.Repeat("长", MaxTitleLength)+`"}]}`)
	if state := currentState(t, service); len(state.Tasks) != 1+MaxTaskDepth+1 {
		t.Fatalf("%d tasks are stored", len(state.Tasks))
	}
}

func TestMCPCollectedFlow(t *testing.T) {
	session, service := newTestMCPSession(t)

	text := mustCall(t, session, "set_collected", `{"items":[{"item":"青豆"},{"item":"pantry/spring-crops/cauliflower"},{"item":"青豆","collected":true},{"item":"木材"},{"item":"木材"}]}`)
	if want := "- 青豆：已记为已交。春季作物收集包 1/4\n- 花椰菜：已记为已交。春季作物收集包 2/4\n- 青豆：本来就是已交。春季作物收集包 2/4\n- 木材：已记为已交。建筑收集包 1/4\n- 木材：已记为已交。建筑收集包 2/4"; text != want {
		t.Fatalf("set_collected = %q", text)
	}

	text = mustFail(t, session, "set_collected", `{"items":[{"item":"防风草"},{"item":"土豆"},{"item":"鹦鹉"},{"item":"土豆","bundle":"湖鱼收集包"},{"item":"钻石"}]}`)
	assertContains(t, text, "- 土豆：已记为已交。春季作物收集包 3/4\n\n有 4 项没有处理：\n",
		"- 不止一个收集包需要「防风草」，用 bundle 写明是哪一个：\n  - 春季作物收集包：防风草 [春]，还没交，key：pantry/spring-crops/parsnip\n  - 高品质作物收集包：防风草 ×5（金星） [春]，还没交，key：pantry/quality-crops/parsnip",
		"- 没有收集包需要「鹦鹉」。名字相近的有：鹦鹉螺",
		"- 「湖鱼收集包」里没有「土豆」", "- 没有收集包需要「钻石」")

	text = mustCall(t, session, "set_collected", `{"items":[{"item":"防风草","bundle":"春季作物"}]}`)
	if text != "- 防风草：已记为已交。春季作物收集包 4/4，这个收集包集齐了" {
		t.Fatalf("completing a bundle = %q", text)
	}
	text = mustCall(t, session, "set_collected", `{"items":[{"item":"防风草","bundle":"春季作物收集包","collected":false}]}`)
	if text != "- 防风草：已改回未交。春季作物收集包 3/4" {
		t.Fatalf("unmarking = %q", text)
	}
	if collected := currentState(t, service).Collected; len(collected) != 5 || slices.Contains(collected, "pantry/spring-crops/parsnip") {
		t.Fatalf("collected = %v", collected)
	}

	text = mustCall(t, session, "set_collected", `{"items":[{"item":"金币","bundle":"2,500金收集包"},{"item":"金币","bundle":"5,000金收集包"},{"item":"金币","bundle":"10,000金收集包"},{"item":"金币","bundle":"25,000金收集包"}]}`)
	assertContains(t, text, "- 金币：已记为已交。25,000金收集包 1/1，这个收集包集齐了，金库全部完成")
	if strings.Count(text, "全部完成") != 1 {
		t.Fatalf("the room was completed more than once: %s", text)
	}
}

func TestMCPLookupItem(t *testing.T) {
	session, _ := newTestMCPSession(t)
	mustCall(t, session, "set_collected", `{"items":[{"item":"野山葵"}]}`)

	assertContains(t, mustCall(t, session, "lookup_item", `{"name":" 野山葵 "}`),
		"野山葵 —— 工艺室 · 春季采集收集包（已交 1/4）\n状态：已交\n需要：1 个，季节：春季\n获得：春季地面采集\n- ", "\nkey：crafts-room/spring-foraging/wild-horseradish")
	text := mustCall(t, session, "lookup_item", `{"name":"玉米"}`)
	assertContains(t, text, "需要：5 个（金星），季节：夏季、秋季", "\n\n玉米 —— 茶水间 · 高品质作物收集包（已交 0/3）\n状态：还没交\n")
	assertContains(t, mustCall(t, session, "lookup_item", `{"name":"硬木"}`), "需要：10 个，季节：全年")
	text = mustCall(t, session, "lookup_item", `{"name":"鱼"}`)
	if strings.Count(text, "key：") != maxLookupResults {
		t.Fatalf("lookup is not capped: %s", text)
	}
	assertContains(t, text, "项没有列出")
	if text := mustCall(t, session, "lookup_item", `{"name":"钻石"}`); text != "没有收集包需要「钻石」。" {
		t.Fatalf("unknown item = %q", text)
	}
	assertContains(t, mustFail(t, session, "lookup_item", `{"name":"  "}`), "name 不能为空")
}

func TestMCPSetDate(t *testing.T) {
	session, service := newTestMCPSession(t)
	if _, err := service.AddEvent(context.Background(), Event{Season: Fall, Day: 3, Title: "收南瓜", Note: "带箱子"}); err != nil {
		t.Fatal(err)
	}
	if text := mustCall(t, session, "set_date", `{"year":2,"season":"fall","day":3}`); text != "当前日期已设为：第 2 年 秋季 3 日（星期三）\n这一天的日历备注：\n- 秋季 3 日：收南瓜 — 带箱子" {
		t.Fatalf("set_date = %q", text)
	}
	if text := mustCall(t, session, "set_date", `{"year":2,"season":"fall","day":4}`); strings.Contains(text, "日历备注") {
		t.Fatalf("set_date = %q", text)
	}
	assertContains(t, mustFail(t, session, "set_date", `{"year":2,"season":"fall","day":29}`), "参数不符合要求")
	if date := currentState(t, service).Date; date != (Date{Year: 2, Season: Fall, Day: 4}) {
		t.Fatalf("date = %+v", date)
	}
}

func TestMCPHidesUnexpectedErrors(t *testing.T) {
	session, service := newTestMCPSession(t)
	if err := service.repository.(*SQLiteRepository).db.Close(); err != nil {
		t.Fatal(err)
	}
	if text := mustFail(t, session, "get_state", `{}`); text != "服务器出错了，稍后再试" {
		t.Fatalf("get_state = %q", text)
	}
}
