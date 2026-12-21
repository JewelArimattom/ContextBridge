import { describe, expect, it } from "vitest";
import {
  computeMessageFingerprint,
  detectPlatformFromUrl,
  estimateTokens,
  formatBytes,
  formatTokenCount,
  generateId,
} from "@contextbridge/utils";

describe("utils", () => {
  it("generates prefixed unique IDs", () => {
    const a = generateId("msg");
    const b = generateId("msg");
    expect(a.startsWith("msg_")).toBe(true);
    expect(a).not.toBe(b);
  });

  it("distinguishes identical text at different message positions", async () => {
    const f1 = await computeMessageFingerprint({
      conversationId: "conv_1",
      role: "user",
      content: "Continue",
      position: 1,
    });
    const f2 = await computeMessageFingerprint({
      conversationId: "conv_1",
      role: "user",
      content: "Continue",
      position: 3,
    });
    expect(f1).not.toBe(f2);
  });

  it("estimates tokens conservatively and formats counts", () => {
    expect(estimateTokens("")).toBe(0);
    expect(estimateTokens("Hello world from ContextBridge")).toBeGreaterThan(4);
    expect(formatTokenCount(850)).toBe("850");
    expect(formatTokenCount(4200)).toBe("4.2k");
    expect(formatTokenCount(125000)).toBe("125k");
    expect(formatBytes(2048)).toBe("2.0 KB");
  });

  it("detects supported AI platforms from URL", () => {
    expect(detectPlatformFromUrl("https://chatgpt.com/c/123")).toBe("chatgpt");
    expect(detectPlatformFromUrl("https://claude.ai/chat/abc")).toBe("claude");
    expect(detectPlatformFromUrl("https://gemini.google.com/app")).toBe("gemini");
    expect(detectPlatformFromUrl("https://chat.deepseek.com/")).toBe("deepseek");
    expect(detectPlatformFromUrl("https://example.com")).toBeNull();
    expect(detectPlatformFromUrl("not-a-url")).toBeNull();
  });
});
