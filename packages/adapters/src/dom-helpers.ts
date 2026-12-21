import type {
  AIPlatform,
  AttachmentMetadata,
  CodeBlock,
  MessageRole,
  NormalizedMessage,
  UsageLimitState,
} from "@contextbridge/shared-types";
import {
  computeMessageFingerprint,
  estimateTokens,
  generateId,
} from "@contextbridge/utils";
import type { InsertionResult } from "./types";

/**
 * Queries the first matching element from a prioritized list of semantic selectors.
 */
export function queryFirst(
  root: ParentNode,
  selectors: readonly string[]
): HTMLElement | null {
  for (const selector of selectors) {
    try {
      const el = root.querySelector<HTMLElement>(selector);
      if (el) return el;
    } catch {
      // Ignore invalid selectors gracefully
    }
  }
  return null;
}

/**
 * Queries all matching elements using the first selector that yields results.
 */
export function queryAllFirstMatch(
  root: ParentNode,
  selectors: readonly string[]
): HTMLElement[] {
  for (const selector of selectors) {
    try {
      const list = Array.from(root.querySelectorAll<HTMLElement>(selector));
      if (list.length > 0) return list;
    } catch {
      // Ignore invalid selectors gracefully
    }
  }
  return [];
}

/**
 * Extracts code language from a <code> or <pre> element class/attributes.
 */
