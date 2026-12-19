"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { RefreshCw, TrendingDown, TrendingUp } from "lucide-react";
import { getCriteria, getPlaceMarket } from "@/app/(app)/appart/actions";
import { errorBoxClass, secondaryButtonClass } from "@/components/budget/ui";
import { area, euro } from "@/lib/appart/format";
import { monthLabel, periodLabel, roomsLabel } from "@/lib/appart/market";
import type { City, Criteria, MarketSale, MarketStats } from "@/lib/appart/types";

type CityState = { status: "loading" } | { status: "done"; stats: MarketStats | null; error?: string };

const ppmText = (v: number) => `${v.toLocaleString("fr-FR")} €/m²`;

/** « Prix du marché » : ventes réelles (DVF) des villes de tes critères. */
export default function MarketView() {
  const [criteria, setCriteria] = useState<Criteria | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cities, setCities] = useState<Record<string, CityState>>({});

  const load = (c: City) => {
    const key = `${c.insee}-${c.postcode}`;
    setCities((prev) => ({ ...prev, [key]: { status: "loading" } }));
    getPlaceMarket({ name: c.name, postcode: c.postcode, insee: c.insee })
      .then((res) => setCities((prev) => ({ ...prev, [key]: { status: "done", stats: res.stats, error: res.error } })))
      .catch((e) => setCities((prev) => ({ ...prev, [key]: { status: "done", stats: null, error: e?.message ?? "Ventes indisponibles." } })));
  };

  useEffect(() => {
    getCriteria()
      .then((c) => {
        setCriteria(c);
        c.cities.forEach(load);
      })
      .catch((e) => setError(e?.message ?? "Impossible de charger tes critères."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-6 sm:px-8 sm:py-8">
      <header className="flex max-w-3xl flex-col gap-1">
        <h1 className="font-budget-display text-[30px] font-semibold leading-tight text-budget-strong">Prix du marché</h1>
        <p className="text-sm text-budget-muted">
          Les prix auxquels les appartements se sont vraiment vendus dans tes villes, d'après les actes de vente. De quoi savoir si une annonce est chère et jusqu'où négocier.
        </p>
      </header>

      {error && (
        <p role="alert" className={errorBoxClass}>
          {error}
        </p>
      )}

      {criteria && criteria.cities.length === 0 && (
        <div className="flex flex-col items-start gap-3 rounded-2xl border border-dashed border-budget-line-strong p-6">
          <p className="text-sm text-budget-soft">Ajoute au moins une ville dans tes critères pour voir les prix de vente.</p>
          <Link href="/appart/criteres" className={secondaryButtonClass}>
            Choisir mes villes
          </Link>
        </div>
      )}

      {criteria?.cities.map((c) => {
        const st = cities[`${c.insee}-${c.postcode}`];
        return <CityCard key={`${c.insee}-${c.postcode}`} city={c} state={st} criteria={criteria} onRetry={() => load(c)} />;
      })}

      {criteria && criteria.project === "location" && (
        <p className="text-[13px] text-budget-muted">Ces chiffres sont des prix de vente : ils ne disent rien des loyers.</p>
      )}

      <p className="max-w-3xl text-xs leading-relaxed text-budget-faint">
        Source : DVF, les demandes de valeurs foncières de la DGFiP, via l'API données foncières du Cerema. Seuls les appartements anciens vendus seuls sont comptés (neuf, ventes
        groupées, maisons et locaux exclus). Les ventes sont publiées avec environ six mois de retard, mises à jour deux fois par an. Pour voir chaque vente sur une carte :{" "}
        <a href="https://app.dvf.etalab.gouv.fr/" target="_blank" rel="noopener noreferrer" className="text-budget-muted underline">
          app.dvf.etalab.gouv.fr
        </a>
        .
      </p>
    </div>
  );
}

function CityCard({ city, state, criteria, onRetry }: { city: City; state: CityState | undefined; criteria: Criteria; onRetry: () => void }) {
  const title = (
    <h2 className="text-lg font-bold text-budget-strong">
      {state?.status === "done" && state.stats ? state.stats.name : city.name} <span className="font-normal text-budget-muted">{city.postcode}</span>
    </h2>
  );
  if (!state || state.status === "loading")
    return (
      <section aria-busy="true" className="flex flex-col gap-4 rounded-2xl border border-budget-line bg-budget-surface p-5">
        {title}
        <p className="text-sm text-budget-muted">Lecture des ventes… (la première fois peut prendre quelques secondes)</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl bg-budget-raised motion-reduce:animate-none" />
          ))}
        </div>
      </section>
    );
  const m = state.stats;
  if (!m)
    return (
      <section className="flex flex-col items-start gap-3 rounded-2xl border border-budget-line bg-budget-surface p-5">
        {title}
        <p className="text-sm text-budget-soft">{state.error ?? "Pas assez de ventes d'appartements sur la période pour en tirer un prix."}</p>
        {state.error && (
          <button type="button" onClick={onRetry} className={secondaryButtonClass}>
            <RefreshCw size={16} aria-hidden />
            Réessayer
          </button>
        )}
      </section>
    );

  const trend = m.prevMedian ? (m.median - m.prevMedian) / m.prevMedian : null;
  const budgetArea = criteria.price_max ? criteria.price_max / m.median : null;
  const wantedRooms = (r: number) => (!criteria.rooms_min || r >= Math.min(criteria.rooms_min, 5)) && (!criteria.rooms_max || r <= Math.min(criteria.rooms_max, 5));

  return (
    <section className="flex flex-col gap-5 rounded-2xl border border-budget-line bg-budget-surface p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        {title}
        <span className="text-[13px] text-budget-muted">
          {m.count} ventes · {periodLabel(m)}
          {m.months === 24 ? " (24 mois : peu de ventes sur 12)" : ""}
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Prix médian">
          <span className="text-[26px] font-semibold leading-tight text-budget-strong">{ppmText(m.median)}</span>
          {trend !== null ? (
            <span className={`inline-flex items-center gap-1 text-[13px] font-semibold ${trend <= 0 ? "text-[#9fe7a0]" : "text-[#f2c14e]"}`}>
              {trend <= 0 ? <TrendingDown size={14} aria-hidden /> : <TrendingUp size={14} aria-hidden />}
              {trend <= 0 ? "−" : "+"}
              {Math.abs(Math.round(trend * 1000) / 10).toLocaleString("fr-FR")} % sur un an
            </span>
          ) : (
            <span className="text-[13px] text-budget-muted">Évolution indisponible</span>
          )}
          {m.semesters.length >= 3 && <Sparkline points={m.semesters} />}
        </Tile>
        <Tile label="La moitié des ventes entre">
          <span className="text-[22px] font-semibold leading-tight text-budget-strong">
            {m.q1.toLocaleString("fr-FR")} et {ppmText(m.q3)}
          </span>
          <span className="text-[13px] text-budget-muted">Un quart s'est vendu moins cher, un quart plus cher.</span>
        </Tile>
        <Tile label="Ventes sur la période">
          <span className="text-[26px] font-semibold leading-tight text-budget-strong">{m.count.toLocaleString("fr-FR")}</span>
          <span className="text-[13px] text-budget-muted">appartements anciens</span>
        </Tile>
        <Tile label="Ton budget au prix médian">
          {budgetArea ? (
            <>
              <span className="text-[26px] font-semibold leading-tight text-budget-strong">≈ {area(Math.round(budgetArea))}</span>
              <span className="text-[13px] text-budget-muted">pour {euro(criteria.price_max)}, frais de notaire non compris</span>
            </>
          ) : (
            <span className="text-[13px] text-budget-muted">
              <Link href="/appart/criteres" className="font-semibold text-budget-accent">
                Indique ton budget
              </Link>{" "}
              pour voir la surface qu'il permet ici.
            </span>
          )}
        </Tile>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-budget-soft">Par nombre de pièces</h3>
          <table className="w-full border-collapse text-sm">
            <caption className="sr-only">Prix médian au m² par nombre de pièces à {m.name}</caption>
            <thead>
              <tr className="border-b border-budget-line text-left text-xs text-budget-muted">
                <th scope="col" className="py-2 pr-3 font-semibold">Pièces</th>
                <th scope="col" className="py-2 pr-3 text-right font-semibold">Prix médian</th>
                <th scope="col" className="py-2 text-right font-semibold">Ventes</th>
              </tr>
            </thead>
            <tbody>
              {m.byRooms.map((r) => {
                const mine = (criteria.rooms_min || criteria.rooms_max) && wantedRooms(r.rooms);
                return (
                  <tr key={r.rooms} className={`border-b border-budget-line last:border-0 ${mine ? "bg-[#12344a]/60" : ""}`}>
                    <th scope="row" className={`py-2 pl-2 pr-3 text-left font-normal ${mine ? "text-budget-strong" : "text-budget-soft"}`}>
                      {roomsLabel(r.rooms)}
                      {mine && <span className="ml-2 text-xs text-[#7fe9ff]">tes critères</span>}
                    </th>
                    <td className="py-2 pr-3 text-right tabular-nums text-budget-text">{r.median ? ppmText(r.median) : "—"}</td>
                    <td className="py-2 pr-2 text-right tabular-nums text-budget-muted">{r.count}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="text-xs text-budget-faint">« — » : moins de 5 ventes, pas de médiane fiable.</p>
        </div>
        <RecentSales sales={m.sales} criteria={criteria} place={m.name} />
      </div>
    </section>
  );
}

function Tile({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-xl bg-budget-raised p-3.5">
      <span className="text-xs font-medium text-budget-muted">{label}</span>
      {children}
    </div>
  );
}

/** Médiane par semestre : ligne grise de contexte, dernier semestre en couleur. */
function Sparkline({ points }: { points: { label: string; median: number; count: number }[] }) {
  const w = 160;
  const h = 36;
  const pad = 5;
  const values = points.map((p) => p.median);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const x = (i: number) => pad + (i * (w - pad * 2)) / (points.length - 1);
  const y = (v: number) => (max === min ? h / 2 : h - pad - ((v - min) * (h - pad * 2)) / (max - min));
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.median).toFixed(1)}`).join(" ");
  const last = points.length - 1;
  const summary = points.map((p) => `${p.label} : ${ppmText(p.median)}`).join(", ");
  return (
    <figure className="mt-1 flex flex-col gap-0.5">
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Prix médian par semestre. ${summary}.`} className="overflow-visible">
        <path d={path} fill="none" stroke="#7d86b3" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        <path d={`M${x(last - 1)} ${y(points[last - 1].median)} L${x(last)} ${y(points[last].median)}`} fill="none" stroke="#1aa9dc" strokeWidth={2} strokeLinecap="round" />
        {points.map((p, i) => (
          <g key={p.label}>
            <circle cx={x(i)} cy={y(p.median)} r={i === last ? 4 : 2.5} fill={i === last ? "#1aa9dc" : "#7d86b3"} stroke="#161a33" strokeWidth={2} />
            {/* zone de survol plus large que le point */}
            <circle cx={x(i)} cy={y(p.median)} r={10} fill="transparent">
              <title>{`${p.label} : ${ppmText(p.median)} (${p.count} ventes)`}</title>
            </circle>
          </g>
        ))}
      </svg>
      <figcaption className="text-[11px] text-budget-faint">
        {points[0].label} → {points[last].label}
      </figcaption>
    </figure>
  );
}

