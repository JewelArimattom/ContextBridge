import type { MessageRole } from "@contextbridge/shared-types";
import { BaseDOMPlatformAdapter } from "./base-adapter";

const turnSelector = '[data-testid^="conversation-turn-"], [data-turn="user"], [data-turn="assistant"], [data-turn-id]';
const authorSelector = "[data-message-author-role]";
const outsideChat = 'nav, aside, [role="navigation"], [role="dialog"], [contenteditable="true"], #prompt-textarea, [data-testid="composer"]';
const copyAction = 'button[data-testid="copy-turn-action-button"], button[aria-label="Copy"], button[aria-label="Copy message"], button[aria-label="Copy response"]';
const replyAction = 'button[aria-label="Good response"], button[aria-label="Bad response"], button[data-testid*="good-response"]';

// Look only inside a single turn. Stop before reaching another copy button,
// a composer or the whole thread so unrelated page text cannot become a reply.
function turnsFromActions(root: ParentNode, known: HTMLElement[]) {
  const turns = new Map<HTMLElement, HTMLElement>();
  const marked = new Set(known);
  for (const button of root.querySelectorAll<HTMLElement>(copyAction)) {
    if (button.closest(outsideChat + ", pre, code, form")) continue;
    for (let el = button.parentElement; el; el = el.parentElement) {
      if (marked.has(el) || el.matches('main, body, [role="main"], [role="log"]') ||
          el.querySelector("textarea, [contenteditable=true], nav, aside") ||
          el.querySelectorAll(copyAction).length > 1) break;
      const assistant = !!el.querySelector(replyAction);
      const user = !!el.querySelector('button[aria-label^="Edit"], [data-testid*="edit-message"]');
      if (!assistant && !user) continue;
      const text = el.cloneNode(true) as HTMLElement;
      text.querySelectorAll("button, [role=button], svg, .sr-only, script, style, [role=toolbar]").forEach(n => n.remove());
      if (!text.textContent?.trim()) continue;
      const container = el;
      if (known.some(node => node.contains(container) || container.contains(node))) break;
      text.setAttribute("data-message-author-role", assistant ? "assistant" : "user");
      turns.set(el, text);
      break;
    }
  }
  return turns;
}

/**
 * ChatGPT adapter (chatgpt.com / chat.openai.com).
 * Uses semantic data attributes with fallback selectors.
 */
export class ChatGPTAdapter extends BaseDOMPlatformAdapter {
  protected override getMessageElements(): HTMLElement[] {
    // A page can mix turn wrappers and individually tagged messages.
    // Prefer the author nodes within each turn, preserving their message IDs.
    const nodes = super.getMessageElements().filter(el => {
      if (el.closest(outsideChat)) return false;
      if (el.matches(authorSelector)) return true;
      if (el.closest(authorSelector) || el.querySelector(authorSelector)) return false;
      return !el.parentElement?.closest(turnSelector + ", .markdown, .user-message-bubble");
    });
    const readable = nodes.filter(el => el.textContent?.trim());
    const extra = turnsFromActions(document, readable);
    if (!extra.size) return readable;
    return [...readable, ...extra.keys()]
      .sort((a, b) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1)
      .map(el => extra.get(el) ?? el);
  }

  constructor() {
    super({
      platformId: "chatgpt",
      displayName: "ChatGPT",
      hostnames: ["chatgpt.com", "chat.openai.com"],
      newChatUrl: "https://chatgpt.com/",
      conversationIdPatterns: [/\/c\/([a-zA-Z0-9-]+)/],
      titleSelectors: [
        'nav a[aria-current="page"]',
        "header h1",
        'main h1',
      ],
      messageSelectors: [
        [authorSelector, turnSelector,
          ':is(main, [role="main"], #thread) :is(.user-message-bubble, [data-testid="user-message"], .markdown)',
        ].join(", "),
      ],
      streamingSelectors: [
        ".result-streaming",
        '[data-testid="stop-button"]',
        '[aria-label*="Stop generating" i]',
      ],
      composerSelectors: [
        "#prompt-textarea",
        'div[contenteditable="true"][id="prompt-textarea"]',
        'textarea[placeholder*="Message" i]',
        'div[contenteditable="true"][role="textbox"]',
      ],
      usageLimitSelectors: [
        '[role="alert"]',
        '[data-testid*="limit"]',
        '[data-testid*="banner"]',
        '[role="status"]',
      ],
      resolveRole(el: HTMLElement, index: number): MessageRole {
        const attr = (el.getAttribute("data-message-author-role") ?? el.getAttribute("data-turn"))?.toLowerCase();
        if (attr === "user" || attr === "assistant" || attr === "tool") return attr;
        if (el.matches('.user-message-bubble, [data-testid="user-message"]') ||
            el.querySelector('.user-message-bubble, [data-testid="user-message"]')) return "user";
        if (el.matches(".markdown") || el.querySelector(".markdown")) return "assistant";
        return index % 2 === 0 ? "user" : "assistant";
      },
      resolveExternalId(el: HTMLElement): string | undefined {
        return (
          el.getAttribute("data-message-id") ??
          el.getAttribute("data-turn-id") ??
          (el.matches('[data-testid^="conversation-turn-"]') ? el.getAttribute("data-testid") : null) ??
          undefined
        );
      },
      resolveContentElement(el: HTMLElement): Element {
        // ChatGPT can split one reply around a gallery or a tool result.
        const parts = el.querySelectorAll(".markdown");
        if (parts.length > 1) {
          const body = document.createElement("div");
          for (const part of parts) {
            if (!part.parentElement?.closest(".markdown")) body.append(part.cloneNode(true), "\n");
          }
          return body;
        }
        return (
          el.querySelector(".user-message-bubble, .markdown") ??
          el.querySelector('[class*="whitespace-pre-wrap"]') ??
          el
        );
      },
    });
  }
}
