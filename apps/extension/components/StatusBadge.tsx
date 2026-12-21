import type { CaptureStatus } from "@contextbridge/shared-types";

const STATUS_STYLES: Record<
  CaptureStatus,
  { label: string; dotClass: string; badgeClass: string }
> = {
  idle: {
    label: "Standby",
    dotClass: "bg-zinc-400",
    badgeClass:
      "border-zinc-200 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
  },
  active: {
    label: "Capturing",
    dotClass: "bg-emerald-500",
    badgeClass:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300",
  },
  paused: {
    label: "Paused",
    dotClass: "bg-amber-500",
    badgeClass:
      "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-300",
  },
  stopped: {
    label: "Stopped",
    dotClass: "bg-zinc-400",
    badgeClass:
      "border-zinc-200 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
  },
  excluded: {
    label: "Excluded",
    dotClass: "bg-zinc-400",
    badgeClass:
      "border-zinc-200 bg-zinc-100 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400",
  },
  error: {
    label: "Error",
    dotClass: "bg-rose-500",
    badgeClass:
      "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300",
  },
};

export function CaptureStatusBadge({ status }: { status: CaptureStatus }) {
  const config = STATUS_STYLES[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${config.badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${config.dotClass}`} aria-hidden="true" />
      {config.label}
    </span>
  );
}
