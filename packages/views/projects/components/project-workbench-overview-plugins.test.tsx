import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { I18nProvider } from "@multica/core/i18n/react";
import { createOverviewDraft } from "@multica/core/projects";
import type { Project } from "@multica/core/types";
import common from "../../locales/en/common.json";
import issues from "../../locales/en/issues.json";
import projects from "../../locales/en/projects.json";
import { ProjectWorkbenchOverview } from "./project-workbench-overview";

vi.mock("@multica/core/hooks", () => ({ useWorkspaceId: () => "ws-1" }));
vi.mock("@multica/core/auth", () => ({
  useAuthStore: (select: (s: { user: { id: string } }) => unknown) => select({ user: { id: "user-1" } }),
}));
vi.mock("@multica/core/paths", () => ({
  useWorkspacePaths: () => ({ newAgent: () => "/ws-1/agents/new", projects: () => "/ws-1/projects" }),
  useCurrentWorkspace: () => ({ id: "ws-1", name: "Acme", slug: "acme" }),
}));
vi.mock("@multica/core/config", () => ({ useFeatureEnabled: () => true }));
vi.mock("@multica/core/plugins", () => ({
  // Deterministic keys: the launch payload is seeded into the QueryClient.
  pluginInstallationsOptions: () => ({ queryKey: ["plugins", "installed"] }),
  pluginSurfaceLaunchOptions: () => ({ queryKey: ["surface"] }),
  usePluginInstallationsEnabled: () => true,
}));
vi.mock("../../platform/local-directory", () => ({ isDesktopShell: () => false }));
vi.mock("../../layout/object-page", () => ({
  ObjectSection: ({ title, children }: { title: ReactNode; children: ReactNode }) => (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  ),
}));
vi.mock("../../common/actor-avatar", () => ({
  ActorAvatar: ({ actorId }: { actorId: string }) => <span data-testid={`avatar-${actorId}`} />,
}));
vi.mock("../../editor", () => ({
  ContentEditor: ({ value }: { value?: string }) => <div data-testid="mock-content-editor">{value}</div>,
}));
vi.mock("./project-resources-section", () => ({
  ProjectResourcesSection: () => <div data-testid="mock-resources-section" />,
}));
vi.mock("./project-lead-picker", () => ({
  ProjectLeadPicker: ({ renderTrigger }: { renderTrigger: (name: string) => ReactNode }) => (
    <>{renderTrigger("Alice")}</>
  ),
}));
vi.mock("./project-access", () => ({ ProjectAccessControl: () => <span>Entire workspace</span> }));
vi.mock("./project-start-date-picker", () => ({ ProjectStartDatePicker: () => <span>Apr 10</span> }));
vi.mock("./project-due-date-picker", () => ({ ProjectDueDatePicker: () => <span>May 15</span> }));
vi.mock("../../workflows/project-workflow-row", () => ({
  ProjectWorkflowControl: () => <span>Workspace default</span>,
}));

const TEST_RESOURCES = { en: { common, issues, projects } };

function makeProject(overrides: Record<string, unknown> = {}) {
  return {
    id: "proj-1",
    workspace_id: "ws-1",
    title: "Project Workbench V0",
    description: "Core goals",
    description_revision: 3,
    status: "in_progress",
    priority: "high",
    lead_type: "member",
    lead_id: "user-1",
    start_date: "2026-04-10",
    due_date: "2026-05-15",
    issue_count: 4,
    done_count: 1,
    archived_at: null,
    ...overrides,
  } as unknown as Project;
}

const LAUNCH = {
  url: "https://plugin-content.example.test/plugin-surfaces/opaque",
  bridge_token: "single-use-proof",
  version: "1.0.0",
  digest: "abc",
};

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

function client(plugins: Array<Record<string, unknown>>) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(["plugins", "installed"], { plugins });
  qc.setQueryData(["surface"], LAUNCH);
  return qc;
}

function renderOverview(project: Project, qc: QueryClient) {
  return render(
    <QueryClientProvider client={qc}>
      <I18nProvider locale="en" resources={TEST_RESOURCES}>
        <ProjectWorkbenchOverview
          project={project}
          overview={createOverviewDraft(qc, "ws-1", project.id)}
          onUpdate={vi.fn()}
          onStatusChange={vi.fn()}
          onOpenWorkflow={vi.fn()}
        />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

describe("ProjectWorkbenchOverview plugin overview cards", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("mounts the plugin overview section below resources on the workbench overview", () => {
    const { container } = renderOverview(makeProject(), client([installation()]));

    expect(screen.getByTestId("project-workbench-overview")).toBeInTheDocument();
    expect(screen.getByTestId("mock-resources-section")).toBeInTheDocument();
    // The real PluginProjectOverviewSection renders: titled section, and the
    // same opaque nested plugin frame as every other surface mount.
    expect(screen.getByRole("heading", { level: 2, name: "Plugins" })).toBeInTheDocument();
    expect(screen.getByTitle("Hello Panel — Hello")).toBeInTheDocument();

    const sections = [...container.querySelectorAll("section")];
    const resources = screen.getByTestId("mock-resources-section").closest("section")!;
    const plugin = screen.getByTitle("Hello Panel — Hello").closest("section")!;
    expect(sections.indexOf(plugin)).toBeGreaterThan(sections.indexOf(resources));
  });

  it("renders no plugin cards for an archived project", () => {
    // The workbench tree never hosts a guest (project-detail gates showWorkbench
    // on !guest); archived projects match the classic page's behaviour, where
    // archived walks the guest branch and shows no plugin cards.
    const { container } = renderOverview(makeProject({ archived_at: "2027-01-01T00:00:00Z" }), client([installation()]));

    expect(screen.getByTestId("project-workbench-overview")).toBeInTheDocument();
    expect(container.querySelector("iframe")).toBeNull();
    expect(screen.queryByRole("heading", { level: 2, name: "Plugins" })).toBeNull();
  });

  it("renders no plugin section when no installation contributes a project_overview_section", () => {
    const { container } = renderOverview(
      makeProject(),
      client([installation({
        surfaces: [{ key: "hello", type: "issue_panel", name: "Hello", entry: "ui/main.js", platforms: [] }],
      })]),
    );

    expect(container.querySelector("iframe")).toBeNull();
    expect(screen.queryByRole("heading", { level: 2, name: "Plugins" })).toBeNull();
  });
});
