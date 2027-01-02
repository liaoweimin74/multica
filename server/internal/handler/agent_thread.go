package handler

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	db "github.com/multica-ai/multica/server/pkg/db/generated"
	"github.com/multica-ai/multica/server/pkg/protocol"
)

type daemonRegisterAgentThreadRequest struct {
	ThreadID      string `json:"thread_id"`
	ChatSessionID string `json:"chat_session_id"`
	Title         string `json:"title"`
}

type daemonRegisterAgentThreadResponse struct {
	TaskID        string `json:"task_id"`
	ChatSessionID string `json:"chat_session_id"`
}

// DaemonRegisterAgentThread records a subagent thread spawned during an issue
// run: a dedicated chat_session under the run's session plus a first-class
// agent_task_queue row (task_kind='agent_thread'). The daemon then streams the
// thread's transcript through the ordinary POST /tasks/{taskId}/messages path.
func (h *Handler) DaemonRegisterAgentThread(w http.ResponseWriter, r *http.Request) {
	parentTaskID := chi.URLParam(r, "taskId")
	parentUUID, ok := parseUUIDOrBadRequest(w, parentTaskID, "task_id")
	if !ok {
		return
	}
	var req daemonRegisterAgentThreadRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	threadUUID, ok := parseUUIDOrBadRequest(w, req.ThreadID, "thread_id")
	if !ok {
		return
	}
	sessionUUID, ok := parseUUIDOrBadRequest(w, req.ChatSessionID, "chat_session_id")
	if !ok {
		return
	}
	title := strings.TrimSpace(req.Title)
	if title == "" {
		title = "Agent thread"
	}
	if len([]rune(title)) > 200 {
		title = string([]rune(title)[:200])
	}

	parent, err := h.Queries.GetAgentThreadParent(r.Context(), parentUUID)
	if err != nil {
		writeError(w, http.StatusNotFound, "task not found")
		return
	}
	wsID := uuidToString(parent.WorkspaceID)
	if !h.requireDaemonWorkspaceAccess(w, r, wsID) {
		return
	}
	// Only the runtime bound to this task may register its child threads.
	rt, err := h.Queries.GetAgentRuntime(r.Context(), parent.RuntimeID)
	if err != nil || uuidToString(rt.WorkspaceID) != wsID ||
		!daemonRuntimeBindingAllowed(r, rt.DaemonID, rt.OwnerID) {
		writeError(w, http.StatusNotFound, "task not found")
		return
	}

	creatorID := parent.CreatorID
	if parent.OriginatorUserID.Valid {
		creatorID = parent.OriginatorUserID
	}
	tx, err := h.TxStarter.Begin(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to register agent thread")
		return
	}
	defer tx.Rollback(r.Context())
	qtx := h.Queries.WithTx(tx)

	if _, err := qtx.CreateAgentThreadSession(r.Context(), db.CreateAgentThreadSessionParams{
		ID:              sessionUUID,
		ParentSessionID: parent.ParentSessionID,
		Title:           title,
	}); err != nil {
		slog.Warn("create agent thread session failed", "parent_task_id", parentTaskID, "error", err)
		writeError(w, http.StatusInternalServerError, "failed to register agent thread")
		return
	}
	if _, err := qtx.RegisterAgentThread(r.Context(), db.RegisterAgentThreadParams{
		ID:           threadUUID,
		ParentTaskID: parentUUID,
		ChatSessionID: sessionUUID,
		ThreadTitle:  strToText(title),
	}); err != nil {
		slog.Warn("register agent thread failed", "parent_task_id", parentTaskID, "error", err)
		writeError(w, http.StatusInternalServerError, "failed to register agent thread")
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to register agent thread")
		return
	}

	h.publishChat(protocol.EventChatSessionCreated, wsID, "member", uuidToString(creatorID), req.ChatSessionID,
		protocol.ChatSessionCreatedPayload{
			WorkspaceID:   wsID,
			ChatSessionID: req.ChatSessionID,
			AgentID:       uuidToString(parent.AgentID),
			CreatorID:     uuidToString(creatorID),
			Title:         title,
			IssueID:       uuidToString(parent.IssueID),
		})
	writeJSON(w, http.StatusOK, daemonRegisterAgentThreadResponse{
		TaskID:        req.ThreadID,
		ChatSessionID: req.ChatSessionID,
	})
}

type daemonFinishAgentThreadRequest struct {
	Status string  `json:"status"`
	Error  *string `json:"error"`
}

