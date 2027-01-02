-- Conversations are now created per task run: every issue-linked dispatch
-- mints a fresh chat session and stamps it onto agent_task_queue
-- .issue_chat_session_id, so each execution-log row opens exactly its own
-- conversation (1:1). The legacy per-issue session (chat_session.issue_id,
-- one per issue) is kept untouched: its message history stays reachable
-- through the issue's existing conversation entry points, and runs
-- dispatched before this migration keep no per-run session rather than
-- gaining empty placeholder conversations. No schema change here: 1070
-- already dropped the per-issue uniqueness this model replaces.
SELECT 1;
