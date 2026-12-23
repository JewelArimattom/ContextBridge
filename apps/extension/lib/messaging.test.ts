import { afterEach, expect, it, vi } from "vitest";
import { version } from "../package.json";
import { connectCapture, siteAccessError } from "./messaging";

const url = "https://chatgpt.com/c/test";
function simulateTab(status = "active") {
  let connected = false;
  const executeScript = vi.fn(async () => { connected = true; });
  vi.stubGlobal("chrome", {
    runtime: { getManifest: () => ({ version }) },
    tabs: {
      get: async () => ({ active: true, url }),
      sendMessage: async (_id: number, message: { type: string }) => {
        if (message.type === "GET_CAPTURE_STATUS") return { captureStatus: status };
        return connected ? { version } : undefined;
      },
    },
    scripting: { executeScript },
  });
  return executeScript;
}

afterEach(() => { vi.unstubAllGlobals(); });

it("reconnects a tab that responds to status but lacks the current capture listener", async () => {
  const inject = simulateTab();
  expect(await connectCapture(1, url)).toBe(true);
  expect(await connectCapture(1, url)).toBe(false);
  expect(inject).toHaveBeenCalledTimes(1);
});

it.each(["paused", "stopped", "excluded"])("respects %s capture on old tabs", async status => {
  const inject = simulateTab(status);
  await expect(connectCapture(1, url)).rejects.toThrow();
  expect(inject).not.toHaveBeenCalled();
});

it("distinguishes denied site access from a missing listener", async () => {
  simulateTab().mockRejectedValueOnce(new Error("Cannot access contents of url"));
  await expect(connectCapture(1, url)).rejects.toThrow(siteAccessError);
});
