import {
  searchDocumentsBM25,
  type SearchOptions,
  type SearchResultItem,
  type SearchableDocument,
} from "@contextbridge/memory-engine";
import type { EmbeddingRecord } from "@contextbridge/shared-types";

export interface DeviceCapabilities {
  webGpuAvailable: boolean;
  webAssemblyAvailable: boolean;
  workerAvailable: boolean;
  hardwareConcurrency: number;
  deviceMemoryGb: number | null;
  recommendedBackend: "webgpu" | "wasm" | "keyword_only";
}

/**
 * Detects local inference capabilities without downloading any models.
 */
export function detectDeviceCapabilities(): DeviceCapabilities {
  const nav =
    typeof navigator !== "undefined"
      ? (navigator as Navigator & { gpu?: unknown; deviceMemory?: number })
      : null;

  const webGpuAvailable = Boolean(nav?.gpu);
  const webAssemblyAvailable = typeof WebAssembly !== "undefined";
  const workerAvailable = typeof Worker !== "undefined";
  const hardwareConcurrency = nav?.hardwareConcurrency ?? 1;
  const deviceMemoryGb =
    typeof nav?.deviceMemory === "number" ? nav.deviceMemory : null;

  let recommendedBackend: DeviceCapabilities["recommendedBackend"] = "keyword_only";
  if (webGpuAvailable && workerAvailable) {
    recommendedBackend = "webgpu";
  } else if (webAssemblyAvailable && workerAvailable) {
    recommendedBackend = "wasm";
  }

  return {
    webGpuAvailable,
    webAssemblyAvailable,
    workerAvailable,
    hardwareConcurrency,
    deviceMemoryGb,
    recommendedBackend,
  };
}

/**
 * Computes cosine similarity between two numeric vectors in [-1, 1].
 */
export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

export interface HybridSearchOptions extends SearchOptions {
  queryEmbedding?: readonly number[];
  embeddings?: readonly EmbeddingRecord[];
  lexicalWeight?: number;
  semanticWeight?: number;
}

export interface HybridSearchResultItem extends SearchResultItem {
  semanticScore: number;
  combinedScore: number;
}

/**
 * Hybrid retrieval combining BM25 lexical scores with optional local embeddings.
 * Falls back cleanly to BM25-only when queryEmbedding or document embeddings are absent.
 */
export function hybridSearch(
  documents: readonly SearchableDocument[],
  options: HybridSearchOptions
): HybridSearchResultItem[] {
  const lexicalWeight = options.lexicalWeight ?? 0.55;
  const semanticWeight = options.semanticWeight ?? 0.45;

  const bm25Results = searchDocumentsBM25(documents, {
    ...options,
    limit: undefined,
  });

  const hasEmbeddings =
    Array.isArray(options.queryEmbedding) &&
    options.queryEmbedding.length > 0 &&
    Array.isArray(options.embeddings) &&
    options.embeddings.length > 0;

  if (!hasEmbeddings) {
    const fallback = bm25Results.map((r) => ({
      ...r,
      semanticScore: 0,
      combinedScore: r.score,
    }));
    return options.limit ? fallback.slice(0, options.limit) : fallback;
  }

  const queryVec = options.queryEmbedding!;
  const scopedDocs = options.allowCrossProject
    ? documents
    : documents.filter((d) => d.projectId === options.projectId);
  const docMap = new Map(scopedDocs.map((d) => [d.id, d]));

  const embeddingByEntity = new Map<string, number[]>();
  for (const rec of options.embeddings!) {
    if (options.allowCrossProject || rec.projectId === options.projectId) {
      embeddingByEntity.set(rec.entityId, rec.vector);
    }
  }

  const lexicalMap = new Map(bm25Results.map((r) => [r.document.id, r]));
  const maxLexical = bm25Results.reduce((m, r) => Math.max(m, r.score), 0) || 1;

  const candidateIds = new Set<string>([
    ...lexicalMap.keys(),
    ...embeddingByEntity.keys(),
  ]);

  const combined: HybridSearchResultItem[] = [];
  for (const id of candidateIds) {
    const doc = docMap.get(id);
    if (!doc) continue;

    const lex = lexicalMap.get(id);
    const normLex = lex ? lex.score / maxLexical : 0;
    const vec = embeddingByEntity.get(id);
    const rawSim = vec ? cosineSimilarity(queryVec, vec) : 0;
    const semanticScore = Math.max(0, rawSim);

    let combinedScore = lexicalWeight * normLex + semanticWeight * semanticScore;
    if (doc.pinned) combinedScore += 0.1;
    if (doc.superseded) combinedScore *= 0.5;

    if (combinedScore <= 0) continue;

    combined.push({
      document: doc,
      score: Number(combinedScore.toFixed(4)),
      lexicalScore: lex?.lexicalScore ?? 0,
      semanticScore: Number(semanticScore.toFixed(4)),
      combinedScore: Number(combinedScore.toFixed(4)),
      matchedTerms: lex?.matchedTerms ?? [],
    });
  }

  combined.sort((a, b) => b.combinedScore - a.combinedScore);
  return options.limit ? combined.slice(0, options.limit) : combined;
}

