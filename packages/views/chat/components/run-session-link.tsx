"use client";

import { MessageSquare } from "@multica/ui/icons";
import { paths, useWorkspaceSlug } from "@multica/core/paths";
import { Tooltip, TooltipTrigger, TooltipContent } from "@multica/ui/components/ui/tooltip";
import { cn } from "@multica/ui/lib/utils";
import { AppLink } from "../../navigation";
import { useT } from "../../i18n";

/** 1:1 entry from a single workflow run to its own chat session. */
export function RunSessionLink({
  sessionId,
  showLabel = false,
  className,
}: {
  sessionId?: string | null;
  showLabel?: boolean;
  className?: string;
}) {
  const { t } = useT("issues");
  const slug = useWorkspaceSlug();
  const label = t(($) => $.detail.open_chat_session);
  const href = sessionId && slug ? paths.workspace(slug).chatSession(sessionId) : null;
  if (!href) return null;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <AppLink
            href={href}
            aria-label={label}
            onClick={(e) => e.stopPropagation()}
            className={cn(
              "inline-flex shrink-0 items-center justify-center gap-1 rounded-xs transition-colors focus-visible:outline-2 focus-visible:outline-ring",
              showLabel
                ? "h-6 px-1 text-caption font-medium text-brand hover:underline"
                : "size-6 border border-border/70 text-muted-foreground hover:bg-accent hover:text-foreground",
              className,
            )}
          />
        }
      >
        <MessageSquare className={showLabel ? "size-3" : "size-3.5"} aria-hidden="true" />
        {showLabel && <span className="whitespace-nowrap">{label}</span>}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
