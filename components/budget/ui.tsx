import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { categoryColor, formatMonth, shiftMonth } from "@/lib/budget/format";

// Briques visuelles communes aux pages /budget.

export const pageClass = "min-h-screen bg-budget-bg font-budget text-budget-text [color-scheme:dark]";
export const containerClass = "mx-auto flex max-w-6xl flex-col gap-6 px-4 py-6 sm:px-8 sm:py-8";
export const cardClass = "rounded-2xl border border-budget-line bg-budget-surface";
export const cardTitleClass = "font-budget-display text-lg font-semibold text-budget-strong";

export const labelClass = "flex min-w-0 flex-col gap-1.5 text-xs font-medium text-budget-muted";
/** Champ sans largeur imposée (pour les barres d'outils). */
export const fieldBaseClass =
  "h-11 min-w-0 rounded-xl border border-budget-field-line bg-budget-field px-3 text-[15px] text-budget-strong placeholder:text-[#7f88ad] focus:border-budget-accent focus:outline-none focus:ring-2 focus:ring-budget-accent/30";
export const fieldClass = `${fieldBaseClass} w-full`;

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-budget-accent";
export const primaryButtonClass = `inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-budget-accent px-5 text-[15px] font-semibold text-budget-on-accent transition hover:brightness-110 disabled:opacity-60 ${focusRing}`;
export const secondaryButtonClass = `inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-budget-line-strong px-4 text-sm font-semibold text-budget-strong transition-colors hover:bg-budget-hover ${focusRing}`;
export const iconButtonClass = `inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-budget-muted transition-colors hover:bg-budget-hover hover:text-budget-strong ${focusRing}`;

export function PageHeader({ eyebrow, title, children }: { eyebrow: string; title: string; children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex flex-col gap-1.5">
        <p className="text-[13px] text-budget-muted">{eyebrow}</p>
        <h1 className="font-budget-display text-[32px] font-semibold leading-tight text-budget-strong">{title}</h1>
      </div>
      {children && <div className="flex flex-wrap items-center gap-3">{children}</div>}
    </header>
  );
}

export function MonthSwitcher({ month, onChange }: { month: string; onChange: (month: string) => void }) {
  return (
    <div role="group" aria-label="Mois affiché" className="flex items-center gap-1 rounded-2xl border border-budget-field-line bg-budget-surface p-1">
      <button type="button" onClick={() => onChange(shiftMonth(month, -1))} aria-label="Mois précédent" className={iconButtonClass}>
        <ChevronLeft size={18} aria-hidden />
      </button>
      <span aria-live="polite" className="min-w-36 text-center text-[15px] font-semibold text-budget-strong">
        {formatMonth(month)}
      </span>
      <button type="button" onClick={() => onChange(shiftMonth(month, 1))} aria-label="Mois suivant" className={iconButtonClass}>
        <ChevronRight size={18} aria-hidden />
      </button>
    </div>
  );
}

export function KpiCard({
  label,
  value,
  hint,
  valueClassName = "text-budget-strong",
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  valueClassName?: string;
}) {
  return (
    <div className={`${cardClass} flex min-w-0 flex-col gap-1.5 p-5`}>
      <span className="text-[13px] text-budget-muted">{label}</span>
      <span className={`break-words font-budget-display text-[28px] font-semibold leading-tight ${valueClassName}`}>{value}</span>
      {hint && <span className="text-[13px] text-budget-muted">{hint}</span>}
    </div>
  );
}

export function CategoryDot({ category, className = "h-2 w-2" }: { category: string; className?: string }) {
  return (
    <span aria-hidden className={`shrink-0 rounded-full ${className}`} style={{ backgroundColor: categoryColor(category) }} />
  );
}

export function CategoryChip({ category }: { category: string }) {
  return (
    <span className="inline-flex max-w-full items-center gap-2 rounded-full bg-budget-chip py-1 pl-2 pr-2.5 text-[13px] text-[#d5daee]">
      <CategoryDot category={category} />
      <span className="truncate">{category}</span>
    </span>
  );
}
