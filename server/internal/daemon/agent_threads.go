package daemon

import (
	"context"
	"strings"
	"sync"

	"github.com/multica-ai/multica/server/pkg/agent"
)

// agentThreadReporter bridges provider subagent thread notifications into
// server-side agent_thread rows. It maps a provider's thread id to the stable
// UUIDs minted at registration, so duplicate notifications stay idempotent and
// a later turn/completed can settle the right row.
type agentThreadReporter struct {
	client *Client
	taskID string
	logger interface {
		Warn(msg string, args ...any)
	}

	mu      sync.Mutex
	byOuter map[string]agentThreadRef
}

type agentThreadRef struct {
	taskID        string
	chatSessionID string
}

func newAgentThreadReporter(client *Client, taskID string, logger interface {
	Warn(msg string, args ...any)
}) *agentThreadReporter {
	return &agentThreadReporter{
		client:  client,
		taskID:  taskID,
		logger:  logger,
		byOuter: make(map[string]agentThreadRef),
	}
}

func (r *agentThreadReporter) OnEvent(ev agent.AgentThreadEvent) {
	if r == nil || r.client == nil || ev.ThreadID == "" {
		return
	}
	switch ev.Kind {
	case agent.AgentThreadStarted:
		r.mu.Lock()
		_, exists := r.byOuter[ev.ThreadID]
		r.mu.Unlock()
		if exists {
			return
		}
		threadID, sessionID, err := r.client.RegisterAgentThread(context.Background(), r.taskID, ev.Title)
		if err != nil {
			r.logger.Warn("register agent thread failed", "task_id", r.taskID, "outer_thread_id", ev.ThreadID, "error", err)
			return
		}
		r.mu.Lock()
		r.byOuter[ev.ThreadID] = agentThreadRef{taskID: threadID, chatSessionID: sessionID}
		r.mu.Unlock()

	case agent.AgentThreadFinished:
		r.mu.Lock()
		ref, ok := r.byOuter[ev.ThreadID]
		delete(r.byOuter, ev.ThreadID)
		r.mu.Unlock()
		if !ok {
			return
		}
		status := ev.Status
		if status != "failed" {
			status = "completed"
		}
		if err := r.client.FinishAgentThread(context.Background(), r.taskID, ref.taskID, status, ev.Error); err != nil {
			r.logger.Warn("finish agent thread failed", "task_id", r.taskID, "thread_id", ref.taskID, "error", err)
		}
	}
}

// Drain cancels every still-running thread before the parent task is reported
// terminal, so no thread is left dangling in the chat tree.
func (r *agentThreadReporter) Drain() {
	if r == nil || r.client == nil {
		return
	}
	r.mu.Lock()
	pending := r.byOuter
	r.byOuter = make(map[string]agentThreadRef)
	r.mu.Unlock()
	for outer, ref := range pending {
		if err := r.client.FinishAgentThread(context.Background(), r.taskID, ref.taskID, "failed", "parent run finished"); err != nil {
			r.logger.Warn("drain agent thread failed", "task_id", r.taskID, "outer_thread_id", outer, "error", err)
		}
	}
}

// IsAgentThreadNotification is used by backends that need to distinguish
// subagent notifications from root-thread lifecycle events.
func IsAgentThreadNotification(rootThreadID, threadID string) bool {
	return threadID != "" && rootThreadID != "" && strings.TrimSpace(threadID) != strings.TrimSpace(rootThreadID)
}
