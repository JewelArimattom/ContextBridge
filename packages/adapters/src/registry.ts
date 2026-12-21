import type { AIPlatform } from "@contextbridge/shared-types";
import type { AIPlatformAdapter } from "./types";
import { ChatGPTAdapter } from "./chatgpt-adapter";
import { ClaudeAdapter } from "./claude-adapter";
import { GeminiAdapter } from "./gemini-adapter";
import { DeepSeekAdapter } from "./deepseek-adapter";

export class AdapterRegistry {
  private readonly adapters = new Map<AIPlatform, AIPlatformAdapter>();

  public register(adapter: AIPlatformAdapter): void {
    this.adapters.set(adapter.platformId, adapter);
  }

  public get(platformId: AIPlatform): AIPlatformAdapter | undefined {
    return this.adapters.get(platformId);
  }

  public list(): AIPlatformAdapter[] {
    return Array.from(this.adapters.values());
  }

  public detectCurrentAdapter(): AIPlatformAdapter | null {
    for (const adapter of this.adapters.values()) {
      if (adapter.detectPlatform()) return adapter;
    }
    return null;
  }
}

export function createDefaultAdapterRegistry(): AdapterRegistry {
  const registry = new AdapterRegistry();
  registry.register(new ChatGPTAdapter());
  registry.register(new ClaudeAdapter());
  registry.register(new GeminiAdapter());
  registry.register(new DeepSeekAdapter());
  return registry;
}
