import { createDefaultAdapterRegistry } from "@contextbridge/adapters";
import { ConversationCaptureEngine } from "@contextbridge/capture-engine";
import { loadPreferences } from "@contextbridge/storage";

async function waitForComposer(
  getComposer: () => HTMLElement | null,
  timeoutMs = 10000
): Promise<HTMLElement | null> {
  const immediate = getComposer();
  if (immediate) return immediate;

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    const found = getComposer();
    if (found) return found;
  }
  return null;
}

export default defineContentScript({
  matches: [
    "https://chatgpt.com/*",
    "https://chat.openai.com/*",
    "https://claude.ai/*",
    "https://gemini.google.com/*",
    "https://chat.deepseek.com/*",
  ],
  runAt: "document_idle",
  async main(ctx) {
    const registry = createDefaultAdapterRegistry();
    const adapter = registry.detectCurrentAdapter();
    if (!adapter) return;

    const preferences = await loadPreferences();
    if (!preferences.enabledPlatforms.includes(adapter.platformId)) {
      return;
    }

    const engine = new ConversationCaptureEngine({
      adapter,
      onBatch: async (batch) => {
        try {
          await chrome.runtime.sendMessage({
            type: "CAPTURE_BATCH",
            platform: batch.platform,
            externalConversationId: batch.externalConversationId,
            title: batch.title,
            url: batch.url,
            messages: batch.messages,
            captureStatus: batch.captureStatus,
            captureCompleteness: batch.captureCompleteness,
          });
        } catch {
          // Service worker may reload; next delta will retry cleanly
        }
      },
      onUsageLimit: (state) => {
        if (!preferences.usageLimitNotifications) return;
        try {
          void chrome.runtime.sendMessage({
            type: "USAGE_LIMIT_DETECTED",
            platform: adapter.platformId,
            state,
          });
        } catch {
          // ignore
        }
      },
    });

    engine.setExcludedConversations(preferences.excludedConversationIds);

    // Listen for capture controls and verified context insertion
    const onMessage = (
      message: { type?: string; action?: string; prompt?: string; timeoutMs?: number },
      _sender: chrome.runtime.MessageSender,
      sendResponse: (response?: unknown) => void
    ) => {
      if (message?.type === "GET_CAPTURE_STATUS") {
        sendResponse({ captureStatus: engine.getStatus() });
        return false;
      }
      if (message?.type === "CAPTURE_CONTROL") {
        if (message.action === "start" || message.action === "resume") {
          const start = engine.getStatus() === "paused" ? engine.resume() : engine.start();
          void start.then(
            () => sendResponse({ captureStatus: engine.getStatus() }),
            () => sendResponse({ error: "Capture could not start." })
          );
          return true;
        } else if (message.action === "pause") {
          engine.pause();
        } else if (message.action === "stop") {
          engine.stop();
        } else if (message.action === "exclude") {
          engine.excludeCurrentConversation();
        }
        sendResponse({ captureStatus: engine.getStatus() });
        return false;
      }

      if (message?.type === "INSERT_CONTEXT" && typeof message.prompt === "string") {
        const promptText = message.prompt;
        (async () => {
          const composer = await waitForComposer(
            () => adapter.getComposer(),
            message.timeoutMs ?? 10000
          );
          if (!composer) {
            sendResponse({
              success: false,
              method: "none",
              verified: false,
              error: `Destination ${adapter.displayName} composer was not found.`,
            });
            return;
          }
          const result = await adapter.insertContext(promptText);
          sendResponse(result);
        })().catch((err) => {
          sendResponse({
            success: false,
            method: "none",
            verified: false,
            error: err instanceof Error ? err.message : "Context insertion failed.",
          });
        });
        return true;
      }

      return false;
    };

    chrome.runtime.onMessage.addListener(onMessage);
    if (preferences.autoCaptureEnabled) void engine.start();

    ctx.onInvalidated(() => {
      engine.stop();
      chrome.runtime.onMessage.removeListener(onMessage);
    });
  },
});
