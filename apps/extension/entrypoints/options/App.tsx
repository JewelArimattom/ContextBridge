import { useEffect, useState, type ComponentType } from "react";
import {
  Brain,
  Check,
  Cpu,
  Download,
  Radar,
  Shield,
  SlidersHorizontal,
  Trash2,
  Wrench,
} from "lucide-react";
import {
  PLATFORM_CAPABILITIES,
  PRIMARY_PLATFORMS,
  type AIPlatform,
  type CompressionMode,
  type ProcessingMode,
  type ThemePreference,
} from "@contextbridge/shared-types";
import {
  clearAllLocalData,
  exportAllLocalData,
} from "@contextbridge/storage";
import { formatBytes } from "@contextbridge/utils";
import { useAppStore } from "@/stores/useAppStore";
import { Logo } from "@/components/Logo";

type SettingsSection =
  | "general"
  | "capture"
  | "ai"
  | "memory"
  | "privacy"
  | "advanced";

const SECTIONS: Array<{
  id: SettingsSection;
  label: string;
  icon: ComponentType<{ className?: string }>;
}> = [
  { id: "general", label: "General", icon: SlidersHorizontal },
  { id: "capture", label: "Capture", icon: Radar },
  { id: "ai", label: "AI Processing", icon: Cpu },
  { id: "memory", label: "Memory", icon: Brain },
  { id: "privacy", label: "Privacy", icon: Shield },
  { id: "advanced", label: "Advanced", icon: Wrench },
];

const TOKEN_BUDGET_OPTIONS = [1000, 2000, 4000, 8000, 16000, 32000];

