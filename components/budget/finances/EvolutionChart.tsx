"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatEUR, formatEURRounded, formatSigned } from "@/lib/budget/format";

export type EvolutionPoint = { label: string; month: string; credits: number; expenses: number };

const CREDIT_COLOR = "#00a888";
const EXPENSE_COLOR = "#e76624";

function EvolutionTooltip({ active, payload }: { active?: boolean; payload?: { payload: EvolutionPoint }[] }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-xl border border-budget-line-strong bg-budget-raised px-3 py-2 text-xs text-budget-text shadow-lg">
      <p className="mb-1 font-semibold text-budget-strong">{p.month}</p>
      <p className="flex items-center gap-2">
        <span aria-hidden className="h-2 w-2 rounded-sm" style={{ backgroundColor: CREDIT_COLOR }} />
        Crédits <span className="ml-auto pl-3 tabular-nums">{formatEUR(p.credits)}</span>
      </p>
      <p className="flex items-center gap-2">
        <span aria-hidden className="h-2 w-2 rounded-sm" style={{ backgroundColor: EXPENSE_COLOR }} />
        Dépenses <span className="ml-auto pl-3 tabular-nums">{formatEUR(p.expenses)}</span>
      </p>
      <p className="mt-1 border-t border-budget-line pt-1 font-semibold">
        Solde <span className="float-right pl-3 tabular-nums">{formatSigned(p.credits - p.expenses)}</span>
      </p>
    </div>
  );
}

/** Crédits et dépenses mois par mois sur l'année affichée. */
export default function EvolutionChart({ data }: { data: EvolutionPoint[] }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-4 text-[13px] text-budget-muted">
        <span className="flex items-center gap-2">
          <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: CREDIT_COLOR }} />
          Crédits
        </span>
        <span className="flex items-center gap-2">
          <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: EXPENSE_COLOR }} />
          Dépenses
        </span>
      </div>
      <div className="h-72" role="img" aria-label="Crédits et dépenses par mois ; survole un mois pour le détail">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2} barCategoryGap="22%">
            <CartesianGrid vertical={false} stroke="#262c4f" />
            <XAxis dataKey="label" tick={{ fill: "#a3abcc", fontSize: 12 }} axisLine={{ stroke: "#474f7a" }} tickLine={false} />
            <YAxis
              tick={{ fill: "#8f98bd", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              width={64}
              tickFormatter={(v: number) => formatEURRounded(v)}
            />
            <Tooltip content={<EvolutionTooltip />} cursor={{ fill: "rgba(255,255,255,0.04)" }} />
            <Bar dataKey="credits" name="Crédits" fill={CREDIT_COLOR} radius={[4, 4, 0, 0]} />
            <Bar dataKey="expenses" name="Dépenses" fill={EXPENSE_COLOR} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
