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
const setArchived = vi.fn();
const setPinned = vi.fn();
const deleteSession = vi.fn();
const onArchive = vi.fn();
const onSelectSession = vi.fn();

vi.mock("../../layout/app-shell-context", () => ({ useAppShell: () => null }));
vi.mock("../../common/actor-avatar", () => ({ ActorAvatar: () => <span data-testid="avatar" /> }));
vi.mock("@multica/core/hooks", () => ({ useWorkspaceId: () => "ws-1" }));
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
  useDeleteChatSession: () => ({ mutate: deleteSession, isPending: false }),
  useSetChatSessionPinned: () => ({ mutate: setPinned, isPending: false }),
  useSetChatSessionArchived: () => ({ mutate: setArchived, isPending: false }),
  useUpdateChatSession: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@multica/core/appearance", () => ({ useReducedMotion: () => true }));
const tree = vi.hoisted(() => ({ runs: [] as unknown[], threads: [] as unknown[] }));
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
  makeSession({ id: "chat-1", title: "Plain chat", updated_at: "2026-07-08T09:00:00Z" }),
  makeSession({ id: "chat-archived", title: "Archived chat", status: "archived", updated_at: "2026-07-08T08:00:00Z" }),
  makeSession({ id: "run-active", issue_id: "i-1", title: "Active run", updated_at: "2026-07-08T07:00:00Z" }),
  makeSession({ id: "run-done", issue_id: "i-1", title: "Completed run", updated_at: "2026-07-08T06:00:00Z" }),
  makeSession({ id: "run-archived", issue_id: "i-2", title: "Archived run", status: "archived", updated_at: "2026-07-08T05:00:00Z" }),
  makeSession({ id: "run-child-active", issue_id: "i-3", title: "Parent with active child", updated_at: "2026-07-08T04:00:00Z" }),
];

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  useThreadTreeStore.setState({
    collapsed: {},
    showAll: {},
    issueCollapsed: {},
    chatSectionCollapsed: false,
    taskSectionCollapsed: false,
    taskSessionFilter: "active",
  });
  tree.runs = [
    { session_id: "run-active", title: "Active run", issue_id: "i-1", issue_title: "Issue One", issue_number: 1, run_task_id: "t-active", run_status: "running", created_at: "2026-07-08T07:00:00Z", updated_at: "2026-07-08T07:00:00Z" },
    { session_id: "run-done", title: "Completed run", issue_id: "i-1", issue_title: "Issue One", issue_number: 1, run_task_id: "t-done", run_status: "completed", created_at: "2026-07-08T06:00:00Z", updated_at: "2026-07-08T06:00:00Z" },
    { session_id: "run-archived", title: "Archived run", issue_id: "i-2", issue_title: "Issue Two", issue_number: 2, run_task_id: "t-archived", run_status: "completed", created_at: "2026-07-08T05:00:00Z", updated_at: "2026-07-08T05:00:00Z" },
    { session_id: "run-child-active", title: "Parent with active child", issue_id: "i-3", issue_title: "Issue Three", issue_number: 3, run_task_id: "t-child", run_status: "completed", created_at: "2026-07-08T04:00:00Z", updated_at: "2026-07-08T04:00:00Z" },
  ];
  tree.threads = [
    {
      thread_task_id: "tt-1", parent_task_id: "t-child", chat_session_id: "cs-child",
      title: "Live subagent thread", status: "running", created_at: "2026-07-08T04:01:00Z",
      updated_at: "2026-07-08T04:05:00Z", unread_count: 0, agent_id: "agent-1",
      runtime_id: "runtime-1", creator_id: "user-1", session_status: "active", can_send: true,
    },
    {
      thread_task_id: "tt-2", parent_task_id: "t-active", chat_session_id: "cs-done-child",
      title: "Finished subagent thread", status: "completed", created_at: "2026-07-08T07:01:00Z",
      updated_at: "2026-07-08T07:05:00Z", unread_count: 0, agent_id: "agent-1",
      runtime_id: "runtime-1", creator_id: "user-1", session_status: "active", can_send: true,
    },
    {
      thread_task_id: "tt-3", parent_task_id: "t-archived", chat_session_id: "cs-archived-child",
      title: "Archived subagent thread", status: "completed", created_at: "2026-07-08T05:01:00Z",
      updated_at: "2026-07-08T05:05:00Z", unread_count: 0, agent_id: "agent-1",
      runtime_id: "runtime-1", creator_id: "user-1", session_status: "archived", can_send: false,
    },
  ];
});

