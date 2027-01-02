"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { chatThreadTreeOptions, useTaskMessages } from "@multica/core/chat/queries";
import { useCurrentWorkspace } from "@multica/core/paths";
import { ScrollText } from "@multica/ui/icons";
import { cn } from "@multica/ui/lib/utils";
import { CHAT_COLUMN, CHAT_GUTTER } from "./chat-column";
import { buildTimeline } from "../../common/task-transcript/build-timeline";
import { InlineTranscriptSteps } from "../../issues/components/inline-comment-run";
import type { DeliveredSteer } from "../../issues/components/comment-runs";
import { useT } from "../../i18n";

/** Terminal statuses are everything outside this set; the run is live until its
 *  completion timestamp lands (the status flips before the run fully settles). */
const ACTIVE_RUN_STATUSES = new Set(["queued", "dispatched", "waiting_local_directory", "deferred", "running"]);

const NO_STEERS: readonly DeliveredSteer[] = [];

/**
 * The in-flight run's live execution transcript, shown at the top of its chat
 * session window: the same step rows as the issue run block, streamed through
 * `task:message` while the run is live. The transcript stays after completion;
 * the run's final reply arrives below it as a mirrored chat message. Renders
 * nothing for regular chat sessions and for run sessions this user cannot see
 * in the thread tree (creator-scoped).
 */
export function RunSessionTranscript({ sessionId, className }: { sessionId: string | null; className?: string }) {
  const { t } = useT("chat");
  const wsId = useCurrentWorkspace()?.id ?? "";
  const { data: tree } = useQuery({
    ...chatThreadTreeOptions(wsId),
    enabled: !!wsId && !!sessionId,
  });
  const run = useMemo(
    () => tree?.runs.find((row) => row.session_id === sessionId),
    [tree, sessionId],
  );
  const live = !!run && ACTIVE_RUN_STATUSES.has(run.run_status) && !run.run_completed_at;
  const taskId = run?.run_task_id ?? "";
  const { data, isPending, isError, refetch } = useTaskMessages(
    { id: taskId, completed_at: run?.run_completed_at ?? null },
    live,
    !!taskId,
  );
  const items = useMemo(() => buildTimeline(data ?? []), [data]);

  if (!taskId) return null;
  return (
    <div className={cn(CHAT_GUTTER, "mt-2")}>
      <div className={cn(CHAT_COLUMN, "rounded-md border bg-muted/30 px-3 py-2", className)}>
        <div className="mb-1 flex items-center gap-1.5 text-label text-muted-foreground">
          <ScrollText aria-hidden className="size-3.5 shrink-0" />
          <span>{t(($) => $.run_transcript.title)}</span>
          {live && (
            <span className="ml-auto inline-flex items-center gap-1 text-caption" role="status">
              <span aria-hidden className="size-1.5 rounded-full bg-info" />
              {t(($) => $.run_transcript.live)}
            </span>
          )}
        </div>
        <InlineTranscriptSteps
          items={items}
          steers={NO_STEERS}
          live={live}
          issueId={run?.issue_id ?? ""}
          queryState={{ isPending, isError, refetch: () => void refetch() }}
        />
      </div>
    </div>
  );
}
