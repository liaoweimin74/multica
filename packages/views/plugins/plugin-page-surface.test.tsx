import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { I18nProvider } from "@multica/core/i18n/react";
import enIssues from "../locales/en/issues.json";
import enSettings from "../locales/en/settings.json";

const data = vi.hoisted(() => ({
  installed: { plugins: [] as Array<Record<string, unknown>> },
  launch: {
    url: "https://plugin-content.example.test/plugin-surfaces/opaque",
    bridge_token: "single-use-proof",
    version: "1.0.0",
    digest: "abc",
  } as Record<string, unknown> | null,
  flagEnabled: true,
  desktop: false,
  pathname: "/acme/issues",
  isGuest: false,
  memberLoading: false,
  gateEnabled: true,
  queries: [] as Array<{ queryKey?: readonly unknown[]; enabled?: boolean }>,
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: (options: { queryKey?: readonly unknown[]; enabled?: boolean }) => {
    data.queries.push(options);
    // A disabled query yields no data, like the real client.
    if (options?.enabled === false) return { data: undefined, isLoading: false, isError: false };
    return options?.queryKey?.[0] === "surface"
      ? { data: data.launch, isPending: false, isError: data.launch === null }
      : { data: data.installed, isLoading: false, isError: false };
  },
}));
vi.mock("@multica/core/plugins", () => ({
  pluginInstallationsOptions: () => ({ queryKey: ["plugins"] }),
  pluginSurfaceLaunchOptions: () => ({ queryKey: ["surface"] }),
  usePluginInstallationsEnabled: () => data.flagEnabled && data.gateEnabled,
}));
vi.mock("@multica/core/paths", () => ({
  useCurrentWorkspace: () => ({ id: "workspace-1", name: "Acme", slug: "acme" }),
  useWorkspaceSlug: () => "acme",
  pluginPagePath: (slug: string, key: string, surface: string) =>
    `/${slug}/plugins/${key}/${surface}`,
}));
vi.mock("@multica/core/permissions", () => ({
  useCurrentMember: () => ({
    userId: "u-1",
    role: data.isGuest ? "guest" : "member",
    member: null,
    isLoading: data.memberLoading,
    isError: false,
    isFetching: false,
    refetch: async () => null,
  }),
}));
vi.mock("@multica/core/config", () => ({ useFeatureEnabled: () => data.flagEnabled }));
vi.mock("../platform/local-directory", () => ({ isDesktopShell: () => data.desktop }));
vi.mock("../navigation", () => ({
  useNavigation: () => ({ pathname: data.pathname }),
  AppLink: ({ href, children, ...props }: { href: string; children?: ReactNode }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

import {
  PluginPageSurface,
  collectPluginPageTargets,
  pluginPageTargetFor,
} from "./plugin-page-surface";
import { PluginPageSidebarSection } from "./plugin-page-sidebar-section";

const TEST_RESOURCES = { en: { issues: enIssues, settings: enSettings } };

function Wrapper({ children }: { children: ReactNode }) {
  return <I18nProvider locale="en" resources={TEST_RESOURCES}>{children}</I18nProvider>;
}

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

describe("plugin page surface helpers", () => {
  it("collects only enabled page surfaces on the current platform", () => {
    const installations = [
      installation(),
      installation({ id: "disabled", enabled: false }),
      installation({
        id: "desktop-only",
        surfaces: [{ key: "desk", type: "page", name: "Desk", entry: "ui/main.js", platforms: ["desktop"] }],
      }),
      installation({
        id: "web-only",
        surfaces: [{ key: "web", type: "page", name: "Web", entry: "ui/main.js", platforms: ["web"] }],
      }),
      installation({
        id: "panel",
        surfaces: [{ key: "panel", type: "issue_panel", name: "Panel", entry: "ui/main.js" }],
      }),
    ];
    expect(collectPluginPageTargets(installations, "web").map((t) => t.surface.key)).toEqual([
      "dashboard",
      "web",
    ]);
    expect(collectPluginPageTargets(installations, "desktop").map((t) => t.surface.key)).toEqual([
      "dashboard",
      "desk",
    ]);
  });

  it("resolves one surface by plugin key and surface key", () => {
    expect(pluginPageTargetFor([installation()], "com.example.hello", "dashboard", "web")?.surface.name)
      .toBe("Dashboard");
    expect(pluginPageTargetFor([installation()], "other.plugin", "dashboard", "web")).toBeNull();
  });
});

describe("PluginPageSidebarSection", () => {
  beforeEach(() => {
    data.installed.plugins = [];
    data.flagEnabled = true;
    data.desktop = false;
    data.pathname = "/acme/issues";
    data.isGuest = false;
    data.memberLoading = false;
    data.gateEnabled = true;
    data.queries.length = 0;
  });

  it("lists enabled page surfaces with links to their workspace routes", () => {
    data.installed.plugins = [installation()];
    render(<PluginPageSidebarSection />, { wrapper: Wrapper });
    expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute(
      "href",
      "/acme/plugins/com.example.hello/dashboard",
    );
  });

  it("marks the active surface and hides disabled or excluded ones", () => {
    data.pathname = "/acme/plugins/com.example.hello/dashboard";
    data.installed.plugins = [
      installation(),
      installation({ id: "disabled", enabled: false }),
      installation({
        id: "desktop-only",
        plugin_key: "com.example.desktop",
        surfaces: [{ key: "desk", type: "page", name: "Desk", entry: "ui/main.js", platforms: ["desktop"] }],
      }),
    ];
    render(<PluginPageSidebarSection />, { wrapper: Wrapper });
    const link = screen.getByRole("link", { name: "Dashboard" });
    expect(link).toHaveAttribute("aria-current", "page");
    expect(screen.queryByRole("link", { name: "Desk" })).not.toBeInTheDocument();
  });

  it("renders nothing when the feature flag is off", () => {
    data.flagEnabled = false;
    data.installed.plugins = [installation()];
    const { container } = render(<PluginPageSidebarSection />, { wrapper: Wrapper });
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing for a guest", () => {
    data.installed.plugins = [installation()];
    data.isGuest = true;
    const { container } = render(<PluginPageSidebarSection />, { wrapper: Wrapper });
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole("link", { name: "Dashboard" })).not.toBeInTheDocument();
  });

  it("does not fetch plugin installations for a guest", () => {
    data.installed.plugins = [installation()];
    data.isGuest = true;
    const { container } = render(<PluginPageSidebarSection />, { wrapper: Wrapper });
    expect(container).toBeEmptyDOMElement();
    const installationsQueries = data.queries.filter(
      (call) => call.queryKey?.[0] === "plugins",
    );
    expect(installationsQueries.length).toBeGreaterThan(0);
    expect(installationsQueries.every((call) => call.enabled === false)).toBe(true);
  });

  // The shared installations gate (core) is tested on its own; here the
  // combination matters: the sidebar section's own guest hold and the gate
  // must be ANDed, so either one being off keeps the request down.
  it("combines its guest hold with the shared installations gate", () => {
    data.installed.plugins = [installation()];
    data.isGuest = false;

    data.gateEnabled = false;
    const held = render(<PluginPageSidebarSection />, { wrapper: Wrapper });
    expect(held.container).toBeEmptyDOMElement();
    expect(
      data.queries
        .filter((call) => call.queryKey?.[0] === "plugins")
        .every((call) => call.enabled === false),
    ).toBe(true);
    held.unmount();

    data.queries.length = 0;
    data.gateEnabled = true;
    render(<PluginPageSidebarSection />, { wrapper: Wrapper });
    expect(
      data.queries
        .filter((call) => call.queryKey?.[0] === "plugins")
        .every((call) => call.enabled === true),
    ).toBe(true);
    expect(screen.getByRole("link", { name: "Dashboard" })).toBeInTheDocument();
  });
});

describe("PluginPageSurface", () => {
  beforeEach(() => {
    data.installed.plugins = [installation()];
    data.launch = {
      url: "https://plugin-content.example.test/plugin-surfaces/opaque",
      bridge_token: "single-use-proof",
      version: "1.0.0",
      digest: "abc",
    };
    data.flagEnabled = true;
    data.desktop = false;
  });

  it("mounts the same opaque nested frame used by panel surfaces", () => {
    render(<PluginPageSurface wsId="workspace-1" pluginKey="com.example.hello" surfaceKey="dashboard" />, {
      wrapper: Wrapper,
    });
    const frame = screen.getByTitle("Hello Plugin — Dashboard");
    expect(frame).toHaveAttribute("sandbox", "allow-scripts allow-same-origin");
    const srcdoc = frame.getAttribute("srcdoc") ?? "";
    expect(srcdoc).toContain('child.setAttribute("sandbox", "allow-scripts")');
    expect(srcdoc).not.toContain('child.setAttribute("sandbox", "allow-scripts allow-same-origin")');
  });

  it("does not mount a frame for a disabled installation or unknown surface", () => {
    data.installed.plugins = [installation({ enabled: false })];
    render(<PluginPageSurface wsId="workspace-1" pluginKey="com.example.hello" surfaceKey="dashboard" />, {
      wrapper: Wrapper,
    });
    expect(screen.queryByTitle("Hello Plugin — Dashboard")).not.toBeInTheDocument();
  });
});
