import type { TransferStatus } from "@contextbridge/shared-types";

/**
 * Valid state transitions for the cross-platform transfer workflow
 * (Section 16 of SPECIFICATION.md).
 */
export const TRANSFER_TRANSITIONS: Record<
  TransferStatus,
  readonly TransferStatus[]
> = {
  idle: ["preparing", "cancelled"],
  preparing: ["extracting", "failed", "cancelled"],
  extracting: ["compressing", "failed", "cancelled"],
  compressing: ["review_required", "failed", "cancelled"],
  review_required: ["approved", "cancelled", "failed"],
  approved: ["opening_destination", "cancelled", "failed"],
  opening_destination: ["waiting_for_composer", "failed", "cancelled"],
  waiting_for_composer: ["inserting", "failed", "cancelled"],
  inserting: ["inserted", "failed", "cancelled"],
  inserted: ["user_submitted", "linked", "failed"],
  user_submitted: ["linked"],
  linked: [],
  failed: ["idle", "approved", "opening_destination"],
  cancelled: ["idle"],
};

export function canTransitionTransfer(
  from: TransferStatus,
  to: TransferStatus
): boolean {
  return TRANSFER_TRANSITIONS[from].includes(to);
}

export class InvalidTransferTransitionError extends Error {
  constructor(from: TransferStatus, to: TransferStatus) {
    super(`Invalid transfer state transition: ${from} -> ${to}`);
    this.name = "InvalidTransferTransitionError";
  }
}

export interface TransferHistoryEntry {
  status: TransferStatus;
  timestamp: string;
  note?: string;
}

/**
 * Stateful transfer controller enforcing explicit review/approval before insertion.
 */
export class TransferStateMachine {
  private status: TransferStatus = "idle";
  private error?: string;
  private readonly history: TransferHistoryEntry[] = [];

  constructor(initial: TransferStatus = "idle") {
    this.status = initial;
    this.history.push({ status: initial, timestamp: new Date().toISOString() });
  }

  public getStatus(): TransferStatus {
    return this.status;
  }

  public getError(): string | undefined {
    return this.error;
  }

  public getHistory(): readonly TransferHistoryEntry[] {
    return this.history;
  }

  public transition(to: TransferStatus, note?: string): TransferStatus {
    if (!canTransitionTransfer(this.status, to)) {
      throw new InvalidTransferTransitionError(this.status, to);
    }
    this.status = to;
    if (to === "failed") {
      this.error = note;
    } else if (to === "idle") {
      this.error = undefined;
    }
    this.history.push({
      status: to,
      timestamp: new Date().toISOString(),
      note,
    });
    return this.status;
  }

  public fail(reason: string): TransferStatus {
    if (canTransitionTransfer(this.status, "failed")) {
      return this.transition("failed", reason);
    }
    this.status = "failed";
    this.error = reason;
    this.history.push({
      status: "failed",
      timestamp: new Date().toISOString(),
      note: reason,
    });
    return this.status;
  }

  public cancel(reason = "Cancelled by user"): TransferStatus {
    return this.transition("cancelled", reason);
  }
}

export interface ExecuteTransferDeps {
  openDestinationTab: () => Promise<{ ok: boolean; error?: string }>;
  waitForComposer: (timeoutMs: number) => Promise<{ ok: boolean; error?: string }>;
  insertContext: (
    prompt: string
  ) => Promise<{ success: boolean; verified: boolean; error?: string }>;
  onStatusChange?: (status: TransferStatus, note?: string) => void | Promise<void>;
  composerTimeoutMs?: number;
  maxRetries?: number;
}

export interface ExecuteTransferResult {
  status: TransferStatus;
  inserted: boolean;
  verified: boolean;
  requiresManualCopy: boolean;
  error?: string;
}

/**
 * Executes an ALREADY-APPROVED transfer with timeout, retry, and manual-copy fallback.
 * Never skips approval and never auto-submits the destination message.
 */
export async function executeApprovedTransfer(
  machine: TransferStateMachine,
  prompt: string,
  deps: ExecuteTransferDeps
): Promise<ExecuteTransferResult> {
  if (machine.getStatus() !== "approved") {
    return {
      status: machine.getStatus(),
      inserted: false,
      verified: false,
      requiresManualCopy: true,
      error: "Transfer must be explicitly approved before executing.",
    };
  }

  const notify = async (status: TransferStatus, note?: string) => {
    machine.transition(status, note);
    await deps.onStatusChange?.(status, note);
  };

  try {
    await notify("opening_destination");
    const tabResult = await deps.openDestinationTab();
    if (!tabResult.ok) {
      throw new Error(tabResult.error || "Failed to open destination AI tab.");
    }

    await notify("waiting_for_composer");
    const composerResult = await deps.waitForComposer(
      deps.composerTimeoutMs ?? 12000
    );
    if (!composerResult.ok) {
      throw new Error(
        composerResult.error || "Destination message composer did not become ready."
      );
    }

    await notify("inserting");
    const maxRetries = Math.max(0, deps.maxRetries ?? 1);
    let lastError = "Insertion failed.";

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      const insertRes = await deps.insertContext(prompt);
      if (insertRes.success && insertRes.verified) {
        await notify("inserted");
        return {
          status: "inserted",
          inserted: true,
          verified: true,
          requiresManualCopy: false,
        };
      }
      lastError = insertRes.error || lastError;
    }

    throw new Error(lastError);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Transfer failed.";
    machine.fail(message);
    await deps.onStatusChange?.("failed", message);
    return {
      status: "failed",
      inserted: false,
      verified: false,
      requiresManualCopy: true,
      error: message,
    };
  }
}
