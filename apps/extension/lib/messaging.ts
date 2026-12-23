import type {
  ActiveTabContext,
  ExtensionMessage,
} from "@contextbridge/shared-types";
import { PLATFORM_CAPABILITIES } from "@contextbridge/shared-types";
import { detectPlatformFromUrl } from "@contextbridge/utils";
import { version } from "../package.json";

export function needsExtensionReload() {
  return !!globalThis.chrome?.runtime?.getManifest && chrome.runtime.getManifest().version !== version;
}

export const siteAccessError = "Brave or Chrome blocked access to this chat site.";

// Reloading an unpacked extension can leave existing tabs without a listener.
// Only reconnect the active, supported chat and never restart paused capture.
export async function connectCapture(tabId: number, expectedUrl: string) {
  if (needsExtensionReload()) throw new Error("Reload ContextBridge to finish updating.");
  const tab = await chrome.tabs.get(tabId);
  if (!tab.active || tab.url !== expectedUrl || !expectedUrl.startsWith("https://") ||
      !["chatgpt", "claude", "gemini", "deepseek"].includes(detectPlatformFromUrl(expectedUrl) ?? "")) {
    throw new Error("Open the extension on the chat you want to save.");
  }
  const probe = () => chrome.tabs.sendMessage(tabId, { type: "CAPTURE_VERSION" }, { frameId: 0 })
    .catch(() => null);
  const current = await probe();
  if (current?.version === version) return false;
  const state = await chrome.tabs.sendMessage(tabId, { type: "GET_CAPTURE_STATUS" }, { frameId: 0 })
    .catch(() => null);
  if (["paused", "stopped", "excluded"].includes(state?.captureStatus)) {
    throw new Error("Capture is paused or excluded for this chat.");
  }
  try {
    await chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      files: ["content-scripts/content.js"],
    });
  } catch (error) {
    if (error instanceof Error && /cannot access|permission to access/i.test(error.message)) {
      throw new Error(siteAccessError);
    }
    throw error;
  }
  if ((await probe())?.version !== version) {
    throw new Error("The chat tab did not connect to ContextBridge " + version + ". Refresh the chat tab.");
  }
  return true;
}

export async function sendExtensionMessage<T = unknown>(
  message: ExtensionMessage
): Promise<T | null> {
  try {
    if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
      return (await chrome.runtime.sendMessage(message)) as T;
    }
  } catch {
    // Service worker may be asleep or context unavailable in standalone preview
  }
  return null;
}

export async function getActiveTabContext(): Promise<ActiveTabContext> {
  const response = await sendExtensionMessage<ActiveTabContext>({
    type: "GET_ACTIVE_TAB_CONTEXT",
  });
  if (response) return response;

  // Fallback for environments where background response isn't available yet
  if (typeof chrome !== "undefined" && chrome.tabs?.query) {
    try {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      const url = tab?.url ?? "";
      const platform = detectPlatformFromUrl(url);
      return {
        tabId: tab?.id,
        url,
        title: tab?.title ?? "",
        platform,
        platformDisplayName: platform
          ? PLATFORM_CAPABILITIES[platform].displayName
          : null,
        isSupportedHost: platform !== null,
        captureStatus: "idle",
        messageCount: 0,
        tokenEstimate: 0,
      };
    } catch {
      // ignore
    }
  }

  return {
    url: "",
    title: "",
    platform: null,
    platformDisplayName: null,
    isSupportedHost: false,
    captureStatus: "idle",
    messageCount: 0,
    tokenEstimate: 0,
  };
}
