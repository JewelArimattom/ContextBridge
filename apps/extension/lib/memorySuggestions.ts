import { createMemoryItem } from "@contextbridge/memory-engine";
import { detectSecrets } from "@contextbridge/security";
import type { Conversation, MemoryCategory, NormalizedMessage, UserPreferences } from "@contextbridge/shared-types";
import { getDb, listMessagesByConversation } from "@contextbridge/storage";
import { sha256Hex } from "@contextbridge/utils";

const patterns: [MemoryCategory, RegExp][] = [
  ["user_preference", /\b(?:i prefer|always use|never use|my preference)\b/i],
  ["technical_decision", /\b(?:we decided|we chose|we use|we are using|our stack|let's use)\b/i],
  ["project_fact", /\b(?:my project|our project|we are building|i am building|i'm building|our app|my app)\b/i],
  ["requirement", /\b(?:must|needs? to|should|requires?|i want|build|implement|support)\b/i],
];

export async function suggestMemories(
  chat: Conversation, prefs: UserPreferences, batch?: NormalizedMessage[], db = getDb()
) {
  if (!prefs.autoMemorySuggestions || chat.captureStatus === "excluded" ||
      !prefs.enabledPlatforms.includes(chat.platform) ||
      prefs.excludedConversationIds.some(id => id === chat.id || id === chat.externalId)) return;

  const key = "memory-scan:" + chat.id;
  if (!batch && (await db.preferences.get(key))?.value === chat.updatedAt) return;
  const messages = batch ?? await listMessagesByConversation(chat.id, db);
  const suggestions = new Map<string, ReturnType<typeof createMemoryItem>>();
  for (const message of messages) {
    if (message.excluded || message.role !== "user" || message.status === "streaming") continue;
    for (const line of message.content.replace(/```[\s\S]*?(?:```|$)/g, "").split(/\n|(?<=[.!?])\s+/)) {
      const text = line.trim().replace(/\s+/g, " ");
      if (text.length < 12 || text.length > 320 || text.endsWith("?") || detectSecrets(text).length) continue;
      const category = patterns.find(([, pattern]) => pattern.test(text))?.[0];
      if (!category) continue;
      const id = "mem_auto_" + await sha256Hex(chat.id + "\n" + text.toLowerCase());
      suggestions.set(id, { ...createMemoryItem({
        projectId: chat.projectId, sourceConversationId: chat.id, sourceMessageIds: [message.id],
        content: text, category, status: prefs.requireMemoryApproval ? "candidate" : "active",
      }), id });
      if (suggestions.size >= 8) break;
    }
    if (suggestions.size >= 8) break;
  }

  await db.transaction("rw", [db.conversations, db.memoryItems, db.deletionTombstones, db.preferences], async () => {
    const current = await db.conversations.get(chat.id);
    if (!current) return;
    for (const item of suggestions.values()) {
      if (await db.memoryItems.get(item.id) ||
          await db.deletionTombstones.where("entityId").equals(item.id).count()) continue;
      await db.memoryItems.add({ ...item, projectId: current.projectId });
    }
    if (!batch) await db.preferences.put({ key, value: chat.updatedAt, updatedAt: new Date().toISOString() });
  });
}
