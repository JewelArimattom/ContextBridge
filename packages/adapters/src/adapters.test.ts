// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import {
  ChatGPTAdapter,
  ClaudeAdapter,
  DeepSeekAdapter,
  GeminiAdapter,
  createDefaultAdapterRegistry,
} from "@contextbridge/adapters";

function setLocation(url: string) {
  window.history.replaceState({}, "", "/");
  Object.defineProperty(window, "location", {
    configurable: true,
    value: new URL(url),
  });
}

describe("platform adapters", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    document.title = "Test Chat";
  });

  it("extracts ChatGPT messages, code blocks, composer, and usage limit", async () => {
    setLocation("https://chatgpt.com/c/abc-123-def");
    document.body.innerHTML = `
      <header><h1>Auth Architecture</h1></header>
      <div role="alert">You've reached your usage limit. Please try again later.</div>
      <div data-message-author-role="user" data-message-id="u1">
        <div class="whitespace-pre-wrap">Build a JWT refresh flow.</div>
      </div>
      <div data-message-author-role="assistant" data-message-id="a1">
        <div class="markdown">
          <p>Use an HTTP-only cookie:</p>
          <pre><code class="language-typescript">export const refresh = () => true;</code></pre>
        </div>
      </div>
      <div id="prompt-textarea" contenteditable="true" role="textbox"></div>
    `;

    const adapter = new ChatGPTAdapter();
    expect(adapter.detectPlatform()).toBe(true);
    expect(await adapter.getConversationId()).toBe("abc-123-def");
    expect(await adapter.getConversationTitle()).toBe("Auth Architecture");

    const messages = await adapter.getMessages();
    expect(messages).toHaveLength(2);
    expect(messages[0]?.role).toBe("user");
    expect(messages[1]?.role).toBe("assistant");
    expect(messages[1]?.codeBlocks).toHaveLength(1);
    expect(messages[1]?.codeBlocks[0]?.language).toBe("typescript");
    expect(messages[1]?.markdown).toContain("```typescript");

    const limit = await adapter.detectUsageLimit();
    expect(limit.detected).toBe(true);
    expect(limit.type).toBe("usage");

    const insert = await adapter.insertContext("Continued context here");
    expect(insert.success).toBe(true);
    expect(insert.verified).toBe(true);

    const health = await adapter.healthCheck();
    expect(health.status).toBe("healthy");
  });

  it("extracts Claude messages and streaming state", async () => {
    setLocation("https://claude.ai/chat/claude-conv-99");
    document.body.innerHTML = `
      <button data-testid="chat-title-button">API Refactor</button>
      <div data-testid="user-message">Explain Dexie transactions.</div>
      <div class="font-claude-message" data-is-streaming="true">
        <p>Transactions ensure atomic writes...</p>
      </div>
      <div contenteditable="true" class="ProseMirror" role="textbox"></div>
    `;

    const adapter = new ClaudeAdapter();
    expect(adapter.detectPlatform()).toBe(true);
    expect(await adapter.getConversationId()).toBe("claude-conv-99");
    const messages = await adapter.getMessages();
    expect(messages).toHaveLength(2);
    expect(messages[0]?.role).toBe("user");
    expect(messages[1]?.role).toBe("assistant");
    expect(messages[1]?.status).toBe("streaming");
  });

  it("extracts Gemini messages using custom element tags", async () => {
    setLocation("https://gemini.google.com/app/gem-42");
    document.body.innerHTML = `
      <user-query id="gq1"><div class="query-text">Summarize Postgres indexes.</div></user-query>
      <model-response id="gm1"><div class="model-response-text"><p>Use B-tree for equality and ranges.</p></div></model-response>
      <div class="ql-editor" contenteditable="true"></div>
    `;

    const adapter = new GeminiAdapter();
    expect(adapter.detectPlatform()).toBe(true);
    expect(await adapter.getConversationId()).toBe("gem-42");
    const messages = await adapter.getMessages();
    expect(messages).toHaveLength(2);
    expect(messages[0]?.role).toBe("user");
    expect(messages[1]?.role).toBe("assistant");
  });

  it("extracts DeepSeek messages and inserts into textarea composer", async () => {
    setLocation("https://chat.deepseek.com/a/chat/s/ds-77");
    document.body.innerHTML = `
      <div data-role="user" data-message-id="d1">Write a Python FastAPI route.</div>
      <div data-role="assistant" data-message-id="d2">
        <div class="ds-markdown"><pre><code class="language-python">def health(): return {"ok": True}</code></pre></div>
      </div>
      <textarea placeholder="Message DeepSeek"></textarea>
    `;

    const adapter = new DeepSeekAdapter();
    expect(adapter.detectPlatform()).toBe(true);
    expect(await adapter.getConversationId()).toBe("ds-77");
    const messages = await adapter.getMessages();
    expect(messages).toHaveLength(2);
    expect(messages[1]?.codeBlocks[0]?.language).toBe("python");

    const insert = await adapter.insertContext("Context payload for DeepSeek");
    expect(insert.success).toBe(true);
    expect(insert.method).toBe("textarea");
    expect(insert.verified).toBe(true);
  });

  it("reports degraded health when selectors are missing on matched host", async () => {
    setLocation("https://chatgpt.com/c/empty-dom");
    document.body.innerHTML = `<div>Unrecognized UI</div>`;

    const registry = createDefaultAdapterRegistry();
    const adapter = registry.detectCurrentAdapter();
    expect(adapter?.platformId).toBe("chatgpt");

    const health = await adapter!.healthCheck();
    expect(health.status).toBe("degraded");
    expect(health.checks.composerFound).toBe(false);
    expect(health.warnings.length).toBeGreaterThan(0);
  });
});
