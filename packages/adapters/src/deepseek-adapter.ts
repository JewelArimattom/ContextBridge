import type { MessageRole } from "@contextbridge/shared-types";
import { BaseDOMPlatformAdapter } from "./base-adapter";

/**
 * DeepSeek adapter (chat.deepseek.com).
 */
export class DeepSeekAdapter extends BaseDOMPlatformAdapter {
  constructor() {
    super({
      platformId: "deepseek",
      displayName: "DeepSeek",
      hostnames: ["chat.deepseek.com"],
      newChatUrl: "https://chat.deepseek.com/",
      conversationIdPatterns: [/\/a\/chat\/s\/([a-zA-Z0-9-]+)/],
      titleSelectors: ["header h1", "main h1"],
      messageSelectors: [
        '[data-role="user"], [data-role="assistant"]',
        ".ds-message",
      ],
      streamingSelectors: [
        '[data-streaming="true"]',
        '[aria-label*="Stop" i]',
      ],
      composerSelectors: [
        'textarea[placeholder*="DeepSeek" i]',
        "#chat-input",
        "textarea",
        'div[contenteditable="true"][role="textbox"]',
      ],
      usageLimitSelectors: [
        '[role="alert"]',
        '[role="status"]',
        ".ds-notification",
      ],
      resolveRole(el: HTMLElement, index: number): MessageRole {
        const dataRole = el.getAttribute("data-role")?.toLowerCase();
        if (dataRole === "user" || dataRole === "assistant") return dataRole;
        const cls = el.className.toLowerCase();
        if (cls.includes("user")) return "user";
        if (cls.includes("assistant") || el.querySelector(".ds-markdown")) {
          return "assistant";
        }
        return index % 2 === 0 ? "user" : "assistant";
      },
      resolveExternalId(el: HTMLElement): string | undefined {
        return el.getAttribute("data-message-id") ?? undefined;
      },
      resolveContentElement(el: HTMLElement): Element {
        return el.querySelector(".ds-markdown") ?? el;
      },
    });
  }
}