function RecentSales({ sales, criteria, place }: { sales: MarketSale[]; criteria: Criteria; place: string }) {
  const [all, setAll] = useState(false);
  const [limit, setLimit] = useState(8);
  const hasFilter = !!(criteria.rooms_min || criteria.rooms_max || criteria.surface_min || criteria.price_min || criteria.price_max);
  const matching = sales.filter(
    (s) =>
      (!criteria.rooms_min || (s.rooms !== null && s.rooms >= Math.min(criteria.rooms_min, 5))) &&
      (!criteria.rooms_max || (s.rooms !== null && s.rooms <= criteria.rooms_max)) &&
      (!criteria.surface_min || s.surface >= criteria.surface_min) &&
      (!criteria.price_min || s.price >= criteria.price_min) &&
      (!criteria.price_max || s.price <= criteria.price_max)
  );
  const list = all || !hasFilter ? sales : matching;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-budget-soft">
          {hasFilter && !all ? `Ventes qui collent à tes critères (${matching.length})` : "Ventes les plus récentes"}
        </h3>
        {hasFilter && (
          <button
            type="button"
            onClick={() => {
              setAll((v) => !v);
              setLimit(8);
            }}
            className="min-h-9 text-[13px] font-semibold text-budget-accent"
          >
            {all ? "Seulement mes critères" : "Toutes les ventes"}
          </button>
        )}
      </div>
      {list.length === 0 ? (
        <p className="rounded-xl bg-budget-raised px-3 py-4 text-sm text-budget-muted">Aucune vente sur la période ne correspond à tous tes critères à {place}.</p>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full border-collapse text-[13px] sm:text-sm">
            <caption className="sr-only">Ventes récentes à {place}</caption>
            <thead>
              <tr className="border-b border-budget-line text-left text-xs text-budget-muted">
                <th scope="col" className="py-2 pr-3 font-semibold">Vendu en</th>
                <th scope="col" className="py-2 pr-3 font-semibold">Pièces</th>
                <th scope="col" className="py-2 pr-3 text-right font-semibold">Surface</th>
                <th scope="col" className="py-2 pr-3 text-right font-semibold">Prix</th>
                <th scope="col" className="py-2 text-right font-semibold">€/m²</th>
              </tr>
            </thead>
            <tbody>
              {list.slice(0, limit).map((s, i) => (
                <tr key={`${s.date}-${s.price}-${i}`} className="border-b border-budget-line last:border-0">
                  <td className="whitespace-nowrap py-2 pr-3 text-budget-soft">{monthLabel(s.date)}</td>
                  <td className="py-2 pr-3 text-budget-soft">{s.rooms ? (s.rooms >= 5 ? "5+" : s.rooms) : "—"}</td>
                  <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums text-budget-text">{area(s.surface)}</td>
                  <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums text-budget-text">{euro(s.price)}</td>
                  <td className="whitespace-nowrap py-2 text-right tabular-nums text-budget-soft">{s.ppm.toLocaleString("fr-FR")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list.length > limit && (
        <button type="button" onClick={() => setLimit((n) => n + 12)} className="min-h-9 self-start text-[13px] font-semibold text-budget-accent">
          Afficher plus de ventes
        </button>
      )}
    </div>
  );
}
