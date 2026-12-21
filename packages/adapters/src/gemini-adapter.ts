import type { MessageRole } from "@contextbridge/shared-types";
import { BaseDOMPlatformAdapter } from "./base-adapter";

/**
 * Google Gemini adapter (gemini.google.com).
 */
export class GeminiAdapter extends BaseDOMPlatformAdapter {
  constructor() {
    super({
      platformId: "gemini",
      displayName: "Google Gemini",
      hostnames: ["gemini.google.com"],
      newChatUrl: "https://gemini.google.com/app",
      conversationIdPatterns: [/\/app\/([a-zA-Z0-9_-]+)/],
      titleSelectors: [
        ".conversation-title",
        "header h1",
        "main h1",
      ],
      messageSelectors: [
        "user-query, model-response",
        '[data-test-id="user-query"], [data-test-id="model-response"]',
      ],
      streamingSelectors: [
        '[aria-label*="Stop response" i]',
        ".streaming",
        '[data-streaming="true"]',
      ],
      composerSelectors: [
        '.ql-editor[contenteditable="true"]',
        'rich-textarea div[contenteditable="true"]',
        'div[contenteditable="true"][aria-label*="prompt" i]',
        'textarea[aria-label*="prompt" i]',
      ],
      usageLimitSelectors: [
        '[role="alert"]',
        '[role="status"]',
        ".quota-warning",
        '[data-test-id*="limit"]',
      ],
      resolveRole(el: HTMLElement, index: number): MessageRole {
        const tag = el.tagName.toLowerCase();
        const testId = el.getAttribute("data-test-id")?.toLowerCase() ?? "";
        if (tag === "user-query" || testId.includes("user-query")) return "user";
        if (tag === "model-response" || testId.includes("model-response")) return "assistant";
        return index % 2 === 0 ? "user" : "assistant";
      },
      resolveExternalId(el: HTMLElement): string | undefined {
        return el.getAttribute("id") || el.getAttribute("data-message-id") || undefined;
      },
      resolveContentElement(el: HTMLElement): Element {
        return (
          el.querySelector(".query-text, .model-response-text, message-content") ?? el
        );
      },
    });
  }
}
