"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronRight, CircleCheck, TrendingDown, TrendingUp, TriangleAlert } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  CategoryDot,
  KpiCard,
  PageHeader,
  PeriodSwitcher,
  Segmented,
  StatusPill,
  cardClass,
  cardTitleClass,
  containerClass,
  errorBoxClass,
  pageClass,
  secondaryButtonClass,
} from "@/components/budget/ui";
import Waterfall, { type WaterfallStep } from "@/components/budget/finances/Waterfall";
import DrillTreemap from "@/components/budget/finances/DrillTreemap";
import EvolutionChart from "@/components/budget/finances/EvolutionChart";
import {
  categoryColor,
  currentMonthKey,
  daysInMonth,
  formatEUR,
  formatMonth,
  formatMonthShort,
  formatPct,
  formatSigned,
  monthKey,
  shiftMonth,
  sumBy,
  toNumber,
} from "@/lib/budget/format";

type Row = { id: string; desc: string; amount: number | string; category: string; date: string };
type MonthlyPayment = { id: string; desc: string; amount: number | string; category: string; type: string };

const modes = ["Mois", "Année"] as const;
type Mode = (typeof modes)[number];

const shortLabels: Record<string, string> = {
  "Frais bancaires exceptionnels": "Frais banc.",
  "Santé/bien-être": "Santé",
};

const amountOf = (r: { amount: number | string }) => toNumber(r.amount);
const signedPct = (ratio: number) => `${ratio < 0 ? "−" : ratio > 0 ? "+" : ""}${formatPct(Math.abs(ratio))}`;

const th = "border-b border-budget-line bg-budget-raised px-4 py-3 text-xs font-semibold uppercase tracking-[0.06em] text-budget-faint";
const td = "border-b border-budget-line px-4 py-2 align-middle";
const tf = "border-t border-budget-line-strong px-4 py-3.5";

