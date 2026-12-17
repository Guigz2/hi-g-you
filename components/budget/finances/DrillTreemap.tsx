"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatEUR, formatPct } from "@/lib/budget/format";
import { squarify } from "@/lib/budget/treemap";
import { secondaryButtonClass } from "@/components/budget/ui";

export type TreemapCategory = {
  name: string;
  value: number;
  color: string;
  /** Opérations de la catégorie regroupées par description, triées par montant. */
  children: { name: string; value: number }[];
};

const MAX_CHILDREN = 12;

/** Regroupe les plus petites cases au-delà de MAX_CHILDREN pour garder un treemap lisible. */
function foldChildren(children: { name: string; value: number }[]) {
  if (children.length <= MAX_CHILDREN) return children;
  const kept = children.slice(0, MAX_CHILDREN - 1);
  const rest = children.slice(MAX_CHILDREN - 1);
  return [...kept, { name: `Autres opérations (${rest.length})`, value: rest.reduce((s, c) => s + c.value, 0) }];
}

/**
 * Treemap des dépenses : un clic sur une catégorie affiche, à la place,
 * le treemap de cette catégorie, regroupé par description d'opération.
 */
export default function DrillTreemap({
  categories,
  total,
  creditsTotal,
}: {
  categories: TreemapCategory[];
  total: number;
  creditsTotal: number;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const current = selected ? categories.find((c) => c.name === selected) ?? null : null;
  const height = width >= 640 ? 360 : 300;

  const items = current
    ? foldChildren(current.children).map((c, i) => ({ name: c.name, value: c.value, color: current.color, shade: i % 2 === 1 }))
    : categories.map((c) => ({ name: c.name, value: c.value, color: c.color, shade: false }));
  const levelTotal = current ? current.value : total;
  const rects = squarify(
    items.map((i) => i.value),
    width,
    height
  );

  const stat = (label: string, value: string) => (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs text-budget-muted">{label}</span>
      <span className="text-[15px] font-semibold tabular-nums text-budget-strong">{value}</span>
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <nav aria-label="Niveau du treemap" className="flex flex-wrap items-center gap-2">
          {current ? (
            <>
              <button type="button" onClick={() => setSelected(null)} className={`${secondaryButtonClass} pl-2.5`}>
                <ChevronLeft size={16} aria-hidden />
                Toutes catégories
              </button>
              <ChevronRight size={16} aria-hidden className="text-budget-faint" />
              <span aria-current="location" className="flex items-center gap-2 text-base font-semibold text-budget-strong">
                <span aria-hidden className="h-3 w-3 rounded-[3px]" style={{ backgroundColor: current.color }} />
                {current.name}
              </span>
            </>
          ) : (
            <span aria-current="location" className="text-base font-semibold text-budget-strong">
              Toutes catégories
            </span>
          )}
        </nav>
        <div aria-live="polite" className="flex flex-wrap gap-6">
          {stat("Montant", formatEUR(levelTotal))}
          {stat("Des dépenses", formatPct(total ? levelTotal / total : 0))}
          {creditsTotal > 0 && stat("Des crédits", formatPct(levelTotal / creditsTotal))}
        </div>
      </div>

      <div ref={boxRef} className="relative w-full" style={{ height }}>
        {width > 0 &&
          items.map((item, i) => {
            const r = rects[i];
            if (!r || r.w <= 0 || r.h <= 0) return null;
            const share = formatPct(levelTotal ? item.value / levelTotal : 0);
            const tip = `${item.name} : ${formatEUR(item.value)}, ${share}${current ? " de la catégorie" : " des dépenses"}`;
            const showLabel = r.w >= 88 && r.h >= 52;
            const showShare = r.w >= 88 && r.h >= 84;
            return (
              <button
                key={`${current?.name ?? "root"}-${item.name}`}
                type="button"
                title={tip}
                aria-label={current ? tip : `Explorer ${tip}`}
                onClick={current ? undefined : () => setSelected(item.name)}
                className={`absolute flex flex-col justify-end gap-0.5 overflow-hidden rounded-lg border-2 border-budget-surface text-left text-budget-on-accent transition-[filter] hover:brightness-110 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white ${
                  current ? "cursor-default" : "cursor-pointer"
                }`}
                style={{
                  left: r.x,
                  top: r.y,
                  width: r.w,
                  height: r.h,
                  // Pas de marge intérieure sur les petites cases, sinon elles débordent.
                  padding: showLabel ? 12 : 0,
                  backgroundColor: item.color,
                  filter: item.shade ? "brightness(1.15)" : undefined,
                }}
              >
                {showLabel && (
                  <>
                    <span className="line-clamp-2 text-sm font-bold leading-tight">{item.name}</span>
                    <span className="text-[13px] font-medium tabular-nums">{formatEUR(item.value)}</span>
                  </>
                )}
                {showShare && <span className="text-xs font-medium opacity-80">{share}</span>}
              </button>
            );
          })}
      </div>
      <p className="text-xs text-budget-muted">
        {current
          ? "Opérations de la catégorie, regroupées par description."
          : "Clique sur une case pour afficher le treemap de la catégorie."}
      </p>
    </div>
  );
}
