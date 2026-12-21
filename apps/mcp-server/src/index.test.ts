import { describe, expect, it } from "vitest";
import { executeMcpTool, type McpWorkspaceData } from "./index";

const now = new Date().toISOString();

const workspace: McpWorkspaceData = {
  projects: [
    {
      id: "proj_allowed",
      name: "Public App",
      description: "Allowed project",
      tags: [],
      pinned: false,
      isDefaultInbox: false,
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
      settings: {
        instructions: "",
        technologyStack: ["TypeScript"],
        defaultCompressionMode: "smart",
        defaultTokenBudget: 4000,
        cloudSyncEnabled: false,
      },
    },
    {
      id: "proj_secret",
      name: "Private Project",
      description: "Unauthorized project",
      tags: [],
      pinned: false,
      isDefaultInbox: false,
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
      settings: {
        instructions: "",
        technologyStack: [],
        defaultCompressionMode: "smart",
        defaultTokenBudget: 4000,
        cloudSyncEnabled: false,
      },
    },
  ],
  conversations: [],
  messages: [],
  memories: [
    {
      id: "mem_1",
      projectId: "proj_allowed",
      scope: "project",
      category: "technical_decision",
      content: "Use Dexie with secret sk-1234567890abcdefghijklmnop redacted.",
      confidence: 0.9,
      importance: 0.8,
      sourceMessageIds: [],
      status: "active",
      pinned: false,
      excludeFromTransfer: false,
      createdAt: now,
      updatedAt: now,
    },
  ],
  codeArtifacts: [],
  snapshots: [],
};

describe("mcp-server", () => {
  it("lists only authorized projects and enforces access control", () => {
    const policy = { authorizedProjectIds: ["proj_allowed"] };

    const list = executeMcpTool("list_projects", {}, workspace, policy);
    expect(list.ok).toBe(true);
    const data = list.data as { projects: Array<{ id: string }> };
    expect(data.projects).toHaveLength(1);
    expect(data.projects[0]?.id).toBe("proj_allowed");

    const denied = executeMcpTool(
      "get_project_context",
      { projectId: "proj_secret" },
      workspace,
      policy
    );
    expect(denied.ok).toBe(false);
    expect(denied.error).toContain("Access denied");
  });

  it("redacts secrets in BM25 search responses and marks output as untrusted reference data", () => {
    const policy = { authorizedProjectIds: ["proj_allowed"] };
    const res = executeMcpTool(
      "search_project_memory",
      { projectId: "proj_allowed", query: "Dexie", limit: 5 },
      workspace,
      policy
    );

    expect(res.ok).toBe(true);
    expect(res.untrustedReferenceData).toBe(true);
    expect(JSON.stringify(res.data)).not.toContain("sk-1234567890abcdefghijklmnop");
    expect(JSON.stringify(res.data)).toContain("[REDACTED:API_KEY]");
  });
});
