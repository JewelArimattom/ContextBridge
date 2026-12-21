import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import {
  InvalidTransferTransitionError,
  TransferStateMachine,
  executeApprovedTransfer,
} from "@contextbridge/transfer-engine";
import {
  ContextBridgeDB,
  ensureDefaultInbox,
  listTransfers,
  recordTransfer,
  updateTransferStatus,
} from "@contextbridge/storage";

describe("transfer-engine", () => {
  it("enforces valid transfer state transitions and blocks skipping approval", () => {
    const sm = new TransferStateMachine("idle");
    expect(() => sm.transition("inserting")).toThrow(InvalidTransferTransitionError);

    sm.transition("preparing");
    sm.transition("extracting");
    sm.transition("compressing");
    sm.transition("review_required");
    sm.transition("approved");
    expect(sm.getStatus()).toBe("approved");
  });

  it("refuses to execute an unapproved transfer", async () => {
    const sm = new TransferStateMachine("review_required");
    const res = await executeApprovedTransfer(sm, "prompt", {
      openDestinationTab: async () => ({ ok: true }),
      waitForComposer: async () => ({ ok: true }),
      insertContext: async () => ({ success: true, verified: true }),
    });
    expect(res.inserted).toBe(false);
    expect(res.requiresManualCopy).toBe(true);
    expect(res.error).toContain("explicitly approved");
  });

  it("retries insertion and succeeds cleanly when composer accepts text", async () => {
    const sm = new TransferStateMachine("idle");
    sm.transition("preparing");
    sm.transition("extracting");
    sm.transition("compressing");
    sm.transition("review_required");
    sm.transition("approved");

    let attempts = 0;
    const states: string[] = [];
    const res = await executeApprovedTransfer(sm, "hello context", {
      openDestinationTab: async () => ({ ok: true }),
      waitForComposer: async () => ({ ok: true }),
      insertContext: async () => {
        attempts += 1;
        return attempts === 1
          ? { success: false, verified: false, error: "busy" }
          : { success: true, verified: true };
      },
      onStatusChange: (status) => {
        states.push(status);
      },
      maxRetries: 1,
    });

    expect(res.inserted).toBe(true);
    expect(res.verified).toBe(true);
    expect(res.requiresManualCopy).toBe(false);
    expect(attempts).toBe(2);
    expect(states).toEqual([
      "opening_destination",
      "waiting_for_composer",
      "inserting",
      "inserted",
    ]);
  });

  it("falls back to manual copy when insertion fails and records status in Dexie", async () => {
    const db = new ContextBridgeDB(`cb_tr_${Math.random().toString(36).slice(2)}`);
    await ensureDefaultInbox(db);
    try {
      const record = await recordTransfer(
        {
          sourceConversationId: "conv_1",
          sourcePlatform: "chatgpt",
          destinationPlatform: "claude",
          compressionMode: "smart",
          transferStatus: "approved",
          tokenEstimate: 450,
        },
        db
      );

      const sm = new TransferStateMachine("approved");
      const res = await executeApprovedTransfer(sm, "hello", {
        openDestinationTab: async () => ({ ok: true }),
        waitForComposer: async () => ({ ok: false, error: "Composer timed out" }),
        insertContext: async () => ({ success: false, verified: false }),
        onStatusChange: async (status, note) => {
          await updateTransferStatus(record.id, status, { error: note }, db);
        },
      });

      expect(res.status).toBe("failed");
      expect(res.requiresManualCopy).toBe(true);

      const history = await listTransfers(10, db);
      expect(history).toHaveLength(1);
      expect(history[0]?.transferStatus).toBe("failed");
      expect(history[0]?.error).toBe("Composer timed out");
    } finally {
      await db.delete();
    }
  });
});
