// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CHAT_COLUMN, CHAT_GUTTER } from "./chat-column";
import { RunSessionTranscript } from "./run-session-transcript";

// useCurrentWorkspace derives the workspace from the route; stub it so the
// panel runs outside a workspace route, like the rest of the chat component tests.
vi.mock("@multica/core/paths", () => ({
  useCurrentWorkspace: () => ({ id: "ws-1" }),
}));

vi.mock("../../i18n", () => ({
  useT: () => ({ t: (pick: (r: Record<string, string>) => string) => pick({ run_transcript: { title: "Run transcript", live: "Running" } } as never) }),
}));

// The step rows are InlineTranscriptSteps' own domain; capture what the panel
// hands over instead of mounting the real renderer.
const stepsProps = vi.hoisted(() => ({ current: null as null | { live: boolean; items: unknown[]; issueId: string } }));
vi.mock("../../issues/components/inline-comment-run", () => ({
  InlineTranscriptSteps: (props: { live: boolean; items: unknown[]; issueId: string }) => {
    stepsProps.current = props;
    return <div data-testid="steps" data-live={props.live} />;
  },
}));

const fetchTree = vi.hoisted(() => vi.fn());
const fetchTaskMessages = vi.hoisted(() => vi.fn());
vi.mock("@multica/core/api", () => ({
  api: {
    getChatThreadTree: fetchTree,
    listTaskMessages: fetchTaskMessages,
  },
}));

const RUN_TASK_ID = "11111111-1111-4111-8111-111111111111";
const SESSION_ID = "22222222-2222-4222-8222-222222222222";
const OTHER_SESSION_ID = "33333333-3333-4333-8333-333333333333";

function treeRow(fields: Partial<Record<string, unknown>> = {}) {
  return {
    session_id: SESSION_ID,
    title: "DEV-4 run",
    issue_id: "44444444-4444-4444-8444-444444444444",
    issue_title: "Dev issue",
    issue_number: 4,
    run_task_id: RUN_TASK_ID,
    run_status: "running",
    created_at: "2026-12-30T00:00:00Z",
    updated_at: "2026-12-30T00:00:00Z",
    ...fields,
  };
}

function renderPanel(sessionId: string | null) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <RunSessionTranscript sessionId={sessionId} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  stepsProps.current = null;
  fetchTree.mockReset();
  fetchTaskMessages.mockReset().mockResolvedValue([]);
});

describe("RunSessionTranscript", () => {
  it("renders nothing for a session with no thread-tree run row", async () => {
    fetchTree.mockResolvedValue({ runs: [], threads: [] });
    const view = renderPanel(OTHER_SESSION_ID);
    await vi.waitFor(() => expect(fetchTree).toHaveBeenCalled());
    expect(screen.queryByTestId("steps")).toBeNull();
    expect(view.container.textContent).toBe("");
  });

  it("streams a live run's transcript with the running indicator", async () => {
    fetchTree.mockResolvedValue({ runs: [treeRow()], threads: [] });
    renderPanel(SESSION_ID);
    await vi.waitFor(() => expect(screen.getByTestId("steps")).toBeTruthy());
    expect(stepsProps.current?.live).toBe(true);
    expect(stepsProps.current?.issueId).toBe("44444444-4444-4444-8444-444444444444");
    expect(screen.getByRole("status").textContent).toContain("Running");
  });

  it("shows a completed run's transcript without the live indicator", async () => {
    fetchTree.mockResolvedValue({
      runs: [treeRow({ run_status: "completed", run_completed_at: "2026-12-30T00:01:00Z" })],
      threads: [],
    });
    renderPanel(SESSION_ID);
    await vi.waitFor(() => expect(screen.getByTestId("steps")).toBeTruthy());
    expect(stepsProps.current?.live).toBe(false);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("shares the chat body's gutter + reading column so its edges align with the messages", async () => {
    fetchTree.mockResolvedValue({ runs: [treeRow()], threads: [] });
    const view = renderPanel(SESSION_ID);
    await vi.waitFor(() => expect(screen.getByTestId("steps")).toBeTruthy());
    const outer = view.container.firstElementChild as HTMLElement;
    const card = outer.firstElementChild as HTMLElement;
    for (const cls of CHAT_GUTTER.split(" ")) expect(outer).toHaveClass(cls);
    for (const cls of CHAT_COLUMN.split(" ")) expect(card).toHaveClass(cls);
    expect(outer.className).not.toContain("max-w-");
  });
});
