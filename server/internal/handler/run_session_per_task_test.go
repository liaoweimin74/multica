package handler

import (
	"context"
	"testing"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/multica-ai/multica/server/internal/testutil"
	"github.com/multica-ai/multica/server/internal/util"
	db "github.com/multica-ai/multica/server/pkg/db/generated"
)

// Every issue-linked task insert (enqueue, deferred channel /issue, wakeup, retry)
// must mint its own chat_session and stamp its id on issue_chat_session_id so
// each execution-log row has exactly one conversation entry point.
func TestEveryIssueTaskMintsItsOwnRunSession(t *testing.T) {
	ctx := context.Background()
	q := db.New(testPool)
	rt := dbfx.Runtime(t, "run-session-runtime")
	agentID := dbfx.Agent(t, "run-session-agent", rt)
	ag := parseUUID(agentID)

	assertSession := func(name, issueID string, taskID, sessionID pgtype.UUID) string {
		t.Helper()
		if !sessionID.Valid {
			t.Fatalf("%s: task %s has no issue_chat_session_id", name, util.UUIDToString(taskID))
		}
		sid := util.UUIDToString(sessionID)
		var boundIssue string
		if err := testPool.QueryRow(ctx,
			`SELECT issue_id FROM chat_session WHERE id = $1`, sid).Scan(&boundIssue); err != nil {
			t.Fatalf("%s: chat_session %s not found: %v", name, sid, err)
		}
		if boundIssue != issueID {
			t.Fatalf("%s: chat_session %s bound to issue %s, want %s", name, sid, boundIssue, issueID)
		}
		return sid
	}

	// 1. CreateAgentTask (normal dispatch).
	issue1 := dbfx.Issue(t, "Run session dispatch", testutil.Cols{
		"assignee_type": "agent", "assignee_id": agentID,
	})
	dispatch, err := q.CreateAgentTask(ctx, db.CreateAgentTaskParams{
		AgentID: ag, IssueID: parseUUID(issue1), Priority: 1,
	})
	if err != nil {
		t.Fatalf("CreateAgentTask: %v", err)
	}
	s1 := assertSession("CreateAgentTask", issue1, dispatch.ID, dispatch.IssueChatSessionID)

	// 2. CreateDeferredChannelIssueTask (media-gated channel /issue).
	issue2 := dbfx.Issue(t, "Run session deferred", testutil.Cols{
		"assignee_type": "agent", "assignee_id": agentID,
	})
	deferred, err := q.CreateDeferredChannelIssueTask(ctx, db.CreateDeferredChannelIssueTaskParams{
		AgentID: ag, IssueID: parseUUID(issue2), Priority: 1,
	})
	if err != nil {
		t.Fatalf("CreateDeferredChannelIssueTask: %v", err)
	}
	s2 := assertSession("CreateDeferredChannelIssueTask", issue2, deferred.ID, deferred.IssueChatSessionID)
	if s2 == s1 {
		t.Fatal("deferred task reused the previous run's session")
	}

	// 3. CreateWakeupTask (scheduled issue wakeup).
	issue3 := dbfx.Issue(t, "Run session wakeup", testutil.Cols{
		"assignee_type": "agent", "assignee_id": agentID,
	})
	wakeup, err := q.CreateWakeupTask(ctx, db.CreateWakeupTaskParams{
		AgentID: ag, IssueID: parseUUID(issue3), Priority: 1,
		WakeupContext: []byte(`{}`),
	})
	if err != nil {
		t.Fatalf("CreateWakeupTask: %v", err)
	}
	s3 := assertSession("CreateWakeupTask", issue3, wakeup.ID, wakeup.IssueChatSessionID)
	if s3 == s2 {
		t.Fatal("wakeup task reused the previous run's session")
	}

	// 4. CreateRetryTask: a failed parent's retry is a fresh run with a fresh session.
	issue4 := dbfx.Issue(t, "Run session retry", testutil.Cols{
		"assignee_type": "agent", "assignee_id": agentID,
	})
	failed := dbfx.Task(t, agentID, testutil.Cols{
		"issue_id": issue4, "runtime_id": rt, "status": "failed", "priority": 1,
	})
	retry, err := q.CreateRetryTask(ctx, db.CreateRetryTaskParams{ID: parseUUID(failed)})
	if err != nil {
		t.Fatalf("CreateRetryTask: %v", err)
	}
	assertSession("CreateRetryTask", issue4, retry.ID, retry.IssueChatSessionID)
	if retry.IssueChatSessionID == dispatch.IssueChatSessionID {
		t.Fatal("retry reused another run's session")
	}

	// Issue comments mirror into exactly one deterministic session.
	commentID := dbfx.Comment(t, issue4, "Run session mirror")
	mirrored, err := q.MirrorCommentToChatSession(ctx, db.MirrorCommentToChatSessionParams{CommentID: parseUUID(commentID)})
	if err != nil {
		t.Fatalf("MirrorCommentToChatSession: %v", err)
	}
	if mirrored.ChatSessionID.String() != retry.IssueChatSessionID.String() {
		t.Fatalf("comment mirrored into session %s, want %s", mirrored.ChatSessionID.String(), retry.IssueChatSessionID.String())
	}
}