// DaemonFinishAgentThread settles an agent_thread row without triggering the
// turn-task chat settlement paths (CompleteTask/FailTask).
func (h *Handler) DaemonFinishAgentThread(w http.ResponseWriter, r *http.Request) {
	threadUUID, ok := parseUUIDOrBadRequest(w, chi.URLParam(r, "threadId"), "task_id")
	if !ok {
		return
	}
	var req daemonFinishAgentThreadRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if req.Status != "completed" && req.Status != "failed" {
		writeError(w, http.StatusBadRequest, "status must be completed or failed")
		return
	}
	scope, err := h.Queries.GetAgentThreadScope(r.Context(), threadUUID)
	if err != nil {
		writeError(w, http.StatusNotFound, "task not found")
		return
	}
	wsID := uuidToString(scope.WorkspaceID)
	if !h.requireDaemonWorkspaceAccess(w, r, wsID) {
		return
	}
	if uuidToString(scope.RuntimeWorkspaceID) != wsID ||
		!daemonRuntimeBindingAllowed(r, scope.RuntimeDaemonID, scope.RuntimeOwnerID) {
		writeError(w, http.StatusNotFound, "task not found")
		return
	}

	if req.Status == "completed" {
		_, err = h.Queries.CompleteAgentThread(r.Context(), threadUUID)
	} else {
		_, err = h.Queries.FailAgentThread(r.Context(), db.FailAgentThreadParams{
			ID:    threadUUID,
			Error: ptrToText(req.Error),
		})
	}
	if err != nil {
		if err == pgx.ErrNoRows {
			writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
			return
		}
		writeError(w, http.StatusInternalServerError, "failed to finish agent thread")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

type chatThreadTreeRun struct {
	SessionID       string  `json:"session_id"`
	Title           string  `json:"title"`
	IssueID         string  `json:"issue_id"`
	IssueTitle      string  `json:"issue_title"`
	IssueNumber     int32   `json:"issue_number"`
	RunTaskID       string  `json:"run_task_id"`
	RunStatus       string  `json:"run_status"`
	WorkflowStep    *string `json:"workflow_step"`
	CreatedAt       string  `json:"created_at"`
	UpdatedAt       string  `json:"updated_at"`
	RunCompletedAt  *string `json:"run_completed_at"`
}

type chatThreadTreeThread struct {
	ThreadTaskID  string  `json:"thread_task_id"`
	ParentTaskID  string  `json:"parent_task_id"`
	ChatSessionID string  `json:"chat_session_id"`
	Title         string  `json:"title"`
	Status        string  `json:"status"`
	CreatedAt     string  `json:"created_at"`
	UpdatedAt     string  `json:"updated_at"`
	CompletedAt   *string `json:"completed_at"`
	UnreadCount   int32   `json:"unread_count"`
	AgentID       string  `json:"agent_id"`
	RuntimeID     string  `json:"runtime_id"`
	CreatorID     string  `json:"creator_id"`
	SessionStatus string  `json:"session_status"`
	// CanSend reports whether this runtime supports steering a subagent
	// thread turn. The composer is read-only when false.
	CanSend bool `json:"can_send"`
}

type chatThreadTreeResponse struct {
	Runs    []chatThreadTreeRun    `json:"runs"`
	Threads []chatThreadTreeThread `json:"threads"`
}

// ChatThreadTree returns the issue -> run session -> agent thread hierarchy for
// the current user's workspace chat sessions, so the chat sidebar can render a
// three-level tree in one request instead of N+1 calls.
func (h *Handler) ChatThreadTree(w http.ResponseWriter, r *http.Request) {
	userID, ok := requireUserID(w, r)
	if !ok {
		return
	}
	workspaceID := ctxWorkspaceID(r.Context())
	if !h.requireChatOwnerAccess(w, r, userID, workspaceID) {
		return
	}
	wsUUID, ok := parseUUIDOrBadRequest(w, workspaceID, "workspace id")
	if !ok {
		return
	}
	userUUID, ok := parseUUIDOrBadRequest(w, userID, "user id")
	if !ok {
		return
	}

	runRows, err := h.Queries.ListVisibleRunSessions(r.Context(), db.ListVisibleRunSessionsParams{
		WorkspaceID: wsUUID,
		CreatorID:   userUUID,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to list run sessions")
		return
	}
	threadRows, err := h.Queries.ListVisibleAgentThreads(r.Context(), db.ListVisibleAgentThreadsParams{
		WorkspaceID: wsUUID,
		CreatorID:   userUUID,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to list agent threads")
		return
	}

	resp := chatThreadTreeResponse{
		Runs:    make([]chatThreadTreeRun, 0, len(runRows)),
		Threads: make([]chatThreadTreeThread, 0, len(threadRows)),
	}
	for _, row := range runRows {
		if err := h.sourceContextProjectVisible(r, wsUUID, row.ProjectID); err != nil {
			continue
		}
		resp.Runs = append(resp.Runs, chatThreadTreeRun{
			SessionID:      uuidToString(row.SessionID),
			Title:          row.Title,
			IssueID:        uuidToString(row.IssueID),
			IssueTitle:     row.IssueTitle,
			IssueNumber:    row.IssueNumber,
			RunTaskID:      uuidToString(row.RunTaskID),
			RunStatus:      row.RunStatus,
			WorkflowStep:   textToPtr(row.WorkflowStep),
			CreatedAt:      row.CreatedAt.Time.UTC().Format("2006-01-02T15:04:05.999999Z"),
			UpdatedAt:      row.UpdatedAt.Time.UTC().Format("2006-01-02T15:04:05.999999Z"),
			RunCompletedAt: timestampToPtr(row.RunCompletedAt),
		})
	}
	for _, row := range threadRows {
		if row.ProjectID.Valid {
			if err := h.sourceContextProjectVisible(r, wsUUID, row.ProjectID); err != nil {
				continue
			}
		}
		title := row.ThreadTitle.String
		if title == "" {
			title = row.SessionTitle
		}
		resp.Threads = append(resp.Threads, chatThreadTreeThread{
			ThreadTaskID:  uuidToString(row.ThreadTaskID),
			ParentTaskID:  uuidToString(row.ParentTaskID),
			ChatSessionID: uuidToString(row.ChatSessionID),
			Title:         title,
			Status:        row.Status,
			CreatedAt:     row.CreatedAt.Time.UTC().Format("2006-01-02T15:04:05.999999Z"),
			UpdatedAt:     row.UpdatedAt.Time.UTC().Format("2006-01-02T15:04:05.999999Z"),
			CompletedAt:   timestampToPtr(row.CompletedAt),
			UnreadCount:   row.UnreadCount,
			AgentID:       uuidToString(row.AgentID),
			RuntimeID:     uuidToString(row.RuntimeID),
			CreatorID:     uuidToString(row.CreatorID),
			SessionStatus: row.SessionStatus,
			CanSend:       row.RuntimeProvider.String == "codex",
		})
	}
	writeJSON(w, http.StatusOK, resp)
}
