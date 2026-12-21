import { describe, expect, it } from "vitest";
import {
  computeRetryBackoffMs,
  decryptPayload,
  encryptPayload,
  enqueueSyncOperation,
  reconcileRecordVersions,
} from "@contextbridge/sync-engine";

describe("sync-engine", () => {
  it("enqueues idempotent operations and computes capped retry backoff", () => {
    const op = enqueueSyncOperation({
      entityType: "project",
      entityId: "proj_1",
      operation: "upsert",
      payload: { name: "Demo" },
    });
    expect(op.status).toBe("pending");
    expect(op.attempts).toBe(0);
    expect(computeRetryBackoffMs(0, 1000)).toBe(1000);
    expect(computeRetryBackoffMs(3, 1000)).toBe(8000);
    expect(computeRetryBackoffMs(20, 1000)).toBe(300_000);
  });

  it("detects concurrent version conflicts without silently discarding edits", () => {
    const local = {
      id: "m1",
      version: 2,
      updatedAt: "2026-12-19T10:00:00Z",
      data: { content: "local edit" },
    };
    const remoteNewer = {
      id: "m1",
      version: 3,
      updatedAt: "2026-12-19T10:01:00Z",
      data: { content: "remote edit" },
    };
    expect(reconcileRecordVersions(local, remoteNewer).status).toBe("apply_remote");

    const remoteConflict = {
      id: "m1",
      version: 2,
      updatedAt: "2026-12-19T10:02:00Z",
      data: { content: "diverged edit" },
    };
    const res = reconcileRecordVersions(local, remoteConflict);
    expect(res.status).toBe("conflict");
  });

  it("encrypts and decrypts payloads using AES-256-GCM and rejects wrong passphrases", async () => {
    const secretText = "Confidential project architecture decision";
    const envelope = await encryptPayload(secretText, "correct-horse-battery", 10_000);

    expect(envelope.algorithm).toBe("AES-GCM");
    expect(envelope.ciphertextBase64).not.toContain("Confidential");

    const decrypted = await decryptPayload(envelope, "correct-horse-battery");
    expect(decrypted).toBe(secretText);

    await expect(decryptPayload(envelope, "wrong-passphrase")).rejects.toThrow();
  });
});
