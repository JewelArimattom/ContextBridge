import { describe, expect, it } from "vitest";
import {
  detectSecrets,
  escapeHtml,
  redactSecrets,
  validateExtensionMessage,
} from "@contextbridge/security";

describe("security", () => {
  it("detects and redacts common secret patterns", () => {
    const sample =
      "Use key sk-1234567890abcdefghijklmnop and db postgresql://admin:supersecret@db.local:5432/app";
    const findings = detectSecrets(sample);
    expect(findings.length).toBeGreaterThanOrEqual(2);

    const { redactedText } = redactSecrets(sample);
    expect(redactedText).not.toContain("sk-1234567890abcdefghijklmnop");
    expect(redactedText).not.toContain("supersecret");
    expect(redactedText).toContain("[REDACTED:API_KEY]");
    expect(redactedText).toContain("[REDACTED:CONNECTION_STRING]");
  });

  it("escapes HTML to prevent XSS", () => {
    expect(escapeHtml('<script>alert("x")</script>')).toBe(
      "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;"
    );
  });

  it("validates runtime extension message sender and payload", () => {
    const good = validateExtensionMessage({ type: "PING" }, "ext-id", "ext-id");
    expect(good.ok).toBe(true);

    const badSender = validateExtensionMessage({ type: "PING" }, "other-id", "ext-id");
    expect(badSender.ok).toBe(false);

    const badPayload = validateExtensionMessage({ type: "EVIL" }, "ext-id", "ext-id");
    expect(badPayload.ok).toBe(false);
  });
});
