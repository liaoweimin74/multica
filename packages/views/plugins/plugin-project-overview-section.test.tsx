import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { I18nProvider } from "@multica/core/i18n/react";
import enCommon from "../locales/en/common.json";
import enIssues from "../locales/en/issues.json";

const data = vi.hoisted(() => ({
  installed: { plugins: [] as Array<Record<string, unknown>> },
  launch: {
    url: "https://plugin-content.example.test/plugin-surfaces/opaque",
    bridge_token: "single-use-proof",
    version: "1.0.0",
    digest: "abc",
  } as Record<string, unknown> | null,
  flagEnabled: true,
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: (options: { queryKey?: readonly unknown[] }) =>
    options?.queryKey?.[0] === "surface"
      ? { data: data.launch, isPending: false, isError: data.launch === null }
      : { data: data.installed, isLoading: false, isError: false },
}));
vi.mock("@multica/core/plugins", () => ({
  pluginInstallationsOptions: () => ({ queryKey: ["plugins"] }),
  pluginSurfaceLaunchOptions: () => ({ queryKey: ["surface"] }),
  usePluginInstallationsEnabled: () => true,
}));
vi.mock("@multica/core/paths", () => ({
  useCurrentWorkspace: () => ({ id: "workspace-1", name: "Acme", slug: "acme" }),
}));
vi.mock("@multica/core/config", () => ({ useFeatureEnabled: () => data.flagEnabled }));
vi.mock("../platform/local-directory", () => ({ isDesktopShell: () => false }));
vi.mock("../layout/object-page", () => ({
  ObjectSection: ({ title, children }: { title: ReactNode; children: ReactNode }) => (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  ),
}));

import { PluginProjectOverviewSection } from "./plugin-project-overview-section";

const TEST_RESOURCES = { en: { common: enCommon, issues: enIssues } };

function Wrapper({ children }: { children: ReactNode }) {
  return <I18nProvider locale="en" resources={TEST_RESOURCES}>{children}</I18nProvider>;
}

function installation(overrides: Record<string, unknown> = {}) {
  return {
    id: "installation-1",
    plugin_key: "com.example.hello",
    name: "Hello Panel",
    version: "1.0.0",
    package_version_id: "version-1",
    enabled: true,
    granted_scopes: ["issues:read"],
    config_schema: [],
    config: {},
    configured_secrets: [],
    surfaces: [{ key: "hello", type: "project_overview_section", name: "Hello", entry: "ui/main.js", platforms: [] }],
    hooks: [],
    resources: [],
    created_at: "",
    updated_at: "",
    ...overrides,
  };
}

describe("PluginProjectOverviewSection", () => {
  beforeEach(() => {
    data.installed.plugins = [];
    data.launch = {
      url: "https://plugin-content.example.test/plugin-surfaces/opaque",
      bridge_token: "single-use-proof",
      version: "1.0.0",
      digest: "abc",
    };
    data.flagEnabled = true;
  });

  it("mounts an enabled project_overview_section in a titled section", () => {
    data.installed.plugins = [installation()];
    render(<PluginProjectOverviewSection />, { wrapper: Wrapper });

    expect(screen.getByRole("heading", { level: 2, name: "Plugins" })).toBeInTheDocument();
    const frame = screen.getByTitle("Hello Panel — Hello");
    expect(frame).toHaveAttribute("sandbox", "allow-scripts allow-same-origin");
    expect(frame).toHaveAttribute("srcdoc");
    expect(frame).not.toHaveAttribute("src");
  });

  it("ignores surfaces that belong to other extension points", () => {
    data.installed.plugins = [installation({
      surfaces: [{ key: "hello", type: "issue_panel", name: "Hello", entry: "ui/main.js", platforms: [] }],
    })];
    render(<PluginProjectOverviewSection />, { wrapper: Wrapper });

    expect(screen.queryByTitle("Hello Panel — Hello")).not.toBeInTheDocument();
  });

  it("does not mount a disabled installation", () => {
    data.installed.plugins = [installation({ enabled: false })];
    render(<PluginProjectOverviewSection />, { wrapper: Wrapper });

    expect(screen.queryByTitle("Hello Panel — Hello")).not.toBeInTheDocument();
  });

  it("does not render a surface this platform is excluded from", () => {
    data.installed.plugins = [installation({
      surfaces: [{ key: "hello", type: "project_overview_section", name: "Hello", entry: "ui/main.js", platforms: ["desktop"] }],
    })];
    render(<PluginProjectOverviewSection />, { wrapper: Wrapper });

    expect(screen.queryByTitle("Hello Panel — Hello")).not.toBeInTheDocument();
  });

  it("renders nothing for a guest", () => {
    // Guests see the project as written: plugin surfaces are member machinery
    // and do not render at all, rather than rendering empty.
    data.installed.plugins = [installation()];
    const { container } = render(<PluginProjectOverviewSection readOnly />, { wrapper: Wrapper });

    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing when the feature flag is off", () => {
    data.flagEnabled = false;
    data.installed.plugins = [installation()];
    const { container } = render(<PluginProjectOverviewSection />, { wrapper: Wrapper });

    expect(container).toBeEmptyDOMElement();
  });

  it("renders installations in list order, first-installed first", () => {
    // The server's ListWorkspacePluginInstallations orders by created_at ASC,
    // so keeping the array's order is exactly the install-time ordering.
    data.installed.plugins = [
      installation({ id: "installation-1", name: "Alpha Plugin" }),
      installation({
        id: "installation-2",
        name: "Beta Plugin",
        surfaces: [{ key: "card", type: "project_overview_section", name: "Card", entry: "ui/main.js", platforms: [] }],
      }),
    ];
    const { container } = render(<PluginProjectOverviewSection />, { wrapper: Wrapper });

    const titles = [...container.querySelectorAll("iframe")].map((frame) => frame.getAttribute("title"));
    expect(titles).toEqual(["Alpha Plugin — Hello", "Beta Plugin — Card"]);
  });
});
