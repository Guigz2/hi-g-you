import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { categoryColor, formatMonth, shiftMonth, type Kind } from "@/lib/budget/format";

// Briques visuelles communes aux pages /budget.

export const pageClass = "min-h-screen bg-budget-bg font-budget text-budget-text [color-scheme:dark]";
export const containerClass = "mx-auto flex max-w-6xl flex-col gap-6 px-4 py-6 sm:px-8 sm:py-8";
export const cardClass = "rounded-2xl border border-budget-line bg-budget-surface";
export const cardTitleClass = "font-budget-display text-lg font-semibold text-budget-strong";
export const eyebrowClass = "text-xs font-semibold uppercase tracking-[0.06em] text-budget-faint";

export const labelClass = "flex min-w-0 flex-col gap-1.5 text-xs font-medium text-budget-muted";
/** Champ sans largeur imposée (pour les barres d'outils). */
export const fieldBaseClass =
  "h-11 min-w-0 rounded-xl border border-budget-field-line bg-budget-field px-3 text-[15px] text-budget-strong placeholder:text-[#7f88ad] focus:border-budget-accent focus:outline-none focus:ring-2 focus:ring-budget-accent/30 disabled:opacity-50";
export const fieldClass = `${fieldBaseClass} w-full`;

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-budget-accent";
export const primaryButtonClass = `inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-budget-accent px-5 text-[15px] font-semibold text-budget-on-accent transition hover:brightness-110 disabled:opacity-60 ${focusRing}`;
export const secondaryButtonClass = `inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-budget-line-strong px-4 text-sm font-semibold text-budget-strong transition-colors hover:bg-budget-hover disabled:opacity-60 ${focusRing}`;
export const iconButtonClass = `inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-budget-muted transition-colors hover:bg-budget-hover hover:text-budget-strong ${focusRing}`;

export const errorBoxClass = "rounded-xl border border-[#5a2a3a] bg-[#3a2030] px-4 py-3 text-sm text-[#ffb3b3]";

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

export function PeriodSwitcher({
  label,
  groupLabel,
  prevLabel,
  nextLabel,
  onPrev,
  onNext,
}: {
  label: string;
  groupLabel: string;
  prevLabel: string;
  nextLabel: string;
  onPrev: () => void;
  onNext: () => void;
}) {
  return (
    <div role="group" aria-label={groupLabel} className="flex items-center gap-1 rounded-2xl border border-budget-field-line bg-budget-surface p-1">
      <button type="button" onClick={onPrev} aria-label={prevLabel} className={iconButtonClass}>
        <ChevronLeft size={18} aria-hidden />
      </button>
      <span aria-live="polite" className="min-w-36 text-center text-[15px] font-semibold text-budget-strong">
        {label}
      </span>
      <button type="button" onClick={onNext} aria-label={nextLabel} className={iconButtonClass}>
        <ChevronRight size={18} aria-hidden />
      </button>
    </div>
  );
}

export function MonthSwitcher({ month, onChange }: { month: string; onChange: (month: string) => void }) {
  return (
    <PeriodSwitcher
      label={formatMonth(month)}
      groupLabel="Mois affiché"
      prevLabel="Mois précédent"
      nextLabel="Mois suivant"
      onPrev={() => onChange(shiftMonth(month, -1))}
      onNext={() => onChange(shiftMonth(month, 1))}
    />
  );
}

/** Choix exclusif (boutons radio réels, stylés en pastilles). */
export function Segmented<T extends string>({
  name,
  legend,
  options,
  value,
  onChange,
  required,
  hideLegend,
  size = "md",
}: {
  name: string;
  legend: string;
  options: readonly T[];
  value: T | "";
  onChange: (value: T) => void;
  required?: boolean;
  hideLegend?: boolean;
  size?: "md" | "lg";
}) {
  const box =
    size === "lg"
      ? "rounded-2xl border border-budget-field-line bg-budget-surface p-1"
      : "h-11 rounded-xl border border-budget-field-line bg-budget-field p-1";
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className={hideLegend ? "sr-only" : "pb-1.5 text-xs font-medium text-budget-muted"}>{legend}</legend>
      <div className={`flex gap-1 ${box}`}>
        {options.map((option) => {
          const checked = option === value;
          return (
            <label
              key={option}
              className={`relative flex flex-1 cursor-pointer items-center justify-center whitespace-nowrap rounded-lg px-4 text-sm transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-budget-accent ${
                size === "lg" ? "h-11" : ""
              } ${checked ? "bg-[#2a3157] font-semibold text-budget-strong" : "text-budget-muted hover:text-budget-strong"}`}
            >
              <input
                type="radio"
                name={name}
                value={option}
                checked={checked}
                onChange={() => onChange(option)}
                required={required}
                className="sr-only"
              />
              {option}
            </label>
          );
        })}
      </div>
    </fieldset>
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
      {hint && <div className="text-[13px] text-budget-muted">{hint}</div>}
    </div>
  );
}

export function CategoryDot({
  category,
  kind = "expense",
  className = "h-2 w-2 rounded-full",
}: {
  category: string;
  kind?: Kind;
  className?: string;
}) {
  return <span aria-hidden className={`shrink-0 ${className}`} style={{ backgroundColor: categoryColor(category, kind) }} />;
}

export function CategoryChip({ category, kind = "expense" }: { category: string; kind?: Kind }) {
  return (
    <span className="inline-flex max-w-full items-center gap-2 rounded-full bg-budget-chip py-1 pl-2 pr-2.5 text-[13px] text-[#d5daee]">
      <CategoryDot category={category} kind={kind} />
      <span className="truncate">{category}</span>
    </span>
  );
}

/** Pastille d'état : toujours une icône et un libellé, jamais la couleur seule. */
export function StatusPill({ tone, icon, children }: { tone: "bad" | "good"; icon: ReactNode; children: ReactNode }) {
  const cls = tone === "bad" ? "bg-[#3a2030] text-[#ffb3b3]" : "bg-[#173326] text-[#8ee39a]";
  return (
    <span className={`inline-flex items-center gap-1.5 self-start rounded-full py-0.5 pl-2 pr-2.5 text-xs font-semibold ${cls}`}>
      {icon}
      {children}
    </span>
  );
}
