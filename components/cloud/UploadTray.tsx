"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import type { UploadItem } from "@/lib/cloud/useUploads";
import { formatSize } from "@/lib/cloud/files";

/** Petite fenêtre en bas à droite qui suit les imports en cours. */
export default function UploadTray({ items, onClear, raised = false }: { items: UploadItem[]; onClear: () => void; raised?: boolean }) {
  const [collapsed, setCollapsed] = useState(false);
  if (!items.length) return null;

  const active = items.filter((i) => i.status === "pending" || i.status === "uploading").length;
  const failed = items.filter((i) => i.status === "error").length;
  const title = active
    ? `${active} import${active > 1 ? "s" : ""} en cours`
    : failed
      ? `${failed} import${failed > 1 ? "s" : ""} en échec`
      : "Imports terminés";

  return (
    <section
      aria-label="Imports"
      className={`fixed right-4 z-30 flex ${raised ? "bottom-24" : "bottom-4"} w-[min(360px,calc(100%-2rem))] flex-col overflow-hidden rounded-2xl border border-budget-line-strong bg-budget-raised shadow-2xl`}
    >
      <div className="flex items-center gap-1 py-1.5 pl-4 pr-1.5">
        <p aria-live="polite" className="flex-1 text-sm font-semibold text-budget-strong">
          {title}
        </p>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-label={collapsed ? "Afficher les imports" : "Réduire"}
          aria-expanded={!collapsed}
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-budget-muted hover:bg-budget-hover"
        >
          {collapsed ? <ChevronUp size={18} aria-hidden /> : <ChevronDown size={18} aria-hidden />}
        </button>
        {!active && (
          <button
            type="button"
            onClick={onClear}
            aria-label="Fermer"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-budget-muted hover:bg-budget-hover"
          >
            <X size={18} aria-hidden />
          </button>
        )}
      </div>
      {!collapsed && (
        <ul className="flex max-h-64 flex-col gap-3 overflow-y-auto border-t border-budget-line px-4 py-3">
          {items.map((i) => (
            <li key={i.key} className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className="truncate text-budget-text" title={i.name}>
                  {i.name}
                </span>
                <span className={`shrink-0 tabular-nums ${i.status === "error" ? "text-[#ffb3b3]" : "text-budget-muted"}`}>
                  {i.status === "pending"
                    ? "En attente"
                    : i.status === "uploading"
                      ? `${Math.round(i.progress * 100)} %`
                      : i.status === "done"
                        ? formatSize(i.size)
                        : "Échec"}
                </span>
              </div>
              {i.status === "error" ? (
                <p className="text-xs text-[#ffb3b3]">{i.error}</p>
              ) : (
                <span className="block h-1.5 rounded-full bg-budget-chip">
                  <span
                    className={`block h-1.5 rounded-full transition-[width] ${i.status === "done" ? "bg-[#53c556]" : "bg-budget-accent"}`}
                    style={{ width: `${Math.round((i.status === "done" ? 1 : i.progress) * 100)}%` }}
                  />
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
