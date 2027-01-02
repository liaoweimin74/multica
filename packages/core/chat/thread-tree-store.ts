"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { defaultStorage } from "../platform/storage";

export type TaskSessionFilter = "active" | "all" | "running" | "archived";

/**
 * Per-session expand / show-all state for the three-level chat tree
 * (issue -> run session -> subagent thread), plus the two-section sidebar's
 * collapse and task-session filter state. Keyed by session UUID where
 * applicable and persisted so a reload keeps the user's chosen view.
 */
interface ThreadTreeState {
  /** Run session id -> child thread list collapsed (default: expanded). */
  collapsed: Record<string, boolean>;
  /** Run session id -> show finished threads too (default: running/queued only). */
  showAll: Record<string, boolean>;
  /** Issue id -> run session list collapsed (default: expanded). */
  issueCollapsed: Record<string, boolean>;
  /** Chat sessions section collapsed (default: expanded). */
  chatSectionCollapsed: boolean;
  /** Task sessions section collapsed (default: expanded). */
  taskSectionCollapsed: boolean;
  /** Section-level filter for task sessions (default: unarchived). */
  taskSessionFilter: TaskSessionFilter;
  toggleCollapsed: (sessionId: string) => void;
  toggleShowAll: (sessionId: string) => void;
  toggleIssueCollapsed: (issueId: string) => void;
  toggleChatSection: () => void;
  toggleTaskSection: () => void;
  setTaskSessionFilter: (filter: TaskSessionFilter) => void;
  forgetSession: (sessionId: string) => void;
}

export const useThreadTreeStore = create<ThreadTreeState>()(
  persist(
    (set) => ({
      collapsed: {},
      showAll: {},
      issueCollapsed: {},
      chatSectionCollapsed: false,
      taskSectionCollapsed: false,
      taskSessionFilter: "active",
      toggleCollapsed: (sessionId) =>
        set((s) => ({ collapsed: { ...s.collapsed, [sessionId]: !s.collapsed[sessionId] } })),
      toggleShowAll: (sessionId) =>
        set((s) => ({ showAll: { ...s.showAll, [sessionId]: !s.showAll[sessionId] } })),
      toggleIssueCollapsed: (issueId) =>
        set((s) => ({
          issueCollapsed: { ...s.issueCollapsed, [issueId]: !s.issueCollapsed[issueId] },
        })),
      toggleChatSection: () => set((s) => ({ chatSectionCollapsed: !s.chatSectionCollapsed })),
      toggleTaskSection: () => set((s) => ({ taskSectionCollapsed: !s.taskSectionCollapsed })),
      setTaskSessionFilter: (taskSessionFilter) => set({ taskSessionFilter }),
      forgetSession: (sessionId) =>
        set((s) => {
          const { [sessionId]: _collapsed, ...collapsed } = s.collapsed;
          const { [sessionId]: _all, ...showAll } = s.showAll;
          return { collapsed, showAll };
        }),
    }),
    {
      name: "multica_chat_thread_tree",
      storage: createJSONStorage(() => defaultStorage),
      partialize: (s) => ({
        collapsed: s.collapsed,
        showAll: s.showAll,
        issueCollapsed: s.issueCollapsed,
        chatSectionCollapsed: s.chatSectionCollapsed,
        taskSectionCollapsed: s.taskSectionCollapsed,
        taskSessionFilter: s.taskSessionFilter,
      }),
      version: 1,
    },
  ),
);
