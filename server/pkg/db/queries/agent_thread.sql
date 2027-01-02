-- Agent subagent threads (1068-1074). Each thread has its own chat_session
-- (parent_session_id -> the run session) and its own agent_task_queue row
-- (task_kind='agent_thread', parent_task_id -> the spawning run task).
-- Thread task rows are never claimable: they are inserted directly in
-- 'running' and finalized by narrow queries that avoid the chat settlement
-- side effects of CompleteTask/FailTask.

-- name: CreateAgentThreadSession :one
INSERT INTO chat_session (
    id, workspace_id, agent_id, creator_id, title, runtime_id,
    is_agent_intro, explicitly_created_at, parent_session_id
)
SELECT
    COALESCE(sqlc.narg('id')::uuid, gen_random_uuid()),
    p.workspace_id, p.agent_id, p.creator_id, sqlc.arg('title'),
    (SELECT runtime_id FROM agent WHERE id = p.agent_id),
    FALSE, now(), p.id
FROM chat_session p
WHERE p.id = sqlc.arg('parent_session_id')
  AND EXISTS (SELECT 1 FROM workspace WHERE workspace.id = p.workspace_id FOR KEY SHARE)
RETURNING *;

-- name: RegisterAgentThread :one
-- Idempotent on (parent_task_id, chat_session_id): a daemon retry of the same
-- registration reuses the existing thread row instead of duplicating it.
INSERT INTO agent_task_queue (
    id, agent_id, runtime_id, chat_session_id, parent_task_id,
    status, task_kind, thread_title, started_at
)
SELECT
    COALESCE(sqlc.narg('id')::uuid, gen_random_uuid()),
    p.agent_id, p.runtime_id, sqlc.arg('chat_session_id'), p.id,
    'running', 'agent_thread', sqlc.arg('thread_title'), now()
FROM agent_task_queue p
JOIN chat_session s ON s.id = sqlc.arg('chat_session_id')
WHERE p.id = sqlc.arg('parent_task_id')
  AND p.task_kind = 'turn'
  AND s.parent_session_id = COALESCE(p.issue_chat_session_id, p.chat_session_id)
  AND NOT EXISTS (
      SELECT 1 FROM agent_task_queue existing
      WHERE existing.parent_task_id = p.id
        AND existing.chat_session_id = sqlc.arg('chat_session_id')
        AND existing.task_kind = 'agent_thread'
  )
RETURNING *;

-- name: GetAgentThread :one
SELECT * FROM agent_task_queue
WHERE id = $1 AND task_kind = 'agent_thread';

-- name: ListAgentThreadsByParentTasks :many
SELECT atq.id, atq.parent_task_id, atq.chat_session_id, atq.thread_title,
       atq.status, atq.created_at, atq.started_at, atq.completed_at,
       atq.error, atq.runtime_id, cs.title AS session_title,
       (SELECT count(*) FROM chat_message m
          WHERE m.chat_session_id = atq.chat_session_id
            AND m.role = 'assistant'
            AND m.created_at > cs.last_read_at)::int AS unread_count
FROM agent_task_queue atq
JOIN chat_session cs ON cs.id = atq.chat_session_id
WHERE atq.parent_task_id = ANY(sqlc.arg('parent_task_ids')::uuid[])
  AND atq.task_kind = 'agent_thread'
ORDER BY atq.created_at DESC, atq.id DESC;

-- name: CompleteAgentThread :one
UPDATE agent_task_queue
SET status = 'completed', completed_at = now(), error = NULL
WHERE id = sqlc.arg('id') AND task_kind = 'agent_thread' AND status = 'running'
RETURNING *;

-- name: FailAgentThread :one
UPDATE agent_task_queue
SET status = 'failed', completed_at = now(), error = sqlc.narg('error')::text
WHERE id = sqlc.arg('id') AND task_kind = 'agent_thread' AND status = 'running'
RETURNING *;

-- name: CancelAgentThreadsByParentTasks :many
UPDATE agent_task_queue
SET status = 'cancelled', completed_at = now()
WHERE parent_task_id = ANY(sqlc.arg('parent_task_ids')::uuid[])
  AND task_kind = 'agent_thread'
  AND status = 'running'
RETURNING id;

-- name: DeleteAgentThreadRowsByChatSession :exec
DELETE FROM agent_task_queue
WHERE chat_session_id = sqlc.arg('chat_session_id')
  AND task_kind = 'agent_thread';

-- name: ListAgentThreadSessionsByParent :many
SELECT id FROM chat_session
WHERE parent_session_id = sqlc.arg('parent_session_id')
ORDER BY created_at DESC;

-- name: DeleteAgentThreadRowsByParentTasks :exec
DELETE FROM agent_task_queue
WHERE parent_task_id = ANY(sqlc.arg('parent_task_ids')::uuid[])
  AND task_kind = 'agent_thread';

