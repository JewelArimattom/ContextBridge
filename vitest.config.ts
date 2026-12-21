import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@contextbridge/shared-types": path.resolve(
        __dirname,
        "packages/shared-types/src/index.ts"
      ),
      "@contextbridge/utils": path.resolve(
        __dirname,
        "packages/utils/src/index.ts"
      ),
      "@contextbridge/security": path.resolve(
        __dirname,
        "packages/security/src/index.ts"
      ),
      "@contextbridge/storage": path.resolve(
        __dirname,
        "packages/storage/src/index.ts"
      ),
      "@contextbridge/adapters": path.resolve(
        __dirname,
        "packages/adapters/src/index.ts"
      ),
      "@contextbridge/capture-engine": path.resolve(
        __dirname,
        "packages/capture-engine/src/index.ts"
      ),
      "@contextbridge/protocol": path.resolve(
        __dirname,
        "packages/protocol/src/index.ts"
      ),
      "@contextbridge/context-engine": path.resolve(
        __dirname,
        "packages/context-engine/src/index.ts"
      ),
      "@contextbridge/transfer-engine": path.resolve(
        __dirname,
        "packages/transfer-engine/src/index.ts"
      ),
      "@contextbridge/memory-engine": path.resolve(
        __dirname,
        "packages/memory-engine/src/index.ts"
      ),
      "@contextbridge/ai-engine": path.resolve(
        __dirname,
        "packages/ai-engine/src/index.ts"
      ),
      "@contextbridge/sync-engine": path.resolve(
        __dirname,
        "packages/sync-engine/src/index.ts"
      ),
    },
  },
  test: {
    globals: true,
    environment: "node",
    include: [
      "packages/**/*.test.ts",
      "apps/**/*.test.ts",
      "tests/**/*.test.ts",
    ],
  },
});
