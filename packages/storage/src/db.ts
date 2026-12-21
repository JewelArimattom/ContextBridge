import Dexie, { type EntityTable } from "dexie";
import {
  DEFAULT_INBOX_PROJECT_ID,
  type AttachmentMetadata,
  type AuditEvent,
  type CodeArtifact,
  type ContextSnapshot,
  type Conversation,
  type DeletionTombstone,
  type EmbeddingRecord,
  type MemoryItem,
  type NormalizedMessage,
  type PreferenceRecord,
  type Project,
  type SyncOperation,
  type TransferRecord,
} from "@contextbridge/shared-types";

export const DB_NAME = "contextbridge_db";

export class ContextBridgeDB extends Dexie {
  projects!: EntityTable<Project, "id">;
  conversations!: EntityTable<Conversation, "id">;
  messages!: EntityTable<NormalizedMessage, "id">;
  contextSnapshots!: EntityTable<ContextSnapshot, "id">;
  memoryItems!: EntityTable<MemoryItem, "id">;
  transfers!: EntityTable<TransferRecord, "id">;
  attachments!: EntityTable<AttachmentMetadata, "id">;
  codeArtifacts!: EntityTable<CodeArtifact, "id">;
  embeddings!: EntityTable<EmbeddingRecord, "id">;
  preferences!: EntityTable<PreferenceRecord, "key">;
  syncQueue!: EntityTable<SyncOperation, "id">;
  deletionTombstones!: EntityTable<DeletionTombstone, "id">;
  auditEvents!: EntityTable<AuditEvent, "id">;

  constructor(name = DB_NAME) {
    super(name);

    this.version(1).stores({
      projects: "id, name, archivedAt, pinned, updatedAt, *tags",
      conversations:
        "id, externalId, projectId, platform, captureStatus, updatedAt, createdAt",
      messages:
        "id, conversationId, [conversationId+createdAt], role, contentHash, externalId, parentMessageId, branchId",
      contextSnapshots: "id, projectId, conversationId, version, createdAt",
      memoryItems: "id, projectId, category, status, importance, updatedAt, pinned",
      transfers:
        "id, sourceConversationId, destinationConversationId, sourcePlatform, destinationPlatform, transferStatus, createdAt",
      attachments: "id, projectId, conversationId, messageId, availabilityStatus",
      codeArtifacts:
        "id, projectId, conversationId, language, filePath, contentHash, updatedAt",
      embeddings: "id, entityType, entityId, projectId, modelId",
      preferences: "key, updatedAt",
      syncQueue: "id, entityType, entityId, operation, status, createdAt",
      deletionTombstones: "id, entityType, entityId, deletedAt",
      auditEvents: "id, eventType, entityType, entityId, createdAt",
    });
  }
}

let singletonDb: ContextBridgeDB | null = null;

export function getDb(): ContextBridgeDB {
  if (!singletonDb) {
    singletonDb = new ContextBridgeDB();
  }
  return singletonDb;
}

/**
 * Ensures the default Inbox project exists for unassigned conversations.
 */
export async function ensureDefaultInbox(db: ContextBridgeDB = getDb()): Promise<Project> {
  const existing = await db.projects.get(DEFAULT_INBOX_PROJECT_ID);
  if (existing) return existing;

  const now = new Date().toISOString();
  const inbox: Project = {
    id: DEFAULT_INBOX_PROJECT_ID,
    name: "Inbox",
    description: "Default workspace for unassigned AI conversations.",
    tags: ["default"],
    pinned: true,
    isDefaultInbox: true,
    createdAt: now,
    updatedAt: now,
    archivedAt: null,
    settings: {
      instructions: "",
      technologyStack: [],
      defaultCompressionMode: "smart",
      defaultTokenBudget: 8000,
      cloudSyncEnabled: false,
    },
  };
  await db.projects.put(inbox);
  return inbox;
}

export interface StorageStats {
  projects: number;
  conversations: number;
  messages: number;
  contextSnapshots: number;
  memoryItems: number;
  transfers: number;
  codeArtifacts: number;
  attachments: number;
  auditEvents: number;
  estimatedBytesUsed?: number;
  estimatedQuotaBytes?: number;
}

export async function getStorageStats(
  db: ContextBridgeDB = getDb()
): Promise<StorageStats> {
  const [
    projects,
    conversations,
    messages,
    contextSnapshots,
    memoryItems,
    transfers,
    codeArtifacts,
    attachments,
    auditEvents,
  ] = await Promise.all([
    db.projects.count(),
    db.conversations.count(),
    db.messages.count(),
    db.contextSnapshots.count(),
    db.memoryItems.count(),
    db.transfers.count(),
    db.codeArtifacts.count(),
    db.attachments.count(),
    db.auditEvents.count(),
  ]);

  let estimatedBytesUsed: number | undefined;
  let estimatedQuotaBytes: number | undefined;

  if (typeof navigator !== "undefined" && navigator.storage?.estimate) {
    try {
      const estimate = await navigator.storage.estimate();
      estimatedBytesUsed = estimate.usage;
      estimatedQuotaBytes = estimate.quota;
    } catch {
      // Ignore storage estimate failures in restricted contexts
    }
  }

  return {
    projects,
    conversations,
    messages,
    contextSnapshots,
    memoryItems,
    transfers,
    codeArtifacts,
    attachments,
    auditEvents,
    estimatedBytesUsed,
    estimatedQuotaBytes,
  };
}

export async function clearAllLocalData(
  db: ContextBridgeDB = getDb()
): Promise<void> {
  await db.transaction(
    "rw",
    [
      db.projects,
      db.conversations,
      db.messages,
      db.contextSnapshots,
      db.memoryItems,
      db.transfers,
      db.attachments,
      db.codeArtifacts,
      db.embeddings,
      db.syncQueue,
      db.deletionTombstones,
      db.auditEvents,
    ],
    async () => {
      await Promise.all([
        db.projects.clear(),
        db.conversations.clear(),
        db.messages.clear(),
        db.contextSnapshots.clear(),
        db.memoryItems.clear(),
        db.transfers.clear(),
        db.attachments.clear(),
        db.codeArtifacts.clear(),
        db.embeddings.clear(),
        db.syncQueue.clear(),
        db.deletionTombstones.clear(),
        db.auditEvents.clear(),
      ]);
    }
  );
  await ensureDefaultInbox(db);
}
