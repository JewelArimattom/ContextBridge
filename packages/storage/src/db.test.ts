import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_INBOX_PROJECT_ID } from "@contextbridge/shared-types";
import {
  ContextBridgeDB,
  clearAllLocalData,
  createProject,
  deleteProject,
  ensureDefaultInbox,
  exportAllLocalData,
  getStorageStats,
  listConversations,
  listProjects,
  upsertConversation,
} from "@contextbridge/storage";

describe("storage (Dexie)", () => {
  let db: ContextBridgeDB;

  beforeEach(async () => {
    db = new ContextBridgeDB(`contextbridge_test_${Math.random().toString(36).slice(2)}`);
    await ensureDefaultInbox(db);
  });

  afterEach(async () => {
    await db.delete();
  });

  it("creates the default Inbox project idempotently", async () => {
    await ensureDefaultInbox(db);
    const projects = await listProjects(undefined, db);
    expect(projects.filter((p) => p.id === DEFAULT_INBOX_PROJECT_ID)).toHaveLength(1);
  });

  it("creates, lists, and deletes projects while reassigning conversations to Inbox", async () => {
    const project = await createProject(
      { name: "API Rewrite", description: "Backend migration" },
      db
    );

    const now = new Date().toISOString();
    await upsertConversation(
      {
        id: "conv_1",
        projectId: project.id,
        platform: "claude",
        title: "Auth middleware",
        url: "https://claude.ai/chat/1",
        captureStatus: "active",
        captureCompleteness: "partial",
        messageCount: 2,
        tokenEstimate: 300,
        createdAt: now,
        updatedAt: now,
      },
      db
    );

    await deleteProject(project.id, db);

    const remaining = await listProjects(undefined, db);
    expect(remaining.some((p) => p.id === project.id)).toBe(false);

    const convs = await listConversations({ projectId: DEFAULT_INBOX_PROJECT_ID }, db);
    expect(convs).toHaveLength(1);
    expect(convs[0]?.id).toBe("conv_1");
  });

  it("exports and clears local data cleanly", async () => {
    await createProject({ name: "Temp Project" }, db);
    const statsBefore = await getStorageStats(db);
    expect(statsBefore.projects).toBe(2);

    const backup = await exportAllLocalData(db);
    expect(backup.exportFormat).toBe("contextbridge-backup");
    expect(backup.data.projects).toHaveLength(2);

    await clearAllLocalData(db);
    const statsAfter = await getStorageStats(db);
    expect(statsAfter.projects).toBe(1); // default Inbox recreated
    expect(statsAfter.conversations).toBe(0);
  });
});
