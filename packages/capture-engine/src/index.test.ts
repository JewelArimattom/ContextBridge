// @vitest-environment happy-dom
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ChatGPTAdapter } from "@contextbridge/adapters";
import {
  ConversationCaptureEngine,
  type CaptureBatchPayload,
} from "@contextbridge/capture-engine";
import {
  ContextBridgeDB,
  ensureDefaultInbox,
  listMessagesByConversation,
  persistCaptureBatch,
} from "@contextbridge/storage";

describe("ConversationCaptureEngine + Dexie integration", () => {
  let db: ContextBridgeDB;

  beforeEach(async () => {
    Object.defineProperty(window, "location", {
      configurable: true,
      value: new URL("https://chatgpt.com/c/stream-test"),
    });
    document.body.innerHTML = "";
    db = new ContextBridgeDB(`cb_cap_${Math.random().toString(36).slice(2)}`);
    await ensureDefaultInbox(db);
  });

  afterEach(async () => {
    await db.delete();
  });

  it("retries unconfirmed messages and allows explicit saves without duplicates", async () => {
    document.body.innerHTML = '<div data-message-author-role="user">Save me</div>';
    let attempts = 0;
    const engine = new ConversationCaptureEngine({
      adapter: new ChatGPTAdapter(),
      onBatch: async batch => {
        if (++attempts === 1) throw new Error("Worker unavailable");
        await persistCaptureBatch(batch, db);
      },
    });
    await engine.start();
    expect(engine.getStatus()).toBe("error");
    expect(engine.getCounts()).toEqual({ detected: 1, confirmed: 0 });
    expect(engine.getCachedMessages()).toHaveLength(0);
    await engine.start();
    expect(engine.getStatus()).toBe("active");
    expect(engine.getCounts()).toEqual({ detected: 1, confirmed: 1 });
    expect(await engine.captureNow()).toHaveLength(0);
    expect(await engine.captureNow(true)).toHaveLength(1);
    expect(attempts).toBe(3);
    expect(await db.messages.count()).toBe(1);
    engine.pause();
    expect(await engine.captureNow(true)).toHaveLength(0);
    engine.stop();
  });

  it("lists messages in page order even when timestamps tie and IDs sort backwards", async () => {
    document.body.innerHTML = `
      <div data-message-author-role="user" data-message-id="z">Question</div>
      <div data-message-author-role="assistant" data-message-id="a">Answer</div>`;
    const engine = new ConversationCaptureEngine({
      adapter: new ChatGPTAdapter(),
      onBatch: async batch => {
        for (const message of batch.messages) message.createdAt = "2026-01-01T00:00:00.000Z";
        await persistCaptureBatch(batch, db);
      },
    });
    await engine.captureNow();
    const messages = await listMessagesByConversation("conv_chatgpt_stream-test", db);
    expect(messages.map(m => m.content)).toEqual(["Question", "Answer"]);
  });

  it("keeps reused turn IDs and parent links separate across chats", async () => {
    document.body.innerHTML = `
      <div data-message-author-role="user" data-message-id="turn-1">Hello</div>
      <div data-message-author-role="assistant" data-message-id="turn-2">Hi</div>`;
    const engine = new ConversationCaptureEngine({
      adapter: new ChatGPTAdapter(),
      onBatch: async batch => { await persistCaptureBatch(batch, db); },
    });
    await engine.captureNow();
    window.location.pathname = "/c/another";
    await engine.captureNow();
    await engine.captureNow(true);
    expect(await db.messages.count()).toBe(4);
    for (const id of ["stream-test", "another"]) {
      const messages = await listMessagesByConversation("conv_chatgpt_" + id, db);
      expect(messages).toHaveLength(2);
      expect(messages.find(m => m.role === "assistant")?.parentMessageId)
        .toBe(messages.find(m => m.role === "user")?.id);
    }
  });

  it("deduplicates streaming updates and marks completed edits accurately", async () => {
    const adapter = new ChatGPTAdapter();
    const batches: CaptureBatchPayload[] = [];
    const engine = new ConversationCaptureEngine({
      adapter,
      onBatch: async (batch) => {
        batches.push(batch);
        await persistCaptureBatch(batch, db);
      },
    });

    // Initial streaming message
    document.body.innerHTML = `
      <div data-message-author-role="user" data-message-id="m1">Hello</div>
      <div data-message-author-role="assistant" data-message-id="m2" class="result-streaming">Thinking...</div>
    `;
    await engine.start();
    expect(batches).toHaveLength(1);
    expect(batches[0]?.messages).toHaveLength(2);

    // Repeating same capture produces zero duplicate batches
    const unchanged = await engine.captureNow();
    expect(unchanged).toHaveLength(0);

    // Streaming update completes the assistant message (same message ID)
    document.body.innerHTML = `
      <div data-message-author-role="user" data-message-id="m1">Hello</div>
      <div data-message-author-role="assistant" data-message-id="m2">Final completed response.</div>
    `;
    const streamed = await engine.captureNow();
    expect(streamed).toHaveLength(1);
    expect(streamed[0]?.status).toBe("completed");

    // Subsequent edit marks message as edited
    document.body.innerHTML = `
      <div data-message-author-role="user" data-message-id="m1">Hello</div>
      <div data-message-author-role="assistant" data-message-id="m2">Edited final response.</div>
    `;
    const edited = await engine.captureNow();
    expect(edited).toHaveLength(1);
    expect(edited[0]?.status).toBe("edited");

    // Verify Dexie contains exactly 2 records (no duplicates)
    const persisted = await listMessagesByConversation("conv_chatgpt_stream-test", db);
    expect(persisted).toHaveLength(2);
    expect(persisted.find((m) => m.externalId === "m2")?.content).toContain(
      "Edited final response."
    );

    // Pause prevents capture
    engine.pause();
    document.body.innerHTML += `<div data-message-author-role="user" data-message-id="m3">While paused</div>`;
    expect(await engine.captureNow()).toHaveLength(0);

    engine.stop();
  });
});
