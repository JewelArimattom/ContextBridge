import { useEffect } from "react";
import { create } from "zustand";
import {
  DEFAULT_INBOX_PROJECT_ID,
  createDefaultPreferences,
  type ActiveTabContext,
  type AttachmentMetadata,
  type CaptureStatus,
  type CodeArtifact,
  type Conversation,
  type MemoryCategory,
  type MemoryItem,
  type MemoryStatus,
  type Project,
  type TransferRecord,
  type UserPreferences,
} from "@contextbridge/shared-types";
import { createMemoryItem } from "@contextbridge/memory-engine";
import {
  createProject as dbCreateProject,
  deleteMemoryItem as dbDeleteMemoryItem,
  deleteProject as dbDeleteProject,
  ensureDefaultInbox,
  getStorageStats,
  listAttachments,
  listCodeArtifacts,
  listConversations,
  listMemories,
  listProjects,
  listTransfers,
  loadPreferences,
  savePreferences,
  toggleMemoryPin as dbToggleMemoryPin,
  updateMemoryStatus as dbUpdateMemoryStatus,
  upsertMemoryItem as dbUpsertMemoryItem,
  type StorageStats,
} from "@contextbridge/storage";
import { applyTheme } from "@/lib/theme";
import { suggestMemories } from "@/lib/memorySuggestions";
import { connectCapture, getActiveTabContext, needsExtensionReload, sendExtensionMessage } from "@/lib/messaging";

interface AppState {
  initialized: boolean;
  loading: boolean;
  error: string | null;

  preferences: UserPreferences;
  activeTab: ActiveTabContext;
  projects: Project[];
  conversations: Conversation[];
  memories: MemoryItem[];
  transfers: TransferRecord[];
  codeArtifacts: CodeArtifact[];
  attachments: AttachmentMetadata[];
  stats: StorageStats;

  hydrate: () => Promise<void>;
  refreshData: () => Promise<void>;
  refreshActiveTab: () => Promise<void>;
  updatePreferences: (updates: Partial<UserPreferences>) => Promise<void>;
  addProject: (input: {
    name: string;
    description?: string;
    technologyStack?: string[];
  }) => Promise<Project>;
  removeProject: (projectId: string) => Promise<void>;
  addMemory: (input: {
    projectId: string;
    content: string;
    category: MemoryCategory;
  }) => Promise<MemoryItem>;
  setMemoryStatus: (id: string, status: MemoryStatus) => Promise<void>;
  pinMemory: (id: string) => Promise<void>;
  removeMemory: (id: string) => Promise<void>;
  setCaptureStatus: (status: CaptureStatus) => Promise<void>;
}

const emptyStats: StorageStats = {
  projects: 0,
  conversations: 0,
  messages: 0,
  contextSnapshots: 0,
  memoryItems: 0,
  transfers: 0,
  codeArtifacts: 0,
  attachments: 0,
  auditEvents: 0,
};

const emptyTab: ActiveTabContext = {
  url: "",
  title: "",
  platform: null,
  platformDisplayName: null,
  isSupportedHost: false,
  captureStatus: "idle",
  messageCount: 0,
  tokenEstimate: 0,
};

