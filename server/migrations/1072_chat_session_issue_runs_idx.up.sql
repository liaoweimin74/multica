CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_chat_session_issue_runs
    ON chat_session (issue_id, created_at DESC) WHERE issue_id IS NOT NULL;
