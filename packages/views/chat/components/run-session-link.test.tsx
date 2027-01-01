// @vitest-environment jsdom

import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithI18n } from "../../test/i18n";

vi.mock("@multica/core/paths", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@multica/core/paths")>();
  return { ...actual, useWorkspaceSlug: () => "ws-1" };
});

vi.mock("../../navigation", () => ({
  AppLink: ({ href, className, ...rest }: React.ComponentProps<"a">) => (
    <a href={href} className={className} {...rest} />
  ),
}));

import { RunSessionLink } from "./run-session-link";

describe("RunSessionLink", () => {
  it("renders nothing when a run has no session", () => {
    const { container } = renderWithI18n(<RunSessionLink sessionId={null} showLabel />);
    expect(container).toBeEmptyDOMElement();
  });

  it("links a single run to its own session with a visible label", () => {
    renderWithI18n(<RunSessionLink sessionId="session-a" showLabel />);
    const link = screen.getByRole("link", { name: "Open chat" });
    expect(link).toHaveAttribute("href", "/ws-1/chat?session=session-a");
    expect(link).toHaveTextContent("Open chat");
  });

  it("keeps a 1:1 mapping when multiple runs are rendered", () => {
    renderWithI18n(
      <>
        <RunSessionLink sessionId="session-a" showLabel />
        <RunSessionLink sessionId="session-b" showLabel />
      </>,
    );
    const links = screen.getAllByRole("link", { name: "Open chat" });
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/ws-1/chat?session=session-a",
      "/ws-1/chat?session=session-b",
    ]);
  });
});
