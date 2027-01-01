// @vitest-environment jsdom

import { cleanup, screen } from "@testing-library/react";
import { TooltipProvider } from "@multica/ui/components/ui/tooltip";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgentTask } from "@multica/core/types";
import { renderWithI18n } from "../../test/i18n";
vi.mock("@multica/core/paths", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@multica/core/paths")>();
  return { ...actual, useWorkspaceSlug: () => "ws-1" };
});

vi.mock("../../navigation", () => ({
  AppLink: ({ href, className, ...rest }: React.ComponentProps<"a">) => (
    <a href={href} className={className} {...rest} />
  ),
}));

import { CommentRunLogButton } from "./inline-comment-run";
import type { CommentRunLog } from "./comment-runs";

const id = "4a2e8d1c-7f9b-4e2a-9c1d-123456789abc";
function run(overrides: Partial<AgentTask> = {}): CommentRunLog {
  return {
    task: {
      id, agent_id: "agent", runtime_id: "runtime", issue_id: "issue", status: "completed", priority: 0,
      created_at: "2027-01-02T00:00:00Z", started_at: "2027-01-02T00:00:00Z", dispatched_at: null,
      completed_at: "2027-01-02T00:05:00Z", result: null, error: null,
      ...overrides,
    },
    steers: [],
  };
}

afterEach(cleanup);

describe("CommentRunLogButton session entry", () => {
  it("renders the open-session entry next to the full-log button", () => {
    renderWithI18n(
      <TooltipProvider>
        <CommentRunLogButton run={run({ issue_chat_session_id: "session-1" })} />
      </TooltipProvider>,
    );
    const actions = document.querySelector("[data-comment-actions]")!;
    const fullLog = screen.getByRole("button", { name: "Open full log" });
    const session = screen.getByRole("link", { name: "Open chat" });
    expect(actions).toContainElement(fullLog);
    expect(actions).toContainElement(session);
    expect(session).toHaveAttribute("href", "/ws-1/chat?session=session-1");
    // The session entry sits right after the log button inside the same action group.
    expect(fullLog.compareDocumentPosition(session) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("omits the session entry when the run has no session", () => {
    renderWithI18n(
      <TooltipProvider>
        <CommentRunLogButton run={run()} />
      </TooltipProvider>,
    );
    expect(screen.queryByRole("link", { name: "Open chat" })).toBeNull();
    expect(screen.getByRole("button", { name: "Open full log" })).toBeInTheDocument();
  });
});