export type ExternalProviderKind =
  | "openai_compatible"
  | "anthropic"
  | "gemini"
  | "ollama"
  | "custom";

export interface ExternalProviderConfig {
  kind: ExternalProviderKind;
  endpoint: string;
  model: string;
  apiKey?: string;
}

export interface ExternalProcessingRequest {
  provider: ExternalProviderConfig;
  prompt: string;
  userAuthorized: boolean;
  systemInstruction?: string;
  maxTokens?: number;
  fetchImpl?: typeof fetch;
}

export interface ExternalProcessingResult {
  ok: boolean;
  text?: string;
  provider: ExternalProviderKind;
  model: string;
  error?: string;
}

/**
 * Sends a prompt to a user-configured external AI provider ONLY when explicitly authorized.
 * Never logs or persists API keys.
 */
export async function invokeExternalProvider(
  req: ExternalProcessingRequest
): Promise<ExternalProcessingResult> {
  if (!req.userAuthorized) {
    return {
      ok: false,
      provider: req.provider.kind,
      model: req.provider.model,
      error:
        "Explicit user authorization is required before sending context to an external AI provider.",
    };
  }

  const endpoint = req.provider.endpoint.trim();
  if (!/^https?:\/\//i.test(endpoint)) {
    return {
      ok: false,
      provider: req.provider.kind,
      model: req.provider.model,
      error: "Provider endpoint must be a valid http(s) URL.",
    };
  }

  const fetchFn = req.fetchImpl ?? globalThis.fetch;
  if (typeof fetchFn !== "function") {
    return {
      ok: false,
      provider: req.provider.kind,
      model: req.provider.model,
      error: "Fetch API unavailable in current runtime.",
    };
  }

  try {
    if (req.provider.kind === "ollama") {
      const res = await fetchFn(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: req.provider.model,
          prompt: req.prompt,
          system: req.systemInstruction,
          stream: false,
        }),
      });
      if (!res.ok) {
        return {
          ok: false,
          provider: req.provider.kind,
          model: req.provider.model,
          error: `Ollama request failed with HTTP ${res.status}.`,
        };
      }
      const data = (await res.json()) as { response?: string };
      return {
        ok: true,
        provider: req.provider.kind,
        model: req.provider.model,
        text: data.response ?? "",
      };
    }

    if (req.provider.kind === "anthropic") {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "anthropic-version": "2023-06-01",
      };
      if (req.provider.apiKey) {
        headers["x-api-key"] = req.provider.apiKey;
      }
      const res = await fetchFn(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: req.provider.model,
          max_tokens: req.maxTokens ?? 1024,
          system: req.systemInstruction,
          messages: [{ role: "user", content: req.prompt }],
        }),
      });
      if (!res.ok) {
        return {
          ok: false,
          provider: req.provider.kind,
          model: req.provider.model,
          error: `Anthropic request failed with HTTP ${res.status}.`,
        };
      }
      const data = (await res.json()) as {
        content?: Array<{ text?: string }>;
      };
      return {
        ok: true,
        provider: req.provider.kind,
        model: req.provider.model,
        text: data.content?.[0]?.text ?? "",
      };
    }

    // OpenAI-compatible / custom default format
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (req.provider.apiKey) {
      headers.Authorization = `Bearer ${req.provider.apiKey}`;
    }
    const messages = req.systemInstruction
      ? [
          { role: "system", content: req.systemInstruction },
          { role: "user", content: req.prompt },
        ]
      : [{ role: "user", content: req.prompt }];

    const res = await fetchFn(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: req.provider.model,
        max_tokens: req.maxTokens ?? 1024,
        messages,
      }),
    });
    if (!res.ok) {
      return {
        ok: false,
        provider: req.provider.kind,
        model: req.provider.model,
        error: `External AI request failed with HTTP ${res.status}.`,
      };
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return {
      ok: true,
      provider: req.provider.kind,
      model: req.provider.model,
      text: data.choices?.[0]?.message?.content ?? "",
    };
  } catch (err) {
    return {
      ok: false,
      provider: req.provider.kind,
      model: req.provider.model,
      error: err instanceof Error ? err.message : "Network error invoking external AI.",
    };
  }
}
