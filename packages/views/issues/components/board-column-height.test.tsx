import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { BoardColumn } from "./board-column";

// Mirrors the mock set create-renderers.test.tsx needs to mount BoardColumn
// standalone; the point here is the element contract, not behavior.
vi.mock("@multica/core/issue-statuses/hooks", async () => {
  const { buildIssueStatusCatalog } = await import("@multica/core/issue-statuses/queries");
  return { useIssueStatuses: () => buildIssueStatusCatalog([]) };
});

vi.mock("@multica/core/hooks", () => ({
  useWorkspaceId: () => "ws-1",
}));

vi.mock("@multica/core/modals", () => ({
  useModalStore: {
    getState: () => ({ open: vi.fn() }),
  },
}));

vi.mock("@multica/core/issues/stores/view-store-context", () => ({
  useViewStore: (selector?: any) => {
    const state = {
      grouping: "status",
      sortBy: "position",
      listCollapsedStatuses: [],
      toggleListCollapsed: vi.fn(),
    };
    return selector ? selector(state) : state;
  },
  useViewStoreApi: () => ({
    getState: () => ({ hideStatus: vi.fn(), showStatus: vi.fn() }),
  }),
}));

vi.mock("@multica/core/workspace/hooks", () => ({
  useActorName: () => ({
    getActorName: (_type: string, id: string) => id,
  }),
}));

vi.mock("../surface/selection-context", () => ({
  useIssueSurfaceSelection: () => ({
    selectedIds: new Set<string>(),
    select: vi.fn(),
    deselect: vi.fn(),
    toggle: vi.fn(),
    clear: vi.fn(),
  }),
}));

vi.mock("../../i18n", () => ({
  useT: () => ({ t: () => "translated" }),
}));

vi.mock("@dnd-kit/core", () => ({
  DndContext: ({ children }: { children: React.ReactNode }) => children,
  DragOverlay: () => null,
  PointerSensor: class {},
  useSensor: () => ({}),
  useSensors: () => [],
  useDroppable: () => ({ setNodeRef: vi.fn(), isOver: false }),
}));

vi.mock("@dnd-kit/sortable", () => ({
  SortableContext: ({ children }: { children: React.ReactNode }) => children,
  verticalListSortingStrategy: {},
  arrayMove: <T,>(items: T[]) => items,
}));

vi.mock("@base-ui/react/accordion", () => ({
  Accordion: {
    Root: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    Item: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    Header: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    Trigger: ({ children }: { children: React.ReactNode }) => (
      <button type="button">{children}</button>
    ),
    Panel: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  },
}));

beforeEach(cleanup);

describe("board column height contract", () => {
  function column() {
    return (
      <BoardColumn
        group={{ id: "todo", title: "todo", status: "todo" }}
        issueIds={[]}
        issueMap={new Map()}
      />
    );
  }

  // The board scroller is a row flex container: a column used to fill its
  // height only through the default cross-axis stretch of being a direct
  // flex item. h-full makes the fill intrinsic to the column itself.
  it("fills its parent when mounted directly in a row scroller", () => {
    const { container } = render(
      <div data-testid="scroller" className="flex flex-1 min-h-0 gap-4 overflow-x-auto p-2">
        {column()}
      </div>,
    );

    const root = container.querySelector("[data-mc=board-column]")!;
    expect(root.className).toContain("h-full");
  });

  // An intermediate wrapper (e.g. a scroll frame tagging columns for a
  // minimap) turns the scroller's cross-axis stretch into a main-axis
  // constraint a content-sized child ignores — the collapse that misaligned
  // column bottoms. The contract has to survive that structure unchanged.
  it("fills a stretched column wrapper between it and the scroller", () => {
    const { container } = render(
      <div data-testid="scroller" className="flex flex-1 min-h-0 gap-4 overflow-x-auto p-2">
        <div data-testid="wrapper" className="flex shrink-0 flex-col">
          {column()}
        </div>
      </div>,
    );

    const root = container.querySelector("[data-mc=board-column]")!;
    expect(root.className).toContain("h-full");
    expect(root.parentElement!.getAttribute("data-testid")).toBe("wrapper");
  });
});
