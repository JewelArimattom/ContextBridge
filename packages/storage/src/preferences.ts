import {
  UserPreferencesSchema,
  createDefaultPreferences,
  type UserPreferences,
} from "@contextbridge/shared-types";

export const PREFERENCES_STORAGE_KEY = "contextbridge:preferences:v1";

interface ChromeStorageAreaLike {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

function getChromeStorageArea(): ChromeStorageAreaLike | null {
  const globalChrome = (
    globalThis as unknown as {
      chrome?: { storage?: { local?: ChromeStorageAreaLike } };
    }
  ).chrome;
  return globalChrome?.storage?.local ?? null;
}

/**
 * Loads lightweight extension preferences from chrome.storage.local (with localStorage/default fallback).
 * Never store large conversation histories here — use IndexedDB via Dexie.
 */
export async function loadPreferences(): Promise<UserPreferences> {
  const chromeArea = getChromeStorageArea();
  try {
    if (chromeArea) {
      const result = await chromeArea.get(PREFERENCES_STORAGE_KEY);
      const raw = result[PREFERENCES_STORAGE_KEY];
      if (raw) {
        const parsed = UserPreferencesSchema.safeParse(raw);
        if (parsed.success) return parsed.data;
      }
      return createDefaultPreferences();
    }

    if (typeof globalThis.localStorage !== "undefined") {
      const raw = globalThis.localStorage.getItem(PREFERENCES_STORAGE_KEY);
      if (raw) {
        const parsed = UserPreferencesSchema.safeParse(JSON.parse(raw));
        if (parsed.success) return parsed.data;
      }
    }
  } catch {
    // Fall through to defaults on corrupt or inaccessible storage
  }
  return createDefaultPreferences();
}

export async function savePreferences(
  updates: Partial<UserPreferences>
): Promise<UserPreferences> {
  const current = await loadPreferences();
  const next = UserPreferencesSchema.parse({
    ...current,
    ...updates,
    updatedAt: new Date().toISOString(),
  });

  const chromeArea = getChromeStorageArea();
  if (chromeArea) {
    await chromeArea.set({ [PREFERENCES_STORAGE_KEY]: next });
  } else if (typeof globalThis.localStorage !== "undefined") {
    globalThis.localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(next));
  }

  return next;
}