function Card({ title, subtitle, aside, children, label }: { title: string; subtitle?: string; aside?: ReactNode; children: ReactNode; label?: string }) {
  return (
    <section aria-label={label ?? title} className={`${cardClass} flex min-w-0 flex-col gap-4 p-5`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h2 className={cardTitleClass}>{title}</h2>
          {subtitle && <p className="text-[13px] text-budget-muted">{subtitle}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

function IndicatorTile({ label, value, children, hint }: { label: string; value: string; children?: ReactNode; hint: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-xl border border-budget-line bg-budget-raised p-4">
      <span className="text-[13px] text-budget-muted">{label}</span>
      <span className="whitespace-nowrap font-budget-display text-2xl font-semibold text-budget-strong">{value}</span>
      {children}
      <span className="text-xs leading-snug text-budget-muted">{hint}</span>
    </div>
  );
}

export default function FinancesPage() {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);

  const [mode, setMode] = useState<Mode>("Mois");
  const [month, setMonth] = useState(currentMonthKey);
  const [year, setYear] = useState(() => new Date().getFullYear());

  const [tx, setTx] = useState<Row[]>([]);
  const [credits, setCredits] = useState<Row[]>([]);
  const [mens, setMens] = useState<MonthlyPayment[]>([]);
  const [latestDate, setLatestDate] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const { startISO, endISO, periodKey, periodLabel } = useMemo(
    () =>
      mode === "Mois"
        ? { startISO: `${month}-01`, endISO: `${shiftMonth(month, 1)}-01`, periodKey: month, periodLabel: formatMonth(month) }
        : { startISO: `${year}-01-01`, endISO: `${year + 1}-01-01`, periodKey: String(year), periodLabel: String(year) },
    [mode, month, year]
  );

  const handleModeChange = (next: Mode) => {
    if (next === "Année") setYear(Number(month.slice(0, 4)));
    setMode(next);
  };

  useEffect(() => {
    const run = async () => {
      setLoading(true);
      setError(null);
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) {
          setTx([]);
          setCredits([]);
          setMens([]);
          return;
        }
        const [{ data: txData, error: txErr }, { data: crData, error: crErr }, { data: mpData, error: mpErr }] =
          await Promise.all([
            supabase
              .from("transactions")
              .select("id, desc, amount, category, date")
              .eq("user_id", user.id)
              .gte("date", startISO)
              .lt("date", endISO),
            supabase
              .from("credits")
              .select("id, desc, amount, category, date")
              .eq("user_id", user.id)
              .gte("date", startISO)
              .lt("date", endISO),
            supabase.from("monthly_payment").select("id, desc, amount, category, type").eq("user_id", user.id),
          ]);

        if (txErr) throw txErr;
        if (crErr) throw crErr;
        if (mpErr) throw mpErr;

        setTx((txData || []).map((r) => ({ ...r, id: String(r.id) })) as Row[]);
        setCredits((crData || []).map((r) => ({ ...r, id: String(r.id) })) as Row[]);
        setMens((mpData || []).map((r) => ({ ...r, id: String(r.id) })) as MonthlyPayment[]);
      } catch (e: any) {
        setError(e?.message || "Erreur de chargement des données");
      } finally {
        setLoading(false);
      }
    };
    run();
  }, [supabase, startISO, endISO]);

  // Date de la dernière dépense, pour proposer d'y aller si la période affichée est vide.
  useEffect(() => {
    const run = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase
        .from("transactions")
        .select("date")
        .eq("user_id", user.id)
        .order("date", { ascending: false })
        .limit(1);
      setLatestDate(data?.[0]?.date ?? null);
    };
    run();
  }, [supabase]);

  // --- Agrégats de la période
  const txByCat = useMemo(() => sumBy(tx, (r) => r.category || "Sans catégorie", amountOf), [tx]);
  const crByCat = useMemo(() => sumBy(credits, (r) => r.category || "Sans catégorie", amountOf), [credits]);
  const totalExp = txByCat.reduce((s, c) => s + c.value, 0);
  const totalCred = crByCat.reduce((s, c) => s + c.value, 0);
  const balance = totalCred - totalExp;
  const housing = txByCat.find((c) => c.name === "Logement")?.value ?? 0;
  const bankFees = txByCat.find((c) => c.name === "Frais bancaires exceptionnels")?.value ?? 0;
  const hasData = tx.length + credits.length > 0;

  // Jours comptés pour la moyenne : jours écoulés si la période est en cours.
  const days = useMemo(() => {
    const now = new Date();
    if (mode === "Mois") return month === currentMonthKey() ? now.getDate() : daysInMonth(month);
    if (year === now.getFullYear()) {
      const start = new Date(year, 0, 1);
      return Math.floor((now.getTime() - start.getTime()) / 86_400_000) + 1;
    }
    return new Date(year, 1, 29).getMonth() === 1 ? 366 : 365;
  }, [mode, month, year]);

  const treemapCategories = useMemo(
    () =>
      txByCat.map((c) => ({
        name: c.name,
        value: c.value,
        color: categoryColor(c.name),
        children: sumBy(
          tx.filter((r) => (r.category || "Sans catégorie") === c.name),
          (r) => r.desc?.trim() || "(sans description)",
          amountOf
        ),
      })),
    [tx, txByCat]
  );

  const waterfallSteps: WaterfallStep[] = [
    { label: "Crédits", type: "start", value: totalCred, color: "#00d4ff", showLabel: true },
    ...txByCat.map((c, i) => ({
      label: shortLabels[c.name] ?? c.name,
      type: "step" as const,
      value: c.value,
      color: categoryColor(c.name),
      showLabel: i < 2,
    })),
    { label: "Solde", type: "end", value: 0, color: "#8f98bd", showLabel: true },
  ];

  const evolution = useMemo(() => {
    if (mode !== "Année") return [];
    return Array.from({ length: 12 }, (_, i) => {
      const key = `${year}-${String(i + 1).padStart(2, "0")}`;
      const inMonth = (r: Row) => monthKey(r.date) === key;
      return {
        label: formatMonthShort(key),
        month: formatMonth(key),
        credits: credits.filter(inMonth).reduce((s, r) => s + amountOf(r), 0),
        expenses: tx.filter(inMonth).reduce((s, r) => s + amountOf(r), 0),
      };
    });
  }, [mode, year, tx, credits]);

  const creditSources = useMemo(
    () =>
      crByCat.map((c) => ({
        ...c,
        sources: sumBy(
          credits.filter((r) => (r.category || "Sans catégorie") === c.name),
          (r) => r.desc?.trim() || "(sans description)",
          amountOf
        ),
      })),
    [credits, crByCat]
  );

  const alerts: { title: string; text: string }[] = [];
  if (balance < 0) {
    alerts.push({
      title: "Dépenses supérieures aux crédits",
      text:
        totalCred > 0
          ? `${formatEUR(-balance)} de plus que les crédits, soit ${signedPct(totalExp / totalCred - 1)}.`
          : `${formatEUR(totalExp)} de dépenses sans crédit enregistré sur la période.`,
    });
  }
  if (totalCred > 0 && housing / totalCred > 1 / 3) {
    alerts.push({
      title: "Logement au-dessus du repère",
      text: `${formatPct(housing / totalCred)} des crédits, contre un repère courant d’un tiers.`,
    });
  }
  if (bankFees > 0) {
    alerts.push({
      title: "Frais bancaires exceptionnels",
      text: `${formatEUR(bankFees)} sur la période, ${formatPct(totalExp ? bankFees / totalExp : 0)} des dépenses.`,
    });
  }

  const mensTotals = mens.reduce(
    (acc, m) => {
      if (m.type === "Crédit") acc.credits += amountOf(m);
      else if (m.type === "Dépense") acc.expenses += amountOf(m);
      return acc;
    },
    { credits: 0, expenses: 0 }
  );

  // Raccourci vers la dernière période renseignée quand celle affichée est vide.
  const latestMonth = latestDate ? monthKey(latestDate) : null;
  const jumpTarget =
    latestMonth && (mode === "Mois" ? latestMonth !== month : Number(latestMonth.slice(0, 4)) !== year) ? latestMonth : null;
  const jumpToLatest = () => {
    if (!latestMonth) return;
    if (mode === "Mois") setMonth(latestMonth);
    else setYear(Number(latestMonth.slice(0, 4)));
  };

  return (
    <div className={pageClass}>
      <div className={containerClass}>
        <PageHeader eyebrow="Ce qui rentre, ce qui sort, et ce qu'il reste" title="Finances">
          <Segmented<Mode> name="vue" legend="Vue" hideLegend size="lg" options={modes} value={mode} onChange={handleModeChange} />
          {mode === "Mois" ? (
            <PeriodSwitcher
              label={formatMonth(month)}
              groupLabel="Mois affiché"
              prevLabel="Mois précédent"
              nextLabel="Mois suivant"
              onPrev={() => setMonth(shiftMonth(month, -1))}
              onNext={() => setMonth(shiftMonth(month, 1))}
            />
          ) : (
            <PeriodSwitcher
              label={String(year)}
              groupLabel="Année affichée"
              prevLabel="Année précédente"
              nextLabel="Année suivante"
              onPrev={() => setYear(year - 1)}
              onNext={() => setYear(year + 1)}
            />
          )}
        </PageHeader>

        {error && (
          <div role="alert" className={errorBoxClass}>
            {error}
          </div>
        )}

        <section aria-label="Bilan de la période" className="grid gap-4 sm:grid-cols-3">
          <KpiCard
            label="Crédits"
            value={formatSigned(totalCred)}
            valueClassName="text-budget-income"
            hint={`${credits.length} opération${credits.length > 1 ? "s" : ""}`}
          />
          <KpiCard
            label="Dépenses"
            value={totalExp ? `−${formatEUR(totalExp)}` : formatEUR(0)}
            hint={txByCat[0] ? `${txByCat[0].name} en tête · ${formatPct(txByCat[0].value / totalExp)}` : "Aucune dépense"}
          />
          <KpiCard
            label={mode === "Mois" ? "Solde du mois" : "Solde de l'année"}
            value={formatSigned(balance)}
            hint={
              hasData ? (
                balance < 0 ? (
                  <StatusPill tone="bad" icon={<TrendingDown size={14} aria-hidden />}>
                    Déficit
                  </StatusPill>
                ) : (
                  <StatusPill tone="good" icon={<TrendingUp size={14} aria-hidden />}>
                    Excédent
                  </StatusPill>
                )
              ) : (
                "Aucune opération"
              )
            }
          />
        </section>

        {loading ? (
          <p className="text-sm text-budget-muted">Chargement…</p>
        ) : !hasData ? (
          <section className={`${cardClass} flex flex-col items-center gap-3 px-5 py-10 text-center`}>
            <p className="font-budget-display text-base font-semibold text-budget-strong">
              Aucune opération en {mode === "Mois" ? periodLabel.toLowerCase() : periodLabel}
            </p>
            {jumpTarget && (
              <button type="button" onClick={jumpToLatest} className={secondaryButtonClass}>
                Voir {mode === "Mois" ? formatMonth(jumpTarget).toLowerCase() : jumpTarget.slice(0, 4)}, la dernière période renseignée
              </button>
            )}
          </section>
        ) : (
          <>
            {mode === "Année" && (
              <Card title="Évolution mois par mois" subtitle={`Crédits et dépenses en ${year}`}>
                <EvolutionChart data={evolution} />
              </Card>
            )}

            <Card title="Indicateurs clés" aside={<span className="text-[13px] text-budget-muted">Calculés sur {mode === "Mois" ? periodLabel.toLowerCase() : periodLabel}</span>}>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <IndicatorTile
                  label="Taux d'épargne"
                  value={totalCred > 0 ? signedPct(balance / totalCred) : "—"}
                  hint={totalCred > 0 ? "Solde ÷ crédits de la période" : "Aucun crédit sur la période"}
                >
                  {totalCred > 0 &&
                    (balance < 0 ? (
                      <StatusPill tone="bad" icon={<TrendingDown size={13} aria-hidden />}>
                        Négatif
                      </StatusPill>
                    ) : (
                      <StatusPill tone="good" icon={<TrendingUp size={13} aria-hidden />}>
                        Positif
                      </StatusPill>
                    ))}
                </IndicatorTile>
                <IndicatorTile
                  label="Logement / crédits"
                  value={totalCred > 0 ? formatPct(housing / totalCred) : "—"}
                  hint="Trait blanc : repère courant d’un tiers (33 %)"
                >
                  {totalCred > 0 && (
                    <span
                      role="img"
                      aria-label={`${formatPct(housing / totalCred)}, repère à 33 %`}
                      className="relative my-1 block h-2 rounded bg-budget-chip"
                    >
                      <span
                        className="block h-2 rounded"
                        style={{ width: `${Math.min(housing / totalCred, 1) * 100}%`, backgroundColor: categoryColor("Logement") }}
                      />
                      <span className="absolute -top-1 left-1/3 h-4 w-0.5 rounded-sm bg-budget-text" />
                    </span>
                  )}
                </IndicatorTile>
                <IndicatorTile
                  label="Dépense moyenne par jour"
                  value={formatEUR(totalExp / days)}
                  hint={`${formatEUR(totalExp)} sur ${days} jour${days > 1 ? "s" : ""}`}
                />
                <IndicatorTile
                  label="Reste après logement"
                  value={totalCred - housing < 0 ? formatSigned(totalCred - housing) : formatEUR(totalCred - housing)}
                  hint="Crédits − dépenses de logement"
                />
              </div>
            </Card>

            <Card
              title="Flux de la période"
              subtitle="De tes crédits à ton solde, catégorie par catégorie"
              aside={
                <div className="flex flex-wrap gap-4 text-[13px] text-budget-muted">
                  <span className="flex items-center gap-1.5">
                    <span aria-hidden className="h-2.5 w-2.5 rounded-sm bg-budget-accent" />
                    Entrées
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span aria-hidden className="h-2.5 w-2.5 rounded-sm bg-budget-faint" />
                    Solde
                  </span>
                  <span>Sorties : couleur de la catégorie</span>
                </div>
              }
            >
              <Waterfall
                steps={waterfallSteps}
                ariaLabel={`Cascade : ${formatEUR(totalCred)} de crédits, moins ${formatEUR(totalExp)} de dépenses réparties en ${txByCat.length} catégories, donne un solde de ${formatSigned(balance)}.`}
              />
            </Card>

            <Card title="Dépenses par catégorie" subtitle={`${periodLabel} · clique sur une catégorie pour voir d’où viennent ses dépenses`}>
              {txByCat.length > 0 ? (
                <>
                  <DrillTreemap key={periodKey} categories={treemapCategories} total={totalExp} creditsTotal={totalCred} />
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[560px] border-separate border-spacing-0 text-sm">
                      <thead>
                        <tr>
                          <th scope="col" className={`${th} w-[32%] text-left`}>Catégorie</th>
                          <th scope="col" className={`${th} w-[24%] text-left`}>Répartition</th>
                          <th scope="col" className={`${th} w-[16%] text-right`}>Montant</th>
                          <th scope="col" className={`${th} w-[13%] text-right`}>Part</th>
                          <th scope="col" className={`${th} w-[15%] text-right`}>% crédits</th>
                        </tr>
                      </thead>
                      <tbody className="[&>tr:last-child>*]:border-b-0">
                        {txByCat.map((c) => (
                          <tr key={c.name}>
                            <th scope="row" className={`${td} text-left font-medium text-budget-text`}>
                              <span className="flex items-center gap-2.5">
                                <CategoryDot category={c.name} className="h-2.5 w-2.5 rounded-[3px]" />
                                {c.name}
                              </span>
                            </th>
                            <td className={td}>
                              <span className="block h-2 rounded bg-budget-chip">
                                <span
                                  className="block h-2 min-w-[3px] rounded"
                                  style={{ width: `${(c.value / txByCat[0].value) * 100}%`, backgroundColor: categoryColor(c.name) }}
                                />
                              </span>
                            </td>
                            <td className={`${td} whitespace-nowrap text-right font-semibold tabular-nums text-budget-strong`}>{formatEUR(c.value)}</td>
                            <td className={`${td} whitespace-nowrap text-right tabular-nums text-budget-muted`}>{formatPct(c.value / totalExp)}</td>
                            <td className={`${td} whitespace-nowrap text-right tabular-nums text-budget-muted`}>
                              {totalCred > 0 ? formatPct(c.value / totalCred) : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr>
                          <th scope="row" className={`${tf} text-left font-semibold text-budget-strong`}>
                            Total
                          </th>
                          <td className={tf} />
                          <td className={`${tf} whitespace-nowrap text-right font-bold tabular-nums text-budget-strong`}>{formatEUR(totalExp)}</td>
                          <td className={`${tf} text-right tabular-nums text-budget-muted`}>100 %</td>
                          <td className={`${tf} whitespace-nowrap text-right tabular-nums text-budget-muted`}>
                            {totalCred > 0 ? formatPct(totalExp / totalCred) : "—"}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </>
              ) : (
                <p className="text-sm text-budget-muted">Aucune dépense sur la période.</p>
              )}
            </Card>

            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              <Card title="Crédits" aside={<span className="text-[13px] tabular-nums text-budget-muted">{formatEUR(totalCred)}</span>}>
                {creditSources.length > 0 ? (
                  <>
                    <div
                      role="img"
                      aria-label={creditSources.map((c) => `${c.name} ${formatPct(c.value / totalCred)}`).join(", ")}
                      className="flex h-3.5 gap-0.5 overflow-hidden rounded"
                    >
                      {creditSources.map((c) => (
                        <span key={c.name} style={{ width: `${(c.value / totalCred) * 100}%`, backgroundColor: categoryColor(c.name, "credit") }} />
                      ))}
                    </div>
                    <ul className="flex flex-col gap-3.5">
                      {creditSources.map((c) => (
                        <li key={c.name} className="flex flex-col gap-1.5">
                          <span className="flex items-center gap-2.5 text-sm">
                            <CategoryDot category={c.name} kind="credit" className="h-2.5 w-2.5 rounded-[3px]" />
                            <span className="flex-1 text-budget-text">{c.name}</span>
                            <span className="font-semibold tabular-nums text-budget-strong">{formatEUR(c.value)}</span>
                            <span className="w-14 text-right tabular-nums text-budget-muted">{formatPct(c.value / totalCred)}</span>
                          </span>
                          <ul className="flex flex-col gap-1 pl-5">
                            {c.sources.slice(0, 4).map((s) => (
                              <li key={s.name} className="flex justify-between gap-3 text-[13px] text-budget-muted">
                                <span className="truncate">{s.name}</span>
                                <span className="whitespace-nowrap tabular-nums">{formatEUR(s.value)}</span>
                              </li>
                            ))}
                            {c.sources.length > 4 && (
                              <li className="text-[13px] text-budget-faint">+ {c.sources.length - 4} autres</li>
                            )}
                          </ul>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p className="text-sm text-budget-muted">Aucun crédit sur la période.</p>
                )}
              </Card>

              <Card title="Points d’attention">
                {alerts.length > 0 ? (
                  <ul className="flex flex-col gap-3.5">
                    {alerts.map((a) => (
                      <li key={a.title} className="flex gap-2.5">
                        <TriangleAlert size={18} aria-hidden className="mt-0.5 shrink-0 text-[#fbb315]" />
                        <span className="flex flex-col gap-0.5">
                          <span className="text-sm font-semibold text-budget-strong">{a.title}</span>
                          <span className="text-[13px] leading-snug text-budget-muted">{a.text}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="flex items-center gap-2.5 text-sm text-budget-text">
                    <CircleCheck size={18} aria-hidden className="shrink-0 text-[#53c556]" />
                    Rien à signaler sur la période.
                  </p>
                )}
              </Card>

              <Card title="Mensualités">
                {mens.length > 0 ? (
                  <div className="flex flex-col gap-3 text-sm">
                    <p className="flex justify-between gap-3">
                      <span className="text-budget-muted">Dépenses fixes</span>
                      <span className="font-semibold tabular-nums text-budget-strong">−{formatEUR(mensTotals.expenses)}</span>
                    </p>
                    <p className="flex justify-between gap-3">
                      <span className="text-budget-muted">Crédits fixes</span>
                      <span className="font-semibold tabular-nums text-budget-income">+{formatEUR(mensTotals.credits)}</span>
                    </p>
                    <p className="flex justify-between gap-3 border-t border-budget-line pt-3">
                      <span className="font-semibold text-budget-strong">Solde fixe par mois</span>
                      <span className="font-bold tabular-nums text-budget-strong">{formatSigned(mensTotals.credits - mensTotals.expenses)}</span>
                    </p>
                    <Link href="/budget/mensualite" className="inline-flex min-h-11 items-center gap-1.5 self-start font-semibold text-budget-accent hover:text-white">
                      Gérer les mensualités
                      <ChevronRight size={16} aria-hidden />
                    </Link>
                  </div>
                ) : (
                  <div className="flex flex-1 flex-col items-start justify-center gap-2 rounded-xl border border-dashed border-budget-line-strong p-4">
                    <span className="text-[15px] font-semibold text-budget-strong">Aucune mensualité définie</span>
                    <span className="text-sm leading-relaxed text-budget-muted">Ajoute tes charges fixes pour voir ici ton reste à vivre prévisionnel.</span>
                    <Link href="/budget/mensualite" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-budget-accent hover:text-white">
                      Ajouter une mensualité
                      <ChevronRight size={16} aria-hidden />
                    </Link>
                  </div>
                )}
              </Card>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
