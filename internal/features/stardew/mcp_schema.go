package stardew

import "github.com/google/jsonschema-go/jsonschema"

// The input schemas are written out instead of being inferred from the input
// structs: struct tags cannot express the limits, and a recursive struct would
// need $ref, which some MCP clients mishandle. The jsonschema package does not
// allow one schema value in two places, so every schema comes from a function.

const (
	maxTasksPerCall   = 20
	maxEntriesPerCall = 50
	maxLookupLength   = 40
	maxBundleLength   = 60
)

type schemaProperty struct {
	name     string
	schema   *jsonschema.Schema
	required bool
}

func required(name string, schema *jsonschema.Schema) schemaProperty {
	return schemaProperty{name: name, schema: schema, required: true}
}

func optional(name string, schema *jsonschema.Schema) schemaProperty {
	return schemaProperty{name: name, schema: schema}
}

// objectSchema describes an object that takes exactly these properties.
func objectSchema(description string, properties ...schemaProperty) *jsonschema.Schema {
	object := &jsonschema.Schema{
		Type:                 "object",
		Description:          description,
		Properties:           map[string]*jsonschema.Schema{},
		AdditionalProperties: &jsonschema.Schema{Not: &jsonschema.Schema{}}, // encodes as false
	}
	for _, property := range properties {
		object.Properties[property.name] = property.schema
		object.PropertyOrder = append(object.PropertyOrder, property.name)
		if property.required {
			object.Required = append(object.Required, property.name)
		}
	}
	return object
}

func textSchema(description string, minLength, maxLength int) *jsonschema.Schema {
	return &jsonschema.Schema{Type: "string", Description: description, MinLength: &minLength, MaxLength: &maxLength}
}

func integerSchema(description string, minimum, maximum int) *jsonschema.Schema {
	return &jsonschema.Schema{Type: "integer", Description: description, Minimum: jsonschema.Ptr(float64(minimum)), Maximum: jsonschema.Ptr(float64(maximum))}
}

func idSchema(description string) *jsonschema.Schema {
	return &jsonschema.Schema{Type: "integer", Description: description, Minimum: jsonschema.Ptr(1.0)}
}

func booleanSchema(description string) *jsonschema.Schema {
	return &jsonschema.Schema{Type: "boolean", Description: description}
}

// listSchema describes a non-empty list.
func listSchema(description string, maxItems int, items *jsonschema.Schema) *jsonschema.Schema {
	return &jsonschema.Schema{Type: "array", Description: description, Items: items, MinItems: jsonschema.Ptr(1), MaxItems: &maxItems}
}

func lookupItemSchema() *jsonschema.Schema {
	return objectSchema("", required("name", textSchema("物品的游戏官方中文名，可以只写一部分", 1, maxLookupLength)))
}

func addTasksSchema() *jsonschema.Schema {
	return objectSchema("",
		required("tasks", listSchema("要新建的任务，按顺序建", maxTasksPerCall, taskSchema(1))),
		optional("parent_id", idSchema("挂到哪个已有任务下面，填它的 id；不填就建成顶层任务")),
	)
}

// taskSchema describes a task at the given level; the deepest level has no
// subtasks property.
func taskSchema(level int) *jsonschema.Schema {
	properties := []schemaProperty{
		required("title", textSchema("任务标题，短而具体", 1, MaxTitleLength)),
		optional("assignee", integerSchema("指派的玩家：1 蓝色、2 红色、3 黄色、4 紫色；不填或填 0 就跟随上级任务", 0, MaxPlayers)),
	}
	if level < MaxTaskDepth {
		subtasks := &jsonschema.Schema{Type: "array", Description: "子任务，按先后顺序排列", Items: taskSchema(level + 1)}
		properties = append(properties, optional("subtasks", subtasks))
	}
	return objectSchema("", properties...)
}

func updateTasksSchema() *jsonschema.Schema {
	return objectSchema("", required("updates", listSchema("要改的任务，按顺序改", maxEntriesPerCall, objectSchema("除了 id，至少再填一项要改的内容",
		required("id", idSchema("任务的 id，来自 get_state")),
		optional("title", textSchema("新的标题", 1, MaxTitleLength)),
		optional("done", booleanSchema("true 标记完成，false 改回未完成")),
		optional("assignee", integerSchema("指派的玩家：1 蓝色、2 红色、3 黄色、4 紫色；0 取消指派", 0, MaxPlayers)),
	))))
}

func deleteTasksSchema() *jsonschema.Schema {
	return objectSchema("", required("ids", listSchema("要删除的任务的 id，来自 get_state", maxEntriesPerCall, idSchema("任务的 id"))))
}

func setCollectedSchema() *jsonschema.Schema {
	return objectSchema("", required("items", listSchema("要记录的物品，按顺序记", maxEntriesPerCall, objectSchema("",
		required("item", textSchema("物品的游戏官方中文名，或者 lookup_item 给出的 key", 1, maxItemKeyLength)),
		optional("bundle", &jsonschema.Schema{Type: "string", Description: "收集包的名字，同名物品出现在多个收集包时用来区分", MaxLength: jsonschema.Ptr(maxBundleLength)}),
		optional("collected", booleanSchema("true 已交，false 撤销；不填就是已交")),
	))))
}

func setDateSchema() *jsonschema.Schema {
	season := &jsonschema.Schema{
		Type: "string", Description: "季节：spring 春、summer 夏、fall 秋、winter 冬",
		Enum: []any{string(Spring), string(Summer), string(Fall), string(Winter)},
	}
	return objectSchema("",
		required("year", integerSchema("第几年", 1, MaxYear)),
		required("season", season),
		required("day", integerSchema("几日", 1, DaysPerSeason)),
	)
}
