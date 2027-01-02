-- Subagent thread conversations hang off their parent run's chat_session so
-- the chat list can render issue -> run -> thread without traversing task rows.
-- No database-level parent link: deletion cleanup is done in application code.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '10s';

ALTER TABLE chat_session
    ADD COLUMN IF NOT EXISTS parent_session_id UUID;
