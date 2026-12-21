import type {
  CodeArtifact,
  Conversation,
  MemoryCategory,
  MemoryItem,
  MemoryStatus,
  NormalizedMessage,
} from "@contextbridge/shared-types";
import { generateId } from "@contextbridge/utils";

/**
 * Valid memory lifecycle transitions (Section 18 of SPECIFICATION.md).
 */
export const MEMORY_TRANSITIONS: Record<
  MemoryStatus,
  readonly MemoryStatus[]
> = {
  candidate: ["active", "archived", "deleted"],
  active: ["updated", "superseded", "archived", "deleted"],
  updated: ["active", "superseded", "archived", "deleted"],
  superseded: ["archived", "deleted"],
  archived: ["active", "deleted"],
  deleted: [],
};

export function canTransitionMemory(
  from: MemoryStatus,
  to: MemoryStatus
): boolean {
  return MEMORY_TRANSITIONS[from].includes(to);
}

export function createMemoryItem(input: {
  projectId: string;
  content: string;
  category: MemoryCategory;
  scope?: "project" | "global";
  status?: MemoryStatus;
  confidence?: number;
  importance?: number;
  sourceConversationId?: string;
  sourceMessageIds?: string[];
  pinned?: boolean;
}): MemoryItem {
  const now = new Date().toISOString();
  return {
    id: generateId("mem"),
    projectId: input.projectId,
    scope: input.scope ?? "project",
    category: input.category,
    content: input.content.trim(),
    confidence: input.confidence ?? 0.85,
    importance: input.importance ?? 0.6,
    sourceConversationId: input.sourceConversationId,
    sourceMessageIds: input.sourceMessageIds ?? [],
    status: input.status ?? "active",
    pinned: input.pinned ?? false,
    excludeFromTransfer: false,
    createdAt: now,
    updatedAt: now,
  };
}

export interface SearchableDocument {
  id: string;
  entityType: "memory" | "conversation" | "message" | "code_artifact";
  projectId: string;
  title: string;
  text: string;
  updatedAt: string;
  importance: number;
  pinned: boolean;
  superseded: boolean;
  sourceConversationId?: string;
}

export interface SearchResultItem {
  document: SearchableDocument;
  score: number;
  lexicalScore: number;
  matchedTerms: string[];
}

export interface SearchOptions {
  query: string;
  projectId: string;
  allowCrossProject?: boolean;
  limit?: number;
}

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "this",
  "that",
  "from",
  "into",
  "about",
  "what",
  "which",
  "how",
  "are",
  "was",
  "were",
  "did",
  "does",
  "our",
  "your",
  "you",
]);

