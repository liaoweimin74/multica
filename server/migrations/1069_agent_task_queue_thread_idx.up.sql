-- Session-scoped agent-thread tree reads (1068). Threads point at the task
-- that spawned them; their own chat_session_id names the thread's transcript.
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_agent_task_queue_agent_threads
    ON agent_task_queue (parent_task_id, created_at DESC)
    WHERE task_kind = 'agent_thread';
