import { useEffect, useState } from "react";
import {
  ArrowLeftRight,
  BookmarkPlus,
  Brain,
  ChevronRight,
  MessageSquare,
  HardDrive,
  FolderKanban,
  PanelRightOpen,
  Pause,
  Play,
  Settings,
} from "lucide-react";
import { formatTokenCount } from "@contextbridge/utils";
import { useAppStore } from "@/stores/useAppStore";
import { Logo } from "@/components/Logo";
import { CaptureStatusBadge } from "@/components/StatusBadge";

export function PopupApp() {
  const {
    initialized,
    error,
    activeTab,
    projects,
    conversations,
    preferences,
    stats,
    hydrate,
    setCaptureStatus,
  } = useAppStore();

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const currentId = conversations.find(c => c.id === activeTab.conversationId)?.projectId
    ?? preferences.defaultProjectId;
  const currentProject =
    projects.find((p) => p.id === currentId) ?? projects[0];
  const isCapturing = activeTab.captureStatus === "active";

  const [actionError, setActionError] = useState("");
  const openPage = async (page: "overview" | "projects" | "memory" | "conversations" | "save" | "transfer" | "options") => {
    setActionError("");
    try {
      if (page === "overview" && chrome.sidePanel?.open && activeTab.tabId != null) {
        try {
          await chrome.sidePanel.open({ tabId: activeTab.tabId });
          window.close();
          return;
        } catch {
          // Browsers without a usable native panel can show the same UI in a tab.
        }
      }
      const params = new URLSearchParams({ page });
      if (activeTab.conversationId) params.set("conversation", activeTab.conversationId);
      if (activeTab.platform === "claude") params.set("to", "chatgpt");
      const url = chrome.runtime.getURL(page === "options" ? "options.html" : "sidepanel.html");
      await chrome.tabs.create({ url: url + "?" + params });
      window.close();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not open ContextBridge.");
    }
  };

  const handleToggleCapture = async () => {
    await setCaptureStatus(isCapturing ? "paused" : "active");
  };

  const platform = activeTab.platformDisplayName;
  const title = activeTab.conversationTitle || activeTab.title;
  const library = [
    ["projects", "Projects", stats.projects, FolderKanban],
    ["conversations", "Chats", stats.conversations, MessageSquare],
    ["memory", "Memories", stats.memoryItems, Brain],
  ] as const;

  return (
    <div className="cb-popup text-[13px]">
      <header className="flex items-center gap-2.5 px-4 py-3">
        <Logo size={34} />
        <div className="flex-1">
          <h1 className="text-base font-bold tracking-tight">ContextBridge</h1>
          <p className="text-[11px] text-zinc-600 dark:text-zinc-400">Switch your AI, not your workflow</p>
        </div>
        <button className="cb-quiet" aria-label="Settings" title="Settings" onClick={() => void openPage("options")}>
          <Settings size={18} />
        </button>
      </header>

      {(actionError || error) && (
        <p role="alert" className="mx-4 mb-3 text-rose-700 dark:text-rose-300">{actionError || error}</p>
      )}
      <main className="px-4">
        <section className="cb-card p-4" aria-label="Active conversation" aria-busy={!initialized}>
          <div className="flex items-center gap-2">
            <h2 className="min-w-0 flex-1 truncate text-base font-semibold tracking-tight">
              {!initialized ? "Loading…" : platform || "No AI tab detected"}
            </h2>
            <CaptureStatusBadge status={activeTab.captureStatus} />
            {platform && (
              <button className="cb-quiet" onClick={handleToggleCapture}
                aria-label={isCapturing ? "Pause Capture" : "Start Capture"}
                title={isCapturing ? "Pause Capture" : "Start Capture"}>
                {isCapturing ? <Pause size={16} /> : <Play size={16} />}
                {isCapturing ? "Pause" : "Start"}
              </button>
            )}
          </div>
          {platform ? (
            <>
              {title && title.toLowerCase() !== platform.toLowerCase() &&
                <p className="mt-1 line-clamp-2 break-words font-medium" title={title}>{title}</p>}
              <p className="mt-2 flex items-center gap-2 tabular-nums text-zinc-600 dark:text-zinc-400">
                <span>{activeTab.messageCount.toLocaleString()} {activeTab.messageCount === 1 ? "message" : "messages"}</span>
                <span aria-hidden="true">·</span>
                <span>Est. {formatTokenCount(activeTab.tokenEstimate)} tokens</span>
              </p>
            </>
          ) : (
            <p className="mt-2 text-zinc-600 dark:text-zinc-400">Open ChatGPT, Claude, Gemini, or DeepSeek to capture a chat.</p>
          )}
          <button className="mt-3 flex w-full items-center gap-2 border-t pt-3 text-left hover:text-indigo-600 dark:hover:text-indigo-300"
            onClick={() => void openPage("projects")} title={currentProject?.name}>
            <FolderKanban size={16} className="shrink-0 text-indigo-600 dark:text-indigo-300" />
            <span className="text-zinc-600 dark:text-zinc-400">Project</span>
            <span className="ml-auto truncate font-semibold">{currentProject?.name ?? "Inbox"}</span>
            <ChevronRight size={15} className="shrink-0" />
          </button>
        </section>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button className="cb-btn-primary" onClick={() => void openPage("transfer")}>
            <ArrowLeftRight size={17} /> Switch AI
          </button>
          <button className="cb-btn-secondary" onClick={() => void openPage("save")}>
            <BookmarkPlus size={16} /> Save Context
          </button>
        </div>
        <section className="my-4" aria-label="Local Database">
          <div className="mb-1 flex items-center justify-between">
            <button className="cb-quiet font-semibold" onClick={() => void openPage("projects")}>Workspaces</button>
            <span className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
              <HardDrive size={14} /> {initialized ? "Offline-first" : "Loading…"}
            </span>
          </div>
          {library.map(([page, label, count, Icon]) => (
            <button key={page} className="cb-library-row" onClick={() => void openPage(page)}>
              <Icon size={16} />
              {label}
              <span className="ml-auto font-semibold tabular-nums">{count.toLocaleString()}</span>
              <ChevronRight size={15} />
            </button>
          ))}
        </section>
      </main>
      <footer className="border-t px-4 py-2">
        <button className="cb-quiet w-full font-semibold text-indigo-700 dark:text-indigo-300" onClick={() => void openPage("overview")}>
          <PanelRightOpen size={16} /> Open Sidebar
        </button>
      </footer>
    </div>
  );
}
