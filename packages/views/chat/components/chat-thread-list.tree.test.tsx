import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { VirtuosoMockContext } from "react-virtuoso";
import { I18nProvider } from "@multica/core/i18n/react";
import type { Agent, ChatSession } from "@multica/core/types";
import enChat from "../../locales/en/chat.json";
import enIssues from "../../locales/en/issues.json";
import { ChatThreadList } from "./chat-thread-list";
import { useThreadTreeStore } from "@multica/core/chat/thread-tree-store";

const setActiveSession = vi.fn();

vi.mock("../../layout/app-shell-context", () => ({
  useAppShell: () => null,
}));
vi.mock("../../common/actor-avatar", () => ({
  ActorAvatar: () => <span data-testid="avatar" />,
}));
vi.mock("@multica/core/hooks", () => ({
  useWorkspaceId: () => "ws-1",
}));
vi.mock("@multica/core/agents", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@multica/core/agents")>();
  return { ...actual, useWorkspacePresenceMap: () => ({ byAgent: new Map() }) };
});
vi.mock("@multica/core/api", () => ({ api: { cancelTaskById: vi.fn() } }));
vi.mock("@multica/core/chat", () => ({
  useChatStore: (selector: (s: { setActiveSession: typeof setActiveSession }) => unknown) =>
    selector({ setActiveSession }),
}));
vi.mock("@multica/core/chat/mutations", () => ({
  useDeleteChatSession: () => ({ mutate: vi.fn(), isPending: false }),
  useSetChatSessionPinned: () => ({ mutate: vi.fn(), isPending: false }),
  useSetChatSessionArchived: () => ({ mutate: vi.fn(), isPending: false }),
  useUpdateChatSession: () => ({ mutate: vi.fn(), isPending: false }),
}));

const tree = vi.hoisted(() => ({ runs: [] as unknown[], threads: [] as unknown[] }));
vi.mock("@multica/core/appearance", () => ({
  useReducedMotion: () => true,
}));
vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();
  return {
    ...actual,
    useQuery: ({ queryKey }: { queryKey: readonly unknown[] }) => {
      if (queryKey.includes("thread-tree")) return { data: tree };
      if (queryKey.includes("my-wakeups")) return { data: [] };
      return { data: { tasks: [] } };
    },
    useQueryClient: () => ({ setQueryData: vi.fn(), invalidateQueries: vi.fn() }),
  };
});

const TEST_RESOURCES = { en: { chat: enChat, issues: enIssues } };
const agent = { id: "agent-1", name: "Alpha" } as unknown as Agent;

function makeSession(overrides: Partial<ChatSession> & Pick<ChatSession, "id">): ChatSession {
  return {
    workspace_id: "ws-1",
    agent_id: "agent-1",
    creator_id: "user-1",
    title: `Chat ${overrides.id}`,
    status: "active",
    has_unread: false,
    unread_count: 0,
    last_message: null,
    pinned: false,
    created_at: "2026-07-08T00:00:00Z",
    updated_at: "2026-07-08T00:00:00Z",
    ...overrides,
  };
}

const sessions: ChatSession[] = [
  makeSession({ id: "run-1", issue_id: "issue-1", title: "Run one", updated_at: "2026-07-08T03:00:00Z" }),
  makeSession({ id: "run-2", issue_id: "issue-2", title: "Run two", updated_at: "2026-07-08T02:00:00Z" }),
  makeSession({ id: "solo", title: "General chat", updated_at: "2026-07-08T01:00:00Z" }),
];