-- name: ListIssueRunSessions :many
-- One row per workflow-node run: the chat_session and its owning task row,
-- with workflow_step as the node label and the task status as the run state.
SELECT cs.*, atq.id AS run_task_id, atq.status AS run_status,
       atq.workflow_step, atq.created_at AS run_created_at,
       atq.completed_at AS run_completed_at
FROM agent_task_queue atq
JOIN chat_session cs ON cs.id = atq.issue_chat_session_id
WHERE atq.issue_id = sqlc.arg('issue_id')
  AND atq.issue_chat_session_id IS NOT NULL
  AND atq.task_kind = 'turn'
ORDER BY COALESCE(cs.updated_at, atq.created_at) DESC, atq.created_at DESC, atq.id DESC;

-- name: GetLatestIssueRunSession :one
-- Most recently active run session for an issue; drives the list-row chat icon.
SELECT cs.id AS session_id, cs.issue_id, cs.title, i.project_id
FROM agent_task_queue atq
JOIN chat_session cs ON cs.id = atq.issue_chat_session_id
JOIN issue i ON i.id = atq.issue_id AND i.workspace_id = cs.workspace_id
WHERE atq.issue_id = sqlc.arg('issue_id')
  AND atq.issue_chat_session_id IS NOT NULL
  AND atq.task_kind = 'turn'
ORDER BY COALESCE(cs.updated_at, atq.created_at) DESC, atq.created_at DESC, atq.id DESC
LIMIT 1;

-- name: GetAgentThreadParent :one
SELECT t.id, t.agent_id, t.runtime_id, t.issue_id, t.originator_user_id,
       COALESCE(t.issue_chat_session_id, t.chat_session_id) AS parent_session_id,
       cs.workspace_id, cs.creator_id, i.project_id
FROM agent_task_queue t
LEFT JOIN chat_session cs ON cs.id = COALESCE(t.issue_chat_session_id, t.chat_session_id)
LEFT JOIN issue i ON i.id = t.issue_id
WHERE t.id = sqlc.arg('id') AND t.task_kind = 'turn';

-- name: GetAgentThreadScope :one
SELECT t.id, cs.workspace_id, t.runtime_id,
       rt.workspace_id AS runtime_workspace_id,
       rt.daemon_id AS runtime_daemon_id, rt.owner_id AS runtime_owner_id
FROM agent_task_queue t
JOIN chat_session cs ON cs.id = t.chat_session_id
LEFT JOIN agent_runtime rt ON rt.id = t.runtime_id
WHERE t.id = sqlc.arg('id') AND t.task_kind = 'agent_thread';

-- name: ListVisibleRunSessions :many
-- Run sessions for the chat tree, grouped client-side by issue_id.
SELECT cs.id AS session_id, cs.title, cs.issue_id, cs.workspace_id, cs.creator_id,
       cs.updated_at, cs.created_at,
       atq.id AS run_task_id, atq.status AS run_status, atq.workflow_step,
       atq.created_at AS run_created_at, atq.completed_at AS run_completed_at,
       i.project_id, i.title AS issue_title, i.number AS issue_number
FROM agent_task_queue atq
JOIN chat_session cs ON cs.id = atq.issue_chat_session_id
JOIN issue i ON i.id = atq.issue_id AND i.workspace_id = cs.workspace_id
WHERE atq.task_kind = 'turn'
  AND atq.issue_chat_session_id IS NOT NULL
  AND cs.workspace_id = sqlc.arg('workspace_id')
  AND cs.creator_id = sqlc.arg('creator_id')
  AND cs.parent_session_id IS NULL
ORDER BY COALESCE(cs.updated_at, atq.created_at) DESC, atq.created_at DESC, atq.id DESC;

-- name: ListVisibleAgentThreads :many
SELECT atq.id AS thread_task_id, atq.parent_task_id, atq.chat_session_id,
       atq.agent_id, atq.runtime_id, atq.thread_title, atq.status,
       atq.created_at, atq.completed_at, atq.error,
       cs.title AS session_title, cs.updated_at, cs.creator_id, cs.status AS session_status,
       rt.provider AS runtime_provider,
       (SELECT count(*) FROM chat_message m
          WHERE m.chat_session_id = atq.chat_session_id
            AND m.role = 'assistant'
            AND m.created_at > cs.last_read_at)::int AS unread_count,
       i.project_id
FROM agent_task_queue atq
JOIN chat_session cs ON cs.id = atq.chat_session_id
JOIN agent_task_queue parent ON parent.id = atq.parent_task_id
LEFT JOIN agent_runtime rt ON rt.id = atq.runtime_id
LEFT JOIN issue i ON i.id = parent.issue_id
WHERE atq.task_kind = 'agent_thread'
  AND cs.workspace_id = sqlc.arg('workspace_id')
  AND cs.creator_id = sqlc.arg('creator_id')
ORDER BY atq.created_at DESC, atq.id DESC;
