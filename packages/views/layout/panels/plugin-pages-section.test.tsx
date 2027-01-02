import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithI18n } from "../../test/i18n";
import { screen } from "@testing-library/react";
import { pluginPagePath } from "@multica/core/paths";
import { PluginPagesSection } from "./plugin-pages-section";

const data = vi.hoisted(() => ({
  installed: { plugins: [] as Array<Record<string, unknown>> },
  flagEnabled: true,
  desktop: false,
  slug: "acme",
  pathname: "/acme/issues",
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: data.installed, isLoading: false, isError: false }),
}));
vi.mock("@multica/core/plugins", () => ({
  pluginInstallationsOptions: () => ({ queryKey: ["plugins"] }),
  usePluginInstallationsEnabled: () => data.flagEnabled,
}));
vi.mock("@multica/core/paths", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@multica/core/paths")>()),
  useCurrentWorkspace: () => ({ id: "workspace-1", name: "Acme", slug: data.slug }),
  useWorkspaceSlug: () => data.slug,
}));
vi.mock("@multica/core/config", () => ({ useFeatureEnabled: () => data.flagEnabled }));
vi.mock("../../../platform/local-directory", () => ({ isDesktopShell: () => data.desktop }));
vi.mock("../../navigation", () => ({
  useNavigation: () => ({ pathname: data.pathname }),
  AppLink: ({ href, children, ...props }: { href: string; children?: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

function installation(overrides: Record<string, unknown> = {}) {
  return {
    id: "installation-1",
    plugin_key: "com.example.hello",
    name: "Hello Plugin",
    version: "1.0.0",
    package_version_id: "version-1",
    enabled: true,
    granted_scopes: ["issues:read"],
    config_schema: [],
    config: {},
    configured_secrets: [],
    surfaces: [{ key: "dashboard", type: "page", name: "Dashboard", entry: "ui/main.js", platforms: [] }],
    hooks: [],
    resources: [],
    created_at: "",
    updated_at: "",
    ...overrides,
  };
}

describe("PluginPagesSection", () => {
  beforeEach(() => {
    data.installed.plugins = [];
    data.flagEnabled = true;
    data.desktop = false;
    data.slug = "acme";
    data.pathname = "/acme/issues";
  });

  it("lists enabled page surfaces in a Plugins group with their workspace routes", () => {
    data.installed.plugins = [installation()];
    renderWithI18n(<PluginPagesSection />);
    expect(screen.getByRole("region", { name: "Plugins" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute(
      "href",
      pluginPagePath("acme", "com.example.hello", "dashboard"),
    );
  });

  it("renders no group when no plugin page surfaces are installed", () => {
    renderWithI18n(<PluginPagesSection />);
    expect(screen.queryByRole("region", { name: "Plugins" })).not.toBeInTheDocument();
  });

  it("renders nothing when the plugins_v1 flag is off", () => {
    data.flagEnabled = false;
    data.installed.plugins = [installation()];
    const { container } = renderWithI18n(<PluginPagesSection />);
    expect(container).toBeEmptyDOMElement();
  });

  it("hides disabled installations and surfaces for other platforms", () => {
    data.installed.plugins = [
      installation({ id: "disabled", enabled: false }),
      installation({
        id: "desktop-only",
        plugin_key: "com.example.desktop",
        surfaces: [{ key: "desk", type: "page", name: "Desk", entry: "ui/main.js", platforms: ["desktop"] }],
      }),
    ];
    renderWithI18n(<PluginPagesSection />);
    expect(screen.queryByRole("link", { name: "Dashboard" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Desk" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Plugins" })).not.toBeInTheDocument();
  });

  it("marks the open surface's entry as the current page", () => {
    data.pathname = pluginPagePath("acme", "com.example.hello", "dashboard");
    data.installed.plugins = [installation()];
    renderWithI18n(<PluginPagesSection />);
    expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute("aria-current", "page");
  });
});
