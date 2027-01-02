package daemon

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
)

// RegisterAgentThread calls the server endpoint that records a spawned
// subagent thread under the running task. Thread and chat session UUIDs are
// minted by the daemon so even short-lived subagent threads get a stable id.
func (c *Client) RegisterAgentThread(ctx context.Context, taskID, title string) (threadID, chatSessionID string, err error) {
	threadID = uuid.NewString()
	chatSessionID = uuid.NewString()
	req := map[string]string{
		"thread_id":       threadID,
		"chat_session_id": chatSessionID,
		"title":           title,
	}
	var resp struct {
		TaskID        string `json:"task_id"`
		ChatSessionID string `json:"chat_session_id"`
	}
	callCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	if err := c.postJSON(callCtx, fmt.Sprintf("/api/daemon/tasks/%s/agent-threads", taskID), req, &resp); err != nil {
		return "", "", err
	}
	return threadID, chatSessionID, nil
}

func (c *Client) FinishAgentThread(ctx context.Context, taskID, threadID, status, errMsg string) error {
	req := map[string]any{"status": status}
	if errMsg != "" {
		req["error"] = errMsg
	}
	callCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	return c.postJSON(callCtx, fmt.Sprintf("/api/daemon/tasks/%s/agent-threads/%s/finish", taskID, threadID), req, nil)
}