function renderSections() {
  return render(
    <I18nProvider locale="en" resources={TEST_RESOURCES}>
      <VirtuosoMockContext.Provider value={{ viewportHeight: 800, itemHeight: 56 }}>
        <ChatThreadList
          sessions={sessions}
          agents={[agent]}
          activeSessionId={null}
          onSelectSession={onSelectSession}
          onArchive={onArchive}
        />
      </VirtuosoMockContext.Provider>
    </I18nProvider>,
  );
}

async function chooseFilter(label: string) {
  fireEvent.click(screen.getByRole("button", { name: enChat.list.filter_task_sessions }));
  fireEvent.click(await screen.findByRole("menuitemradio", { name: label }));
}

describe("ChatThreadList two-section sidebar", () => {
  it("splits non-issue chats and issue-linked runs into collapsible sections", () => {
    renderSections();
    expect(screen.getByText(enChat.list.chat_sessions)).toBeInTheDocument();
    expect(screen.getByText(enChat.list.task_sessions)).toBeInTheDocument();
    expect(screen.getByText("Plain chat")).toBeInTheDocument();
    expect(screen.queryByText("Archived chat")).not.toBeInTheDocument();
    expect(screen.getByText("Active run")).toBeInTheDocument();
    expect(screen.getByText("Completed run")).toBeInTheDocument();
    expect(screen.getByText("Issue One")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: enChat.list.filter_task_sessions })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Archived.*1/ })).toBeInTheDocument();
  });

  it("persists both section collapse toggles in the thread-tree store", () => {
    renderSections();
    fireEvent.click(screen.getByRole("button", { name: enChat.list.collapse_chat_section }));
    expect(useThreadTreeStore.getState().chatSectionCollapsed).toBe(true);
    expect(screen.queryByText("Plain chat")).not.toBeInTheDocument();
    expect(screen.getByText("Active run")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: enChat.list.collapse_task_section }));
    expect(useThreadTreeStore.getState().taskSectionCollapsed).toBe(true);
    expect(screen.queryByText("Active run")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: enChat.list.expand_chat_section }));
    expect(useThreadTreeStore.getState().chatSectionCollapsed).toBe(false);
    expect(screen.getByText("Plain chat")).toBeInTheDocument();
  });

  it("filters unarchived (default), running (including active child threads), archived, and all", async () => {
    renderSections();
    expect(useThreadTreeStore.getState().taskSessionFilter).toBe("active");
    expect(screen.queryByText("Archived run")).not.toBeInTheDocument();
    expect(screen.queryByText("Issue Two")).not.toBeInTheDocument();

    await chooseFilter(enChat.list.filter_running);
    expect(screen.getByText("Active run")).toBeInTheDocument();
    expect(screen.getByText("Parent with active child")).toBeInTheDocument();
    expect(screen.getByText("Live subagent thread")).toBeInTheDocument();
    expect(screen.queryByText("Completed run")).not.toBeInTheDocument();
    expect(screen.queryByText("Finished subagent thread")).not.toBeInTheDocument();
    expect(screen.queryByText("Issue Two")).not.toBeInTheDocument();

    await chooseFilter(enChat.list.filter_archived);
    expect(screen.getByText("Archived run")).toBeInTheDocument();
    expect(screen.getByText("Issue Two")).toBeInTheDocument();
    expect(screen.queryByText("Archived subagent thread")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: enChat.list.show_all_threads }));
    expect(screen.getByText("Archived subagent thread")).toBeInTheDocument();
    expect(screen.queryByText("Active run")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: enChat.list.unarchive })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: enChat.session_history.row_delete_aria })).toBeInTheDocument();

    await chooseFilter(enChat.list.filter_all);
    expect(screen.getByText("Active run")).toBeInTheDocument();
    expect(screen.getByText("Archived run")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: enChat.list.unarchive }).length).toBe(1);
    expect(screen.getAllByRole("button", { name: enChat.list.archive }).length).toBeGreaterThan(0);
  }, 20000);

  it("keeps the chat section's Archived footer scoped to chat sessions only", () => {
    renderSections();
    fireEvent.click(screen.getByRole("button", { name: /Archived.*1/ }));
    expect(screen.getByText("Archived chat")).toBeInTheDocument();
    expect(screen.queryByText("Plain chat")).not.toBeInTheDocument();
    // Task section stays on its default "unarchived" filter and is unaffected.
    expect(screen.getByText("Active run")).toBeInTheDocument();
    expect(screen.queryByText("Archived run")).not.toBeInTheDocument();
  });

  it("unarchives a task session from the archived filter", async () => {
    renderSections();
    await chooseFilter(enChat.list.filter_archived);
    fireEvent.click(screen.getByRole("button", { name: enChat.list.unarchive }));
    expect(setArchived).toHaveBeenCalledWith({ sessionId: "run-archived", archived: false });
  });
});
