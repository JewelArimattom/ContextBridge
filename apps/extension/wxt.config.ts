import { defineConfig } from "wxt";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { version } from "./package.json";

const icons = { 16: "icon/16.png", 24: "icon/24.png", 32: "icon/32.png", 48: "icon/48.png", 64: "icon/64.png", 128: "icon/128.png" };

export default defineConfig({
  vite: () => ({
    plugins: [react()],
    // Escape Dexie's U+FFFF sentinel so Brave accepts the content script.
    build: { rollupOptions: { output: { charset: "ascii" } } },
    resolve: {
      alias: {
        "@contextbridge/shared-types": path.resolve(
          __dirname,
          "../../packages/shared-types/src/index.ts"
        ),
        "@contextbridge/utils": path.resolve(
          __dirname,
          "../../packages/utils/src/index.ts"
        ),
        "@contextbridge/security": path.resolve(
          __dirname,
          "../../packages/security/src/index.ts"
        ),
        "@contextbridge/storage": path.resolve(
          __dirname,
          "../../packages/storage/src/index.ts"
        ),
        "@contextbridge/adapters": path.resolve(
          __dirname,
          "../../packages/adapters/src/index.ts"
        ),
        "@contextbridge/capture-engine": path.resolve(
          __dirname,
          "../../packages/capture-engine/src/index.ts"
        ),
        "@contextbridge/protocol": path.resolve(
          __dirname,
          "../../packages/protocol/src/index.ts"
        ),
        "@contextbridge/context-engine": path.resolve(
          __dirname,
          "../../packages/context-engine/src/index.ts"
        ),
        "@contextbridge/transfer-engine": path.resolve(
          __dirname,
          "../../packages/transfer-engine/src/index.ts"
        ),
        "@contextbridge/memory-engine": path.resolve(
          __dirname,
          "../../packages/memory-engine/src/index.ts"
        ),
      },
    },
  }),
  manifest: {
    name: "ContextBridge",
    description:
      "Switch your AI, not your workflow. Local-first universal AI context and memory extension.",
    version,
    permissions: ["storage", "sidePanel", "activeTab", "tabs", "scripting"],
    optional_host_permissions: [
      "https://chatgpt.com/*",
      "https://chat.openai.com/*",
      "https://claude.ai/*",
      "https://gemini.google.com/*",
      "https://chat.deepseek.com/*",
    ],
    icons,
    action: {
      default_icon: icons,
      default_title: "ContextBridge",
    },
    content_security_policy: {
      extension_pages: "script-src 'self'; object-src 'self';",
    },
  },
});
