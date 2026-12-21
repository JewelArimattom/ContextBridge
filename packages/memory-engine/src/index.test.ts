import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import {
  buildSearchCorpus,
  canTransitionMemory,
  createMemoryItem,
  searchDocumentsBM25,
} from "@contextbridge/memory-engine";
import {
  ContextBridgeDB,
  deleteMemoryItem,
  ensureDefaultInbox,
  listMemories,
  toggleMemoryPin,
  updateMemoryStatus,
  upsertMemoryItem,
} from "@contextbridge/storage";

describe("memory-engine", () => {
  it("enforces memory lifecycle transitions", () => {
    expect(canTransitionMemory("candidate", "active")).toBe(true);
    expect(canTransitionMemory("active", "superseded")).toBe(true);
    expect(canTransitionMemory("deleted", "active")).toBe(false);
  });

  it("ranks BM25 results with project-scope isolation, pinned boost, and superseded penalty", () => {
    const m1 = createMemoryItem({
      projectId: "proj_a",
      content: "We chose PostgreSQL with pgvector for local and cloud search.",
      category: "technical_decision",
      status: "active",
      pinned: true,
    });
    const m2 = createMemoryItem({
      projectId: "proj_a",
      content: "Deprecated plan: PostgreSQL without vector indexing.",
      category: "technical_decision",
      status: "superseded",
    });
    const mOther = createMemoryItem({
      projectId: "proj_b",
      content: "PostgreSQL secret config for an unrelated project.",
      category: "project_fact",
      status: "active",
    });

    const corpus = buildSearchCorpus({
      memories: [m1, m2, mOther],
      conversations: [],
      messages: [],
      codeArtifacts: [],
    });

    // Strict project isolation by default
    const scoped = searchDocumentsBM25(corpus, {
      query: "PostgreSQL database",
      projectId: "proj_a",
    });
    expect(scoped.some((r) => r.document.projectId === "proj_b")).toBe(false);
    expect(scoped[0]?.document.id).toBe(m1.id);

    // Explicit cross-project opt-in returns proj_b too
    const cross = searchDocumentsBM25(corpus, {
      query: "PostgreSQL",
      projectId: "proj_a",
      allowCrossProject: true,
    });
    expect(cross).toHaveLength(3);
  });

  it("persists, approves, pins, and deletes memory items in Dexie", async () => {
    const db = new ContextBridgeDB(`cb_mem_${Math.random().toString(36).slice(2)}`);
    await ensureDefaultInbox(db);
    try {
      const candidate = createMemoryItem({
        projectId: "proj_inbox",
        content: "Prefer strict TypeScript.",
        category: "coding_convention",
        status: "candidate",
      });
      await upsertMemoryItem(candidate, db);
      await updateMemoryStatus(candidate.id, "active", db);
      await toggleMemoryPin(candidate.id, db);

      let list = await listMemories({ projectId: "proj_inbox" }, db);
      expect(list).toHaveLength(1);
      expect(list[0]?.status).toBe("active");
      expect(list[0]?.pinned).toBe(true);

      await deleteMemoryItem(candidate.id, db);
      list = await listMemories({ projectId: "proj_inbox" }, db);
      expect(list).toHaveLength(0);
    } finally {
      await db.delete();
    }
  });
});