export function detectCodeLanguage(codeEl: Element): string {
  const dataLang =
    codeEl.getAttribute("data-language") ||
    codeEl.closest("[data-language]")?.getAttribute("data-language");
  if (dataLang) return dataLang.toLowerCase().trim();

  const className = `${codeEl.className ?? ""} ${codeEl.parentElement?.className ?? ""}`;
  const match = className.match(/(?:language|lang)-([a-zA-Z0-9_+#-]+)/);
  if (match?.[1]) return match[1].toLowerCase();

  // Check common header label preceding the code block inside <pre>
  const pre = codeEl.closest("pre");
  if (pre) {
    const header = pre.querySelector("[class*='header'], [class*='lang'], span");
    const label = header?.textContent?.trim().toLowerCase();
    if (
      label &&
      label.length <= 16 &&
      /^[a-z0-9_+#-]+$/.test(label) &&
      label !== "copy" &&
      label !== "code"
    ) {
      return label;
    }
  }
  return "text";
}

function classifyCodeKind(
  code: string,
  language: string
): CodeBlock["kind"] {
  if (language === "bash" || language === "sh" || language === "shell" || language === "powershell") {
    return "command";
  }
  if (language === "diff" || /^@@\s+-\d+,\d+\s+\+\d+,\d+\s+@@/m.test(code)) {
    return "patch";
  }
  if (/\b(?:Traceback|Error:|Exception:|at\s+\S+\s+\([^)]+:\d+:\d+\))/.test(code)) {
    return "stack_trace";
  }
  return code.split("\n").length > 35 ? "complete_file" : "snippet";
}

/**
 * Extracts structured code blocks from a message DOM element.
 */
export function extractCodeBlocks(root: Element): CodeBlock[] {
  const pres = Array.from(root.querySelectorAll("pre"));
  const blocks: CodeBlock[] = [];

  for (const pre of pres) {
    const codeEl = pre.querySelector("code") ?? pre;
    const rawCode = (codeEl.textContent ?? "").replace(/\r\n/g, "\n").trimEnd();
    if (!rawCode.trim()) continue;
    const language = detectCodeLanguage(codeEl);
    blocks.push({
      id: generateId("code"),
      language,
      code: rawCode,
      kind: classifyCodeKind(rawCode, language),
    });
  }
  return blocks;
}

/**
 * Extracts accessible HTTP(S) links from a message DOM element.
 */
export function extractLinks(root: Element): string[] {
  const anchors = Array.from(root.querySelectorAll<HTMLAnchorElement>("a[href]"));
  const seen = new Set<string>();
  const links: string[] = [];
  for (const a of anchors) {
    const href = a.getAttribute("href") ?? "";
    if (/^https?:\/\//i.test(href) && !seen.has(href)) {
      seen.add(href);
      links.push(href);
    }
  }
  return links;
}

/**
 * Converts a message DOM subtree into clean Markdown while preserving code fences,
 * headings, lists, links, and inline code. Safe: never executes scripts or returns HTML.
 */
export function extractMarkdown(root: Element): string {
  const walk = (node: Node): string => {
    if (node.nodeType === 3) {
      return node.textContent ?? "";
    }
    if (node.nodeType !== 1) return "";
    const el = node as Element;
    const tag = el.tagName.toLowerCase();

    if (tag === "script" || tag === "style" || tag === "svg" || tag === "button") {
      return "";
    }

    if (tag === "pre") {
      const codeEl = el.querySelector("code") ?? el;
      const lang = detectCodeLanguage(codeEl);
      const text = (codeEl.textContent ?? "").replace(/\r\n/g, "\n").trimEnd();
      return `\n\n\`\`\`${lang === "text" ? "" : lang}\n${text}\n\`\`\`\n\n`;
    }

    const inner = Array.from(el.childNodes).map(walk).join("");

    switch (tag) {
      case "code":
        return `\`${inner}\``;
      case "strong":
      case "b":
        return inner ? `**${inner}**` : "";
      case "em":
      case "i":
        return inner ? `*${inner}*` : "";
      case "h1":
        return `\n\n# ${inner.trim()}\n\n`;
      case "h2":
        return `\n\n## ${inner.trim()}\n\n`;
      case "h3":
        return `\n\n### ${inner.trim()}\n\n`;
      case "h4":
      case "h5":
      case "h6":
        return `\n\n#### ${inner.trim()}\n\n`;
      case "p":
        return `\n\n${inner.trim()}\n\n`;
      case "br":
        return "\n";
      case "li":
        return `- ${inner.trim()}\n`;
      case "ul":
      case "ol":
        return `\n${inner}\n`;
      case "blockquote":
        return `\n> ${inner.trim().replace(/\n/g, "\n> ")}\n`;
      case "a": {
        const href = el.getAttribute("href");
        if (href && /^https?:\/\//i.test(href)) {
          return `[${inner.trim() || href}](${href})`;
        }
        return inner;
      }
      case "table": {
        const rows = Array.from(el.querySelectorAll("tr")).map((tr) =>
          Array.from(tr.querySelectorAll("th, td"))
            .map((cell) => (cell.textContent ?? "").trim().replace(/\|/g, "\\|"))
            .join(" | ")
        );
        return rows.length > 0 ? `\n\n${rows.map((r) => `| ${r} |`).join("\n")}\n\n` : "";
      }
      default:
        return inner;
    }
  };

  return walk(root)
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Extracts visible attachment metadata within a container without reading private data.
 */
export function extractAttachmentsFromRoot(
  root: ParentNode,
  conversationId: string,
  messageId?: string
): AttachmentMetadata[] {
  const nodes = Array.from(
    root.querySelectorAll<HTMLElement>(
      '[data-testid*="attachment"], [data-testid*="file"], [aria-label*="file" i], a[download]'
    )
  );
  const now = new Date().toISOString();
  const seen = new Set<string>();
  const results: AttachmentMetadata[] = [];

  for (const node of nodes) {
    const filename = (
      node.getAttribute("download") ||
      node.getAttribute("title") ||
      node.textContent ||
      ""
    ).trim();
    if (!filename || filename.length > 180 || seen.has(filename)) continue;
    seen.add(filename);
    results.push({
      id: generateId("att"),
      conversationId,
      messageId,
      filename,
      mimeType: "application/octet-stream",
      availabilityStatus: "metadata_only",
      createdAt: now,
    });
  }
  return results;
}

/**
 * Builds a NormalizedMessage with stable position-aware fingerprinting.
 */
export async function buildNormalizedMessage(params: {
  platform: AIPlatform;
  conversationId: string;
  externalId?: string;
  role: MessageRole;
  element: Element;
  position: number;
  streaming?: boolean;
  parentMessageId?: string;
}): Promise<NormalizedMessage | null> {
  const markdown = extractMarkdown(params.element);
  const content = (params.element.textContent ?? "").replace(/\s+/g, " ").trim();
  if (!markdown && !content) return null;

  const contentHash = await computeMessageFingerprint({
    conversationId: params.conversationId,
    role: params.role,
    content: markdown || content,
    position: params.position,
    parentMessageId: params.parentMessageId,
  });

  const now = new Date().toISOString();
  const stableId = params.externalId
    ? `msg_${params.platform}_${params.externalId}`
    : `msg_${contentHash.slice(0, 16)}`;

  const codeBlocks = extractCodeBlocks(params.element);
  const links = extractLinks(params.element);
  const attachments = extractAttachmentsFromRoot(
    params.element,
    params.conversationId,
    stableId
  );

  return {
    id: stableId,
    externalId: params.externalId,
    conversationId: params.conversationId,
    platform: params.platform,
    role: params.role,
    content: content || markdown,
    markdown: markdown || content,
    codeBlocks,
    attachments,
    links,
    createdAt: now,
    updatedAt: now,
    timestampSource: "observed",
    parentMessageId: params.parentMessageId,
    status: params.streaming ? "streaming" : "completed",
    tokenEstimate: estimateTokens(markdown || content),
    contentHash,
    excluded: false,
    metadata: { position: params.position },
  };
}

interface LimitPattern {
  type: UsageLimitState["type"];
  confidence: number;
  regex: RegExp;
}

const USAGE_LIMIT_PATTERNS: readonly LimitPattern[] = [
  {
    type: "usage",
    confidence: 0.92,
    regex: /you(?:'ve| have)\s+reached\s+(?:your\s+)?(?:usage|message|daily|hourly|current)\s+limit/i,
  },
  {
    type: "usage",
    confidence: 0.88,
    regex: /limit\s+reached|daily\s+limit\s+exceeded|upgrade\s+(?:to\s+\w+\s+)?to\s+continue/i,
  },
  {
    type: "rate",
    confidence: 0.9,
    regex: /rate\s+limit|too\s+many\s+requests|please\s+try\s+again\s+later|slow\s+down/i,
  },
  {
    type: "context",
    confidence: 0.9,
    regex: /context\s+(?:window|length)\s+(?:limit|exceeded)|conversation\s+is\s+too\s+long|maximum\s+context/i,
  },
  {
    type: "availability",
    confidence: 0.8,
    regex: /model\s+(?:is\s+)?temporarily\s+unavailable|service\s+unavailable|server\s+is\s+busy/i,
  },
];

/**
 * Detects visible usage/rate/context/availability warnings without guessing quotas.
 */
export function detectUsageLimitInDocument(
  root: ParentNode,
  selectors: readonly string[]
): UsageLimitState {
  const now = new Date().toISOString();
  const candidates = queryAllFirstMatch(root, selectors);
  const textSources =
    candidates.length > 0
      ? candidates.map((el) => (el.textContent ?? "").trim())
      : [];

  for (const text of textSources) {
    if (!text) continue;
    for (const pattern of USAGE_LIMIT_PATTERNS) {
      if (pattern.regex.test(text)) {
        return {
          detected: true,
          type: pattern.type,
          confidence: pattern.confidence,
          message: text.slice(0, 280),
          detectedAt: now,
        };
      }
    }
  }

  return {
    detected: false,
    type: "unknown",
    confidence: 0,
    detectedAt: now,
  };
}

/**
 * Inserts text into a <textarea> or contenteditable composer WITHOUT auto-submitting.
 */
export async function insertIntoComposer(
  composer: HTMLElement | null,
  text: string
): Promise<InsertionResult> {
  if (!composer) {
    return {
      success: false,
      method: "none",
      verified: false,
      error: "Destination composer element was not found.",
    };
  }

  composer.focus();

  if (composer.tagName.toLowerCase() === "textarea") {
    const textarea = composer as HTMLTextAreaElement;
    const setter = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value"
    )?.set;
    if (setter) {
      setter.call(textarea, text);
    } else {
      textarea.value = text;
    }
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    textarea.dispatchEvent(new Event("change", { bubbles: true }));
    const verified = textarea.value.includes(text.slice(0, Math.min(24, text.length)));
    return {
      success: verified,
      method: "textarea",
      verified,
      error: verified ? undefined : "Inserted value could not be verified in textarea.",
    };
  }

  if (composer.isContentEditable || composer.getAttribute("contenteditable") === "true") {
    // Prefer execCommand when supported in real browsers so React/ProseMirror state updates
    let inserted = false;
    try {
      const sel = window.getSelection();
      if (sel) {
        const range = document.createRange();
        range.selectNodeContents(composer);
        sel.removeAllRanges();
        sel.addRange(range);
      }
      if (typeof document.execCommand === "function") {
        inserted = document.execCommand("insertText", false, text);
      }
    } catch {
      inserted = false;
    }

    if (!inserted) {
      composer.textContent = text;
    }
    composer.dispatchEvent(new Event("input", { bubbles: true }));

    const currentText = composer.textContent ?? "";
    const verified = currentText.includes(text.slice(0, Math.min(24, text.length)));
    return {
      success: verified,
      method: "contenteditable",
      verified,
      error: verified ? undefined : "Inserted text could not be verified in editor.",
    };
  }

  return {
    success: false,
    method: "none",
    verified: false,
    error: "Composer element is neither a textarea nor contenteditable.",
  };
}
