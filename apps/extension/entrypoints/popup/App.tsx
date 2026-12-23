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
import { useAppStore, useCaptureUpdates } from "@/stores/useAppStore";
import { ProviderIcon, Providers } from "@/components/ProviderIcon";
import { Logo } from "@/components/Logo";
import { CaptureStatusBadge } from "@/components/StatusBadge";
import { needsExtensionReload, siteAccessError } from "@/lib/messaging";
import { saveActiveContext } from "@/lib/saveContext";
import { version } from "../../package.json";

export function PopupApp() {
  useCaptureUpdates();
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
  const [scan, setScan] = useState("");
  useEffect(() => {
    setScan("");
    if (!isCapturing || activeTab.messageCount || activeTab.platform !== "chatgpt" ||
        activeTab.tabId == null || !activeTab.url.includes("/c/")) return;
    let current = true;
    void chrome.tabs.sendMessage(activeTab.tabId, { type: "GET_CAPTURE_COUNTS" }, { frameId: 0 })
      .then(result => { if (current) setScan(result?.summary ?? ""); })
      .catch(() => { if (current) setScan("Page inspection unavailable."); });
    return () => { current = false; };
  }, [isCapturing, activeTab.messageCount, activeTab.platform, activeTab.tabId, activeTab.url]);

  const [actionError, setActionError] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [manualCopy, setManualCopy] = useState("");
  const saveContext = async () => {
    if (saving) return;
    setSaving(true);
    setActionError("");
    setFeedback("");
    setManualCopy("");
    try {
      const result = await saveActiveContext(activeTab, preferences);
      try {
        await navigator.clipboard.writeText(result.prompt);
        setFeedback("Saved and copied · ~" + formatTokenCount(result.optimizedTokenEstimate) + " tokens");
      } catch {
        setFeedback("Saved locally. Copy the prompt below.");
        setManualCopy(result.prompt);
      }
      void useAppStore.getState().refreshActiveTab();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not save context.");
    } finally {
      setSaving(false);
    }
  };
  const saveSelection = async () => {
    if (activeTab.tabId == null) return;
    setActionError("");
    try {
      const result = await chrome.tabs.sendMessage(activeTab.tabId, { type: "SAVE_SELECTION" }, { frameId: 0 });
      if (!result?.ok) throw new Error(result?.error || "Refresh the chat tab to enable selection saving.");
      await hydrate();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not save selected text.");
    }
  };
  const requestSiteAccess = async () => {
    try {
      const origin = new URL(activeTab.url).origin;
      const granted = await chrome.permissions.request({ origins: [origin + "/*"] });
      if (!granted) return;
      setActionError("");
      await hydrate();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not request site access.");
    }
  };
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
      const conversationId = activeTab.conversationId;
      const params = new URLSearchParams({ page });
      if (conversationId) params.set("conversation", conversationId);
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
        <Logo size={30} />
        <div className="flex-1">
          <h1 className="text-lg font-bold tracking-tight">ContextBridge</h1>
        </div>
        {initialized && (isCapturing && !activeTab.messageCount
          ? <span role="status" className="text-xs text-zinc-500 dark:text-zinc-300">Waiting for messages</span>
          : <CaptureStatusBadge status={activeTab.captureStatus} />)}
        <button className="cb-quiet" aria-label="Settings" title="Settings" onClick={() => void openPage("options")}>
          <Settings size={18} />
        </button>
      </header>

      {needsExtensionReload() && (
        <div role="alert" className="mx-4 mb-3">
          Brave or Chrome is still running v{chrome.runtime.getManifest().version}. Reopen the popup after updating.
          <button className="cb-btn-primary mt-2" onClick={() => chrome.runtime.reload()}>
            Reload ContextBridge v{version}
          </button>
        </div>
      )}
      {(actionError || error) && (
        <p role="alert" className="mx-4 mb-3 text-rose-700 dark:text-rose-300">{actionError || error}</p>
      )}
      {(actionError || error) === siteAccessError && (
        <button className="cb-btn-secondary mx-4 mb-3" onClick={() => void requestSiteAccess()}>
          Allow access to {new URL(activeTab.url).hostname}
        </button>
      )}
      <main className="px-4 pt-4">
        <section className="cb-session p-3.5" aria-label="Active conversation" aria-busy={!initialized}>
          <div className="flex flex-wrap items-center gap-2">
            {platform && <ProviderIcon platform={activeTab.platform} />}
            <h2 className="flex-1 text-base font-semibold leading-tight tracking-tight">
              {!initialized ? "Loading…" : platform || "Start a conversation"}
            </h2>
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
                <p className="mt-3 line-clamp-2 break-words text-lg font-semibold leading-tight tracking-tight" title={title}>{title}</p>}
              <p className="mt-2 flex items-center gap-2 tabular-nums text-zinc-600 dark:text-zinc-400">
                <span>{activeTab.messageCount.toLocaleString()} {activeTab.messageCount === 1 ? "message" : "messages"}</span>
                <span aria-hidden="true">·</span>
                <span>Est. {formatTokenCount(activeTab.tokenEstimate)} tokens</span>
              </p>
              {isCapturing && (!activeTab.messageCount || activeTab.captureCounts?.detected === 0) &&
                activeTab.platform === "chatgpt" && activeTab.url.includes("/c/") && (
                <p className="mt-2 text-xs">
                  {activeTab.messageCount ? "Automatic capture hasn't detected any messages in this tab. " : activeTab.captureCounts
                    ? `${activeTab.captureCounts.detected} detected · ${activeTab.captureCounts.confirmed} confirmed. `
                    : "No messages saved yet. "}
                  {scan}
                  <button className="cb-btn-secondary mt-2" onClick={() => void saveSelection()}>
                    Save highlighted text
                  </button>
                </p>
              )}
            </>
          ) : (
            initialized && <>
              <p className="mt-2 text-slate-600 dark:text-slate-300">Choose an assistant to open a chat in a new tab.</p>
              <Providers />
            </>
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
          <button className="cb-btn-secondary" disabled={!initialized || saving}
            title="Save a local snapshot and copy the compact prompt"
            onClick={() => void (activeTab.platform ? saveContext() : openPage("save"))}>
            <BookmarkPlus size={16} /> {saving ? "Saving…" : "Save Context"}
          </button>
        </div>
        {feedback && <p role="status" className="mt-2 text-xs">{feedback}</p>}
        {manualCopy && <textarea aria-label="Saved prompt" className="cb-input mt-2 w-full"
          readOnly value={manualCopy} onFocus={e => e.currentTarget.select()} />}
        <section className="cb-library" aria-label="Local Database">
          <div className="mb-1 flex items-center justify-between pr-2">
            <h2 className="px-2 py-2 text-sm font-semibold">Library</h2>
            <span className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
              <HardDrive size={14} /> {initialized ? "Stored locally" : "Loading…"}
            </span>
          </div>
          {library.map(([page, label, count, Icon]) => (
            <button key={page} className="cb-library-row" onClick={() => void openPage(page)}>
              <Icon size={16} />
              {label}
              <span className="cb-count ml-auto font-semibold tabular-nums">{count.toLocaleString()}</span>
              <ChevronRight size={15} />
            </button>
          ))}
        </section>
      </main>
      <footer className="border-t bg-white px-4 py-2 dark:bg-zinc-900">
        <button className="cb-quiet w-full font-semibold text-indigo-700 dark:text-indigo-300" onClick={() => void openPage("overview")}>
          <PanelRightOpen size={16} /> Open side panel
        </button>
      </footer>
    </div>
  );
}
