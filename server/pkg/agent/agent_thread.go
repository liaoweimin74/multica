package agent

import (
	"strings"
)

// AgentThreadEventKind identifies a subagent thread lifecycle transition.
type AgentThreadEventKind string

const (
	AgentThreadStarted  AgentThreadEventKind = "started"
	AgentThreadFinished AgentThreadEventKind = "finished"
)

// AgentThreadEvent is emitted by a backend when the provider's event stream
// reports a subagent thread distinct from the task's own root thread. The
// daemon registers it as a first-class agent_thread row under the running task.
type AgentThreadEvent struct {
	Kind      AgentThreadEventKind
	ThreadID  string
	Title     string
	Status    string // "completed" or "failed" for finished events
	Error     string
}

// codexAgentThreadStarted parses a Codex app-server notification for a newly
// spawned subagent thread. It returns false for the parent thread and for
// notifications that carry no usable thread identity.
func codexAgentThreadStarted(method string, params map[string]any, rootThreadID string) (AgentThreadEvent, bool) {
	threadID, _ := params["threadId"].(string)
	if threadID == "" || threadID == rootThreadID {
		return AgentThreadEvent{}, false
	}
	title := ""
	switch method {
	case "thread/started", "turn/started":
		// A distinct threadId on either notification means the provider opened
		// or resumed a subagent thread.
		if nested, ok := params["item"].(map[string]any); ok {
			title = firstNonEmptyString(nested["title"], nested["name"], nested["agent"])
		}
	case "item/completed", "item/started":
		item, ok := params["item"].(map[string]any)
		if !ok {
			return AgentThreadEvent{}, false
		}
		itemType, _ := item["type"].(string)
		tool, _ := item["tool"].(string)
		if !strings.Contains(strings.ToLower(itemType), "agent") &&
			!strings.Contains(strings.ToLower(tool), "agent") {
			return AgentThreadEvent{}, false
		}
		if result, ok := item["result"].(map[string]any); ok {
			if id, ok := result["threadId"].(string); ok && id != "" {
				threadID = id
			}
			title = firstNonEmptyString(result["title"], result["name"], result["agent"])
		}
		title = firstNonEmptyString(title, item["title"], item["name"], item["agent"], tool)
	default:
		return AgentThreadEvent{}, false
	}
	if title == "" {
		title = "Agent thread"
	}
	return AgentThreadEvent{Kind: AgentThreadStarted, ThreadID: threadID, Title: title}, true
}

func firstNonEmptyString(values ...any) string {
	for _, v := range values {
		if s, ok := v.(string); ok {
			if trimmed := strings.TrimSpace(s); trimmed != "" {
				return trimmed
			}
		}
	}
	return ""
}
