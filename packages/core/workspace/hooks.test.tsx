/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { setApiInstance } from "../api";
import type { ApiClient } from "../api/client";
import type { User, Workspace } from "../types";
import { createAuthStore, registerAuthStore } from "../auth";
import { configStore } from "../config";
import { PLUGINS_V1_FLAG } from "../feature-flags";
import { workspaceKeys } from "./queries";
import { useActorName, useWorkspaceList } from "./hooks";

// useActorName reads the current workspace from the core WorkspaceId provider;
// the directory-name resolution under test does not depend on the real id.
vi.mock("../hooks", () => ({
  useWorkspaceId: () => "ws-1",
}));

function createWrapper(qc: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  };
}

function makeWorkspace(slug: string): Workspace {
  return {
    id: `id-${slug}`,
    name: slug,
    slug,
    description: null,
    context: null,
    settings: {},
    repos: [],
    issue_prefix: slug.toUpperCase(),
    avatar_url: null,
    created_at: "",
    updated_at: "",
  };
}

describe("useWorkspaceList", () => {
  let qc: QueryClient;

  beforeEach(() => {
    qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });

  afterEach(() => {
    qc.clear();
    vi.restoreAllMocks();
  });

  it("does not treat an initial request failure as an authoritative empty list", async () => {
    setApiInstance({
      listWorkspaces: () => Promise.reject(new Error("temporarily unavailable")),
    } as unknown as ApiClient);

    const { result } = renderHook(() => useWorkspaceList(), {
      wrapper: createWrapper(qc),
    });

    await waitFor(() => expect(result.current.unavailable).toBe(true));
    expect(result.current.ready).toBe(false);
    expect(result.current.workspaces).toEqual([]);
  });

  it("keeps cached data authoritative when a background refetch fails", async () => {
    const cached = [makeWorkspace("acme")];
    qc.setQueryData(workspaceKeys.list(), cached);
    setApiInstance({
      listWorkspaces: () => Promise.reject(new Error("temporarily unavailable")),
    } as unknown as ApiClient);

    const { result } = renderHook(() => useWorkspaceList(), {
      wrapper: createWrapper(qc),
    });

    await act(async () => {
      await result.current.refetch();
    });

    expect(result.current.ready).toBe(true);
    expect(result.current.unavailable).toBe(false);
    expect(result.current.workspaces).toEqual(cached);
  });
});

