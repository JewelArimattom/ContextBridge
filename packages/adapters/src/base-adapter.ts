import {
  PLATFORM_CAPABILITIES,
  type AIPlatform,
  type AttachmentMetadata,
  type MessageRole,
  type NormalizedMessage,
  type PlatformCapability,
  type UsageLimitState,
} from "@contextbridge/shared-types";
import {
  buildNormalizedMessage,
  detectUsageLimitInDocument,
  extractAttachmentsFromRoot,
  insertIntoComposer,
  queryAllFirstMatch,
  queryFirst,
} from "./dom-helpers";
import type {
  AdapterHealth,
  AIPlatformAdapter,
  InsertionResult,
  MessageCaptureEvent,
  NavigationResult,
} from "./types";

export interface PlatformAdapterConfig {
  platformId: AIPlatform;
  displayName: string;
  hostnames: readonly string[];
  newChatUrl: string;
  conversationIdPatterns: readonly RegExp[];
  titleSelectors: readonly string[];
  messageSelectors: readonly string[];
  streamingSelectors: readonly string[];
  composerSelectors: readonly string[];
  usageLimitSelectors: readonly string[];
  resolveRole: (el: HTMLElement, index: number) => MessageRole;
  resolveExternalId?: (el: HTMLElement) => string | undefined;
  resolveContentElement?: (el: HTMLElement) => Element;
}

/**
 * Reusable base implementation for DOM-based AI platform adapters.
 * Each concrete adapter supplies isolated semantic selectors and fallback rules.
 */
export abstract class BaseDOMPlatformAdapter implements AIPlatformAdapter {
  public readonly platformId: AIPlatform;
  public readonly displayName: string;
  protected readonly config: PlatformAdapterConfig;

  constructor(config: PlatformAdapterConfig) {
    this.config = config;
    this.platformId = config.platformId;
    this.displayName = config.displayName;
  }

  public detectPlatform(): boolean {
    if (typeof window === "undefined") return false;
    const host = window.location.hostname.toLowerCase();
    return this.config.hostnames.includes(host);
  }

  public async getConversationId(): Promise<string | null> {
    if (typeof window === "undefined") return null;
    const path = window.location.pathname;
    for (const pattern of this.config.conversationIdPatterns) {
      const match = path.match(pattern);
      if (match?.[1]) return match[1];
    }
    return null;
  }

  public async getConversationTitle(): Promise<string | null> {
    if (typeof document === "undefined") return null;
    const el = queryFirst(document, this.config.titleSelectors);
    const title = el?.textContent?.trim();
    if (title && title.length > 0 && title.length <= 200) return title;
    const docTitle = document.title?.trim();
    return docTitle ? docTitle : null;
  }

  protected getMessageElements(): HTMLElement[] {
    return queryAllFirstMatch(document, this.config.messageSelectors);
  }

  public async getMessages(): Promise<NormalizedMessage[]> {
    if (typeof document === "undefined") return [];
    const convId =
      (await this.getConversationId()) ?? `pending_${this.platformId}`;
    const elements = this.getMessageElements();
    const messages: NormalizedMessage[] = [];
    let prevId: string | undefined;

    for (let i = 0; i < elements.length; i += 1) {
      const el = elements[i]!;
      const role = this.config.resolveRole(el, i);
      const externalId = this.config.resolveExternalId?.(el);
      const contentEl = this.config.resolveContentElement?.(el) ?? el;
      const streaming = this.isElementStreaming(el);

      const normalized = await buildNormalizedMessage({
        platform: this.platformId,
        conversationId: convId,
        externalId,
        role,
        element: contentEl,
        position: i,
        streaming,
        parentMessageId: prevId,
      });

      if (normalized) {
        messages.push(normalized);
        prevId = normalized.id;
      }
    }

    return messages;
  }

  protected isElementStreaming(el: HTMLElement): boolean {
    if (
      el.getAttribute("data-streaming") === "true" ||
      el.getAttribute("aria-busy") === "true"
    ) {
      return true;
    }
    for (const selector of this.config.streamingSelectors) {
      try {
        if (el.matches(selector) || el.querySelector(selector)) return true;
      } catch {
        // ignore invalid selector
      }
    }
    return false;
  }

