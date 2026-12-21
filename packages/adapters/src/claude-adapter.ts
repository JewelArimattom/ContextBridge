import type { MessageRole } from "@contextbridge/shared-types";
import { BaseDOMPlatformAdapter } from "./base-adapter";

/**
 * Claude adapter (claude.ai).
 */
export class ClaudeAdapter extends BaseDOMPlatformAdapter {
  constructor() {
    super({
      platformId: "claude",
      displayName: "Claude",
      hostnames: ["claude.ai"],
      newChatUrl: "https://claude.ai/new",
      conversationIdPatterns: [/\/chat\/([a-zA-Z0-9-]+)/],
      titleSelectors: [
        '[data-testid="chat-title-button"]',
        "header h1",
        "main h1",
      ],
      messageSelectors: [
        '[data-testid="user-message"], .font-claude-message, [data-is-streaming]',
        "main [data-message-id]",
      ],
      streamingSelectors: [
        '[data-is-streaming="true"]',
        '[aria-label*="Stop response" i]',
      ],
      composerSelectors: [
        'div[contenteditable="true"].ProseMirror',
        'div[contenteditable="true"][aria-label*="Write your prompt" i]',
        'fieldset div[contenteditable="true"]',
        'div[contenteditable="true"][role="textbox"]',
      ],
      usageLimitSelectors: [
        '[role="alert"]',
        '[role="status"]',
        '[data-testid*="limit"]',
        '[data-testid*="upgrade"]',
      ],
      resolveRole(el: HTMLElement, index: number): MessageRole {
        if (
          el.getAttribute("data-testid") === "user-message" ||
          el.classList.contains("font-user-message") ||
          el.getAttribute("data-author") === "human"
        ) {
          return "user";
        }
        if (
          el.classList.contains("font-claude-message") ||
          el.hasAttribute("data-is-streaming") ||
          el.getAttribute("data-author") === "assistant"
        ) {
          return "assistant";
        }
        return index % 2 === 0 ? "user" : "assistant";
      },
      resolveExternalId(el: HTMLElement): string | undefined {
        return el.getAttribute("data-message-id") ?? undefined;
      },
    });
  }
}
