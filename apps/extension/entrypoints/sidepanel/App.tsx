import { useEffect, useState, type ComponentType } from "react";
import {
  ArrowLeft,
  ArrowLeftRight,
  Brain,
  Check,
  Code2,
  Copy,
  FileText,
  FolderKanban,
  LayoutDashboard,
  MessageSquare,
  Pin,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import {
  DEFAULT_INBOX_PROJECT_ID,
  PLATFORM_CAPABILITIES,
  PRIMARY_PLATFORMS,
  type AIPlatform,
  type CompressionMode,
  type MemoryCategory,
  type NormalizedMessage,
} from "@contextbridge/shared-types";
import {
  generateContextPackage,
  type GeneratedContextResult,
} from "@contextbridge/context-engine";
import {
  listMessagesByConversation,
  moveConversation,
  saveContextSnapshot,
} from "@contextbridge/storage";
import { formatRelativeTime, formatTokenCount } from "@contextbridge/utils";
import { useAppStore, useCaptureUpdates } from "@/stores/useAppStore";
import { sendExtensionMessage } from "@/lib/messaging";
import { ProviderIcon, Providers } from "@/components/ProviderIcon";
import { Logo } from "@/components/Logo";
import { CaptureStatusBadge } from "@/components/StatusBadge";
import { ContextPreview } from "@/components/ContextPreview";

type NavSection =
  | "overview"
  | "conversations"
  | "projects"
  | "memory"
  | "transfer"
  | "code"
  | "files"
  | "settings";

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: ComponentType<{ className?: string }>;
}> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "conversations", label: "Chats", icon: MessageSquare },
  { id: "projects", label: "Projects", icon: FolderKanban },
  { id: "memory", label: "Memory", icon: Brain },
  { id: "transfer", label: "Transfer", icon: ArrowLeftRight },
  { id: "code", label: "Code", icon: Code2 },
  { id: "files", label: "Files", icon: FileText },
  { id: "settings", label: "Settings", icon: Settings },
];

const params = new URLSearchParams(window.location.search);
const page = params.get("page");