beforeEach(() => {
  cleanup();
  useThreadTreeStore.setState({
    collapsed: {},
    showAll: {},
    issueCollapsed: {},
    chatSectionCollapsed: false,
    taskSectionCollapsed: false,
    taskSessionFilter: "active",
  });
  tree.runs = [
    {
      session_id: "run-1",
      title: "Run one",
      issue_id: "issue-1",
      issue_title: "Fix the login bug",
      issue_number: 42,
      run_task_id: "task-1",
      run_status: "completed",
      created_at: "2026-07-08T03:00:00Z",
      updated_at: "2026-07-08T03:00:00Z",
    },
    {
      session_id: "run-2",
      title: "Run two",
      issue_id: "issue-2",
      issue_title: "Add docs",
      issue_number: 43,
      run_task_id: "task-2",
      run_status: "running",
      created_at: "2026-07-08T02:00:00Z",
      updated_at: "2026-07-08T02:00:00Z",
    },
  ];
  tree.threads = [
    {
      thread_task_id: "tt-1",
      parent_task_id: "task-1",
      chat_session_id: "cs-t1",
      title: "Explore code",
      status: "running",
      created_at: "2026-07-08T03:01:00Z",
      updated_at: "2026-07-08T03:05:00Z",
      unread_count: 0,
      agent_id: "agent-1",
      runtime_id: "runtime-1",
      creator_id: "user-1",
      session_status: "active",
      can_send: true,
    },
    {
      thread_task_id: "tt-2",
      parent_task_id: "task-1",
      chat_session_id: "cs-t2",
      title: "Write tests",
      status: "completed",
      created_at: "2026-07-08T03:02:00Z",
      updated_at: "2026-07-08T03:04:00Z",
      unread_count: 0,
      agent_id: "agent-1",
      runtime_id: "runtime-1",
      creator_id: "user-1",
      session_status: "active",
      can_send: true,
    },
    {
      thread_task_id: "tt-3",
      parent_task_id: "task-2",
      chat_session_id: "cs-t3",
      title: "Draft section",
      status: "queued",
      created_at: "2026-07-08T02:01:00Z",
      updated_at: "2026-07-08T02:01:00Z",
      unread_count: 0,
      agent_id: "agent-1",
      runtime_id: "runtime-1",
      creator_id: "user-1",
      session_status: "active",
      can_send: false,
    },
  ];
});

function renderTree() {
  return render(
    <I18nProvider locale="en" resources={TEST_RESOURCES}>
      <VirtuosoMockContext.Provider value={{ viewportHeight: 800, itemHeight: 56 }}>
        <ChatThreadList
          sessions={sessions}
          agents={[agent]}
          activeSessionId={null}
          onSelectSession={vi.fn()}
          onArchive={vi.fn()}
        />
      </VirtuosoMockContext.Provider>
    </I18nProvider>,
  );
}

describe("ChatThreadList three-level tree", () => {
  it("groups runs under issues and shows only running/queued child threads by default", () => {
    renderTree();
    expect(screen.getByText("Fix the login bug")).toBeTruthy();
    expect(screen.getByText("Add docs")).toBeTruthy();
    expect(screen.getByText("Explore code")).toBeTruthy();
    expect(screen.getByText("Draft section")).toBeTruthy();
    expect(screen.queryByText("Write tests")).toBeNull();
    // Total thread count badge on the parent row (section header also shows 2 runs).
    expect(screen.getAllByText("2").length).toBeGreaterThanOrEqual(2);
  });

  it("shows all threads via the per-session toggle without affecting other sessions", () => {
    const onSelectSession = vi.fn();
    render(
      <I18nProvider locale="en" resources={TEST_RESOURCES}>
        <VirtuosoMockContext.Provider value={{ viewportHeight: 800, itemHeight: 56 }}>
          <ChatThreadList
            sessions={sessions}
            agents={[agent]}
            activeSessionId={null}
            onSelectSession={onSelectSession}
            onArchive={vi.fn()}
          />
        </VirtuosoMockContext.Provider>
      </I18nProvider>,
    );

    // Both runs have threads; sessions are ordered by recency, so run-1 (newest) is first.
    const showAllRun1 = screen.getAllByRole("button", { name: "Show all subagent threads" })[0]!;
    fireEvent.click(showAllRun1);
    expect(screen.getByText("Write tests")).toBeTruthy();

    fireEvent.click(screen.getByText("Write tests"));
    expect(onSelectSession).toHaveBeenCalledWith(
      expect.objectContaining({ id: "cs-t2", title: "Write tests" }),
    );

    // Collapsing run-1 leaves run-2's child threads visible.
    const collapseRun1 = screen.getAllByRole("button", { name: "Collapse subagent threads" })[0]!;
    fireEvent.click(collapseRun1);
    expect(screen.queryByText("Explore code")).toBeNull();
    expect(screen.getByText("Draft section")).toBeTruthy();
  });
});
