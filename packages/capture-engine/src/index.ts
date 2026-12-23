import type {
  AIPlatform,
  CaptureCompleteness,
  CaptureStatus,
  NormalizedMessage,
  UsageLimitState,
} from "@contextbridge/shared-types";
import type { AIPlatformAdapter, MessageCaptureEvent } from "@contextbridge/adapters";

export interface CaptureBatchPayload {
  platform: AIPlatform;
  externalConversationId: string | null;
  title: string | null;
  url: string;
  messages: NormalizedMessage[];
  captureStatus: CaptureStatus;
  captureCompleteness: CaptureCompleteness;
  usageLimit?: UsageLimitState;
}

export interface CaptureEngineOptions {
  adapter: AIPlatformAdapter;
  onBatch: (batch: CaptureBatchPayload) => void | Promise<void>;
  onUsageLimit?: (state: UsageLimitState) => void;
  onError?: (error: Error) => void;
}

/**
 * Coordinates real-time conversation capture for a single AI platform adapter.
 * Handles deduplication, streaming updates, edit detection, and pause/resume/stop controls.
 */
export class ConversationCaptureEngine {
  private readonly adapter: AIPlatformAdapter;
  private readonly onBatch: CaptureEngineOptions["onBatch"];
  private readonly onUsageLimit?: CaptureEngineOptions["onUsageLimit"];
  private readonly onError?: CaptureEngineOptions["onError"];

  private pending: Promise<unknown> = Promise.resolve();
  private status: CaptureStatus = "idle";
  private unsubscribeObserver: (() => void) | null = null;
  private currentExternalConvId: string | null = null;
  private detectedCount = 0;
  private readonly messageCache = new Map<string, NormalizedMessage>();
  private excludedConversationIds = new Set<string>();

  constructor(options: CaptureEngineOptions) {
    this.adapter = options.adapter;
    this.onBatch = options.onBatch;
    this.onUsageLimit = options.onUsageLimit;
    this.onError = options.onError;
  }

  public getStatus(): CaptureStatus {
    return this.status;
  }

  public getCachedMessages(): NormalizedMessage[] {
    return Array.from(this.messageCache.values());
  }

  public getCounts() {
    return { detected: this.detectedCount, confirmed: this.messageCache.size };
  }

  public setExcludedConversations(ids: string[]): void {
    this.excludedConversationIds = new Set(ids);
  }

  public async start(): Promise<void> {
    if (this.status === "active") return;
    this.status = "active";

    try {
      this.unsubscribeObserver?.();
      this.unsubscribeObserver = this.adapter.observeMessages((event) => {
        void this.handleEvent(event);
      });
      await this.captureNow();
    } catch (err) {
      this.status = "error";
      this.onError?.(err instanceof Error ? err : new Error("Capture failed to start"));
    }
  }

  public pause(): void {
    if (this.status === "active") {
      this.status = "paused";
    }
  }

  public async resume(): Promise<void> {
    if (this.status === "paused" || this.status === "stopped") {
      await this.start();
    }
  }

  public stop(): void {
    this.status = "stopped";
    this.unsubscribeObserver?.();
    this.unsubscribeObserver = null;
  }

  public excludeCurrentConversation(): void {
    if (this.currentExternalConvId) {
      this.excludedConversationIds.add(this.currentExternalConvId);
    }
    this.status = "excluded";
  }

  /**
   * Captures visible messages immediately, deduplicating unchanged messages
   * while marking edits and preserving streaming updates.
   */
  public captureNow(force = false): Promise<NormalizedMessage[]> {
    return this.enqueue(() => this.captureSnapshot(force));
  }

  // Serialize snapshots so an older write cannot overwrite a completed reply.
  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    const result = this.pending.then(work);
    this.pending = result.catch(() => undefined);
    return result;
  }

  private async captureSnapshot(force: boolean): Promise<NormalizedMessage[]> {
    if (this.status === "paused" || this.status === "stopped" || this.status === "excluded") {
      return [];
    }

    const externalConvId = await this.adapter.getConversationId();
    if (externalConvId && this.excludedConversationIds.has(externalConvId)) {
      return [];
    }

    const incoming = await this.adapter.getMessages();
    return this.saveSnapshot(externalConvId, incoming, force);
  }

  private async saveSnapshot(
    externalConvId: string | null,
    incoming: NormalizedMessage[],
    force = false
  ): Promise<NormalizedMessage[]> {
    if (externalConvId !== await this.adapter.getConversationId()) return [];
    if (externalConvId !== this.currentExternalConvId) {
      this.currentExternalConvId = externalConvId;
      this.messageCache.clear();
    }

    this.detectedCount = incoming.length;
    const changed = this.diff(incoming, force);
    if (changed.length === 0) return [];

    const title = await this.adapter.getConversationTitle();
    const completeness = this.inferCompleteness(incoming);

    await this.onBatch({
      platform: this.adapter.platformId,
      externalConversationId: externalConvId,
      title,
      url: this.adapter.getConversationUrl(),
      messages: changed,
      captureStatus: this.status,
      captureCompleteness: completeness,
    });

    for (const msg of changed) this.messageCache.set(msg.id, msg);
    return changed;
  }

  private async handleEvent(event: MessageCaptureEvent): Promise<void> {
    try {
      if (event.type === "usage_limit" && event.usageLimit?.detected) {
        this.onUsageLimit?.(event.usageLimit);
        return;
      }

      if (this.status !== "active") return;

      if (event.type === "conversation_changed") {
        await this.captureNow();
      } else if (event.messages?.length) {
        const messages = event.messages;
        await this.enqueue(async () => {
          if (this.status !== "active") return;
          if (event.conversationId && this.excludedConversationIds.has(event.conversationId)) return;
          await this.saveSnapshot(event.conversationId, messages);
        });
      }
    } catch (err) {
      if (this.status === "active") this.status = "error";
      this.onError?.(err instanceof Error ? err : new Error("Error handling capture event"));
    }
  }

  private diff(incoming: NormalizedMessage[], force: boolean): NormalizedMessage[] {
    const changed: NormalizedMessage[] = [];

    for (const msg of incoming) {
      const existing = this.messageCache.get(msg.id);
      if (!existing) {
        changed.push(msg);
        continue;
      }

      // Skip if identical content and status
      if (
        existing.contentHash === msg.contentHash &&
        (existing.status === msg.status || (existing.status === "edited" && msg.status === "completed"))
      ) {
        if (force) changed.push(existing);
        continue;
      }

      // Transition from streaming -> completed or edited content update
      const updatedStatus =
        existing.status === "completed" &&
        msg.status === "completed" &&
        existing.contentHash !== msg.contentHash
          ? "edited"
          : msg.status;

      const updated: NormalizedMessage = {
        ...msg,
        createdAt: existing.createdAt,
        status: updatedStatus,
        updatedAt: new Date().toISOString(),
      };
      changed.push(updated);
    }

    return changed;
  }

  /**
   * Never falsely claims complete capture: if we started mid-conversation or
   * the first visible message is an assistant reply, mark as partial.
   */
  private inferCompleteness(messages: NormalizedMessage[]): CaptureCompleteness {
    if (messages.length === 0) return "unknown";
    if (messages[0]?.role !== "user") return "partial";
    return "partial";
  }
}