export function SidepanelApp() {
  const [activeNav, setActiveNav] = useState<NavSection>(
    page === "save" ? "transfer" :
      page === "projects" || page === "memory" || page === "conversations" || page === "transfer" ? page : "overview"
  );
  const [projectName, setProjectName] = useState("");
  const [projectDesc, setProjectDesc] = useState("");
  const [creating, setCreating] = useState(false);
  const [workspaceError, setWorkspaceError] = useState("");
  const [memoryProject, setMemoryProject] = useState("");
  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [convMessages, setConvMessages] = useState<NormalizedMessage[]>([]);
  const [sourceId, setSourceId] = useState(params.get("conversation"));
  const [destPlatform, setDestPlatform] = useState<AIPlatform>(
    params.get("to") === "chatgpt" ? "chatgpt" : "claude"
  );
  const [previewError, setPreviewError] = useState("");
  const [saveFeedback, setSaveFeedback] = useState("");
  const [compMode, setCompMode] = useState<CompressionMode>("smart");
  const [taskQuery, setTaskQuery] = useState("");
  const [contextResult, setContextResult] = useState<GeneratedContextResult | null>(null);
  const [generating, setGenerating] = useState(false);
  const [memContent, setMemContent] = useState("");
  const [memCategory, setMemCategory] = useState<MemoryCategory>("project_fact");
  const [memSearch, setMemSearch] = useState("");
  const [codeSearch, setCodeSearch] = useState("");
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);

  const handleGenerateContext = async (convId: string) => {
    const conv = conversations.find((c) => c.id === convId);
    if (!conv) return setPreviewError("Select a saved chat first.");
    const project =
      projects.find((p) => p.id === conv.projectId) ?? projects[0];
    if (!project) return setPreviewError("Refresh your projects and try again.");
    setPreviewError("");
    setSaveFeedback("");
    setContextResult(null);
    setGenerating(true);
    try {
      const msgs = await listMessagesByConversation(conv.id);
      if (!msgs.length) throw new Error("This chat has no saved messages. Refresh the AI tab and try again.");
      const res = await generateContextPackage({
        project,
        sourcePlatform: conv.platform,
        sourceConversationId: conv.id,
        destinationPlatform: destPlatform,
        messages: msgs,
        memories: memories.filter((m) => m.projectId === project.id),
        compressionMode: compMode,
        tokenBudget: preferences.defaultTokenBudget,
        taskQuery: compMode === "task" ? taskQuery : undefined,
        redactSecretsByDefault: page === "save" || preferences.redactSecretsByDefault,
      });
      setContextResult(res);
      if (page === "save") {
        await saveContextSnapshot({ projectId: project.id, conversationId: conv.id, pkg: res.package });
        try {
          await navigator.clipboard.writeText(res.prompt);
          setSaveFeedback("Saved and copied · ~" + formatTokenCount(res.optimizedTokenEstimate) + " tokens");
        } catch {
          setSaveFeedback("Saved locally. Use Copy in the preview below.");
        }
        await refreshData();
      }
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : "Could not build the preview.");
    } finally {
      setGenerating(false);
    }
  };

  const {
    initialized,
    error,
    activeTab,
    projects,
    conversations,
    memories,
    transfers,
    codeArtifacts,
    attachments,
    stats,
    preferences,
    hydrate,
    refreshData,
    updatePreferences,
    addProject,
    removeProject,
    addMemory,
    setMemoryStatus,
    pinMemory,
    removeMemory,
  } = useAppStore();

  useCaptureUpdates();
  const selectedUpdatedAt = conversations.find(c => c.id === selectedConvId)?.updatedAt;
  useEffect(() => {
    if (!selectedConvId) return;
    let current = true;
    void listMessagesByConversation(selectedConvId).then(messages => {
      if (current) setConvMessages(messages);
    });
    return () => { current = false; };
  }, [selectedConvId, selectedUpdatedAt]);

  const currentChat = conversations.find(c => c.id === (params.get("conversation") ?? activeTab.conversationId));
  const sourceChat = sourceId ? conversations.find(c => c.id === sourceId) : conversations[0];
  const memoryProjectId = projects.find(p => p.id === memoryProject)?.id ??
    currentChat?.projectId ?? preferences.defaultProjectId;
  const visibleMemories = memories.filter(m => m.projectId === memoryProjectId &&
    (m.content + " " + m.category.replace(/_/g, " ")).toLowerCase().includes(memSearch.trim().toLowerCase()));
  const projectOptions = projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = projectName.trim();
    if (!trimmed) return;
    setCreating(true);
    setWorkspaceError("");
    try {
      const project = await addProject({ name: trimmed, description: projectDesc.trim() });
      setMemoryProject(project.id);
      setProjectName("");
      setProjectDesc("");
    } catch (err) {
      setWorkspaceError(err instanceof Error ? err.message : "Could not create project.");
    } finally {
      setCreating(false);
    }
  };

  const handleOpenOptions = async () => {
    await sendExtensionMessage({ type: "OPEN_OPTIONS" });
  };

  return (
    <div className="cb-panel mx-auto flex min-h-screen max-w-5xl flex-col bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      {/* Header */}
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-zinc-200 bg-white px-4 py-2.5 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center gap-2">
          <Logo size={30} />
          <span className="text-base font-bold tracking-tight">ContextBridge</span>
        </div>
        <div className="flex items-center gap-1.5">
          <CaptureStatusBadge status={activeTab.captureStatus} />
          <button
            type="button"
            onClick={() => void refreshData()}
            className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            aria-label="Refresh local data"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Navigation bar designed for narrow side panel widths */}
      <nav
        aria-label="Sidebar navigation"
        className="grid grid-cols-4 sm:grid-cols-8 gap-1 border-b border-zinc-200 bg-white px-2 py-2 dark:border-zinc-800 dark:bg-zinc-900"
      >
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const selected = activeNav === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveNav(id)}
              aria-current={selected ? "page" : undefined}
              className={`flex min-w-0 flex-col items-center gap-1 rounded-lg px-0.5 py-2 text-[11px] sm:text-xs font-medium transition-colors ${
                selected
                  ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300"
                  : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </nav>

      {(workspaceError || error) && (
        <div
          role="alert"
          className="cb-error m-3 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300"
        >
          {workspaceError || error}
        </div>
      )}

      {/* Main content */}
      <main className="min-w-0 flex-1 space-y-4 p-3 sm:p-5">
        {!initialized ? (
          <div className="space-y-2.5" aria-busy="true">
            <div className="h-20 animate-pulse rounded-lg bg-zinc-200/70 dark:bg-zinc-800/70" />
            <div className="h-28 animate-pulse rounded-lg bg-zinc-200/70 dark:bg-zinc-800/70" />
          </div>
        ) : null}

        {initialized && activeNav === "overview" && (
          <>
            <section className="cb-session p-4">
              <div className="flex items-center gap-2">
                <ProviderIcon platform={activeTab.platform} />
                <h2 className="text-base font-semibold tracking-tight">
                  {activeTab.platformDisplayName ?? "No AI tab detected"}
                </h2>
              </div>
              {activeTab.platform ? (
                <>
                  <p className="mt-3 line-clamp-2 break-words text-lg font-semibold leading-tight tracking-tight">
                    {activeTab.conversationTitle || activeTab.title || "Active session"}
                  </p>
                  <p className="mt-1 text-xs tabular-nums text-zinc-600 dark:text-zinc-300">
                    {activeTab.messageCount.toLocaleString()} {activeTab.messageCount === 1 ? "message" : "messages"}
                    {" · "}Est. {formatTokenCount(activeTab.tokenEstimate)} tokens
                  </p>
                </>
              ) : (
                <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">Open a supported AI chat to start capturing messages.</p>
              )}
              <button className="cb-btn-primary mt-4 w-full" type="button"
                onClick={() => {
                  if (!currentChat) {
                    setActiveNav(conversations.length ? "conversations" : "projects");
                    return;
                  }
                  if (sourceId !== currentChat.id) {
                    setContextResult(null);
                    setPreviewError("");
                    setSourceId(currentChat.id);
                    if (destPlatform === currentChat.platform) {
                      setDestPlatform(currentChat.platform === "claude" ? "chatgpt" : "claude");
                    }
                  }
                  setActiveNav("transfer");
                }}>
                {currentChat ? <><ArrowLeftRight size={16}/> Switch AI</>
                  : conversations.length ? <><MessageSquare size={16}/> Browse chats</>
                  : <><FolderKanban size={16}/> Open projects</>}
              </button>
            </section>

            <section className="cb-card p-3">
              <h2 className="mb-2 text-base font-semibold tracking-tight">Local library</h2>
              <dl className="cb-stats">
                <LibraryCount label="Projects" value={stats.projects} />
                <LibraryCount label="Chats" value={stats.conversations} />
                <LibraryCount label="Messages" value={stats.messages} />
                <LibraryCount label="Memories" value={stats.memoryItems} />
                <LibraryCount label="Snapshots" value={stats.contextSnapshots} />
                <LibraryCount label="Transfers" value={stats.transfers} />
              </dl>
            </section>

            <section className="cb-card p-3">
              <h2 className="mb-3 text-base font-semibold tracking-tight">Platform status</h2>
              <ul className="space-y-1.5">
                {PRIMARY_PLATFORMS.map((id) => {
                  const cap = PLATFORM_CAPABILITIES[id];
                  return (
                    <li
                      key={id}
                      className="flex items-center justify-between text-xs"
                    >
                      <a className="flex min-h-9 items-center gap-3 hover:underline" href={cap.baseUrl}
                        target="_blank" rel="noopener noreferrer" aria-label={`Open ${cap.displayName} in a new tab`}>
                        <ProviderIcon platform={id}/>{cap.displayName}
                      </a>
                      <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[11px] font-medium capitalize text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                        {cap.status}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                If a chat site changes, check the preview for missing messages.
              </p>
            </section>

            <section className="cb-card flex items-start gap-2.5 p-3">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
              <div className="text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-400">
                <p className="font-medium text-zinc-900 dark:text-zinc-100">
                  Local-first storage active
                </p>
                <p>
                  Cloud sync is {preferences.cloudSyncEnabled ? "enabled" : "disabled by default"}.
                  Secret redaction is{" "}
                  {preferences.redactSecretsByDefault ? "on" : "off"}.
                </p>
              </div>
            </section>
          </>
        )}

        {initialized && activeNav === "projects" && (
          <>
            <form onSubmit={handleCreateProject} className="cb-card space-y-2 p-3">
              <h2 className="text-base font-semibold tracking-tight">New Project Workspace</h2>
              <input
                type="text"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                placeholder="Project name (e.g. E-commerce App)"
                className="cb-input"
                aria-label="Project name"
                maxLength={160}
                required
              />
              <input
                type="text"
                value={projectDesc}
                onChange={(e) => setProjectDesc(e.target.value)}
                placeholder="Short description (optional)"
                className="cb-input"
                aria-label="Project description"
              />
              <button
                type="submit"
                disabled={creating || !projectName.trim()}
                className="cb-btn-primary w-full"
              >
                <Plus className="h-3.5 w-3.5" />
                {creating ? "Creating…" : "Create Project"}
              </button>
            </form>

            <section className="cb-card space-y-3 p-3 text-xs">
              <label className="block">Default project for new chats
                <select className="cb-input mt-1" value={preferences.defaultProjectId}
                  onChange={e => void updatePreferences({ defaultProjectId: e.target.value })}>
                  {projectOptions}
                </select>
              </label>
              <h2 className="font-semibold">Assign saved chats</h2>
              <p>Moving a chat also moves its suggested memories, code and files. Saved snapshots stay in their original project.</p>
              {!conversations.length && <p>Capture a chat to assign it here.</p>}
              {conversations.map(chat => (
                <label className="block" key={chat.id}>
                  {chat.title} ({chat.platform}) {currentChat?.id === chat.id && "· Current chat"}
                  <select className="cb-input mt-1" value={chat.projectId}
                    aria-label={"Project for " + chat.title}
                    onChange={async e => {
                      const id = e.target.value;
                      setWorkspaceError("");
                      try {
                        await moveConversation(chat.id, id);
                        setMemoryProject(id);
                        setContextResult(null);
                        await refreshData();
                      } catch (err) {
                        setWorkspaceError(err instanceof Error ? err.message : "Could not move chat.");
                      }
                    }}>
                    {projectOptions}
                  </select>
                </label>
              ))}
            </section>

            <div className="space-y-2">
              {projects.map((project) => (
                <article key={project.id} className="cb-card p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate text-xs font-semibold">
                        {project.name}
                        {project.id === preferences.defaultProjectId && (
                          <span className="ml-1.5 rounded bg-zinc-100 px-1.5 py-0.5 text-[11px] font-normal text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                            Default
                          </span>
                        )}
                      </h3>
                      {project.description && (
                        <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                          {project.description}
                        </p>
                      )}
                      <p className="mt-1 text-[11px] text-zinc-600 dark:text-zinc-400">
                        Updated {formatRelativeTime(project.updatedAt)}
                      </p>
                      <button type="button" className="mt-2 text-xs text-indigo-500 underline"
                        onClick={() => { setMemoryProject(project.id); setMemSearch(""); setActiveNav("memory"); }}>
                        Chats ({conversations.filter(c => c.projectId === project.id).length}) · View memories ({memories.filter(m => m.projectId === project.id).length})
                      </button>
                    </div>
                    {project.id !== DEFAULT_INBOX_PROJECT_ID && (
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm("Delete this project and its memories? Its chats will move to Inbox.")) {
                            void removeProject(project.id);
                            setMemoryProject("");
                            setContextResult(null);
                          }
                        }}
                        className="rounded p-1 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                        aria-label={`Delete project ${project.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </>
        )}

        {initialized && activeNav === "conversations" && (
          <section className="space-y-2">
            {selectedConvId ? (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedConvId(null);
                    setConvMessages([]);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to conversations
                </button>
                {convMessages.length === 0 ? (
                  <EmptyState
                    icon={MessageSquare}
                    title="No messages stored"
                    description="No captured messages are currently linked to this conversation."
                  />
                ) : (
                  convMessages.map((msg) => (
                    <article key={msg.id} className="cb-card p-2.5">
                      <div className="mb-1 flex items-center justify-between text-[11px]">
                        <span className="font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                          {msg.role}
                        </span>
                        <span className="text-zinc-600 dark:text-zinc-400">
                          {msg.status} · {formatTokenCount(msg.tokenEstimate ?? 0)} tok
                        </span>
                      </div>
                      <p className="whitespace-pre-wrap break-words text-[11px] leading-relaxed text-zinc-800 dark:text-zinc-200">
                        {msg.markdown}
                      </p>
                    </article>
                  ))
                )}
              </div>
            ) : conversations.length === 0 ? (
              <EmptyState
                icon={MessageSquare}
                title="No captured conversations yet"
                description="Open ChatGPT, Claude, Gemini, or DeepSeek with capture enabled to save conversations locally."
              />
            ) : (
              conversations.map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => setSelectedConvId(conv.id)}
                  className="cb-card block w-full p-3 text-left transition-colors hover:border-indigo-300 dark:hover:border-indigo-800"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="truncate text-xs font-semibold">{conv.title}</h3>
                    <span className="shrink-0 rounded bg-zinc-100 px-1.5 py-0.5 text-[11px] capitalize text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                      {conv.captureCompleteness}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                    <span className="capitalize">{conv.platform}</span>
                    <span>
                      {conv.messageCount} msgs · {formatTokenCount(conv.tokenEstimate)} tok
                    </span>
                  </div>
                </button>
              ))
            )}
          </section>
        )}

        {initialized && activeNav === "memory" && (
          <section className="space-y-3">
            <label className="block text-xs font-semibold">Memory project
              <select className="cb-input mt-1" value={memoryProjectId}
                onChange={e => { setMemoryProject(e.target.value); setMemSearch(""); }}>
                {projectOptions}
              </select>
            </label>
            <p className="text-xs">
              {preferences.autoMemorySuggestions
                ? "Suggestions come from your saved messages. Only active memories are used as project context."
                : "Automatic suggestions are off. Enable them in Settings or add a memory below."}
            </p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!memContent.trim()) return;
                await addMemory({
                  projectId: memoryProjectId,
                  content: memContent.trim(),
                  category: memCategory,
                });
                setMemContent("");
              }}
              className="cb-card space-y-2 p-3"
            >
              <h2 className="text-base font-semibold tracking-tight">Add Project Memory</h2>
              <textarea
                value={memContent}
                onChange={(e) => setMemContent(e.target.value)}
                rows={2}
                placeholder="e.g. Use PostgreSQL with pgvector for embeddings."
                className="cb-input"
                aria-label="Memory content"
                required
              />
              <div className="flex gap-2">
                <select
                  value={memCategory}
                  onChange={(e) => setMemCategory(e.target.value as MemoryCategory)}
                  className="cb-input flex-1"
                  aria-label="Memory category"
                >
                  <option value="project_fact">Project fact</option>
                  <option value="technical_decision">Technical decision</option>
                  <option value="requirement">Requirement</option>
                  <option value="user_preference">User preference</option>
                  <option value="coding_convention">Coding convention</option>
                  <option value="known_error">Known error</option>
                </select>
                <button
                  type="submit"
                  disabled={!memContent.trim()}
                  className="cb-btn-primary"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Save
                </button>
              </div>
            </form>

            <input
              type="search"
              value={memSearch}
              onChange={(e) => setMemSearch(e.target.value)}
              placeholder="Search memories…"
              className="cb-input"
              aria-label="Search memories"
            />

            <div className="space-y-2">
              {visibleMemories.length === 0 ? (
                <EmptyState
                  icon={Brain}
                  title={memSearch ? "No matching memories" : "No memories in this project yet"}
                  description="Check the selected project, assign a chat in Projects, or add a fact above."
                />
              ) : (
                visibleMemories
                  .map((mem) => (
                    <article key={mem.id} className="cb-card space-y-1.5 p-3">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-medium capitalize text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                          {mem.category.replace(/_/g, " ")}
                        </span>
                        <span className="capitalize text-zinc-600 dark:text-zinc-400">{mem.status}</span>
                      </div>
                      <p className="text-xs leading-relaxed">{mem.content}</p>
                      {mem.sourceConversationId && <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                        From {conversations.find(c => c.id === mem.sourceConversationId)?.title ?? "saved chat"}
                      </p>}
                      <div className="flex items-center justify-end gap-1 pt-1">
                        {mem.status === "candidate" && (
                          <button
                            type="button"
                            onClick={() => void setMemoryStatus(mem.id, "active")}
                            className="rounded px-2 py-0.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/60"
                          >
                            Approve
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void pinMemory(mem.id)}
                          aria-label={mem.pinned ? "Unpin memory" : "Pin memory"}
                          className={`rounded p-1 ${
                            mem.pinned
                              ? "text-indigo-600 dark:text-indigo-400"
                              : "text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                          }`}
                        >
                          <Pin className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void removeMemory(mem.id)}
                          aria-label="Delete memory"
                          className="rounded p-1 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </article>
                  ))
              )}
            </div>
          </section>
        )}

        {initialized && activeNav === "transfer" && (
          <section className="space-y-3">
            {conversations.length === 0 ? (
              <EmptyState
                icon={ArrowLeftRight}
                title="No saved chats yet"
                description="Choose an assistant and capture a conversation. Return here to review it before switching AI."
                providers
              />
            ) : (
              <>
                <fieldset disabled={generating} className="cb-card cb-transfer space-y-2.5 p-3"
                  onChange={() => { setContextResult(null); setPreviewError(""); }}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-2xl font-semibold tracking-tight">{page === "save" ? "Save Context" : "Switch AI"}</h2>
                    <div className="cb-destinations" role="group" aria-label="Quick destination">
                      {PRIMARY_PLATFORMS.map(id =>
                        <button key={id} type="button" aria-pressed={id === destPlatform}
                          aria-label={`Transfer to ${PLATFORM_CAPABILITIES[id].displayName}`}
                          title={PLATFORM_CAPABILITIES[id].displayName}
                          onClick={() => {
                            if (id === destPlatform) return;
                            setDestPlatform(id);
                            setContextResult(null);
                            setPreviewError("");
                          }}>
                          <ProviderIcon platform={id} />
                        </button>)}
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {page === "save"
                      ? "Save a local snapshot and copy the prompt in one click."
                      : "Check the source chat and destination, then review the preview before inserting. You send the message yourself."}
                  </p>
                  <label htmlFor="source-chat" className="block pt-1 text-xs font-medium">Source conversation</label>
                  <div className="cb-source">
                    {sourceChat && <ProviderIcon platform={sourceChat.platform} />}
                    <select id="source-chat"
                      className="cb-input"
                      value={sourceId ?? conversations[0]?.id ?? ""}
                      onChange={(e) => setSourceId(e.target.value)}
                    >
                      {sourceId && !conversations.some(c => c.id === sourceId) && (
                        <option disabled value={sourceId}>Select a saved chat</option>
                      )}
                      {conversations.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title} ({PLATFORM_CAPABILITIES[c.platform].displayName})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2">
                    <label className="min-w-0 text-xs font-medium">Destination AI
                    <select
                      aria-label="Destination AI"
                      className="cb-input mt-2"
                      value={destPlatform}
                      onChange={(e) => setDestPlatform(e.target.value as AIPlatform)}
                    >
                      {PRIMARY_PLATFORMS.map((id) => (
                        <option key={id} value={id}>
                          {PLATFORM_CAPABILITIES[id].displayName}
                        </option>
                      ))}
                    </select>
                    </label>
                    <label className="min-w-0 text-xs font-medium">Compression mode
                    <select
                      aria-label="Compression mode"
                      className="cb-input mt-2"
                      value={compMode}
                      onChange={(e) => setCompMode(e.target.value as CompressionMode)}
                    >
                      <option value="smart">Smart context</option>
                      <option value="minimal">Minimal</option>
                      <option value="full">Full transcript</option>
                      <option value="task">Task-focused</option>
                    </select>
                    </label>
                  </div>
                  {compMode === "task" && (
                    <input
                      type="text"
                      value={taskQuery}
                      onChange={(e) => setTaskQuery(e.target.value)}
                      placeholder="Focus task (e.g. authentication API)"
                      className="cb-input"
                      aria-label="Task focus query"
                    />
                  )}
                  <button
                    type="button"
                    disabled={generating || !sourceChat}
                    onClick={() => {
                      if (sourceChat) void handleGenerateContext(sourceChat.id);
                    }}
                    className="cb-btn-primary w-full"
                  >
                    {generating ? "Generating…" : page === "save" ? "Save and copy" : "Build Context Preview"}
                  </button>
                  {saveFeedback && contextResult && <p role="status" className="text-xs">{saveFeedback}</p>}
                  {previewError && <p role="alert" className="text-xs text-rose-500">{previewError}</p>}
                </fieldset>

                {contextResult && (
                  <ContextPreview
                    result={contextResult}
                    onSaveSnapshot={page === "save" ? undefined : async () => {
                      const convId = contextResult.package.source.conversationId;
                      const projId =
                        contextResult.package.source.projectId ??
                        DEFAULT_INBOX_PROJECT_ID;
                      await saveContextSnapshot({
                        projectId: projId,
                        conversationId: convId,
                        pkg: contextResult.package,
                      });
                      await refreshData();
                    }}
                    onApproveTransfer={async (editedPrompt) => {
                      const response = await sendExtensionMessage<{
                        inserted?: boolean;
                        error?: string;
                        requiresManualCopy?: boolean;
                      }>({
                        type: "START_TRANSFER",
                        sourceConversationId:
                          contextResult.package.source.conversationId,
                        sourcePlatform: contextResult.package.source.platform,
                        destinationPlatform:
                          contextResult.package.destination.platform,
                        projectId: contextResult.package.source.projectId,
                        compressionMode:
                          contextResult.package.metadata.compressionMode,
                        tokenEstimate:
                          contextResult.package.metadata.optimizedTokenEstimate,
                        prompt: editedPrompt,
                      });
                      await refreshData();
                      return {
                        inserted: Boolean(response?.inserted),
                        error: response?.error,
                        requiresManualCopy: response?.requiresManualCopy ?? true,
                      };
                    }}
                  />
                )}
              </>
            )}

            {transfers.length > 0 && (
              <div className="space-y-2 pt-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Recent Transfers
                </h3>
                {transfers.slice(0, 10).map((tr) => (
                  <article key={tr.id} className="cb-card p-2.5 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium capitalize">
                        {tr.sourcePlatform} → {tr.destinationPlatform}
                      </span>
                      <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[11px] capitalize text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                        {tr.transferStatus.replace("_", " ")}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-zinc-600 dark:text-zinc-400">
                      {formatTokenCount(tr.tokenEstimate)} tok ·{" "}
                      {formatRelativeTime(tr.createdAt)}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {initialized && activeNav === "code" && (
          <section className="space-y-2">
            <input
              type="search"
              value={codeSearch}
              onChange={(e) => setCodeSearch(e.target.value)}
              placeholder="Filter code snippets…"
              className="cb-input"
              aria-label="Filter code snippets"
            />
            {codeArtifacts.filter((c) =>
              !codeSearch.trim()
                ? true
                : c.code.toLowerCase().includes(codeSearch.toLowerCase()) ||
                  c.language.toLowerCase().includes(codeSearch.toLowerCase())
            ).length === 0 ? (
              <EmptyState
                icon={Code2}
                title="No code artifacts yet"
                description="Code blocks from captured conversations are automatically indexed here."
              />
            ) : (
              codeArtifacts
                .filter((c) =>
                  !codeSearch.trim()
                    ? true
                    : c.code.toLowerCase().includes(codeSearch.toLowerCase()) ||
                      c.language.toLowerCase().includes(codeSearch.toLowerCase())
                )
                .map((artifact) => (
                  <article key={artifact.id} className="cb-card space-y-1.5 p-2.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                        {artifact.language}
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(artifact.code);
                            setCopiedCodeId(artifact.id);
                            setTimeout(() => setCopiedCodeId(null), 1500);
                          } catch {
                            // ignore
                          }
                        }}
                        className="inline-flex items-center gap-1 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                      >
                        {copiedCodeId === artifact.id ? (
                          <Check className="h-3 w-3 text-emerald-600" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        {copiedCodeId === artifact.id ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <pre className="max-h-40 overflow-auto rounded bg-zinc-900 p-2 text-[11px] text-zinc-100">
                      <code>{artifact.code}</code>
                    </pre>
                  </article>
                ))
            )}
          </section>
        )}

        {initialized && activeNav === "files" && (
          <section className="space-y-2">
            {attachments.length === 0 ? (
              <EmptyState
                icon={FileText}
                title="No attachment metadata captured"
                description="Accessible attachment metadata and reattachment checklists appear here."
              />
            ) : (
              attachments.map((att) => (
                <article key={att.id} className="cb-card flex items-center justify-between gap-2 p-3">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium">{att.filename}</p>
                    <p className="text-[11px] text-zinc-600 dark:text-zinc-400">{att.mimeType}</p>
                  </div>
                  <span className="shrink-0 rounded bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                    {att.availabilityStatus.replace(/_/g, " ")}
                  </span>
                </article>
              ))
            )}
          </section>
        )}

        {initialized && activeNav === "settings" && (
          <section className="cb-card space-y-3 p-3">
            <h2 className="text-base font-semibold tracking-tight">Quick Settings</h2>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Mode: <strong className="capitalize text-zinc-800 dark:text-zinc-200">{preferences.processingMode.replace("_", " ")}</strong>
              {" · "}
              Budget: <strong className="text-zinc-800 dark:text-zinc-200">{preferences.defaultTokenBudget.toLocaleString()}</strong> tokens
            </p>
            <button
              type="button"
              onClick={handleOpenOptions}
              className="cb-btn-primary w-full"
            >
              <Settings className="h-3.5 w-3.5" />
              Open Full Settings
            </button>
          </section>
        )}
      </main>
    </div>
  );
}

function LibraryCount({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-xs text-zinc-600 dark:text-zinc-400">{label}</dt>
      <dd className="text-sm font-semibold tabular-nums">{value.toLocaleString()}</dd>
    </div>
  );
}

function EmptyState({
  icon: Icon,
  title,
  description,
  providers = false,
}: {
  providers?: boolean;
  icon: ComponentType<{ className?: string }>;
  title: string;
  description: string;
}) {
  return (
    <div className="cb-card flex flex-col items-center px-4 py-10 text-center">
      <div className="mb-3 rounded-xl bg-indigo-50 p-3 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
      <p className="mt-1 max-w-[320px] text-balance text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
        {description}
      </p>
      {providers && <Providers/>}
    </div>
  );
}
