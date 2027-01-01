"use client";

import { Plug } from "@multica/ui/icons";
import { pluginPagePath, useWorkspaceSlug } from "@multica/core/paths";
import { useT } from "../../i18n";
import { useNavigation } from "../../navigation";
import { usePluginPageTargets } from "../../plugins/plugin-page-surface";
import { PanelLink, PanelList, PanelSection } from "../panel-nav";

/**
 * The plugin group of the classic Work panel: one entry per enabled `page`
 * surface of an enabled installation, in install order. Reuses the hook
 * behind the V1 sidebar's plugin group, so both layouts filter identically —
 * disabled installations and surfaces for other platforms are hidden, and a
 * disabled `plugins_v1` flag blanks the list, which renders nothing.
 */
export function PluginPagesSection() {
  const { t } = useT("settings");
  const { pathname } = useNavigation();
  const slug = useWorkspaceSlug();
  const targets = usePluginPageTargets();

  if (!slug || targets.length === 0) return null;

  return (
    <PanelSection label={t(($) => $.plugins.title)}>
      <PanelList>
        {targets.map(({ installation, surface }) => {
          const href = pluginPagePath(slug, installation.plugin_key, surface.key);
          return (
            <PanelLink
              key={`${installation.id}:${surface.key}`}
              href={href}
              label={surface.name}
              icon={<Plug className="size-4 shrink-0" />}
              active={pathname === href}
            />
          );
        })}
      </PanelList>
    </PanelSection>
  );
}
