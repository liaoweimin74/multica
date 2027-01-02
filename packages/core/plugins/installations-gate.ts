import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "../auth";
import { useFeatureEnabled } from "../config";
import { PLUGINS_V1_FLAG } from "../feature-flags";
import { useWorkspaceId } from "../hooks";
import { memberListOptions } from "../workspace/queries";

/**
 * Whether the plugin installations list may be fetched in this workspace.
 *
 * Beyond the `plugins_v1` flag, the read waits for the membership to settle
 * and stays off for a guest (MUL-9420): the server refuses the list to
 * guests, so issuing it during the role's loading window — or after the role
 * resolves as guest — only produces 403 noise. The members read is shared
 * with every other role check (same query cache), so this adds no extra
 * request; an errored member read clears `isLoading`, so a non-guest is
 * never held back for good.
 */
export function usePluginInstallationsEnabled(): boolean {
  const pluginsEnabled = useFeatureEnabled(PLUGINS_V1_FLAG, false);
  const wsId = useWorkspaceId();
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const { data: members, isLoading: membersLoading } = useQuery(memberListOptions(wsId));
  const guest = !!members?.some((m) => m.user_id === userId && m.role === "guest");
  return pluginsEnabled && wsId.length > 0 && !membersLoading && !guest;
}
