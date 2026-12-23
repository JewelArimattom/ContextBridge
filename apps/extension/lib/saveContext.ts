import { generateContextPackage } from "@contextbridge/context-engine";
import type { ActiveTabContext, UserPreferences } from "@contextbridge/shared-types";
import { getDb, listMessagesByConversation, saveContextSnapshot } from "@contextbridge/storage";
import { connectCapture, getActiveTabContext } from "./messaging";

export async function saveActiveContext(tab: ActiveTabContext, preferences: UserPreferences) {
  if (!tab.platform || tab.tabId == null) throw new Error("Open a supported chat first.");
  if (!preferences.enabledPlatforms.includes(tab.platform)) {
    throw new Error("Turn on this provider in Settings → Capture.");
  }
  await connectCapture(tab.tabId, tab.url);
  const response = await chrome.tabs.sendMessage(tab.tabId, { type: "SAVE_VISIBLE_CHAT" }, { frameId: 0 });
  if (!response?.ok) throw new Error(response?.error || "The chat tab did not acknowledge the save.");
  const current = await getActiveTabContext();
  const id = current.conversationId;
  if (!id || current.tabId !== tab.tabId || current.url !== tab.url || response.url !== tab.url) {
    throw new Error("The active chat changed. Reopen ContextBridge and try again.");
  }
  const chat = await getDb().conversations.get(id);
  const project = chat && await getDb().projects.get(chat.projectId);
  if (!project) throw new Error("Could not find the chat's project.");
  // Use the acknowledged page order, omitting stale versions of streamed replies.
  const saved = await listMessagesByConversation(id);
  const byHash = new Map(saved.map(m => [m.contentHash, m]));
  const hashes: string[] = response.hashes;
  const messages = hashes.map(hash => {
    const message = byHash.get(hash);
    if (!message) throw new Error("The chat is still updating. Try again when the reply finishes.");
    return message;
  });
  if (!messages.some(m => !m.excluded)) throw new Error("No messages available to save.");
  const result = await generateContextPackage({
    project, messages, sourcePlatform: tab.platform, sourceConversationId: id,
    destinationPlatform: preferences.defaultDestination,
    compressionMode: "smart", tokenBudget: preferences.defaultTokenBudget,
    redactSecretsByDefault: true,
  });
  await saveContextSnapshot({ projectId: project.id, conversationId: id, pkg: result.package });
  return result;
}
