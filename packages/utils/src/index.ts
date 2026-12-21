import type { AIPlatform } from "@contextbridge/shared-types";

/**
 * Generates a prefixed, collision-resistant ID using Web Crypto when available.
 */
export function generateId(prefix: string): string {
  const randomPart =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 16)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${randomPart}`;
}

/**
 * Normalizes whitespace and line endings before hashing for stable deduplication.
 */
export function normalizeTextForHash(text: string): string {
  return text.replace(/\r\n/g, "\n").trim().replace(/[ \t]+/g, " ");
}

/**
 * Produces a SHA-256 hex digest using Web Crypto SubtleCrypto.
 */
export async function sha256Hex(input: string): Promise<string> {
  if (globalThis.crypto?.subtle) {
    const encoded = new TextEncoder().encode(input);
    const buffer = await globalThis.crypto.subtle.digest("SHA-256", encoded);
    return Array.from(new Uint8Array(buffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Fallback deterministic FNV-1a 64-bit-like hex (only if SubtleCrypto is unavailable)
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, "0")}${(h1 >>> 0).toString(16).padStart(8, "0")}`;
}

/**
 * Stable fingerprint for deduplicating messages without merging distinct messages
 * that happen to have identical text (includes conversationId, role, position, parent).
 */
export async function computeMessageFingerprint(params: {
  conversationId: string;
  role: string;
  content: string;
  position: number;
  parentMessageId?: string;
}): Promise<string> {
  const canonical = JSON.stringify({
    c: params.conversationId,
    r: params.role,
    t: normalizeTextForHash(params.content),
    p: params.position,
    parent: params.parentMessageId ?? "",
  });
  return sha256Hex(canonical);
}

/**
 * Conservative token estimator (~3.6 chars/token average, slightly higher for code/punctuation).
 * Intentionally conservative so we do not under-report destination budgets.
 */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const charEstimate = Math.ceil(trimmed.length / 3.6);
  const words = trimmed.split(/\s+/).length;
  const wordEstimate = Math.ceil(words * 1.35);
  return Math.max(charEstimate, wordEstimate);
}

export function formatTokenCount(tokens: number): string {
  if (tokens < 1000) return String(tokens);
  if (tokens < 1_000_000) return `${(tokens / 1000).toFixed(tokens >= 10000 ? 0 : 1)}k`;
  return `${(tokens / 1_000_000).toFixed(1)}M`;
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let idx = 0;
  let value = bytes;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value.toFixed(value >= 10 || idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function detectPlatformFromUrl(rawUrl: string): AIPlatform | null {
  if (!rawUrl) return null;
  let hostname = "";
  try {
    hostname = new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return null;
  }

  if (hostname === "chatgpt.com" || hostname === "chat.openai.com") return "chatgpt";
  if (hostname === "claude.ai") return "claude";
  if (hostname === "gemini.google.com") return "gemini";
  if (hostname === "chat.deepseek.com") return "deepseek";
  if (hostname === "grok.com") return "grok";
  if (hostname === "copilot.microsoft.com") return "copilot";
  if (hostname === "www.perplexity.ai" || hostname === "perplexity.ai") return "perplexity";
  if (hostname === "chat.mistral.ai") return "mistral";
  if (hostname === "poe.com") return "poe";
  if (hostname === "aistudio.google.com") return "aistudio";
  return null;
}

export function formatRelativeTime(isoDate: string): string {
  const then = new Date(isoDate).getTime();
  if (Number.isNaN(then)) return "Unknown";
  const diffSec = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return new Date(then).toLocaleDateString();
}
