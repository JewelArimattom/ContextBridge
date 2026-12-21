import type { MessageRole } from "@contextbridge/shared-types";
import { BaseDOMPlatformAdapter } from "./base-adapter";

/**
 * ChatGPT adapter (chatgpt.com / chat.openai.com).
 * Uses semantic data attributes with fallback selectors.
 */
export class ChatGPTAdapter extends BaseDOMPlatformAdapter {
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
        "[data-message-author-role]",
        'article[data-testid^="conversation-turn-"]',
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
        const attr = el.getAttribute("data-message-author-role")?.toLowerCase();
        if (attr === "user" || attr === "assistant" || attr === "tool") return attr;
        const inner = el.querySelector("[data-message-author-role]");
        const innerAttr = inner?.getAttribute("data-message-author-role")?.toLowerCase();
        if (innerAttr === "user" || innerAttr === "assistant" || innerAttr === "tool") {
          return innerAttr;
        }
        return index % 2 === 0 ? "user" : "assistant";
      },
      resolveExternalId(el: HTMLElement): string | undefined {
        return (
          el.getAttribute("data-message-id") ??
          el.getAttribute("data-testid") ??
          undefined
        );
      },
      resolveContentElement(el: HTMLElement): Element {
        return (
          el.querySelector(".markdown") ??
          el.querySelector('[class*="whitespace-pre-wrap"]') ??
          el
        );
      },
    });
  }
}
