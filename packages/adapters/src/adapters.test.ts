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

  it("captures section turns alongside nested ChatGPT author nodes exactly once", async () => {
    setLocation("https://chatgpt.com/c/abc");
    document.body.innerHTML = `<main>
      <section data-turn="user" data-testid="conversation-turn-1">
        <div class="user-message-bubble">Build an app</div><button>Edit</button>
      </section>
      <section data-turn="assistant" data-testid="conversation-turn-2">
        <div data-message-author-role="assistant" data-message-id="reply">
          <div class="markdown">What type?</div>
        </div>
      </section>
      <section data-turn="user" data-turn-id="next">Mobile</section>
    </main>`;
    const messages = await new ChatGPTAdapter().getMessages();
    expect(messages.map(m => [m.role, m.content, m.externalId])).toEqual([
      ["user", "Build an app", "conversation-turn-1"],
      ["assistant", "What type?", "reply"],
      ["user", "Mobile", "next"],
    ]);
  });

  it("reads ChatGPT bubbles and prose without capturing the composer or sidebar", async () => {
    setLocation("https://chatgpt.com/c/abc");
    document.body.innerHTML = `<aside><div class="markdown prose">Sidebar</div></aside>
      <main><div class="user-message-bubble">Question</div>
      <div class="markdown prose">Answer</div>
      <div contenteditable="true"><div class="markdown prose">Draft</div></div></main>`;
    const messages = await new ChatGPTAdapter().getMessages();
    expect(messages.map(m => m.content)).toEqual(["Question", "Answer"]);
  });

  it("reads otherwise unmarked turns from their controls without saving buttons or drafts", async () => {
    setLocation("https://chatgpt.com/c/abc");
    document.body.innerHTML = `<main>
      <div><p>Question</p><div><button aria-label="Copy">Copy</button><button aria-label="Edit message">Edit</button></div></div>
      <div><p>Answer</p><div><button aria-label="Copy">Copy</button><button aria-label="Good response"></button></div></div>
      <form><textarea>Draft</textarea><button aria-label="Copy"></button></form>
    </main>`;
    const messages = await new ChatGPTAdapter().getMessages();
    expect(messages.map(m => [m.role, m.content])).toEqual([["user", "Question"], ["assistant", "Answer"]]);
  });

  it("handles a page-wide form without reading unsent text", async () => {
    setLocation("https://chatgpt.com/c/abc");
    document.body.innerHTML = `<form><main>
      <div data-message-author-role="user">Question</div>
      <div data-message-author-role="assistant">Answer</div>
      <div contenteditable="true"><div data-message-author-role="user">Draft</div></div>
    </main></form>`;
    expect((await new ChatGPTAdapter().getMessages()).map(m => m.content)).toEqual(["Question", "Answer"]);
  });

  it("keeps mixed markup replies in order, including text after a gallery", async () => {
    setLocation("https://chatgpt.com/c/abc");
    document.body.innerHTML = `<main>
      <div data-message-author-role="user">how to make beef curry</div>
      <section data-turn="assistant"><div class="markdown">Kerala beef curry</div>
        <img alt="dish"><div class="markdown">Add spices</div></section>
      <div class="user-message-bubble">How long?</div>
      <div><p>Until tender</p><button aria-label="Copy"></button><button aria-label="Good response"></button></div>
    </main>`;
    const messages = await new ChatGPTAdapter().getMessages();
    expect(messages.map(m => m.role)).toEqual(["user", "assistant", "user", "assistant"]);
    expect(messages[1]?.content).toBe("Kerala beef curry Add spices");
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
