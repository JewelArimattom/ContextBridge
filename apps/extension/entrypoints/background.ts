import {
  PLATFORM_CAPABILITIES,
  type ActiveTabContext,
  type CaptureStatus,
} from "@contextbridge/shared-types";
import { validateExtensionMessage } from "@contextbridge/security";
import {
  ensureDefaultInbox,
  getDb,
  loadPreferences,
  persistCaptureBatch,
  recordTransfer,
  updateTransferStatus,
} from "@contextbridge/storage";
import {
  TransferStateMachine,
  executeApprovedTransfer,
} from "@contextbridge/transfer-engine";
import { detectPlatformFromUrl } from "@contextbridge/utils";
import { suggestMemories } from "@/lib/memorySuggestions";



async function resolveActiveTabContext(): Promise<ActiveTabContext> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url ?? "";
  const platform = detectPlatformFromUrl(url);

  let matchedConversationTitle: string | undefined;
  let matchedConversationId: string | undefined;
  let messageCount = 0;
  let tokenEstimate = 0;

  let captureStatus: CaptureStatus = "idle";
  let captureCounts: ActiveTabContext["captureCounts"];
  if (platform) {
    if (tab?.id !== undefined) {
      const state = await chrome.tabs.sendMessage(tab.id, { type: "GET_CAPTURE_STATUS" }).catch(() => null);
      captureStatus = state?.captureStatus ?? "idle";
      captureCounts = state?.captureCounts;
    }
    const chatId = platform === "chatgpt" && new URL(url).pathname.match(/\/c\/([a-zA-Z0-9-]+)/)?.[1];
    const chats = getDb().conversations;
    const match = chatId
      ? await chats.get(`conv_chatgpt_${chatId}`)
      : await chats.where("platform").equals(platform).filter(c => c.url === url).first();
    if (match) {
      matchedConversationId = match.id;
      matchedConversationTitle = match.title;
      messageCount = match.messageCount;
      tokenEstimate = match.tokenEstimate;
    }
  }

  return {
    tabId: tab?.id,
    url,
    title: tab?.title ?? "",
    platform,
    platformDisplayName: platform
      ? PLATFORM_CAPABILITIES[platform].displayName
      : null,
    isSupportedHost: platform !== null,
    captureStatus,
    captureCounts,
    conversationId: matchedConversationId,
    conversationTitle: matchedConversationTitle,
    messageCount,
    tokenEstimate,
  };
}