export function tokenizeText(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9_+#.-]+/)
    .map((t) => t.replace(/^[._-]+|[._-]+$/g, ""))
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function recencyBoost(isoDate: string): number {
  const ts = new Date(isoDate).getTime();
  if (Number.isNaN(ts)) return 0;
  const ageDays = Math.max(0, (Date.now() - ts) / (1000 * 60 * 60 * 24));
  return Math.max(0, 1 - ageDays / 90) * 0.25;
}

/**
 * Local-first BM25 lexical search with project-scope isolation, recency,
 * importance, pinned boost, and superseded penalty (Section 19 of SPECIFICATION.md).
 */
export function searchDocumentsBM25(
  documents: readonly SearchableDocument[],
  options: SearchOptions
): SearchResultItem[] {
  const queryTerms = Array.from(new Set(tokenizeText(options.query)));
  if (queryTerms.length === 0) return [];

  const scoped = options.allowCrossProject
    ? documents
    : documents.filter((d) => d.projectId === options.projectId);

  if (scoped.length === 0) return [];

  const tokenizedDocs = scoped.map((doc) => ({
    doc,
    tokens: tokenizeText(`${doc.title} ${doc.text}`),
  }));

  const docCount = tokenizedDocs.length;
  const avgDocLength =
    tokenizedDocs.reduce((sum, entry) => sum + entry.tokens.length, 0) /
    Math.max(1, docCount);

  const df = new Map<string, number>();
  for (const term of queryTerms) {
    let count = 0;
    for (const entry of tokenizedDocs) {
      if (entry.tokens.includes(term)) count += 1;
    }
    df.set(term, count);
  }

  const k1 = 1.5;
  const b = 0.75;
  const results: SearchResultItem[] = [];

  for (const { doc, tokens } of tokenizedDocs) {
    if (tokens.length === 0) continue;
    const tf = new Map<string, number>();
    for (const tok of tokens) {
      tf.set(tok, (tf.get(tok) ?? 0) + 1);
    }

    let lexicalScore = 0;
    const matchedTerms: string[] = [];

    for (const term of queryTerms) {
      const freq = tf.get(term) ?? 0;
      if (freq === 0) continue;
      matchedTerms.push(term);
      const docFreq = df.get(term) ?? 0;
      const idf = Math.log(1 + (docCount - docFreq + 0.5) / (docFreq + 0.5));
      const denom = freq + k1 * (1 - b + b * (tokens.length / avgDocLength));
      lexicalScore += idf * ((freq * (k1 + 1)) / denom);
    }

    if (lexicalScore <= 0) continue;

    let score = lexicalScore;
    score += doc.importance * 0.3;
    score += recencyBoost(doc.updatedAt);
    if (doc.pinned) score += 0.5;
    if (doc.superseded) score *= 0.45;

    results.push({
      document: doc,
      score: Number(score.toFixed(4)),
      lexicalScore: Number(lexicalScore.toFixed(4)),
      matchedTerms,
    });
  }

  results.sort((a, b) => b.score - a.score);
  return options.limit ? results.slice(0, options.limit) : results;
}

/**
 * Helper to build a unified searchable corpus from persisted local entities.
 */
export function buildSearchCorpus(input: {
  memories: readonly MemoryItem[];
  conversations: readonly Conversation[];
  messages: readonly NormalizedMessage[];
  codeArtifacts: readonly CodeArtifact[];
}): SearchableDocument[] {
  const convProjectMap = new Map<string, string>();
  const docs: SearchableDocument[] = [];

  for (const conv of input.conversations) {
    convProjectMap.set(conv.id, conv.projectId);
    docs.push({
      id: conv.id,
      entityType: "conversation",
      projectId: conv.projectId,
      title: conv.title,
      text: `${conv.platform} ${conv.title}`,
      updatedAt: conv.updatedAt,
      importance: 0.5,
      pinned: false,
      superseded: false,
      sourceConversationId: conv.id,
    });
  }

  for (const mem of input.memories) {
    if (mem.status === "deleted") continue;
    docs.push({
      id: mem.id,
      entityType: "memory",
      projectId: mem.projectId,
      title: mem.category.replace(/_/g, " "),
      text: mem.content,
      updatedAt: mem.updatedAt,
      importance: mem.importance,
      pinned: mem.pinned,
      superseded: mem.status === "superseded",
      sourceConversationId: mem.sourceConversationId,
    });
  }

  for (const msg of input.messages) {
    if (msg.excluded) continue;
    const projectId = convProjectMap.get(msg.conversationId) ?? "proj_inbox";
    docs.push({
      id: msg.id,
      entityType: "message",
      projectId,
      title: `${msg.role} message`,
      text: msg.markdown || msg.content,
      updatedAt: msg.updatedAt,
      importance: 0.4,
      pinned: false,
      superseded: false,
      sourceConversationId: msg.conversationId,
    });
  }

  for (const code of input.codeArtifacts) {
    docs.push({
      id: code.id,
      entityType: "code_artifact",
      projectId: code.projectId,
      title: code.filePath || `${code.language} snippet`,
      text: `${code.language} ${code.filePath ?? ""} ${code.code}`,
      updatedAt: code.updatedAt,
      importance: code.pinned ? 0.85 : 0.55,
      pinned: code.pinned,
      superseded: false,
      sourceConversationId: code.conversationId,
    });
  }

  return docs;
}
