package stardew

import (
	"context"
	"errors"
	"net/http"

	"github.com/google/jsonschema-go/jsonschema"
	"github.com/modelcontextprotocol/go-sdk/mcp"

	"github.com/ziyuanhe/flight/internal/httpapi"
	"github.com/ziyuanhe/flight/internal/platform/auth"
)

const mcpInstructions = `这是用户自己的《星露谷物语》存档助手，记着当前游戏日期、任务清单（可带多层子任务，可指派给联机玩家）和社区中心收集包的进度。
- 动手前先调用 get_state，拿到最新的任务 id 和进度，不要凭记忆里的 id 操作。
- 用户说做完了什么：是任务就用 update_tasks 标记完成，是交了收集包物品就用 set_collected。
- 用户想达成某个目标：先查清楚做法（可以联网搜攻略；收集包物品可以用 lookup_item 查这里整理好的获取方式），再用 add_tasks 建一个任务，把步骤拆成子任务。
- 用户说游戏里到了哪一天：用 set_date 更新日期。
任务标题和物品名都用简体中文，物品用游戏官方中文名。玩家 1–4 依次是蓝色、红色、黄色、紫色玩家。`

// MCPHandler exposes the companion to AI agents as a remote MCP server. Unlike
// the site it has no public part: reading needs the access token too.
type MCPHandler struct {
	token     *auth.AccessToken
	transport http.Handler
}

// NewMCPHandler creates the MCP endpoint. It fails when the embedded bundle
// catalog is unusable.
func NewMCPHandler(service *Service, token *auth.AccessToken) (*MCPHandler, error) {
	catalog, err := parseBundleCatalog(bundlesJSON)
	if err != nil {
		return nil, err
	}
	server := newMCPServer(&mcpTools{service: service, catalog: catalog})
	return &MCPHandler{
		token: token,
		// Every release restarts the process and a reverse proxy sits in front,
		// so there are no sessions to lose and no event streams to keep open.
		transport: mcp.NewStreamableHTTPHandler(
			func(*http.Request) *mcp.Server { return server },
			&mcp.StreamableHTTPOptions{Stateless: true, JSONResponse: true},
		),
	}, nil
}

// ServeHTTP checks the access token and hands the request to the MCP transport.
func (h *MCPHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if !h.token.Enabled() {
		http.NotFound(w, r)
		return
	}
	if !h.token.Matches(r) {
		w.Header().Set("WWW-Authenticate", "Bearer")
		httpapi.WriteError(w, http.StatusUnauthorized, "mcp_token_required", "A valid access token is required.")
		return
	}
	h.transport.ServeHTTP(w, r)
}

