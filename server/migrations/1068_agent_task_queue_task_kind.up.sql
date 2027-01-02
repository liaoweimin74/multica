-- Agent subagent threads spawned inside a chat turn are registered as
-- first-class task rows so they carry their own transcript, lifecycle and
-- workspace scope, and the chat UI can list and enter them.
--
-- task_kind separates these bookkeeping rows from the turn tasks the rest of
-- the queue models; parent_task_id keeps recording the spawning task (which
-- for turn tasks previously meant only retry/supplement chains). 'turn' is the
-- default, so existing rows and every non-thread insert keep their meaning.
--
-- Thread rows carry no issue_id so capture_task_wakeup (520) and
-- record_child_run_end (1055), both guarded by issue_id IS NOT NULL, ignore
-- them. They are inserted straight to 'running' by daemon registration and
-- never enter the claimable queue.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '10s';

ALTER TABLE agent_task_queue
    ADD COLUMN IF NOT EXISTS task_kind TEXT NOT NULL DEFAULT 'turn'
        CHECK (task_kind IN ('turn', 'agent_thread')),
    ADD COLUMN IF NOT EXISTS thread_title TEXT;
