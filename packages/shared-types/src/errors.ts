/**
 * Standardized error taxonomy (Section 35 of SPECIFICATION.md)
 */
export type ContextBridgeErrorCode =
  | "UNSUPPORTED_PLATFORM"
  | "ADAPTER_FAILURE"
  | "CONVERSATION_UNAVAILABLE"
  | "PARTIAL_CAPTURE"
  | "COMPOSER_UNAVAILABLE"
  | "TRANSFER_TIMEOUT"
  | "CONTEXT_BUDGET_EXCEEDED"
  | "LOCAL_DATABASE_FAILURE"
  | "STORAGE_QUOTA_EXCEEDED"
  | "MODEL_DOWNLOAD_FAILURE"
  | "LOCAL_INFERENCE_FAILURE"
  | "AUTHENTICATION_FAILURE"
  | "SYNC_CONFLICT"
  | "ATTACHMENT_UNAVAILABLE"
  | "INVALID_IMPORT"
  | "NETWORK_FAILURE"
  | "INVALID_MESSAGE";

export class ContextBridgeError extends Error {
  public readonly code: ContextBridgeErrorCode;
  public readonly recoverable: boolean;
  public readonly details?: Record<string, unknown>;

  constructor(
    code: ContextBridgeErrorCode,
    message: string,
    options?: {
      recoverable?: boolean;
      cause?: unknown;
      details?: Record<string, unknown>;
    }
  ) {
    super(message, { cause: options?.cause });
    this.name = "ContextBridgeError";
    this.code = code;
    this.recoverable = options?.recoverable ?? true;
    this.details = options?.details;
  }
}

export function isContextBridgeError(err: unknown): err is ContextBridgeError {
  return err instanceof ContextBridgeError;
}
