// @vitest-environment jsdom

import { cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mockApiObj, renderIssueDetail, resetIssueDetailTestState } from "../../test/issue-detail-harness";

afterEach(cleanup);

describe("IssueDetail chat session property row", () => {
  beforeEach(() => {
    resetIssueDetailTestState();
  });

  // The session entry lives next to each run's log button; the property bar
  // must not offer a duplicate way into the conversation.
  it("keeps the property bar free of the chat-session row", async () => {
    // If the row ever comes back, this binding resolves and the link appears.
    mockApiObj.listIssueChatSessionBindings.mockResolvedValue([
      { issue_id: "issue-1", session_id: "session-9", title: "Run session" },
    ]);

    renderIssueDetail();

    await screen.findByRole("button", { name: "Properties" });
    // Let every mount-time query settle before judging what was consulted.
    await waitFor(() => expect(mockApiObj.listAttachments).toHaveBeenCalled());
    expect(mockApiObj.listIssueChatSessionBindings).not.toHaveBeenCalled();
    expect(screen.queryByRole("link", { name: "Open chat" })).toBeNull();
    expect(screen.queryByText("Open chat")).toBeNull();
  });
});
