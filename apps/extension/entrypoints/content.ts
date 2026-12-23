import { buildNormalizedMessage, createDefaultAdapterRegistry } from "@contextbridge/adapters";
import { ConversationCaptureEngine } from "@contextbridge/capture-engine";
import { loadPreferences } from "@contextbridge/storage";
import { version } from "../package.json";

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
    if (location.protocol !== "https:") return;
    const registry = createDefaultAdapterRegistry();
    const adapter = registry.detectCurrentAdapter();
    if (!adapter) return;

    const preferences = await loadPreferences();
    if (!preferences.enabledPlatforms.includes(adapter.platformId)) {
      return;
    }
    const scope = globalThis as typeof globalThis & { contextBridgeCapture?: string };
    if (scope.contextBridgeCapture === version) return;
    scope.contextBridgeCapture = version;

    const engine = new ConversationCaptureEngine({
      adapter,
      onBatch: async (batch) => {
        for (let attempt = 0; ; attempt++) {
          try {
            const result = await chrome.runtime.sendMessage({ type: "CAPTURE_BATCH", ...batch });
            if (result?.ok === true) return;
            throw new Error(result?.error || "Save was not confirmed.");
          } catch (error) {
            if (attempt >= 2 || !ctx.isValid) throw error;
            await new Promise(resolve => setTimeout(resolve, 300 * (attempt + 1)));
          }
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

    const captureState = async () => {
      const id = await adapter.getConversationId();
      const excluded = !!id && preferences.excludedConversationIds.includes(id);
      return {
        captureStatus: excluded ? "excluded" : engine.getStatus(),
        captureCounts: engine.getCounts(),
      };
    };

    // A selection is only read on an explicit click, never by automatic capture.
    const saveSelection = async () => {
      const id = await adapter.getConversationId();
      if (adapter.platformId !== "chatgpt" || !id || engine.getStatus() !== "active" ||
          preferences.excludedConversationIds.includes(id)) {
        throw new Error("Capture is unavailable for this chat.");
      }
      const selection = window.getSelection();
      if (!selection?.rangeCount || selection.isCollapsed) {
        throw new Error("Highlight the chat text first, then reopen ContextBridge.");
      }
      const element = document.createElement("div");
      element.textContent = selection.toString().trim();
      const message = await buildNormalizedMessage({
        platform: adapter.platformId, conversationId: id, element, role: "unknown", position: 0,
      });
      if (!message) throw new Error("No text selected.");
      if (id !== await adapter.getConversationId() || engine.getStatus() !== "active") {
        throw new Error("The active chat changed. Select the text again.");
      }
      const response = await chrome.runtime.sendMessage({
        type: "CAPTURE_BATCH", platform: adapter.platformId, externalConversationId: id,
        title: await adapter.getConversationTitle(), url: adapter.getConversationUrl(),
        captureStatus: "active", captureCompleteness: "partial", messages: [message],
      });
      if (!response?.ok) throw new Error(response?.error || "The selection could not be saved.");
      return response;
    };

    // Listen for capture controls and verified context insertion
    const onMessage = (
      message: { type?: string; action?: string; prompt?: string; timeoutMs?: number },
      _sender: chrome.runtime.MessageSender,
      sendResponse: (response?: unknown) => void
    ) => {
      if (message?.type === "GET_CAPTURE_COUNTS") {
        const count = (selector: string) => document.querySelectorAll(selector).length;
        const parts = [
          ["authors", count("[data-message-author-role]")],
          ["turns", count('[data-turn], [data-testid^="conversation-turn-"]')],
          ["bubbles", count(".user-message-bubble, .markdown")],
          ["copy buttons", count('button[aria-label*="copy" i], [data-testid*="copy-turn"]')],
          ["frames", count("iframe")],
          ["shadow roots", Array.from(document.querySelectorAll("*")).filter(el => el.shadowRoot).length],
        ];
        sendResponse({ summary: parts.map(([name, n]) => n + " " + name).join(" · ") });
        return false;
      }
      if (message?.type === "CAPTURE_VERSION") {
        sendResponse({ version, captureStatus: engine.getStatus() });
        return false;
      }
      if (message?.type === "SAVE_SELECTION") {
        void saveSelection().then(sendResponse, error => sendResponse({ error: error.message }));
        return true;
      }
      if (message?.type === "SAVE_VISIBLE_CHAT") {
        if (["paused", "stopped", "excluded"].includes(engine.getStatus())) {
          sendResponse({ error: "Start capture before saving this chat." });
          return false;
        }
        void engine.captureNow(true).then(
          async messages => {
            if (messages.length) return sendResponse({
              ok: true,
              hashes: messages.map(m => m.contentHash),
              url: adapter.getConversationUrl(),
            });
            const state = await captureState();
            sendResponse({ error: state.captureStatus === "excluded"
              ? "This chat is excluded from capture."
              : "The tab is connected, but no readable chat messages were found." });
          },
          error => sendResponse({ error: error instanceof Error ? error.message : "The local save failed." })
        );
        return true;
      }
      if (message?.type === "GET_CAPTURE_STATUS") {
        // A chat may have rendered before the observer attached or without a
        // subsequent mutation. Recheck an empty active chat on popup open.
        if (adapter.platformId === "chatgpt" && engine.getStatus() === "active" &&
            engine.getCachedMessages().length === 0) {
          void engine.captureNow().then(
            () => captureState().then(sendResponse),
            () => sendResponse({ captureStatus: "error" })
          );
          return true;
        }
        void captureState().then(sendResponse);
        return true;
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
      if (scope.contextBridgeCapture === version) delete scope.contextBridgeCapture;
      engine.stop();
      chrome.runtime.onMessage.removeListener(onMessage);
    });
  },
});
