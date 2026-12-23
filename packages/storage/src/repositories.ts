import {
  DEFAULT_INBOX_PROJECT_ID,
  ProjectSchema,
  type AttachmentMetadata,
  type AuditEvent,
  type CodeArtifact,
  type ContextPackage,
  type ContextSnapshot,
  type Conversation,
  type MemoryItem,
  type NormalizedMessage,
  type Project,
  type TransferRecord,
} from "@contextbridge/shared-types";
import { generateId, sha256Hex } from "@contextbridge/utils";
import { getDb, type ContextBridgeDB } from "./db";

export async function logAuditEvent(
  eventType: string,
  options?: {
    entityType?: string;
    entityId?: string;
    metadata?: Record<string, string | number | boolean>;
  },
  db: ContextBridgeDB = getDb()
): Promise<AuditEvent> {
  const event: AuditEvent = {
    id: generateId("aud"),
    eventType,
    entityType: options?.entityType,
    entityId: options?.entityId,
    metadata: options?.metadata ?? {},
    createdAt: new Date().toISOString(),
  };
  await db.auditEvents.put(event);
  return event;
}

export async function createProject(
  input: {
    name: string;
    description?: string;
    tags?: string[];
    technologyStack?: string[];
    instructions?: string;
  },
  db: ContextBridgeDB = getDb()
): Promise<Project> {
  const now = new Date().toISOString();
  const project = ProjectSchema.parse({
    id: generateId("proj"),
    name: input.name.trim(),
    description: input.description?.trim() ?? "",
    tags: input.tags ?? [],
    pinned: false,
    isDefaultInbox: false,
    createdAt: now,
    updatedAt: now,
    archivedAt: null,
    settings: {
      instructions: input.instructions ?? "",
      technologyStack: input.technologyStack ?? [],
      defaultCompressionMode: "smart",
      defaultTokenBudget: 8000,
      cloudSyncEnabled: false,
    },
  });

  await db.projects.put(project);
  await logAuditEvent("project.created", { entityType: "project", entityId: project.id }, db);
  return project;
}

