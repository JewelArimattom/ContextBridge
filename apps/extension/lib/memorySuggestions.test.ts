import "fake-indexeddb/auto";
import { afterEach, beforeEach, expect, it } from "vitest";
import { NormalizedMessageSchema, createDefaultPreferences } from "@contextbridge/shared-types";
import {
  ContextBridgeDB, createProject, deleteMemoryItem, ensureDefaultInbox, listMemories,
  moveConversation, persistCaptureBatch, updateMemoryStatus,
} from "@contextbridge/storage";
import { suggestMemories } from "./memorySuggestions";

let db: ContextBridgeDB;
const prefs = createDefaultPreferences();
const now = new Date().toISOString();
const message = NormalizedMessageSchema.parse({
  id: "msg", contentHash: "abc", platform: "claude", role: "user",
  conversationId: "demo", content: "Our app must work offline.", markdown: "",
  createdAt: now, updatedAt: now,
});
const capture = () => persistCaptureBatch({
  platform: "claude", externalConversationId: "demo", title: "Demo", url: "https://claude.ai/chat/demo",
  captureStatus: "active", captureCompleteness: "partial", messages: [message],
}, db);

beforeEach(async () => {
  db = new ContextBridgeDB("suggestions-" + Math.random());
  await ensureDefaultInbox(db);
});
afterEach(async () => { await db.delete(); });

it("backfills existing chats once and preserves approvals and deletions across new captures", async () => {
  const { conversation } = await capture();
  await suggestMemories(conversation, prefs, undefined, db);
  const [item] = await listMemories({}, db);
  expect(item).toMatchObject({ status: "candidate", sourceMessageIds: ["msg"] });
  await updateMemoryStatus(item!.id, "active", db);
  const project = await createProject({ name: "Theatre" }, db);
  await moveConversation(conversation.id, project.id, db);
  expect((await capture()).conversation.projectId).toBe(project.id);
  await suggestMemories(conversation, prefs, [message], db);
  expect(await listMemories({}, db)).toMatchObject([{ status: "active", projectId: project.id }]);
  await deleteMemoryItem(item!.id, db);
  await suggestMemories(conversation, prefs, [message], db);
  expect(await listMemories({}, db)).toEqual([]);
});

it("respects exclusions, secrets and suggestion preferences", async () => {
  const { conversation } = await capture();
  await suggestMemories(conversation, { ...prefs, autoMemorySuggestions: false }, [message], db);
  await suggestMemories(conversation, { ...prefs, excludedConversationIds: ["demo"] }, [message], db);
  await suggestMemories(conversation, prefs, [
    { ...message, role: "assistant" }, { ...message, excluded: true },
    { ...message, status: "streaming" }, { ...message, content: "We use sk-abcdefghijklmnopqrstuvwx" },
  ], db);
  expect(await listMemories({}, db)).toEqual([]);
  await suggestMemories(conversation, { ...prefs, requireMemoryApproval: false }, [message], db);
  expect(await listMemories({}, db)).toMatchObject([{ status: "active" }]);
});