export default defineBackground(() => {
  chrome.runtime.onInstalled.addListener(async () => {
    await ensureDefaultInbox();
    if (chrome.sidePanel?.setPanelBehavior) {
      try {
        await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
      } catch {
        // Ignore if unsupported by browser
      }
    }
  });

  chrome.runtime.onMessage.addListener((rawMessage, sender, sendResponse) => {
    const validation = validateExtensionMessage(
      rawMessage,
      sender.id,
      chrome.runtime.id
    );

    if (!validation.ok) {
      sendResponse({ error: validation.error });
      return false;
    }

    const message = validation.message;

    (async () => {
      switch (message.type) {
        case "PING":
          sendResponse({ ok: true, timestamp: new Date().toISOString() });
          break;
        case "GET_ACTIVE_TAB_CONTEXT": {
          const ctx = await resolveActiveTabContext();
          sendResponse(ctx);
          break;
        }
        case "CAPTURE_CONTROL": {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          if (tab?.id === undefined) throw new Error("No active tab.");
          sendResponse(await chrome.tabs.sendMessage(tab.id, message));
          break;
        }
        case "CAPTURE_BATCH": {
          const prefs = await loadPreferences();
          const result = await persistCaptureBatch({
            platform: message.platform,
            externalConversationId: message.externalConversationId,
            title: message.title,
            url: message.url,
            messages: message.messages,
            captureStatus: message.captureStatus,
            captureCompleteness: message.captureCompleteness,
            projectId: prefs.defaultProjectId,
          });
          if (result.savedCount) {
            // Extension views may be closed when capture runs.
            void chrome.runtime.sendMessage({ type: "CHAT_SAVED" }).catch(() => undefined);
            await suggestMemories(result.conversation, prefs, message.messages)
              .catch(() => console.warn("Memory suggestions deferred until workspace refresh."));
          }
          sendResponse({
            ok: true,
            conversationId: result.conversation.id,
            savedCount: result.savedCount,
          });
          break;
        }
        case "USAGE_LIMIT_DETECTED": {
          // Recorded safely without auto-switching platforms
          sendResponse({ ok: true, acknowledged: true });
          break;
        }
        case "START_TRANSFER": {
          const destCap = PLATFORM_CAPABILITIES[message.destinationPlatform];
          const targetUrl = destCap.baseUrl;
          if (!targetUrl) {
            sendResponse({
              status: "failed",
              inserted: false,
              verified: false,
              requiresManualCopy: true,
              error: `Destination platform "${destCap.displayName}" does not have a configured URL.`,
            });
            break;
          }

          const record = await recordTransfer({
            projectId: message.projectId,
            sourceConversationId: message.sourceConversationId,
            sourcePlatform: message.sourcePlatform,
            destinationPlatform: message.destinationPlatform,
            compressionMode: message.compressionMode,
            transferStatus: "approved",
            tokenEstimate: message.tokenEstimate,
          });

          const machine = new TransferStateMachine("idle");
          machine.transition("preparing");
          machine.transition("extracting");
          machine.transition("compressing");
          machine.transition("review_required");
          machine.transition("approved");

          let targetTabId: number | undefined;

          const result = await executeApprovedTransfer(machine, message.prompt, {
            openDestinationTab: async () => {
              // Keep existing drafts and conversations untouched.
              const created = await chrome.tabs.create({ url: targetUrl, active: true });
              targetTabId = created.id;
              return { ok: targetTabId !== undefined };
            },
            waitForComposer: async (timeoutMs) => {
              if (targetTabId === undefined) {
                return { ok: false, error: "Destination tab could not be resolved." };
              }
              const deadline = Date.now() + timeoutMs;
              while (Date.now() < deadline) {
                const tab = await chrome.tabs.get(targetTabId).catch(() => null);
                if (tab?.status === "complete") {
                  return { ok: true };
                }
                await new Promise((resolve) => setTimeout(resolve, 300));
              }
              return { ok: true };
            },
            insertContext: async (promptText) => {
              if (targetTabId === undefined) {
                return { success: false, verified: false, error: "Tab unavailable." };
              }
              try {
                const res = (await chrome.tabs.sendMessage(targetTabId, {
                  type: "INSERT_CONTEXT",
                  prompt: promptText,
                  timeoutMs: 10000,
                })) as { success?: boolean; verified?: boolean; error?: string } | undefined;
                return {
                  success: Boolean(res?.success),
                  verified: Boolean(res?.verified),
                  error: res?.error,
                };
              } catch {
                return {
                  success: false,
                  verified: false,
                  error:
                    "Could not reach destination content script. Ensure site permission is granted, or use Copy Prompt.",
                };
              }
            },
            onStatusChange: async (status, note) => {
              await updateTransferStatus(record.id, status, { error: note });
            },
          });

          sendResponse({ ...result, transferId: record.id });
          break;
        }
        case "OPEN_SIDEPANEL": {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          if (chrome.sidePanel?.open && tab?.windowId !== undefined) {
            await chrome.sidePanel.open({ windowId: tab.windowId });
          }
          sendResponse({ ok: true });
          break;
        }
        case "OPEN_OPTIONS": {
          await chrome.runtime.openOptionsPage();
          sendResponse({ ok: true });
          break;
        }
        case "PREFERENCES_UPDATED": {
          sendResponse({ ok: true });
          break;
        }
      }
    })().catch((err) => {
      sendResponse({
        error: err instanceof Error ? err.message : "Background handler error",
      });
    });

    return true;
  });
});