export async function listProjects(
  options?: { includeArchived?: boolean },
  db: ContextBridgeDB = getDb()
): Promise<Project[]> {
  const all = await db.projects.orderBy("updatedAt").reverse().toArray();
  const filtered = options?.includeArchived
    ? all
    : all.filter((p) => p.archivedAt === null);
  return filtered.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export async function moveConversation(
  conversationId: string, projectId: string, db: ContextBridgeDB = getDb()
): Promise<void> {
  await db.transaction("rw", [
    db.projects, db.conversations, db.memoryItems, db.codeArtifacts, db.attachments,
  ], async () => {
    const chat = await db.conversations.get(conversationId);
    const project = await db.projects.get(projectId);
    if (!chat || !project || project.archivedAt) throw new Error("Chat or project unavailable. Refresh and try again.");
    if (chat.projectId === projectId) return;
    const updatedAt = new Date().toISOString();
    await db.conversations.update(conversationId, { projectId, updatedAt });
    await db.memoryItems.where("projectId").equals(chat.projectId)
      .filter(m => m.sourceConversationId === conversationId && m.scope === "project")
      .modify({ projectId, updatedAt });
    await db.codeArtifacts.where("conversationId").equals(conversationId).modify({ projectId });
    await db.attachments.where("conversationId").equals(conversationId).modify({ projectId });
    await db.projects.update(projectId, { updatedAt });
  });
}

export async function deleteProject(
  projectId: string,
  db: ContextBridgeDB = getDb()
): Promise<void> {
  if (projectId === DEFAULT_INBOX_PROJECT_ID) {
    throw new Error("The default Inbox project cannot be deleted.");
  }

  await db.transaction(
    "rw",
    [db.projects, db.conversations, db.memoryItems, db.deletionTombstones, db.auditEvents, db.codeArtifacts, db.attachments],
    async () => {
      const now = new Date().toISOString();
      await db.conversations
        .where("projectId")
        .equals(projectId)
        .modify({ projectId: DEFAULT_INBOX_PROJECT_ID, updatedAt: now });
      await db.codeArtifacts.where("projectId").equals(projectId).modify({ projectId: DEFAULT_INBOX_PROJECT_ID });
      await db.attachments.where("projectId").equals(projectId).modify({ projectId: DEFAULT_INBOX_PROJECT_ID });
      const memories = db.memoryItems.where("projectId").equals(projectId);
      for (const id of await memories.primaryKeys()) {
        await db.deletionTombstones.put({ id: generateId("tomb"), entityType: "memory", entityId: id, deletedAt: now });
      }
      await memories.delete();
      await db.projects.delete(projectId);
      await db.deletionTombstones.put({
        id: generateId("tomb"),
        entityType: "project",
        entityId: projectId,
        deletedAt: now,
      });
      await logAuditEvent(
        "project.deleted",
        { entityType: "project", entityId: projectId },
        db
      );
    }
  );
}

export async function listConversations(
  options?: { projectId?: string; limit?: number },
  db: ContextBridgeDB = getDb()
): Promise<Conversation[]> {
  let items = options?.projectId
    ? await db.conversations.where("projectId").equals(options.projectId).toArray()
    : await db.conversations.toArray();
  items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  if (options?.limit) {
    items = items.slice(0, options.limit);
  }
  return items;
}

export async function upsertConversation(
  conversation: Conversation,
  db: ContextBridgeDB = getDb()
): Promise<void> {
  await db.conversations.put(conversation);
}

/**
 * Incrementally persists captured messages and updates conversation counters inside a transaction.
 * Prevents duplicate message records and preserves original createdAt timestamps on updates.
 */
export async function persistCaptureBatch(
  batch: {
    platform: Conversation["platform"];
    externalConversationId: string | null;
    title: string | null;
    url: string;
    messages: NormalizedMessage[];
    captureStatus: Conversation["captureStatus"];
    captureCompleteness: Conversation["captureCompleteness"];
    projectId?: string;
  },
  db: ContextBridgeDB = getDb()
): Promise<{ conversation: Conversation; savedCount: number }> {
  const now = new Date().toISOString();
  // Web Crypto can outlive an otherwise idle IndexedDB transaction.
  const codeHashes = new Map<string, string>();
  const snippets = new Set(batch.messages.flatMap(msg => msg.codeBlocks.map(cb => cb.code)));
  await Promise.all(Array.from(snippets, async code => {
    if (code.trim()) codeHashes.set(code, await sha256Hex(code));
  }));
  const internalConvId = batch.externalConversationId
    ? `conv_${batch.platform}_${batch.externalConversationId}`
    : `conv_${batch.platform}_session`;

  return db.transaction(
    "rw",
    [db.conversations, db.messages, db.codeArtifacts, db.attachments],
    async () => {
      const existingConv = await db.conversations.get(internalConvId);
      const targetProjectId =
        existingConv?.projectId ?? batch.projectId ?? DEFAULT_INBOX_PROJECT_ID;
      let savedCount = 0;

      // Provider IDs can be local to a chat. Keep existing keys for old
      // databases and scope collisions, including parents outside this delta.
      const keys = new Map<string, string>();
      const resolveKey = async (id: string) => {
        const cached = keys.get(id);
        if (cached) return cached;
        const scoped = JSON.stringify([internalConvId, id]);
        const owner = await db.messages.get(id);
        const key = (owner && owner.conversationId !== internalConvId) ||
          (!owner && await db.messages.get(scoped)) ? scoped : id;
        keys.set(id, key);
        return key;
      };

      for (const msg of batch.messages) {
        const normalized: NormalizedMessage = {
          ...msg,
          id: await resolveKey(msg.id),
          parentMessageId: msg.parentMessageId ? await resolveKey(msg.parentMessageId) : undefined,
          conversationId: internalConvId,
        };
        const existingMsg = await db.messages.get(normalized.id);
        if (existingMsg) {
          if (
            existingMsg.contentHash === normalized.contentHash &&
            existingMsg.status === normalized.status
          ) {
            continue;
          }
          await db.messages.put({
            ...normalized,
            createdAt: existingMsg.createdAt,
            updatedAt: now,
          });
        } else {
          await db.messages.put(normalized);
        }

        // Index code artifacts from captured message
        for (const cb of normalized.codeBlocks) {
          if (!cb.code.trim()) continue;
          const codeHash = codeHashes.get(cb.code)!;
          await db.codeArtifacts.put({
            id: `art_${normalized.id}_${codeHash.slice(0, 8)}`,
            projectId: targetProjectId,
            conversationId: internalConvId,
            messageId: normalized.id,
            filePath: cb.filePath,
            language: cb.language,
            kind: cb.kind,
            code: cb.code,
            contentHash: codeHash,
            version: 1,
            pinned: false,
            createdAt: now,
            updatedAt: now,
          });
        }

        // Index attachment metadata (never fakes inaccessible file contents)
        for (const att of normalized.attachments) {
          await db.attachments.put({
            ...att,
            projectId: targetProjectId,
            conversationId: internalConvId,
            messageId: normalized.id,
          });
        }

        savedCount += 1;
      }

      const allMessages = await db.messages
        .where("conversationId")
        .equals(internalConvId)
        .toArray();
      const totalTokens = allMessages.reduce(
        (sum, m) => sum + (m.tokenEstimate ?? 0),
        0
      );

      const conversation: Conversation = {
        id: internalConvId,
        externalId: batch.externalConversationId ?? existingConv?.externalId,
        projectId: targetProjectId,
        parentConversationId: existingConv?.parentConversationId,
        platform: batch.platform,
        title:
          batch.title?.trim() ||
          existingConv?.title ||
          `${batch.platform} conversation`,
        url: batch.url || existingConv?.url || "",
        model: existingConv?.model,
        captureStatus: batch.captureStatus,
        captureCompleteness: batch.captureCompleteness,
        messageCount: allMessages.length,
        tokenEstimate: totalTokens,
        createdAt: existingConv?.createdAt ?? now,
        updatedAt: now,
      };

      await db.conversations.put(conversation);
      return { conversation, savedCount };
    }
  );
}

export async function listMessagesByConversation(
  conversationId: string,
  db: ContextBridgeDB = getDb()
): Promise<NormalizedMessage[]> {
  const rows = await db.messages
    .where("[conversationId+createdAt]")
    .between([conversationId, ""], [conversationId, "\uffff"])
    .toArray();
  // Observed timestamps can tie or reflect when an older turn scrolled into view.
  const positions = rows.map(m => m.metadata.position);
  if (positions.every(Number.isInteger) && new Set(positions).size === rows.length) {
    rows.sort((a, b) => Number(a.metadata.position) - Number(b.metadata.position));
  }
  return rows;
}

export async function listMemories(
  options?: { projectId?: string; includeDeleted?: boolean },
  db: ContextBridgeDB = getDb()
): Promise<MemoryItem[]> {
  let items = options?.projectId
    ? await db.memoryItems.where("projectId").equals(options.projectId).toArray()
    : await db.memoryItems.toArray();
  if (!options?.includeDeleted) {
    items = items.filter((m) => m.status !== "deleted");
  }
  return items.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export async function upsertMemoryItem(
  item: MemoryItem,
  db: ContextBridgeDB = getDb()
): Promise<MemoryItem> {
  const next: MemoryItem = { ...item, updatedAt: new Date().toISOString() };
  await db.memoryItems.put(next);
  await logAuditEvent(
    "memory.upserted",
    { entityType: "memory", entityId: next.id },
    db
  );
  return next;
}

export async function updateMemoryStatus(
  id: string,
  status: MemoryItem["status"],
  db: ContextBridgeDB = getDb()
): Promise<void> {
  const existing = await db.memoryItems.get(id);
  if (!existing) return;
  await db.memoryItems.put({
    ...existing,
    status,
    updatedAt: new Date().toISOString(),
  });
}

export async function toggleMemoryPin(
  id: string,
  db: ContextBridgeDB = getDb()
): Promise<void> {
  const existing = await db.memoryItems.get(id);
  if (!existing) return;
  await db.memoryItems.put({
    ...existing,
    pinned: !existing.pinned,
    updatedAt: new Date().toISOString(),
  });
}

export async function deleteMemoryItem(
  id: string,
  db: ContextBridgeDB = getDb()
): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction("rw", [db.memoryItems, db.deletionTombstones], async () => {
    await db.memoryItems.delete(id);
    await db.deletionTombstones.put({
      id: generateId("tomb"),
      entityType: "memory",
      entityId: id,
      deletedAt: now,
    });
  });
}

export async function listCodeArtifacts(
  options?: { projectId?: string; limit?: number },
  db: ContextBridgeDB = getDb()
): Promise<CodeArtifact[]> {
  let items = options?.projectId
    ? await db.codeArtifacts.where("projectId").equals(options.projectId).toArray()
    : await db.codeArtifacts.toArray();
  items.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
  return options?.limit ? items.slice(0, options.limit) : items;
}

export async function listAttachments(
  options?: { projectId?: string },
  db: ContextBridgeDB = getDb()
): Promise<AttachmentMetadata[]> {
  const items = options?.projectId
    ? await db.attachments.where("projectId").equals(options.projectId).toArray()
    : await db.attachments.toArray();
  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function listTransfers(
  limit = 50,
  db: ContextBridgeDB = getDb()
): Promise<TransferRecord[]> {
  const items = await db.transfers.orderBy("createdAt").reverse().limit(limit).toArray();
  return items;
}

export async function recordTransfer(
  input: Omit<TransferRecord, "id" | "createdAt">,
  db: ContextBridgeDB = getDb()
): Promise<TransferRecord> {
  const record: TransferRecord = {
    ...input,
    id: generateId("tr"),
    createdAt: new Date().toISOString(),
  };
  await db.transfers.put(record);
  await logAuditEvent(
    "transfer.created",
    {
      entityType: "transfer",
      entityId: record.id,
      metadata: {
        sourcePlatform: record.sourcePlatform,
        destinationPlatform: record.destinationPlatform,
      },
    },
    db
  );
  return record;
}

export async function updateTransferStatus(
  transferId: string,
  status: TransferRecord["transferStatus"],
  options?: { error?: string; destinationConversationId?: string },
  db: ContextBridgeDB = getDb()
): Promise<void> {
  const existing = await db.transfers.get(transferId);
  if (!existing) return;
  const isTerminal =
    status === "inserted" ||
    status === "user_submitted" ||
    status === "linked" ||
    status === "failed" ||
    status === "cancelled";

  await db.transfers.put({
    ...existing,
    transferStatus: status,
    error: options?.error,
    destinationConversationId:
      options?.destinationConversationId ?? existing.destinationConversationId,
    completedAt: isTerminal ? new Date().toISOString() : existing.completedAt,
  });
}

export async function saveContextSnapshot(
  input: {
    projectId: string;
    conversationId: string;
    pkg: ContextPackage;
  },
  db: ContextBridgeDB = getDb()
): Promise<ContextSnapshot> {
  const existing = await db.contextSnapshots
    .where("conversationId")
    .equals(input.conversationId)
    .toArray();
  const nextVersion = existing.reduce((max, s) => Math.max(max, s.version), 0) + 1;
  const snapshot: ContextSnapshot = {
    id: generateId("snap"),
    projectId: input.projectId,
    conversationId: input.conversationId,
    version: nextVersion,
    summary: input.pkg.context.summary,
    structuredContext: input.pkg,
    sourceMessageIds: input.pkg.metadata.sourceMessageIds,
    tokenEstimate: input.pkg.metadata.optimizedTokenEstimate,
    createdAt: new Date().toISOString(),
  };
  await db.contextSnapshots.put(snapshot);
  await logAuditEvent(
    "snapshot.created",
    { entityType: "snapshot", entityId: snapshot.id },
    db
  );
  return snapshot;
}

export async function listContextSnapshots(
  options?: { projectId?: string; conversationId?: string },
  db: ContextBridgeDB = getDb()
): Promise<ContextSnapshot[]> {
  let items: ContextSnapshot[];
  if (options?.conversationId) {
    items = await db.contextSnapshots
      .where("conversationId")
      .equals(options.conversationId)
      .toArray();
  } else if (options?.projectId) {
    items = await db.contextSnapshots
      .where("projectId")
      .equals(options.projectId)
      .toArray();
  } else {
    items = await db.contextSnapshots.toArray();
  }
  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function exportAllLocalData(db: ContextBridgeDB = getDb()) {
  const [
    projects,
    conversations,
    messages,
    contextSnapshots,
    memoryItems,
    transfers,
    codeArtifacts,
    attachments,
  ] = await Promise.all([
    db.projects.toArray(),
    db.conversations.toArray(),
    db.messages.toArray(),
    db.contextSnapshots.toArray(),
    db.memoryItems.toArray(),
    db.transfers.toArray(),
    db.codeArtifacts.toArray(),
    db.attachments.toArray(),
  ]);

  return {
    exportFormat: "contextbridge-backup",
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    data: {
      projects,
      conversations,
      messages,
      contextSnapshots,
      memoryItems,
      transfers,
      codeArtifacts,
      attachments,
    },
  };
}
