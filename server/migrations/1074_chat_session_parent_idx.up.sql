CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_chat_session_parent_session
    ON chat_session (parent_session_id) WHERE parent_session_id IS NOT NULL;
