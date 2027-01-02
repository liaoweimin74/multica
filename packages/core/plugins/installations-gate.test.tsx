/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { setApiInstance } from "../api";
import type { ApiClient } from "../api/client";
import type { User } from "../types";
import { createAuthStore, registerAuthStore } from "../auth";
import { configStore } from "../config";
import { PLUGINS_V1_FLAG } from "../feature-flags";
import { workspaceKeys } from "../workspace/queries";
import { usePluginInstallationsEnabled } from "./installations-gate";

vi.mock("../hooks", () => ({
  useWorkspaceId: () => "ws-1",
}));

function createWrapper(qc: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  };
}

function member(role: "member" | "guest") {
  return [
    {
      id: "m-1",
      workspace_id: "ws-1",
      user_id: "user-1",
      role,
      created_at: "",
      name: "Ada",
      email: "",
      avatar_url: null,
    },
  ];
}

describe("usePluginInstallationsEnabled", () => {
  let qc: QueryClient;
  let authStore: ReturnType<typeof createAuthStore>;

  beforeEach(() => {
    qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    configStore.getState().setFeatureFlags({ [PLUGINS_V1_FLAG]: true });
    authStore = createAuthStore({
      api: { setToken: vi.fn() } as unknown as ApiClient,
      storage: { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() },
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

  it("holds while the membership is unresolved, then gates on the settled role", async () => {
    const pendingMembers = () => new Promise<never>(() => {});
    setApiInstance({ listMembers: pendingMembers } as unknown as ApiClient);

    // Unresolved membership: the flag alone does not release the query.
    const { result } = renderHook(() => usePluginInstallationsEnabled(), {
      wrapper: createWrapper(qc),
    });
    expect(result.current).toBe(false);

    // Settled as a guest: still held.
    await waitFor(() => {
      qc.setQueryData(workspaceKeys.members("ws-1"), member("guest"));
      expect(result.current).toBe(false);
    });

    // Settled as a non-guest: released, and stays released on re-renders.
    await waitFor(() => {
      qc.setQueryData(workspaceKeys.members("ws-1"), member("member"));
      expect(result.current).toBe(true);
    });
  });

  it("is off when the feature flag is off, even for a settled member", async () => {
    configStore.getState().setFeatureFlags({});
    setApiInstance({ listMembers: () => Promise.resolve(member("member")) } as unknown as ApiClient);
    const { result } = renderHook(() => usePluginInstallationsEnabled(), {
      wrapper: createWrapper(qc),
    });
    await waitFor(() => expect(result.current).toBe(false));
  });
});
