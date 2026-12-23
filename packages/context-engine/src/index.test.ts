import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import type { NormalizedMessage, Project } from "@contextbridge/shared-types";
import { generateContextPackage } from "@contextbridge/context-engine";
import {
  ContextBridgeDB,
  ensureDefaultInbox,
  listContextSnapshots,
  saveContextSnapshot,
} from "@contextbridge/storage";

const now = new Date().toISOString();

const sampleProject: Project = {
  id: "proj_1",
  name: "Auth API",
  description: "Authentication microservice",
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
};

const sampleMessages: NormalizedMessage[] = [
  {
    id: "m1",
    conversationId: "conv_1",
    platform: "chatgpt",
    role: "user",
    content:
      "We must build a JWT authentication API using FastAPI and PostgreSQL. We decided to use HTTP-only cookies for refresh tokens.",
    markdown:
      "We must build a JWT authentication API using FastAPI and PostgreSQL. We decided to use HTTP-only cookies for refresh tokens.",
    codeBlocks: [],
    attachments: [],
    links: [],
    createdAt: now,
    updatedAt: now,
    timestampSource: "observed",
    status: "completed",
    contentHash: "h1",
    excluded: false,
    metadata: {},
  },
  {
    id: "m2",
    conversationId: "conv_1",
    platform: "chatgpt",
    role: "assistant",
    content:
      "We will use Redis for session revocation. Here is the secret config: sk-1234567890abcdefghijklmnop",
    markdown:
      "We will use Redis for session revocation. Here is the secret config: sk-1234567890abcdefghijklmnop",
    codeBlocks: [
      {
        id: "cb1",
        language: "python",
        code: "OPENAI_API_KEY = 'sk-1234567890abcdefghijklmnop'\ndef login(): return True",
        kind: "snippet",
      },
    ],
    attachments: [],
    links: [],
    createdAt: now,
    updatedAt: now,
    timestampSource: "observed",
    status: "completed",
    contentHash: "h2",
    excluded: false,
    metadata: {},
  },
  {
    id: "m3",
    conversationId: "conv_1",
    platform: "chatgpt",
    role: "user",
    content:
      "Login endpoint failed with error 401 unauthorized. Next step is to fix token verification.",
    markdown:
      "Login endpoint failed with error 401 unauthorized. Next step is to fix token verification.",
    codeBlocks: [],
    attachments: [],
    links: [],
    createdAt: now,
    updatedAt: now,
    timestampSource: "observed",
    status: "completed",
    contentHash: "h3",
    excluded: false,
    metadata: {},
  },
];

describe("context-engine", () => {
  it("keeps a short request and its reply once without inventing facts", async () => {
    const messages = ["hi", "how to make beef curry", "Kerala-style beef curry with coconut."].map((text, i) => ({
      ...sampleMessages[0]!, id: String(i), content: text, markdown: text,
      role: i === 2 ? "assistant" as const : "user" as const,
    }));
    const result = await generateContextPackage({
      messages, project: { ...sampleProject, name: "Inbox" }, sourcePlatform: "chatgpt",
      destinationPlatform: "claude", sourceConversationId: "conv_1", compressionMode: "smart", tokenBudget: 500,
    });
    expect(result.package.context.currentTask).toBe("how to make beef curry");
    expect(result.package.context.confirmedFacts).toEqual([]);
    expect(result.prompt.match(/how to make beef curry/g)).toHaveLength(1);
    expect(result.prompt).toContain("Assistant — Kerala-style beef curry");
    expect(result.prompt).not.toMatch(/Inbox|User — hi|Project Overview/);
    expect(result.optimizedTokenEstimate).toBeLessThan(70);
  });
  it("extracts structured facts, preserves assistant suggestion distinction, and redacts secrets", async () => {
    const result = await generateContextPackage({
      project: sampleProject,
      sourcePlatform: "chatgpt",
      sourceConversationId: "conv_1",
      destinationPlatform: "claude",
      messages: sampleMessages,
      compressionMode: "smart",
      tokenBudget: 4000,
      redactSecretsByDefault: true,
    });

    expect(result.package.project.technologyStack).toContain("FastAPI");
    expect(result.package.project.technologyStack).toContain("PostgreSQL");

    // User decision -> accepted_decision; assistant suggestion -> assistant_suggestion
    const userDecision = result.package.context.decisions.find((d) =>
      d.content.includes("HTTP-only cookies")
    );
    const assistantSuggestion = result.package.context.decisions.find((d) =>
      d.content.includes("Redis")
    );
    expect(userDecision?.status).toBe("accepted_decision");
    expect(assistantSuggestion?.status).toBe("assistant_suggestion");

    // Error & pending task extracted
    expect(result.package.context.currentErrors.some((e) => e.includes("401"))).toBe(true);
    expect(result.package.context.pendingTasks.some((t) => t.content.includes("fix token"))).toBe(
      true
    );

    // Secrets redacted by default and warned
    expect(result.prompt).not.toContain("sk-1234567890abcdefghijklmnop");
    expect(result.secretFindings.length).toBeGreaterThan(0);
    expect(result.warnings.some((w) => w.includes("secret"))).toBe(true);
  });

  it("supports minimal mode and warns when token budget is exceeded", async () => {
    const minimal = await generateContextPackage({
      project: sampleProject,
      sourcePlatform: "chatgpt",
      sourceConversationId: "conv_1",
      destinationPlatform: "claude",
      messages: sampleMessages,
      compressionMode: "minimal",
      tokenBudget: 50,
    });

    expect(minimal.package.context.codeArtifacts).toHaveLength(0);
    expect(minimal.package.context.recentMessages).toHaveLength(0);
    expect(minimal.budgetExceeded).toBe(true);
    expect(minimal.warnings.some((w) => w.includes("exceeds configured budget"))).toBe(
      true
    );
  });

  it("persists context snapshots with incrementing versions in Dexie", async () => {
    const db = new ContextBridgeDB(`cb_snap_${Math.random().toString(36).slice(2)}`);
    await ensureDefaultInbox(db);
    try {
      const result = await generateContextPackage({
        project: sampleProject,
        sourcePlatform: "chatgpt",
        sourceConversationId: "conv_1",
        destinationPlatform: "claude",
        messages: sampleMessages,
        compressionMode: "task",
        taskQuery: "token verification",
        tokenBudget: 4000,
      });

      const s1 = await saveContextSnapshot(
        { projectId: sampleProject.id, conversationId: "conv_1", pkg: result.package },
        db
      );
      const s2 = await saveContextSnapshot(
        { projectId: sampleProject.id, conversationId: "conv_1", pkg: result.package },
        db
      );

      expect(s1.version).toBe(1);
      expect(s2.version).toBe(2);

      const list = await listContextSnapshots({ conversationId: "conv_1" }, db);
      expect(list).toHaveLength(2);
    } finally {
      await db.delete();
    }
  });
});
