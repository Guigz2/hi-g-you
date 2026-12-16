import { formatEURRounded, formatEUR } from "@/lib/budget/format";

export type WaterfallStep = {
  label: string;
  /** "start" : montant de départ ; "step" : montant retiré ; "end" : solde calculé. */
  type: "start" | "step" | "end";
  value: number;
  color: string;
  /** Affiche le montant au-dessus de la barre. */
  showLabel?: boolean;
};

const PLOT_TOP = 28;
const PLOT_HEIGHT = 240;
const GUTTER = 64;

function niceScale(min: number, max: number) {
  const range = max - min || 1;
  const rough = range / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(rough)));
  const norm = rough / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.max(Math.ceil(max / step) * step, lo + step);
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 100) / 100);
  return { lo, hi, ticks };
}

/** Cascade : des entrées jusqu'au solde, une barre par catégorie de dépense. */
export default function Waterfall({ steps, ariaLabel }: { steps: WaterfallStep[]; ariaLabel: string }) {
  let cum = 0;
  const bars = steps.map((s) => {
    if (s.type === "start") {
      cum = s.value;
      return { ...s, from: 0, to: s.value };
    }
    if (s.type === "end") return { ...s, from: 0, to: cum };
    const from = cum;
    cum -= s.value;
    return { ...s, from, to: cum };
  });

  const values = bars.flatMap((b) => [b.from, b.to]);
  const { lo, hi, ticks } = niceScale(Math.min(0, ...values), Math.max(0, ...values));
  const y = (v: number) => PLOT_TOP + ((hi - v) / (hi - lo)) * PLOT_HEIGHT;
  const tickLabel = (v: number) => (v === 0 ? "0 €" : formatEURRounded(v).replace("-", "−"));

  return (
    <div className="overflow-x-auto">
      <div role="img" aria-label={ariaLabel} className="min-w-[680px]">
        <div className="relative" style={{ height: PLOT_TOP + PLOT_HEIGHT + 28 }}>
          {ticks.map((v) => (
            <div key={v}>
              <div
                className={`absolute right-0 border-t ${v === 0 ? "border-[#474f7a]" : "border-budget-line"}`}
                style={{ left: GUTTER, top: y(v) }}
              />
              <span
                className="absolute w-14 text-right text-[11px] tabular-nums text-budget-faint"
                style={{ left: 0, top: y(v) - 8 }}
              >
                {tickLabel(v)}
              </span>
            </div>
          ))}
          <div className="absolute inset-y-0 right-0 flex" style={{ left: GUTTER }}>
            {bars.map((b, i) => {
              const top = y(Math.max(b.from, b.to));
              const height = Math.max(y(Math.min(b.from, b.to)) - top, 2);
              const delta = b.type === "step" ? -b.value : b.to;
              const label = delta < 0 ? `−${formatEURRounded(-delta)}` : b.type === "start" ? `+${formatEURRounded(delta)}` : formatEURRounded(delta);
              return (
                <div key={`${b.label}-${i}`} title={`${b.label} : ${delta < 0 ? "−" : b.type === "start" ? "+" : ""}${formatEUR(Math.abs(delta))}`} className="relative flex-1">
                  <span className="absolute left-[20%] right-[20%] rounded" style={{ top, height, backgroundColor: b.color }} />
                  {i < bars.length - 1 && (
                    <span className="absolute left-[80%] right-[-20%] border-t border-dashed border-[#5b6390]" style={{ top: y(b.to) }} />
                  )}
                  {b.showLabel && (
                    <span
                      className="absolute inset-x-0 text-center text-xs font-semibold tabular-nums text-budget-text"
                      style={{ top: b.type === "end" && b.to < 0 ? top + height + 4 : top - 18 }}
                    >
                      {label}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        <div className="flex pt-1.5" style={{ marginLeft: GUTTER }}>
          {bars.map((b, i) => (
            <span
              key={`${b.label}-x-${i}`}
              title={b.label}
              className={`flex-1 truncate px-0.5 text-center text-xs ${b.type === "step" ? "text-budget-muted" : "font-semibold text-budget-text"}`}
            >
              {b.label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