func newMCPServer(tools *mcpTools) *mcp.Server {
	server := mcp.NewServer(
		&mcp.Implementation{Name: "flight-stardew", Title: "星露谷助手", Version: "1.0.0"},
		&mcp.ServerOptions{Instructions: mcpInstructions},
	)
	server.AddReceivingMiddleware(explainInvalidArguments)

	addTool(server, tools.getState, &mcp.Tool{
		Name: "get_state", Title: "查看存档进度",
		Description: "读取存档助手的当前状态：游戏日期、全部任务（带 id、完成情况和指派的玩家）、日历备注、社区中心每个收集包的进度和还没交的物品。修改任何东西之前先调用它。",
		Annotations: &mcp.ToolAnnotations{ReadOnlyHint: true},
		InputSchema: objectSchema(""),
	})
	addTool(server, tools.lookupItem, &mcp.Tool{
		Name: "lookup_item", Title: "查收集包物品",
		Description: "按名字查社区中心收集包里的物品：哪些收集包需要它、要几个、什么品质、哪个季节能拿到、怎么获得、现在交了没有。也可以用来确认一样东西是不是收集包需要的。",
		Annotations: &mcp.ToolAnnotations{ReadOnlyHint: true},
		InputSchema: lookupItemSchema(),
	})
	addTool(server, tools.addTasks, &mcp.Tool{
		Name: "add_tasks", Title: "新建任务",
		Description: "新建任务。tasks 里每一项是一个任务，可以用 subtasks 带上多层子任务（连同最上层最多 6 层，一棵任务树最多 60 个任务）。给了 parent_id 就把这些任务挂到那个已有任务下面，否则建成顶层任务。一个目标建一个任务，具体步骤放进子任务；标题要短而具体，把数量、地点、季节和日期写进去，最多 120 个字。assignee 是指派的玩家：1 蓝色、2 红色、3 黄色、4 紫色，不填就跟随上级任务。返回新建任务的 id。",
		Annotations: &mcp.ToolAnnotations{DestructiveHint: jsonschema.Ptr(false)},
		InputSchema: addTasksSchema(),
	})
	addTool(server, tools.updateTasks, &mcp.Tool{
		Name: "update_tasks", Title: "修改任务",
		Description: "修改已有任务：改标题、标记完成或未完成、改指派的玩家，一次可以改多个。把任务标记为完成会连它的所有子任务一起完成；把任务改回未完成会连它的所有上级任务一起改回未完成。子任务全部完成后上级任务不会自动完成，需要时把上级任务也一并标记。id 来自 get_state。",
		Annotations: &mcp.ToolAnnotations{DestructiveHint: jsonschema.Ptr(false), IdempotentHint: true},
		InputSchema: updateTasksSchema(),
	})
	addTool(server, tools.deleteTasks, &mcp.Tool{
		Name: "delete_tasks", Title: "删除任务",
		Description: "删除任务，连同它的所有子任务，删除后不能恢复。只在用户明确要删的时候用；任务做完了应该用 update_tasks 标记完成，不要删。",
		Annotations: &mcp.ToolAnnotations{DestructiveHint: jsonschema.Ptr(true)},
		InputSchema: deleteTasksSchema(),
	})
	addTool(server, tools.setCollected, &mcp.Tool{
		Name: "set_collected", Title: "勾选收集包物品",
		Description: "记录社区中心收集包的物品交了没有，一次可以记多个。item 写物品的游戏官方中文名，也可以写 lookup_item 给出的 key；同名物品出现在多个收集包时，用 bundle 写明是哪个收集包。collected 不填就是已交，填 false 是撤销。金库收集包的物品名是“金币”，用 bundle 指明是哪一个，例如“2,500金收集包”。",
		Annotations: &mcp.ToolAnnotations{DestructiveHint: jsonschema.Ptr(false), IdempotentHint: true},
		InputSchema: setCollectedSchema(),
	})
	addTool(server, tools.setDate, &mcp.Tool{
		Name: "set_date", Title: "设置游戏日期",
		Description: "把存档助手的当前游戏日期设为某一天。season 取 spring（春）、summer（夏）、fall（秋）、winter（冬），day 是 1–28。",
		Annotations: &mcp.ToolAnnotations{DestructiveHint: jsonschema.Ptr(false), IdempotentHint: true},
		InputSchema: setDateSchema(),
	})
	return server
}

// addTool registers a tool that answers with one piece of text. The SDK turns
// an error into a tool error, which the model reads like any other answer.
func addTool[In any](server *mcp.Server, run func(context.Context, In) (string, error), tool *mcp.Tool) {
	tool.Annotations.Title = tool.Title
	// All tools work on the save alone; none reaches out to other systems.
	tool.Annotations.OpenWorldHint = jsonschema.Ptr(false)
	mcp.AddTool(server, tool, func(ctx context.Context, _ *mcp.CallToolRequest, input In) (*mcp.CallToolResult, any, error) {
		text, err := run(ctx, input)
		if err != nil {
			return nil, nil, err
		}
		return &mcp.CallToolResult{Content: []mcp.Content{&mcp.TextContent{Text: text}}}, nil, nil
	})
}

// explainInvalidArguments adds what to do next, in Chinese, to the SDK's own
// English message about arguments that do not fit a tool's schema.
func explainInvalidArguments(next mcp.MethodHandler) mcp.MethodHandler {
	return func(ctx context.Context, method string, request mcp.Request) (mcp.Result, error) {
		result, err := next(ctx, method, request)
		call, ok := result.(*mcp.CallToolResult)
		if err != nil || !ok || call == nil || !call.IsError {
			return result, err
		}
		// Every error of our own is a toolFailure, so the rest is the SDK's.
		var failure toolFailure
		if cause := call.GetError(); cause != nil && !errors.As(cause, &failure) {
			call.Content = nil
			call.SetError(toolFailure("参数不符合要求，什么都没有改。对照工具的参数说明改好，再调用一次：" + cause.Error()))
		}
		return call, nil
	}
}