export function OptionsApp() {
  const [section, setSection] = useState<SettingsSection>("general");
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const {
    initialized,
    preferences,
    projects,
    stats,
    hydrate,
    updatePreferences,
    refreshData,
  } = useAppStore();

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const notifySaved = (msg = "Settings saved") => {
    setSavedToast(msg);
    setTimeout(() => setSavedToast(null), 1800);
  };

  const patch = async (updates: Parameters<typeof updatePreferences>[0]) => {
    await updatePreferences(updates);
    notifySaved();
  };

  const togglePlatform = async (platform: AIPlatform) => {
    const exists = preferences.enabledPlatforms.includes(platform);
    const next = exists
      ? preferences.enabledPlatforms.filter((p) => p !== platform)
      : [...preferences.enabledPlatforms, platform];
    await patch({ enabledPlatforms: next });
  };

  const handleExportAll = async () => {
    const payload = await exportAllLocalData();
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `contextbridge-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notifySaved("Backup exported");
  };

  const handleClearAll = async () => {
    await clearAllLocalData();
    await refreshData();
    setConfirmClear(false);
    notifySaved("Local database cleared");
  };

  return (
    <div className="cb-settings min-h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <div className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-5 sm:px-6 sm:py-8 md:flex-row">
        {/* Sidebar */}
        <aside className="w-full shrink-0 md:sticky md:top-8 md:w-52 md:self-start">
          <div className="mb-4 flex items-center gap-2.5">
            <Logo size={30} />
            <div>
              <h1 className="text-base font-bold tracking-tight">ContextBridge</h1>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Extension Settings
              </p>
            </div>
          </div>
          <nav aria-label="Settings sections" className="grid grid-cols-2 gap-1 sm:grid-cols-3 md:grid-cols-1">
            {SECTIONS.map(({ id, label, icon: Icon }) => {
              const active = section === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSection(id)}
                  aria-current={active ? "page" : undefined}
                  className={`flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs font-medium transition-colors ${
                    active
                      ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300"
                      : "text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/70 dark:hover:text-zinc-100"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {label}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Content */}
        <main className="min-w-0 flex-1 space-y-4">
          {savedToast && (
            <div
              role="status"
              className="fixed bottom-5 right-5 inline-flex items-center gap-1.5 rounded-md bg-zinc-900 px-3 py-2 text-xs font-medium text-white shadow-lg dark:bg-zinc-100 dark:text-zinc-900"
            >
              <Check className="h-3.5 w-3.5 text-emerald-400 dark:text-emerald-600" />
              {savedToast}
            </div>
          )}

          {!initialized ? (
            <div className="h-48 animate-pulse rounded-lg bg-zinc-200/70 dark:bg-zinc-800/70" />
          ) : null}

          {initialized && section === "general" && (
            <section className="cb-card space-y-4 p-5">
              <SectionHeading
                title="General"
                description="Appearance, default project, destination platform, and context budgets."
              />

              <FieldRow label="Theme" htmlFor="theme-select">
                <select
                  id="theme-select"
                  className="cb-input max-w-[200px]"
                  value={preferences.theme}
                  onChange={(e) => void patch({ theme: e.target.value as ThemePreference })}
                >
                  <option value="system">System</option>
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                </select>
              </FieldRow>

              <FieldRow label="Default Project" htmlFor="project-select">
                <select
                  id="project-select"
                  className="cb-input max-w-[200px]"
                  value={preferences.defaultProjectId}
                  onChange={(e) => void patch({ defaultProjectId: e.target.value })}
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </FieldRow>

              <FieldRow label="Default Destination AI" htmlFor="dest-select">
                <select
                  id="dest-select"
                  className="cb-input max-w-[200px]"
                  value={preferences.defaultDestination}
                  onChange={(e) =>
                    void patch({ defaultDestination: e.target.value as AIPlatform })
                  }
                >
                  {PRIMARY_PLATFORMS.map((id) => (
                    <option key={id} value={id}>
                      {PLATFORM_CAPABILITIES[id].displayName}
                    </option>
                  ))}
                </select>
              </FieldRow>

              <FieldRow label="Default Compression Mode" htmlFor="comp-select">
                <select
                  id="comp-select"
                  className="cb-input max-w-[200px]"
                  value={preferences.defaultCompressionMode}
                  onChange={(e) =>
                    void patch({
                      defaultCompressionMode: e.target.value as CompressionMode,
                    })
                  }
                >
                  <option value="smart">Smart context</option>
                  <option value="minimal">Minimal context</option>
                  <option value="full">Full transcript</option>
                  <option value="task">Task-focused</option>
                  <option value="custom">Custom</option>
                </select>
              </FieldRow>

              <FieldRow label="Default Token Budget" htmlFor="budget-select">
                <select
                  id="budget-select"
                  className="cb-input max-w-[200px]"
                  value={preferences.defaultTokenBudget}
                  onChange={(e) =>
                    void patch({ defaultTokenBudget: Number(e.target.value) })
                  }
                >
                  {TOKEN_BUDGET_OPTIONS.map((budget) => (
                    <option key={budget} value={budget}>
                      {budget.toLocaleString()} tokens
                    </option>
                  ))}
                </select>
              </FieldRow>
            </section>
          )}

          {initialized && section === "capture" && (
            <section className="cb-card space-y-4 p-5">
              <SectionHeading
                title="Capture"
                description="Control which platforms and content types ContextBridge captures."
              />

              <ToggleRow
                label="Automatic capture"
                description="Capture visible messages on enabled AI platforms automatically."
                checked={preferences.autoCaptureEnabled}
                onChange={(val) => void patch({ autoCaptureEnabled: val })}
              />
              <ToggleRow
                label="Capture existing messages"
                description="Read messages already visible in the DOM when capture starts."
                checked={preferences.captureExistingMessages}
                onChange={(val) => void patch({ captureExistingMessages: val })}
              />
              <ToggleRow
                label="Capture code blocks"
                description="Preserve code snippets and detected programming languages."
                checked={preferences.captureCodeBlocks}
                onChange={(val) => void patch({ captureCodeBlocks: val })}
              />
              <ToggleRow
                label="Capture attachment metadata"
                description="Record filenames and types when accessible."
                checked={preferences.captureAttachmentMetadata}
                onChange={(val) => void patch({ captureAttachmentMetadata: val })}
              />
              <ToggleRow
                label="Usage limit notifications"
                description="Show a nonintrusive prompt when a visible usage limit warning appears."
                checked={preferences.usageLimitNotifications}
                onChange={(val) => void patch({ usageLimitNotifications: val })}
              />

              <div className="border-t pt-4">
                <h3 className="mb-2 text-xs font-semibold">Enabled Primary Platforms</h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  {PRIMARY_PLATFORMS.map((id) => {
                    const cap = PLATFORM_CAPABILITIES[id];
                    const enabled = preferences.enabledPlatforms.includes(id);
                    return (
                      <label
                        key={id}
                        className="flex cursor-pointer items-center justify-between rounded-md border border-zinc-200 px-3 py-2 text-xs dark:border-zinc-800"
                      >
                        <span className="font-medium">{cap.displayName}</span>
                        <input
                          type="checkbox"
                          checked={enabled}
                          onChange={() => void togglePlatform(id)}
                          className="h-3.5 w-3.5 accent-indigo-600"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {initialized && section === "ai" && (
            <section className="cb-card space-y-4 p-5">
              <SectionHeading
                title="AI Processing"
                description="Basic deterministic mode always works offline without API keys or model downloads."
              />

              <FieldRow label="Processing Mode" htmlFor="processing-mode">
                <select
                  id="processing-mode"
                  className="cb-input max-w-[240px]"
                  value={preferences.processingMode}
                  onChange={(e) =>
                    void patch({ processingMode: e.target.value as ProcessingMode })
                  }
                >
                  <option value="basic">Basic (Deterministic, zero API)</option>
                  <option value="local_ai">Local AI (Opt-in Transformers.js — M6)</option>
                  <option value="external_ai">External AI Provider (BYO Key — M6)</option>
                </select>
              </FieldRow>

              <p className="rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 text-[11px] text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
                Local model downloads and external AI endpoints require explicit confirmation
                and will never send conversation data silently.
              </p>
            </section>
          )}

          {initialized && section === "memory" && (
            <section className="cb-card space-y-4 p-5">
              <SectionHeading
                title="Memory"
                description="Project memory stays isolated by default. Global memory must be opted in."
              />
              <ToggleRow
                label="Automatic memory suggestions"
                description="Propose candidate facts, decisions, and requirements for review."
                checked={preferences.autoMemorySuggestions}
                onChange={(val) => void patch({ autoMemorySuggestions: val })}
              />
              <ToggleRow
                label="Require approval before activating"
                description="Keep extracted suggestions as candidates until you confirm them."
                checked={preferences.requireMemoryApproval}
                onChange={(val) => void patch({ requireMemoryApproval: val })}
              />
              <ToggleRow
                label="Enable global memory"
                description="Allow explicitly approved memories to be shared across projects."
                checked={preferences.globalMemoryEnabled}
                onChange={(val) => void patch({ globalMemoryEnabled: val })}
              />
            </section>
          )}

          {initialized && section === "privacy" && (
            <section className="cb-card space-y-4 p-5">
              <SectionHeading
                title="Privacy & Security"
                description="All data stays on this device unless you explicitly enable optional cloud sync."
              />
              <ToggleRow
                label="Sensitive data detection"
                description="Scan context packages for likely API keys, tokens, passwords, and connection strings."
                checked={preferences.secretDetectionEnabled}
                onChange={(val) => void patch({ secretDetectionEnabled: val })}
              />
              <ToggleRow
                label="Redact secrets by default"
                description="Replace detected secrets with placeholders prior to transfer preview."
                checked={preferences.redactSecretsByDefault}
                onChange={(val) => void patch({ redactSecretsByDefault: val })}
              />
              <ToggleRow
                label="Cloud synchronization (optional)"
                description="Disabled by default. Requires backend configuration (Milestone 7)."
                checked={preferences.cloudSyncEnabled}
                onChange={(val) => void patch({ cloudSyncEnabled: val })}
              />
              <ToggleRow
                label="Local usage analytics"
                description="Track local counts only. Never includes conversation text or secrets."
                checked={preferences.localAnalyticsEnabled}
                onChange={(val) => void patch({ localAnalyticsEnabled: val })}
              />

              <div className="flex flex-wrap gap-2 border-t pt-4">
                <button
                  type="button"
                  onClick={() => void handleExportAll()}
                  className="cb-btn-secondary"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export All Data (JSON)
                </button>
                {!confirmClear ? (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear Local Data
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleClearAll()}
                      className="rounded-md bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-700"
                    >
                      Confirm Delete Everything
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="cb-btn-secondary"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </section>
          )}

          {initialized && section === "advanced" && (
            <section className="cb-card space-y-4 p-5">
              <SectionHeading
                title="Advanced"
                description="Database statistics, storage usage, and safe diagnostics."
              />

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <MiniStat label="Projects" value={stats.projects} />
                <MiniStat label="Chats" value={stats.conversations} />
                <MiniStat label="Messages" value={stats.messages} />
                <MiniStat label="Audit Events" value={stats.auditEvents} />
              </div>

              {stats.estimatedBytesUsed !== undefined && (
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Browser storage estimate:{" "}
                  <strong>{formatBytes(stats.estimatedBytesUsed)}</strong>
                  {stats.estimatedQuotaBytes
                    ? ` of ${formatBytes(stats.estimatedQuotaBytes)}`
                    : ""}
                </p>
              )}

              <ToggleRow
                label="Debug logging"
                description="Emit structured diagnostic logs without raw conversation text or secrets."
                checked={preferences.debugLoggingEnabled}
                onChange={(val) => void patch({ debugLoggingEnabled: val })}
              />
              <ToggleRow
                label="Experimental features"
                description="Enable preview features under active development."
                checked={preferences.experimentalFeaturesEnabled}
                onChange={(val) => void patch({ experimentalFeaturesEnabled: val })}
              />
            </section>
          )}
        </main>
      </div>
    </div>
  );
}

function SectionHeading({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="border-b pb-3">
      <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
      <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">{description}</p>
    </div>
  );
}

function FieldRow({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: React.ReactNode;
}) {
  return (
    <div className="cb-field flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
      <label htmlFor={htmlFor} className="text-xs font-medium">
        {label}
      </label>
      {children}
    </div>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="cb-field flex cursor-pointer items-start justify-between gap-4">
      <div>
        <p className="text-xs font-medium">{label}</p>
        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">{description}</p>
      </div>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="cb-switch" role="switch"
      />
    </label>
  );
}

function MiniStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 dark:border-zinc-800 dark:bg-zinc-950">
      <p className="text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
        {label}
      </p>
      <p className="text-sm font-semibold tabular-nums">{value}</p>
    </div>
  );
}