describe("useActorName", () => {
  let qc: QueryClient;
  let authStore: ReturnType<typeof createAuthStore>;

  beforeEach(() => {
    qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // The hook reads the signed-in user id from the auth singleton to detect
    // guests; register a fresh store and sign a stable user in.
    authStore = createAuthStore({
      api: { setToken: vi.fn() } as unknown as ApiClient,
      storage: {
        getItem: () => null,
        setItem: vi.fn(),
        removeItem: vi.fn(),
      },
    });
    registerAuthStore(authStore);
    authStore.setState({
      user: { id: "user-1", name: "Ada", email: "", avatar_url: null } as User,
      status: "authenticated",
      isLoading: false,
    });
  });

  afterEach(() => {
    qc.clear();
    vi.restoreAllMocks();
  });

  // MUL-4985 regression: while the member/agent/squad directory queries are
  // still loading, `data` is undefined. A `= []` default allocated a fresh
  // array every render, so `getActorName` (memoized on those arrays) changed
  // identity on every render. Consumers that list `getActorName` in their own
  // memo deps (BoardView's `groups`, SwimLaneView's `laneGroups`) then churned
  // a new value each render and spun the column-resync effect without end —
  // an infinite re-render that react-virtuoso escalated into "Maximum update
  // depth exceeded" on the Issues route. The fix shares one stable empty
  // reference for the loading snapshot, so `getActorName` must be stable
  // across re-renders while the directories are unresolved.
  it("returns a referentially stable getActorName across renders during cold load", () => {
    // Directory endpoints never resolve → the queries stay pending, so the
    // hook renders repeatedly with undefined directory data (the cold-load
    // state that used to loop).
    const pending = () => new Promise<never>(() => {});
    setApiInstance({
      listMembers: pending,
      listAgents: pending,
      listSquads: pending,
    } as unknown as ApiClient);

    const { result, rerender } = renderHook(() => useActorName(), {
      wrapper: createWrapper(qc),
    });

    const first = result.current.getActorName;
    rerender();
    const second = result.current.getActorName;
    rerender();
    const third = result.current.getActorName;

    expect(second).toBe(first);
    expect(third).toBe(first);
    // A stable resolver over an empty directory still resolves gracefully.
    expect(first("member", "user-1")).toBe("Unknown");
    expect(result.current.hasActor("member", "user-1")).toBeUndefined();
  });

  it("resolves names once the directories are loaded", () => {
    // Seed the caches directly so the hook reads resolved directories on its
    // first render — this guards that stabilizing the loading default did not
    // break name resolution when data IS present.
    const members = [{ user_id: "user-1", name: "Ada", avatar_url: null }];
    const agents = [{ id: "agent-1", name: "Walt", avatar_url: null }];
    const squads = [{ id: "squad-1", name: "Core", avatar_url: null }];
    setApiInstance({
      listMembers: () => Promise.resolve(members),
      listAgents: () => Promise.resolve(agents),
      listSquads: () => Promise.resolve(squads),
    } as unknown as ApiClient);
    qc.setQueryData(workspaceKeys.members("ws-1"), members);
    qc.setQueryData(workspaceKeys.agents("ws-1"), agents);
    qc.setQueryData(workspaceKeys.squads("ws-1"), squads);

    const { result } = renderHook(() => useActorName(), {
      wrapper: createWrapper(qc),
    });

    expect(result.current.getActorName("member", "user-1")).toBe("Ada");
    expect(result.current.getActorName("agent", "agent-1")).toBe("Walt");
    expect(result.current.getActorName("squad", "squad-1")).toBe("Core");
    expect(result.current.hasActor("member", "user-1")).toBe(true);
    expect(result.current.hasActor("member", "departed-user")).toBe(false);
  });

  // The plugin installations query only exists to name a plugin-authored
  // actor. It must not fire while the membership is still resolving, nor for
  // a guest the server would refuse — but a settled non-guest must still
  // fetch, so the gate cannot hold the query back forever.
  it("fetches plugin installations only after the membership settles as a non-guest", async () => {
    configStore.getState().setFeatureFlags({ [PLUGINS_V1_FLAG]: true });
    let pluginFetches = 0;
    const member = (role: "member" | "guest") => [
      { id: "m-1", workspace_id: "ws-1", user_id: "user-1", role, created_at: "", name: "Ada", email: "", avatar_url: null },
    ];
    const pendingMembers = () => new Promise<never>(() => {});

    // Phase 1: membership unresolved → no plugin request.
    setApiInstance({
      listMembers: pendingMembers,
      listPluginInstallations: () => {
        pluginFetches += 1;
        return Promise.resolve({ plugins: [] });
      },
    } as unknown as ApiClient);
    const { result } = renderHook(() => useActorName(), { wrapper: createWrapper(qc) });
    await act(async () => {
      await Promise.resolve();
    });
    expect(pluginFetches).toBe(0);

    // Phase 2: settled as a guest → still no plugin request.
    await act(async () => {
      qc.setQueryData(workspaceKeys.members("ws-1"), member("guest"));
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.getActorName("member", "user-1")).toBe("Ada"));
    expect(pluginFetches).toBe(0);

    // Phase 3: settled as a non-guest → the request goes out.
    await act(async () => {
      qc.setQueryData(workspaceKeys.members("ws-1"), member("member"));
      await Promise.resolve();
    });
    await waitFor(() => expect(pluginFetches).toBe(1));
  });
});
