import { monthKey, shiftMonth, toNumber } from "@/lib/budget/format";

export type RecurringSuggestion = {
  description: string;
  amount: number;
  category: string;
  months: string[]; // mois "yyyy-mm" où la dépense apparaît, du plus récent au plus ancien
};

type Row = { desc: string; amount: number | string; category: string; date: string };

const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * Repère les dépenses qui reviennent chaque mois : même description, une seule fois par mois,
 * au moins 2 mois sur les 4 derniers mois renseignés, et un montant stable (écart ≤ 10 %).
 * Les descriptions déjà présentes dans `exclude` (mensualités existantes) sont ignorées.
 */
export function detectRecurring(rows: Row[], exclude: string[], limit = 5): RecurringSuggestion[] {
  if (rows.length === 0) return [];
  const latest = rows.reduce((max, r) => (r.date > max ? r.date : max), rows[0].date);
  const lastMonth = monthKey(latest);
  const window = new Set([0, 1, 2, 3].map((d) => shiftMonth(lastMonth, -d)));
  const excluded = new Set(exclude.map(normalize));

  const groups = new Map<string, { label: string; category: string; date: string; byMonth: Map<string, number[]> }>();
  for (const r of rows) {
    const mk = monthKey(r.date);
    const key = normalize(r.desc ?? "");
    if (!key || !window.has(mk) || excluded.has(key)) continue;
    let g = groups.get(key);
    if (!g) {
      g = { label: r.desc.trim(), category: r.category, date: r.date, byMonth: new Map() };
      groups.set(key, g);
    }
    if (r.date > g.date) {
      g.label = r.desc.trim();
      g.category = r.category;
      g.date = r.date;
    }
    g.byMonth.set(mk, [...(g.byMonth.get(mk) ?? []), toNumber(r.amount)]);
  }

  const out: RecurringSuggestion[] = [];
  for (const g of groups.values()) {
    if (g.byMonth.size < 2) continue;
    const perMonth = Array.from(g.byMonth.values());
    if (perMonth.some((list) => list.length !== 1)) continue; // plusieurs fois par mois : pas une mensualité
    const amounts = perMonth.map((list) => list[0]);
    const min = Math.min(...amounts);
    const max = Math.max(...amounts);
    if (min <= 0 || max > min * 1.1) continue;
    const months = Array.from(g.byMonth.keys()).sort().reverse();
    out.push({ description: g.label, amount: g.byMonth.get(months[0])![0], category: g.category, months });
  }
  return out.sort((a, b) => b.amount - a.amount).slice(0, limit);
}
