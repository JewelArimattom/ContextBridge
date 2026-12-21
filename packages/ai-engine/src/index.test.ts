import { describe, expect, it, vi } from "vitest";
import {
  cosineSimilarity,
  detectDeviceCapabilities,
  hybridSearch,
  invokeExternalProvider,
} from "@contextbridge/ai-engine";
import {
  buildSearchCorpus,
  createMemoryItem,
} from "@contextbridge/memory-engine";
import type { EmbeddingRecord } from "@contextbridge/shared-types";

describe("ai-engine", () => {
  it("detects device capabilities safely without downloading models", () => {
    const caps = detectDeviceCapabilities();
    expect(["webgpu", "wasm", "keyword_only"]).toContain(caps.recommendedBackend);
    expect(caps.hardwareConcurrency).toBeGreaterThanOrEqual(1);
  });

  it("computes cosine similarity accurately", () => {
    expect(cosineSimilarity([1, 0, 0], [1, 0, 0])).toBeCloseTo(1, 5);
    expect(cosineSimilarity([1, 0, 0], [0, 1, 0])).toBeCloseTo(0, 5);
    expect(cosineSimilarity([1, 0], [1, 0, 0])).toBe(0);
    expect(cosineSimilarity([], [])).toBe(0);
  });

  it("runs hybrid search with BM25 fallback and semantic ranking boost", () => {
    const m1 = createMemoryItem({
      projectId: "proj_a",
      content: "We chose PostgreSQL for relational storage.",
      category: "technical_decision",
      status: "active",
    });
    const m2 = createMemoryItem({
      projectId: "proj_a",
      content: "SQLite works for local prototypes.",
      category: "project_fact",
      status: "active",
    });

    const corpus = buildSearchCorpus({
      memories: [m1, m2],
      conversations: [],
      messages: [],
      codeArtifacts: [],
    });

    // Keyword-only fallback when no embeddings supplied
    const fallback = hybridSearch(corpus, {
      query: "PostgreSQL",
      projectId: "proj_a",
    });
    expect(fallback).toHaveLength(1);
    expect(fallback[0]?.semanticScore).toBe(0);

    // Semantic vector matches m2 strongly even without exact keyword overlap
    const now = new Date().toISOString();
    const embeddings: EmbeddingRecord[] = [
      {
        id: "e1",
        entityType: "memory",
        entityId: m1.id,
        projectId: "proj_a",
        modelId: "local-mini",
        vector: [0.1, 0.9],
        createdAt: now,
      },
      {
        id: "e2",
        entityType: "memory",
        entityId: m2.id,
        projectId: "proj_a",
        modelId: "local-mini",
        vector: [0.99, 0.05],
        createdAt: now,
      },
    ];

    const semantic = hybridSearch(corpus, {
      query: "embedded database",
      projectId: "proj_a",
      queryEmbedding: [1, 0],
      embeddings,
    });
    expect(semantic[0]?.document.id).toBe(m2.id);
    expect(semantic[0]?.semanticScore).toBeGreaterThan(0.95);
  });

  it("blocks external AI calls without explicit user authorization and invokes when authorized", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: "Authorized summary" } }],
      }),
    })) as unknown as typeof fetch;

    const denied = await invokeExternalProvider({
      provider: {
        kind: "openai_compatible",
        endpoint: "https://api.example.com/v1/chat/completions",
        model: "gpt-4o-mini",
      },
      prompt: "Summarize this",
      userAuthorized: false,
      fetchImpl: fetchMock,
    });
    expect(denied.ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();

    const allowed = await invokeExternalProvider({
      provider: {
        kind: "openai_compatible",
        endpoint: "https://api.example.com/v1/chat/completions",
        model: "gpt-4o-mini",
      },
      prompt: "Summarize this",
      userAuthorized: true,
      fetchImpl: fetchMock,
    });
    expect(allowed.ok).toBe(true);
    expect(allowed.text).toBe("Authorized summary");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