export const useAppStore = create<AppState>((set, get) => ({
  initialized: false,
  loading: false,
  error: null,

  preferences: createDefaultPreferences(),
  activeTab: emptyTab,
  projects: [],
  conversations: [],
  memories: [],
  transfers: [],
  codeArtifacts: [],
  attachments: [],
  stats: emptyStats,

  hydrate: async () => {
    if (get().loading) return;
    set({ loading: true, error: null });
    try {
      await ensureDefaultInbox();
      // A status check can finish a pending save before we read library counts.
      let activeTab = await getActiveTabContext();
      const preferences = await loadPreferences();
      let connectionError: string | null = null;
      if (location.pathname === "/popup.html" && activeTab.platform && activeTab.tabId != null &&
          !needsExtensionReload() && preferences.enabledPlatforms.includes(activeTab.platform) &&
          preferences.autoCaptureEnabled && !activeTab.messageCount &&
          ["idle", "active"].includes(activeTab.captureStatus)) {
        try {
          if (await connectCapture(activeTab.tabId, activeTab.url)) activeTab = await getActiveTabContext();
        } catch (err) {
          connectionError = err instanceof Error ? err.message : "Could not connect to the chat tab.";
        }
      }
      const [
        projects,
        conversations,
        memories,
        transfers,
        codeArtifacts,
        attachments,
        stats,
      ] = await Promise.all([
        listProjects(),
        listConversations(),
        listMemories(),
        listTransfers(50),
        listCodeArtifacts({ limit: 100 }),
        listAttachments(),
        getStorageStats(),
      ]);

      applyTheme(preferences.theme);

      set({
        initialized: true,
        error: connectionError,
        loading: false,
        preferences,
        activeTab,
        projects,
        conversations,
        memories,
        transfers,
        codeArtifacts,
        attachments,
        stats,
      });
      if (preferences.autoMemorySuggestions) {
        const chats = location.pathname === "/popup.html"
          ? conversations.filter(c => c.id === activeTab.conversationId)
          : location.pathname === "/sidepanel.html" ? conversations : [];
        for (const chat of chats) await suggestMemories(chat, preferences);
        if (chats.length) await get().refreshData();
      }
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : "Failed to initialize local database",
      });
    }
  },

  refreshData: async () => {
    try {
      const [
        projects,
        conversations,
        memories,
        transfers,
        codeArtifacts,
        attachments,
        stats,
      ] = await Promise.all([
        listProjects(),
        listConversations(),
        listMemories(),
        listTransfers(50),
        listCodeArtifacts({ limit: 100 }),
        listAttachments(),
        getStorageStats(),
      ]);
      set({
        projects,
        conversations,
        memories,
        transfers,
        codeArtifacts,
        attachments,
        stats,
      });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : "Failed to refresh local data",
      });
    }
  },

  refreshActiveTab: async () => {
    const activeTab = await getActiveTabContext();
    set({ activeTab });
  },

  updatePreferences: async (updates) => {
    try {
      const next = await savePreferences(updates);
      applyTheme(next.theme);
      set({ preferences: next, error: null });
      await sendExtensionMessage({
        type: "PREFERENCES_UPDATED",
        updatedAt: next.updatedAt,
      });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : "Failed to save preferences",
      });
    }
  },

  addProject: async (input) => {
    const project = await dbCreateProject(input);
    await get().refreshData();
    return project;
  },

  removeProject: async (projectId) => {
    if (projectId === DEFAULT_INBOX_PROJECT_ID) return;
    await dbDeleteProject(projectId);
    if (get().preferences.defaultProjectId === projectId) {
      await get().updatePreferences({ defaultProjectId: DEFAULT_INBOX_PROJECT_ID });
    }
    await get().refreshData();
  },

  addMemory: async (input) => {
    const item = createMemoryItem({
      projectId: input.projectId,
      content: input.content,
      category: input.category,
      status: "active",
    });
    const saved = await dbUpsertMemoryItem(item);
    await get().refreshData();
    return saved;
  },

  setMemoryStatus: async (id, status) => {
    await dbUpdateMemoryStatus(id, status);
    await get().refreshData();
  },

  pinMemory: async (id) => {
    await dbToggleMemoryPin(id);
    await get().refreshData();
  },

  removeMemory: async (id) => {
    await dbDeleteMemoryItem(id);
    await get().refreshData();
  },

  setCaptureStatus: async (status) => {
    const action =
      status === "active"
        ? "start"
        : status === "paused"
          ? "pause"
          : status === "stopped"
            ? "stop"
            : "exclude";
    const result = await sendExtensionMessage<{ captureStatus?: CaptureStatus }>({
      type: "CAPTURE_CONTROL", action,
    });
    if (result?.captureStatus !== status) {
      set({ error: "Capture did not change. Refresh the AI tab and check site access." });
      return;
    }
    set((state) => ({
      error: null,
      activeTab: { ...state.activeTab, captureStatus: status },
    }));
  },
}));


export function useCaptureUpdates() {
  useEffect(() => {
    if (!globalThis.chrome?.runtime?.onMessage) return;
    const onMessage = (message: { type?: string }) => {
      if (message?.type !== "CHAT_SAVED") return;
      const { refreshData, refreshActiveTab } = useAppStore.getState();
      void refreshData();
      void refreshActiveTab();
    };
    chrome.runtime.onMessage.addListener(onMessage);
    return () => chrome.runtime.onMessage.removeListener(onMessage);
  }, []);
}
