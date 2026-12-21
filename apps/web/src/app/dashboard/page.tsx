export default function DashboardPage() {
  return (
    <main className="mx-auto max-w-5xl px-6 py-12">
      <div className="mb-8 flex items-center justify-between border-b border-zinc-200 pb-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            ContextBridge Dashboard
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Cloud-synchronized workspaces appear here when optional cloud sync is
            enabled.
          </p>
        </div>
        <span className="rounded-full border border-zinc-200 bg-zinc-100 px-3 py-1 text-xs font-medium text-zinc-700">
          Cloud Sync: Optional
        </span>
      </div>

      <div className="mb-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <strong>Privacy boundary:</strong> The hosted web dashboard cannot read
        your browser extension&apos;s local IndexedDB across origins. Connect an
        authenticated sync account or import a JSON backup exported from
        extension Settings.
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-zinc-200 bg-white p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">
            Projects
          </p>
          <p className="mt-1 text-2xl font-semibold">—</p>
          <p className="mt-1 text-xs text-zinc-500">Connect API to sync</p>
        </div>
        <div className="rounded-lg border border-zinc-200 bg-white p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">
            Conversations
          </p>
          <p className="mt-1 text-2xl font-semibold">—</p>
          <p className="mt-1 text-xs text-zinc-500">Local-first by default</p>
        </div>
        <div className="rounded-lg border border-zinc-200 bg-white p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">
            Transfers
          </p>
          <p className="mt-1 text-2xl font-semibold">—</p>
          <p className="mt-1 text-xs text-zinc-500">Tracked locally in extension</p>
        </div>
      </div>
    </main>
  );
}
