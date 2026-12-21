import type {
  AIPlatform,
  AttachmentMetadata,
  NormalizedMessage,
  PlatformCapability,
  UsageLimitState,
} from "@contextbridge/shared-types";

export interface MessageCaptureEvent {
  type: "added" | "updated" | "removed" | "conversation_changed" | "usage_limit";
  platform: AIPlatform;
  conversationId: string | null;
  messages?: NormalizedMessage[];
  usageLimit?: UsageLimitState;
  isPartialCapture?: boolean;
  timestamp: string;
}

export interface InsertionResult {
  success: boolean;
  method: "textarea" | "contenteditable" | "clipboard_fallback" | "none";
  verified: boolean;
  error?: string;
}

export interface NavigationResult {
  success: boolean;
  url?: string;
  error?: string;
}

export interface AdapterHealth {
  platform: AIPlatform;
  status: "healthy" | "degraded" | "unavailable";
  checks: {
    hostMatched: boolean;
    messageContainerFound: boolean;
    composerFound: boolean;
    conversationIdFound: boolean;
  };
  warnings: string[];
  checkedAt: string;
}

/**
 * Standardized interface for all AI platform adapters (Section 7 of SPECIFICATION.md).
 */
export interface AIPlatformAdapter {
  readonly platformId: AIPlatform;
  readonly displayName: string;

  detectPlatform(): boolean;
  getConversationId(): Promise<string | null>;
  getConversationTitle(): Promise<string | null>;
  getMessages(): Promise<NormalizedMessage[]>;
  observeMessages(callback: (event: MessageCaptureEvent) => void): () => void;
  getComposer(): HTMLElement | null;
  insertContext(context: string): Promise<InsertionResult>;
  detectUsageLimit(): Promise<UsageLimitState>;
  getAttachments(): Promise<AttachmentMetadata[]>;
  getCapabilities(): PlatformCapability;
  getConversationUrl(): string;
  createNewConversation(): Promise<NavigationResult>;
  healthCheck(): Promise<AdapterHealth>;
}