  public observeMessages(
    callback: (event: MessageCaptureEvent) => void
  ): () => void {
    if (typeof document === "undefined" || typeof MutationObserver === "undefined") {
      return () => undefined;
    }

    let timer: ReturnType<typeof setTimeout> | null = null;
    let firstMutation = 0;
    let lastUrl = window.location.href;
    let disposed = false;

    const emitSnapshot = async () => {
      if (disposed) return;
      const currentUrl = window.location.href;
      const conversationId = await this.getConversationId();

      if (currentUrl !== lastUrl) {
        lastUrl = currentUrl;
        callback({
          type: "conversation_changed",
          platform: this.platformId,
          conversationId,
          timestamp: new Date().toISOString(),
        });
      }

      const messages = await this.getMessages();
      if (messages.length > 0) {
        callback({
          type: "updated",
          platform: this.platformId,
          conversationId,
          messages,
          timestamp: new Date().toISOString(),
        });
      }

      const limit = await this.detectUsageLimit();
      if (limit.detected) {
        callback({
          type: "usage_limit",
          platform: this.platformId,
          conversationId,
          usageLimit: limit,
          timestamp: new Date().toISOString(),
        });
      }
    };

    const observer = new MutationObserver(() => {
      // Continuous streaming and unrelated page animations must not starve capture.
      if (timer) clearTimeout(timer);
      else firstMutation = Date.now();
      timer = setTimeout(() => {
        timer = null;
        void emitSnapshot();
      }, Math.min(250, Math.max(0, firstMutation + 2000 - Date.now())));
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributeFilter: ["data-streaming", "data-is-streaming", "aria-busy", "data-turn", "data-message-author-role"],
    });

    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      observer.disconnect();
    };
  }

  public getComposer(): HTMLElement | null {
    if (typeof document === "undefined") return null;
    return queryFirst(document, this.config.composerSelectors);
  }

  public async insertContext(context: string): Promise<InsertionResult> {
    const composer = this.getComposer();
    return insertIntoComposer(composer, context);
  }

  public async detectUsageLimit(): Promise<UsageLimitState> {
    if (typeof document === "undefined") {
      return {
        detected: false,
        type: "unknown",
        confidence: 0,
        detectedAt: new Date().toISOString(),
      };
    }
    return detectUsageLimitInDocument(document, this.config.usageLimitSelectors);
  }

  public async getAttachments(): Promise<AttachmentMetadata[]> {
    if (typeof document === "undefined") return [];
    const convId =
      (await this.getConversationId()) ?? `pending_${this.platformId}`;
    return extractAttachmentsFromRoot(document, convId);
  }

  public getCapabilities(): PlatformCapability {
    return PLATFORM_CAPABILITIES[this.platformId];
  }

  public getConversationUrl(): string {
    return typeof window !== "undefined" ? window.location.href : "";
  }

  public async createNewConversation(): Promise<NavigationResult> {
    try {
      if (typeof window !== "undefined") {
        window.location.assign(this.config.newChatUrl);
        return { success: true, url: this.config.newChatUrl };
      }
      return { success: false, error: "Window object unavailable." };
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : "Navigation failed.",
      };
    }
  }

  public async healthCheck(): Promise<AdapterHealth> {
    const hostMatched = this.detectPlatform();
    const messageElements =
      typeof document !== "undefined"
        ? this.getMessageElements()
        : [];
    const messageContainerFound = messageElements.length > 0;
    const composerFound = this.getComposer() !== null;
    const conversationIdFound = (await this.getConversationId()) !== null;

    const warnings: string[] = [];
    if (!hostMatched) warnings.push("Current host does not match adapter platform.");
    if (!composerFound) warnings.push("Message composer selector did not match.");
    if (!messageContainerFound) {
      warnings.push("No message nodes matched (may be a new chat or changed DOM).");
    }

    const status: AdapterHealth["status"] =
      hostMatched && composerFound
        ? "healthy"
        : hostMatched
          ? "degraded"
          : "unavailable";

    return {
      platform: this.platformId,
      status,
      checks: {
        hostMatched,
        messageContainerFound,
        composerFound,
        conversationIdFound,
      },
      warnings,
      checkedAt: new Date().toISOString(),
    };
  }
}
