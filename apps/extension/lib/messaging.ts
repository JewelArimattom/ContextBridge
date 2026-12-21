import type {
  ActiveTabContext,
  ExtensionMessage,
} from "@contextbridge/shared-types";
import { PLATFORM_CAPABILITIES } from "@contextbridge/shared-types";
import { detectPlatformFromUrl } from "@contextbridge/utils";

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
