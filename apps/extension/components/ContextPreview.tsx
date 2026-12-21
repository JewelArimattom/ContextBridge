import { useState } from "react";
import { AlertTriangle, BookmarkCheck, Check, Copy, Send } from "lucide-react";
import { PLATFORM_CAPABILITIES } from "@contextbridge/shared-types";
import { serializeContextPackage } from "@contextbridge/protocol";
import type { GeneratedContextResult } from "@contextbridge/context-engine";
import { estimateTokens, formatTokenCount } from "@contextbridge/utils";

type PreviewTab = "summary" | "decisions" | "tasks" | "code" | "prompt" | "json";

const TABS: Array<{ id: PreviewTab; label: string }> = [
  { id: "summary", label: "Summary" },
  { id: "decisions", label: "Decisions" },
  { id: "tasks", label: "Tasks" },
  { id: "code", label: "Code" },
  { id: "prompt", label: "Prompt" },
  { id: "json", label: "JSON" },
];

export function ContextPreview({
  result,
  onSaveSnapshot,
  onApproveTransfer,
}: {
  result: GeneratedContextResult;
  onSaveSnapshot?: () => Promise<void>;
  onApproveTransfer?: (editedPrompt: string) => Promise<{
    inserted: boolean;
    error?: string;
    requiresManualCopy?: boolean;
  }>;
}) {
  const [tab, setTab] = useState<PreviewTab>("summary");
  const [editedPrompt, setEditedPrompt] = useState(result.prompt);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [approved, setApproved] = useState(false);
  const [transferring, setTransferring] = useState(false);
  const [transferFeedback, setTransferFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const destName =
    PLATFORM_CAPABILITIES[result.package.destination.platform].displayName;

  const liveTokens = estimateTokens(editedPrompt);
  const budget = result.package.metadata.tokenBudget;
  const overBudget = liveTokens > budget;

  const handleCopy = async () => {
    const payload =
      tab === "json" ? serializeContextPackage(result.package) : editedPrompt;
    try {
      await navigator.clipboard.writeText(payload);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be restricted in non-focused frames
    }
  };

  const handleSave = async () => {
    if (!onSaveSnapshot) return;
    await onSaveSnapshot();
    setSaved(true);
    setTimeout(() => setSaved(false), 1800);
  };

  return (
    <div className="cb-card space-y-2.5 p-3">
      {/* Token metrics bar */}
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded bg-zinc-50 px-2 py-1.5 dark:bg-zinc-950">
          <p className="text-[10px] text-zinc-500">Original</p>
          <p className="text-xs font-semibold tabular-nums">
            {formatTokenCount(result.originalTokenEstimate)}
          </p>
        </div>
        <div className="rounded bg-zinc-50 px-2 py-1.5 dark:bg-zinc-950">
          <p className="text-[10px] text-zinc-500">Optimized</p>
          <p
            className={`text-xs font-semibold tabular-nums ${
              overBudget ? "text-rose-600 dark:text-rose-400" : "text-indigo-600 dark:text-indigo-400"
            }`}
          >
            {formatTokenCount(liveTokens)}
          </p>
        </div>
        <div className="rounded bg-zinc-50 px-2 py-1.5 dark:bg-zinc-950">
          <p className="text-[10px] text-zinc-500">Saved</p>
          <p className="text-xs font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
            {result.compressionPercent}%
          </p>
        </div>
      </div>

      {/* Warnings */}
      {(result.warnings.length > 0 || overBudget) && (
        <div
          role="alert"
          className="space-y-1 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-800 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-300"
        >
          <div className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            Review before transfer
          </div>
          {result.warnings.map((w, idx) => (
            <p key={idx}>{w}</p>
          ))}
          {overBudget && (
            <p>
              Edited prompt ({liveTokens.toLocaleString()} tokens) exceeds budget (
              {budget.toLocaleString()} tokens).
            </p>
          )}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 border-b pb-2" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`rounded px-2 py-1 text-[10px] font-medium transition-colors ${
              tab === t.id
                ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300"
                : "text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Body */}
      <div className="max-h-64 overflow-y-auto text-[11px] leading-relaxed">
        {tab === "summary" && (
          <div className="space-y-2">
            <p className="font-medium text-zinc-900 dark:text-zinc-100">
              {result.package.project.objective}
            </p>
            <p className="text-zinc-600 dark:text-zinc-400">
              {result.package.context.summary}
            </p>
            {result.package.project.technologyStack.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {result.package.project.technologyStack.map((tech) => (
                  <span
                    key={tech}
                    className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                  >
                    {tech}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "decisions" && (
          <ul className="space-y-1.5">
            {result.package.context.decisions.length === 0 ? (
              <li className="text-zinc-500">No decisions extracted.</li>
            ) : (
              result.package.context.decisions.map((d) => (
                <li
                  key={d.id}
                  className="rounded border border-zinc-200 p-2 dark:border-zinc-800"
                >
                  <span className="mb-0.5 inline-block rounded bg-zinc-100 px-1 text-[9px] uppercase text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                    {d.status.replace("_", " ")}
                  </span>
                  <p>{d.content}</p>
                </li>
              ))
            )}
          </ul>
        )}

        {tab === "tasks" && (
          <div className="space-y-2">
            {result.package.context.completedTasks.length > 0 && (
              <div>
                <p className="mb-1 text-[10px] font-semibold uppercase text-emerald-600">
                  Completed
                </p>
                <ul className="list-disc space-y-1 pl-4">
                  {result.package.context.completedTasks.map((t) => (
                    <li key={t.id}>{t.content}</li>
                  ))}
                </ul>
              </div>
            )}
            {result.package.context.pendingTasks.length > 0 && (
              <div>
                <p className="mb-1 text-[10px] font-semibold uppercase text-amber-600">
                  Pending
                </p>
                <ul className="list-disc space-y-1 pl-4">
                  {result.package.context.pendingTasks.map((t) => (
                    <li key={t.id}>{t.content}</li>
                  ))}
                </ul>
              </div>
            )}
            {result.package.context.completedTasks.length === 0 &&
              result.package.context.pendingTasks.length === 0 && (
                <p className="text-zinc-500">No tasks extracted.</p>
              )}
          </div>
        )}

        {tab === "code" && (
          <div className="space-y-2">
            {result.package.context.codeArtifacts.length === 0 ? (
              <p className="text-zinc-500">No code artifacts included.</p>
            ) : (
              result.package.context.codeArtifacts.map((c) => (
                <pre
                  key={c.id}
                  className="overflow-x-auto rounded bg-zinc-900 p-2 text-[10px] text-zinc-100"
                >
                  <code>{c.code}</code>
                </pre>
              ))
            )}
          </div>
        )}

        {tab === "prompt" && (
          <textarea
            value={editedPrompt}
            onChange={(e) => {
              setEditedPrompt(e.target.value);
              setApproved(false);
              setTransferFeedback(null);
            }}
            rows={10}
            aria-label="Editable transfer prompt"
            className="cb-input font-mono text-[10px] leading-relaxed"
          />
        )}

        {tab === "json" && (
          <pre className="overflow-x-auto rounded bg-zinc-900 p-2 text-[10px] text-zinc-100">
            {serializeContextPackage(result.package)}
          </pre>
        )}
      </div>

      {/* Actions */}
      <div className="space-y-2 border-t pt-2.5">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="cb-btn-secondary flex-1"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied" : tab === "json" ? "Copy JSON" : "Copy Prompt"}
          </button>
          {onSaveSnapshot && (
            <button
              type="button"
              onClick={() => void handleSave()}
              className="cb-btn-secondary"
            >
              {saved ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <BookmarkCheck className="h-3.5 w-3.5" />
              )}
              {saved ? "Saved" : "Save"}
            </button>
          )}
        </div>

        {onApproveTransfer && (
          <div className="space-y-2 rounded-md border border-zinc-200 bg-zinc-50 p-2 dark:border-zinc-800 dark:bg-zinc-950">
            <label className="flex cursor-pointer items-start gap-2 text-[11px] text-zinc-600 dark:text-zinc-400">
              <input
                type="checkbox"
                checked={approved}
                onChange={(e) => setApproved(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-indigo-600"
              />
              <span>
                I reviewed this context and approve inserting it into{" "}
                <strong className="text-zinc-900 dark:text-zinc-100">{destName}</strong>{" "}
                (will not auto-send).
              </span>
            </label>
            <button
              type="button"
              disabled={!approved || transferring}
              onClick={async () => {
                setTransferring(true);
                setTransferFeedback(null);
                try {
                  const res = await onApproveTransfer(editedPrompt);
                  if (res.inserted) {
                    setTransferFeedback({
                      ok: true,
                      text: `Inserted into ${destName}. Review and submit manually.`,
                    });
                  } else {
                    setTransferFeedback({
                      ok: false,
                      text:
                        res.error ||
                        "Automatic insertion unavailable. Use Copy Prompt as fallback.",
                    });
                  }
                } finally {
                  setTransferring(false);
                }
              }}
              className="cb-btn-primary w-full"
            >
              <Send className="h-3.5 w-3.5" />
              {transferring ? `Inserting into ${destName}…` : `Insert into ${destName}`}
            </button>
            {transferFeedback && (
              <p
                role="status"
                className={`text-[11px] ${
                  transferFeedback.ok
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                }`}
              >
                {transferFeedback.text}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
