import { describe, expect, it } from "vitest";
import {
  ContextPackageSchema,
  NormalizedMessageSchema,
  ProjectSchema,
  createDefaultPreferences,
} from "@contextbridge/shared-types";

describe("shared-types schemas", () => {
  it("validates a NormalizedMessage with defaults", () => {
    const now = new Date().toISOString();
    const parsed = NormalizedMessageSchema.parse({
      id: "msg_1",
      conversationId: "conv_1",
      platform: "chatgpt",
      role: "user",
      content: "Hello world",
      markdown: "Hello world",
      createdAt: now,
      updatedAt: now,
      contentHash: "abc123",
    });

    expect(parsed.status).toBe("completed");
    expect(parsed.codeBlocks).toEqual([]);
    expect(parsed.excluded).toBe(false);
  });

  it("validates a Project schema and defaults", () => {
    const now = new Date().toISOString();
    const project = ProjectSchema.parse({
      id: "proj_1",
      name: "Demo Project",
      createdAt: now,
      updatedAt: now,
    });

    expect(project.pinned).toBe(false);
    expect(project.archivedAt).toBeNull();
    expect(project.settings.cloudSyncEnabled).toBe(false);
    expect(project.settings.defaultCompressionMode).toBe("smart");
  });

  it("creates safe default preferences with cloud sync disabled", () => {
    const prefs = createDefaultPreferences();
    expect(prefs.cloudSyncEnabled).toBe(false);
    expect(prefs.redactSecretsByDefault).toBe(true);
    expect(prefs.processingMode).toBe("basic");
    expect(prefs.defaultTokenBudget).toBe(8000);
  });

  it("validates a ContextPackage (CTP v1.0.0)", () => {
    const pkg = ContextPackageSchema.parse({
      protocol: "contextbridge-ctp",
      version: "1.0.0",
      packageId: "ctx_1",
      createdAt: new Date().toISOString(),
      source: { platform: "chatgpt", conversationId: "conv_1" },
      destination: { platform: "claude" },
      project: { name: "Test App" },
      context: {},
      metadata: {
        compressionMode: "smart",
        originalTokenEstimate: 1000,
        optimizedTokenEstimate: 300,
        tokenBudget: 4000,
      },
    });
    expect(pkg.protocol).toBe("contextbridge-ctp");
    expect(pkg.version).toBe("1.0.0");
  });
});
