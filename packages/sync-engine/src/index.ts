import type { SyncOperation } from "@contextbridge/shared-types";
import { generateId } from "@contextbridge/utils";

/**
 * Creates an idempotent offline sync operation ready for the syncQueue table.
 * Cloud synchronization is optional and disabled by default.
 */
export function enqueueSyncOperation(input: {
  entityType: string;
  entityId: string;
  operation: "upsert" | "delete";
  payload?: Record<string, unknown>;
}): SyncOperation {
  const now = new Date().toISOString();
  return {
    id: generateId("sync"),
    entityType: input.entityType,
    entityId: input.entityId,
    operation: input.operation,
    payload: input.payload,
    status: "pending",
    attempts: 0,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Computes exponential backoff delay (capped at 5 minutes) for failed sync retries.
 */
export function computeRetryBackoffMs(attempts: number, baseMs = 1000): number {
  const exp = Math.min(Math.max(0, attempts), 9);
  return Math.min(baseMs * 2 ** exp, 5 * 60 * 1000);
}

export interface VersionedRecord<T = Record<string, unknown>> {
  id: string;
  version: number;
  updatedAt: string;
  data: T;
}

export type ConflictResolution<T> =
  | { status: "apply_remote"; winner: VersionedRecord<T> }
  | { status: "keep_local"; winner: VersionedRecord<T> }
  | {
      status: "conflict";
      local: VersionedRecord<T>;
      remote: VersionedRecord<T>;
      reason: string;
    };

/**
 * Deterministic conflict detector that NEVER silently discards diverging edits.
 */
export function reconcileRecordVersions<T>(
  local: VersionedRecord<T>,
  remote: VersionedRecord<T>
): ConflictResolution<T> {
  if (remote.version > local.version) {
    return { status: "apply_remote", winner: remote };
  }
  if (local.version > remote.version) {
    return { status: "keep_local", winner: local };
  }
  if (local.updatedAt === remote.updatedAt) {
    return { status: "keep_local", winner: local };
  }
  return {
    status: "conflict",
    local,
    remote,
    reason: `Concurrent modification at version ${local.version} (local: ${local.updatedAt}, remote: ${remote.updatedAt}).`,
  };
}

export interface EncryptedEnvelope {
  algorithm: "AES-GCM";
  keyLength: 256;
  kdf: "PBKDF2";
  iterations: number;
  saltBase64: string;
  ivBase64: string;
  ciphertextBase64: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let binary = "";
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  if (typeof Buffer !== "undefined") {
    const buf = Buffer.from(b64, "base64");
    const out = new Uint8Array(new ArrayBuffer(buf.length));
    out.set(buf);
    return out;
  }
  const binary = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey(
    "raw",
    enc.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return globalThis.crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

/**
 * Optional client-side authenticated encryption (AES-256-GCM + PBKDF2-SHA256).
 * The server never receives the passphrase or plaintext.
 */
export async function encryptPayload(
  plaintext: string,
  passphrase: string,
  iterations = 100_000
): Promise<EncryptedEnvelope> {
  if (!passphrase || passphrase.length < 8) {
    throw new Error("Encryption passphrase must be at least 8 characters.");
  }
  const salt = new Uint8Array(new ArrayBuffer(16));
  globalThis.crypto.getRandomValues(salt);
  const iv = new Uint8Array(new ArrayBuffer(12));
  globalThis.crypto.getRandomValues(iv);

  const key = await deriveAesKey(passphrase, salt, iterations);
  const encoded = new TextEncoder().encode(plaintext);
  const cipherBuffer = await globalThis.crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoded
  );

  return {
    algorithm: "AES-GCM",
    keyLength: 256,
    kdf: "PBKDF2",
    iterations,
    saltBase64: bytesToBase64(salt),
    ivBase64: bytesToBase64(iv),
    ciphertextBase64: bytesToBase64(new Uint8Array(cipherBuffer)),
  };
}

export async function decryptPayload(
  envelope: EncryptedEnvelope,
  passphrase: string
): Promise<string> {
  const salt = base64ToBytes(envelope.saltBase64);
  const iv = base64ToBytes(envelope.ivBase64);
  const ciphertext = base64ToBytes(envelope.ciphertextBase64);

  const key = await deriveAesKey(passphrase, salt, envelope.iterations);
  const plainBuffer = await globalThis.crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    key,
    ciphertext
  );
  return new TextDecoder().decode(plainBuffer);
}
