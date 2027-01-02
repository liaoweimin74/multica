"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useFeatureEnabled } from "@multica/core/config";
import { PLUGINS_V1_FLAG } from "@multica/core/feature-flags";
import { useCurrentWorkspace } from "@multica/core/paths";
import { pluginInstallationsOptions, usePluginInstallationsEnabled } from "@multica/core/plugins";
import { useT } from "../i18n";
import { isDesktopShell } from "../platform/local-directory";
import { ObjectSection } from "../layout/object-page";
import { PluginSurfaceFrame } from "./plugin-surface-frame";

/**
 * Renders every enabled `project_overview_section` surface on a project's
 * overview page, below the resources section.
 *
 * Installations arrive ordered by install time (the server's
 * ListWorkspacePluginInstallations orders by created_at ASC), so multiple
 * plugins render first-installed first.
 *
 * Disabled installations are filtered here AND refused by the launch API —
 * the client filter is presentation, the server check is the control.
 *
 * A guest (readOnly) sees the project as written: plugin surfaces are member
 * machinery and do not render at all, rather than rendering empty.
 */
export function PluginProjectOverviewSection({ readOnly = false }: { readOnly?: boolean }) {
  const { t } = useT("issues");
  const pluginsEnabled = useFeatureEnabled(PLUGINS_V1_FLAG, false);
  const platform = isDesktopShell() ? "desktop" : "web";
  const wsId = useCurrentWorkspace()?.id ?? "";
  const { data } = useQuery({
    ...pluginInstallationsOptions(wsId),
    // Guests do not get the installations list — the query would 403 — and
    // their branch never renders this section anyway. The shared gate also
    // holds the read until the membership settles and keeps it off for an
    // established guest; `readOnly` covers a guest viewing through props.
    enabled: usePluginInstallationsEnabled() && !readOnly,
  });

  const sections = useMemo(() => {
    if (!pluginsEnabled) return [];
    return (data?.plugins ?? [])
      .filter((installation) => installation.enabled === true)
      .flatMap((installation) =>
        installation.surfaces
          .filter((surface) => surface.type === "project_overview_section")
          // An empty list means "anywhere"; a declared list is a filter, not
          // a hint, or a desktop-only section renders on web anyway.
          .filter((surface) => (surface.platforms ?? []).length === 0 || (surface.platforms ?? []).includes(platform))
          .map((surface) => ({ installation, surface })),
      );
  }, [data, pluginsEnabled, platform]);

  if (readOnly || sections.length === 0) return null;

  return (
    <ObjectSection title={t(($) => $.plugins.panels)}>
      <div className="space-y-2">
        {sections.map(({ installation, surface }) => (
          <PluginSurfaceFrame
            key={`${installation.id}:${surface.key}`}
            wsId={wsId}
            installation={installation}
            surface={surface}
          />
        ))}
      </div>
    </ObjectSection>
  );
}
