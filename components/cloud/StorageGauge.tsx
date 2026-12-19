"use client";

import Link from "next/link";
import { formatSize } from "@/lib/cloud/files";
import { STORAGE_KINDS, TRASH_COLOR, type StorageUsage } from "@/lib/cloud/storage";

/** Jauge « Espace utilisé » : total stocké, réparti par type, corbeille comprise. */
export default function StorageGauge({ usage, className = "" }: { usage: StorageUsage | null; className?: string }) {
  if (!usage) {
    return (
      <div className={`flex flex-col gap-3 ${className}`} aria-busy="true">
        <span className="text-[13px] text-budget-muted">Espace utilisé</span>
        <span className="h-2 rounded-full bg-budget-chip" />
      </div>
    );
  }

  const segments = [
    ...STORAGE_KINDS.map((k) => ({ key: k.id, label: k.label, color: k.color, bytes: usage.byKind[k.id] })),
    { key: "trash", label: "Corbeille", color: TRASH_COLOR, bytes: usage.trash },
  ].filter((s) => s.bytes > 0);
  const pct = (b: number) => (usage.total ? (b / usage.total) * 100 : 0);
  const summary = segments.length
    ? segments.map((s) => `${s.label} ${formatSize(s.bytes)}`).join(", ")
    : "Aucun fichier";

  return (
    <div className={`flex flex-col gap-3 ${className}`}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[13px] text-budget-muted">Espace utilisé</span>
        <span className="font-budget-display text-lg font-semibold text-budget-strong">{formatSize(usage.total)}</span>
      </div>

      <div role="img" aria-label={`Espace utilisé : ${formatSize(usage.total)}. ${summary}.`} className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-budget-chip">
        {segments.map((s) => (
          <span
            key={s.key}
            title={`${s.label} : ${formatSize(s.bytes)}`}
            className="h-full min-w-1 first:rounded-l-full last:rounded-r-full"
            style={{ width: `${pct(s.bytes)}%`, backgroundColor: s.color }}
          />
        ))}
      </div>

      {segments.length > 0 && (
        <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs lg:grid-cols-1">
          {segments.map((s) => (
            <li key={s.key} className="flex min-w-0 items-center gap-1.5">
              <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: s.color }} />
              <span className="truncate text-budget-soft">{s.label}</span>
              <span className="ml-auto shrink-0 tabular-nums text-budget-muted">{formatSize(s.bytes)}</span>
            </li>
          ))}
        </ul>
      )}

      {usage.trash > 0 && (
        <Link href="/cloud/corbeille" className="text-xs text-budget-muted underline-offset-2 hover:text-budget-strong hover:underline">
          Vider la corbeille libère {formatSize(usage.trash)}
        </Link>
      )}
    </div>
  );
}
