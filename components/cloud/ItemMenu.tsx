"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { MoreVertical, type LucideIcon } from "lucide-react";

export type MenuAction = { label: string; icon: LucideIcon; onSelect: () => void; danger?: boolean };

/** Menu déroulant accessible : bouton « ⋯ » par défaut, ou bouton personnalisé. */
export default function ItemMenu({
  label,
  actions,
  trigger,
  triggerClassName = "inline-flex h-11 w-11 items-center justify-center rounded-xl text-budget-muted transition-colors hover:bg-budget-hover hover:text-budget-strong focus-visible:outline-2 focus-visible:outline-budget-accent",
  align = "right",
  className = "",
}: {
  label: string;
  actions: MenuAction[];
  trigger?: ReactNode;
  triggerClassName?: string;
  align?: "left" | "right";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className={/\b(absolute|fixed|sticky)\b/.test(className) ? className : `relative ${className}`}>
      <button
        type="button"
        aria-label={trigger ? undefined : label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        className={triggerClassName}
      >
        {trigger ?? <MoreVertical size={18} aria-hidden />}
      </button>
      {open && (
        <div
          role="menu"
          aria-label={label}
          className={`absolute top-full z-30 mt-1 min-w-48 overflow-hidden rounded-xl border border-budget-line-strong bg-budget-raised py-1 shadow-2xl ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
          {actions.map(({ label: actionLabel, icon: Icon, onSelect, danger }) => (
            <button
              key={actionLabel}
              type="button"
              role="menuitem"
              onClick={(e) => {
                e.stopPropagation();
                setOpen(false);
                onSelect();
              }}
              className={`flex min-h-11 w-full items-center gap-3 px-3.5 text-left text-sm transition-colors hover:bg-budget-hover ${
                danger ? "text-[#ff9a9a]" : "text-budget-text"
              }`}
            >
              <Icon size={17} aria-hidden className={danger ? "" : "text-budget-faint"} />
              {actionLabel}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
