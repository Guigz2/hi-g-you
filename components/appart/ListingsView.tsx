"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Building2, CalendarClock, Columns3, ExternalLink, Pencil, Plus, Trash2, X } from "lucide-react";
import { deleteListing, listListings, setListingStatus } from "@/app/(app)/appart/actions";
import { errorBoxClass, fieldBaseClass, primaryButtonClass, secondaryButtonClass } from "@/components/budget/ui";
import { ConfirmDialog, Dialog } from "@/components/cloud/Dialog";
import ItemMenu from "@/components/cloud/ItemMenu";
import ListingDialog, { type ListingDialogMode } from "@/components/appart/ListingDialog";
import { formatDateTime, formatRelative } from "@/lib/cloud/dates";
import { area, euro, pricePerM2, ppmLabel } from "@/lib/appart/format";
import { detectSite, siteName } from "@/lib/appart/sites";
import { STATUSES, statusOf, type Listing, type ListingStatus } from "@/lib/appart/types";

type Sort = "recent" | "price" | "ppm" | "surface";
const SORTS: { id: Sort; label: string }[] = [
  { id: "recent", label: "Plus récentes" },
  { id: "price", label: "Prix croissant" },
  { id: "ppm", label: "€/m² croissant" },
  { id: "surface", label: "Plus grandes" },
];

const DPE_COLORS: Record<string, string> = { A: "#2e9e5b", B: "#55b04b", C: "#a6c43c", D: "#f2c14e", E: "#f0a03c", F: "#e8743b", G: "#d9483b" };

/** « Mes annonces » : toutes les annonces gardées, avec leur statut, et la comparaison côte à côte. */
export default function ListingsView() {
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<ListingStatus | "all">("all");
  const [sort, setSort] = useState<Sort>("recent");
  const [selected, setSelected] = useState<string[]>([]);
  const [comparing, setComparing] = useState(false);
  const [editMode, setEditMode] = useState<ListingDialogMode | null>(null);
  const [toDelete, setToDelete] = useState<Listing | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setListings(await listListings());
    } catch (e: any) {
      setError(e?.message ?? "Impossible de charger tes annonces.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const l of listings) c[l.status] = (c[l.status] ?? 0) + 1;
    return c;
  }, [listings]);

  const shown = useMemo(() => {
    const list = filter === "all" ? listings.filter((l) => l.status !== "ecartee") : listings.filter((l) => l.status === filter);
    const nullLast = (v: number | null) => (v === null ? Number.POSITIVE_INFINITY : v);
    return [...list].sort((a, b) => {
      if (sort === "price") return nullLast(a.price) - nullLast(b.price);
      if (sort === "ppm") return nullLast(pricePerM2(a.price, a.surface)) - nullLast(pricePerM2(b.price, b.surface));
      if (sort === "surface") return (b.surface ?? 0) - (a.surface ?? 0);
      return b.created_at.localeCompare(a.created_at);
    });
  }, [listings, filter, sort]);

  const changeStatus = async (l: Listing, status: ListingStatus) => {
    const before = listings;
    setListings((prev) => prev.map((x) => (x.id === l.id ? { ...x, status, visit_at: status === "visite_prevue" ? x.visit_at : null } : x)));
    try {
      await setListingStatus(l.id, status);
      if (status === "visite_prevue" && !l.visit_at) setEditMode({ kind: "edit", listing: { ...l, status } });
    } catch (e: any) {
      setListings(before);
      setError(e?.message ?? "Impossible de changer le statut.");
    }
  };

  const toggle = (id: string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= 4 ? prev : [...prev, id]));

  const active = listings.filter((l) => l.status !== "ecartee").length;
  const visits = listings.filter((l) => l.status === "visite_prevue" && l.visit_at && new Date(l.visit_at) >= new Date()).length;
  const compared = selected.map((id) => listings.find((l) => l.id === id)).filter(Boolean) as Listing[];

  const menu = (l: Listing) => (
    <ItemMenu
      label={`Actions pour ${l.title || "cette annonce"}`}
      triggerClassName="inline-flex h-10 w-10 items-center justify-center rounded-lg text-budget-muted hover:bg-budget-hover hover:text-budget-strong focus-visible:outline-2 focus-visible:outline-budget-accent"
      actions={[
        { label: "Modifier", icon: Pencil, onSelect: () => setEditMode({ kind: "edit", listing: l }) },
        { label: "Ouvrir l'annonce", icon: ExternalLink, onSelect: () => window.open(l.url, "_blank", "noopener,noreferrer") },
        { label: "Supprimer", icon: Trash2, onSelect: () => setToDelete(l), danger: true },
      ]}
    />
  );

  const statusSelect = (l: Listing, extra = "") => {
    const s = statusOf(l.status);
    return (
      <select
        value={l.status}
        onChange={(e) => changeStatus(l, e.target.value as ListingStatus)}
        aria-label={`Statut de ${l.title || "l'annonce"}`}
        style={{ backgroundColor: s.bg, color: s.ink }}
        className={`h-9 cursor-pointer rounded-full border-0 pl-3 pr-7 text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-budget-accent ${extra}`}
      >
        {STATUSES.map((x) => (
          <option key={x.id} value={x.id}>
            {x.label}
          </option>
        ))}
      </select>
    );
  };

  const thumb = (l: Listing, size: string) => (
    <span className={`flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-budget-chip ${size}`}>
      {l.image_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={l.image_url} alt="" referrerPolicy="no-referrer" loading="lazy" className="h-full w-full object-cover" onError={(e) => (e.currentTarget.style.display = "none")} />
      ) : (
        <Building2 size={20} aria-hidden className="text-budget-faint" />
      )}
    </span>
  );

  const sources = (l: Listing) => [siteName(l.site, l.url), ...l.extra_urls.map((u) => siteName(detectSite(u)?.site ?? null, u))].filter((v, i, a) => a.indexOf(v) === i).join(" · ");

  const dpe = (l: Listing) =>
    l.dpe ? (
      <span className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[13px] font-bold text-[#0b1020]" style={{ backgroundColor: DPE_COLORS[l.dpe] }} aria-label={`DPE ${l.dpe}`}>
        {l.dpe}
      </span>
    ) : (
      <span className="text-budget-faint">—</span>
    );

  const checkbox = (l: Listing) => (
    <label className="-m-3 inline-flex h-10 w-10 cursor-pointer items-center justify-center" title="Comparer">
      <input
        type="checkbox"
        checked={selected.includes(l.id)}
        onChange={() => toggle(l.id)}
        disabled={!selected.includes(l.id) && selected.length >= 4}
        aria-label={`Comparer ${l.title || "cette annonce"}`}
        className="h-4 w-4 accent-[#00d4ff]"
      />
    </label>
  );

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-6 sm:px-8 sm:py-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-budget-display text-[30px] font-semibold leading-tight text-budget-strong">Mes annonces</h1>
          <p className="text-sm text-budget-muted">
            {loading ? "Chargement…" : `${active} annonce${active > 1 ? "s" : ""} en cours${visits ? ` · ${visits} visite${visits > 1 ? "s" : ""} à venir` : ""}`}
          </p>
        </div>
        <Link href="/appart" className={primaryButtonClass}>
          <Plus size={16} aria-hidden />
          Ajouter une annonce
        </Link>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Filtrer par statut" className="flex flex-wrap gap-2">
          {[{ id: "all" as const, label: "En cours", count: active }, ...STATUSES.map((s) => ({ id: s.id, label: s.label, count: counts[s.id] ?? 0 }))].map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-budget-accent ${
                filter === f.id ? "border-budget-accent bg-[#12344a] text-budget-strong" : "border-budget-line-strong text-budget-soft hover:bg-budget-hover"
              }`}
            >
              {f.label}
              <span className="text-budget-muted">{f.count}</span>
            </button>
          ))}
        </div>
        <label className="ml-auto flex items-center gap-2 text-[13px] text-budget-muted">
          Trier
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className={`${fieldBaseClass} h-10 text-sm`}>
            {SORTS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && (
        <p role="alert" className={errorBoxClass}>
          {error}
        </p>
      )}

      {selected.length > 0 && (
        <div role="status" className="sticky top-2 z-10 flex flex-wrap items-center gap-3 rounded-xl border border-budget-line-strong bg-budget-raised px-4 py-2.5 shadow-lg">
          <span className="text-sm text-budget-text">
            {selected.length} sélectionnée{selected.length > 1 ? "s" : ""} <span className="text-budget-muted">(4 au maximum)</span>
          </span>
          <button type="button" onClick={() => setComparing(true)} disabled={selected.length < 2} className={`${primaryButtonClass} h-10 px-4`}>
            <Columns3 size={16} aria-hidden />
            Comparer
          </button>
          <button type="button" onClick={() => setSelected([])} className="ml-auto inline-flex min-h-10 items-center gap-1 text-[13px] font-semibold text-budget-soft">
            <X size={14} aria-hidden />
            Tout désélectionner
          </button>
        </div>
      )}

      {!loading && listings.length === 0 && !error ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-budget-line-strong px-6 py-14 text-center">
          <Building2 size={32} aria-hidden className="text-budget-faint" />
          <p className="max-w-md text-sm text-budget-soft">Aucune annonce pour l'instant. Quand une annonce te plaît sur un site, copie son lien et colle-le dans « Mes recherches ».</p>
          <Link href="/appart" className={secondaryButtonClass}>
            Aller à mes recherches
          </Link>
        </div>
      ) : !loading && shown.length === 0 ? (
        <p className="rounded-xl bg-budget-raised px-4 py-6 text-center text-sm text-budget-muted">Aucune annonce avec ce statut.</p>
      ) : (
        <>
          {/* Tableau (tablette et ordinateur) */}
          <div className="relative hidden overflow-x-auto rounded-2xl border border-budget-line bg-budget-surface md:block">
            <table className="w-full min-w-[820px] border-collapse text-sm">
              <caption className="sr-only">Mes annonces</caption>
              <thead>
                <tr className="border-b border-budget-line text-left text-xs font-semibold text-budget-muted">
                  <th scope="col" className="w-10 py-3 pl-4">
                    <span className="sr-only">Comparer</span>
                  </th>
                  <th scope="col" className="py-3 pr-3">Annonce</th>
                  <th scope="col" className="whitespace-nowrap py-3 pr-3 text-right">Prix</th>
                  <th scope="col" className="whitespace-nowrap py-3 pr-3 text-right">€/m²</th>
                  <th scope="col" className="whitespace-nowrap py-3 pr-3">Surface</th>
                  <th scope="col" className="py-3 pr-3">Ville</th>
                  <th scope="col" className="py-3 pr-3">DPE</th>
                  <th scope="col" className="py-3 pr-3">Statut</th>
                  <th scope="col" className="w-12 py-3 pr-3">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((l) => (
                  <tr key={l.id} className={`border-b border-budget-line last:border-0 ${l.status === "ecartee" ? "opacity-60" : ""}`}>
                    <td className="py-3 pl-4">{checkbox(l)}</td>
                    <td className="max-w-[300px] py-3 pr-3">
                      <span className="flex items-center gap-3">
                        {thumb(l, "h-12 w-16")}
                        <span className="flex min-w-0 flex-col">
                          <a href={l.url} target="_blank" rel="noopener noreferrer" className="truncate font-semibold text-budget-strong hover:text-budget-accent">
                            {l.title || "Annonce sans titre"}
                          </a>
                          <span className="truncate text-xs text-budget-muted">
                            {sources(l)} · {formatRelative(l.created_at)}
                          </span>
                          {l.status === "visite_prevue" && l.visit_at && (
                            <span className="mt-0.5 inline-flex items-center gap-1 text-xs text-[#d6c8ff]">
                              <CalendarClock size={12} aria-hidden />
                              {formatDateTime(l.visit_at)}
                            </span>
                          )}
                        </span>
                      </span>
                    </td>
                    <td className="whitespace-nowrap py-3 pr-3 text-right font-semibold tabular-nums text-budget-strong">{euro(l.price)}</td>
                    <td className="whitespace-nowrap py-3 pr-3 text-right tabular-nums text-budget-soft">{ppmLabel(l.price, l.surface)}</td>
                    <td className="whitespace-nowrap py-3 pr-3 text-budget-soft">
                      {area(l.surface)}
                      {l.rooms ? ` · ${l.rooms} p.` : ""}
                    </td>
                    <td className="py-3 pr-3 text-budget-soft">{l.city || "—"}</td>
                    <td className="py-3 pr-3">{dpe(l)}</td>
                    <td className="py-3 pr-3">{statusSelect(l)}</td>
                    <td className="py-3 pr-3">{menu(l)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Cartes (téléphone) */}
          <ul className="flex flex-col gap-3 md:hidden">
            {shown.map((l) => (
              <li key={l.id} className={`flex flex-col gap-3 rounded-2xl border border-budget-line bg-budget-surface p-3 ${l.status === "ecartee" ? "opacity-60" : ""}`}>
                <div className="flex gap-3">
                  {thumb(l, "h-20 w-24")}
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <a href={l.url} target="_blank" rel="noopener noreferrer" className="line-clamp-2 font-semibold leading-snug text-budget-strong">
                      {l.title || "Annonce sans titre"}
                    </a>
                    <span className="text-[15px] font-bold tabular-nums text-budget-strong">
                      {euro(l.price)} <span className="text-xs font-normal text-budget-muted">{ppmLabel(l.price, l.surface)}</span>
                    </span>
                    <span className="truncate text-xs text-budget-muted">
                      {[area(l.surface), l.rooms ? `${l.rooms} p.` : null, l.city].filter(Boolean).join(" · ")} · {sources(l)}
                    </span>
                  </div>
                  {menu(l)}
                </div>
                <div className="flex items-center gap-3">
                  {statusSelect(l)}
                  {l.status === "visite_prevue" && l.visit_at && <span className="text-xs text-[#d6c8ff]">{formatDateTime(l.visit_at)}</span>}
                  <span className="ml-auto flex items-center gap-2">
                    {dpe(l)}
                    {checkbox(l)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      <Dialog open={comparing} onClose={() => setComparing(false)} title="Comparer les annonces" size="full">
        <CompareTable listings={compared} />
      </Dialog>
      <ListingDialog
        mode={editMode}
        onClose={() => setEditMode(null)}
        onSaved={(saved) => setListings((prev) => prev.map((x) => (x.id === saved.id ? saved : x)))}
      />
      <ConfirmDialog
        open={toDelete !== null}
        onClose={() => setToDelete(null)}
        title="Supprimer cette annonce ?"
        danger
        confirmLabel="Supprimer"
        message={<p>« {toDelete?.title || "Cette annonce"} » et ta note seront supprimées d'Appart. Pour la garder sans la voir, passe-la plutôt en « Écartée ».</p>}
        onConfirm={async () => {
          if (!toDelete) return;
          await deleteListing(toDelete.id);
          setListings((prev) => prev.filter((x) => x.id !== toDelete.id));
          setSelected((prev) => prev.filter((x) => x !== toDelete.id));
        }}
      />
    </div>
  );
}

/** Tableau côte à côte ; la meilleure valeur de chaque ligne chiffrée est mise en avant. */
function CompareTable({ listings }: { listings: Listing[] }) {
  type Line = { label: string; value: (l: Listing) => string; num?: (l: Listing) => number | null; best?: "min" | "max" };
  const lines: Line[] = [
    { label: "Prix", value: (l) => euro(l.price), num: (l) => l.price, best: "min" },
    { label: "Prix au m²", value: (l) => ppmLabel(l.price, l.surface), num: (l) => pricePerM2(l.price, l.surface), best: "min" },
    { label: "Surface", value: (l) => area(l.surface), num: (l) => l.surface, best: "max" },
    { label: "Pièces", value: (l) => (l.rooms ? String(l.rooms) : "—"), num: (l) => l.rooms, best: "max" },
    { label: "Ville", value: (l) => [l.city, l.postcode].filter(Boolean).join(" ") || "—" },
    { label: "Étage", value: (l) => (l.floor === null ? "—" : l.floor === 0 ? "RDC" : `${l.floor}e`) },
    { label: "DPE", value: (l) => l.dpe ?? "—", num: (l) => (l.dpe ? l.dpe.charCodeAt(0) : null), best: "min" },
    { label: "Statut", value: (l) => statusOf(l.status).label },
    { label: "Note", value: (l) => l.note || "—" },
  ];
  const bestOf = (line: Line) => {
    if (!line.num || !line.best) return null;
    const vals = listings.map(line.num).filter((v): v is number => v !== null);
    if (vals.length < 2) return null;
    return line.best === "min" ? Math.min(...vals) : Math.max(...vals);
  };

  return (
    <div className="relative overflow-auto px-5 pb-5">
      <table className="w-full min-w-[560px] table-fixed border-collapse text-sm">
        <caption className="sr-only">Comparaison des annonces sélectionnées</caption>
        <thead>
          <tr>
            <td className="w-32" />
            {listings.map((l) => (
              <th key={l.id} scope="col" className="px-2 pb-3 text-left align-top font-normal">
                <span className="mb-2 flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-xl bg-budget-chip">
                  {l.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={l.image_url} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                  ) : (
                    <Building2 size={28} aria-hidden className="text-budget-faint" />
                  )}
                </span>
                <a href={l.url} target="_blank" rel="noopener noreferrer" className="line-clamp-2 font-semibold text-budget-strong hover:text-budget-accent">
                  {l.title || "Annonce sans titre"}
                </a>
                <span className="text-xs text-budget-muted">{siteName(l.site, l.url)}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => {
            const best = bestOf(line);
            return (
              <tr key={line.label} className="border-t border-budget-line">
                <th scope="row" className="py-2.5 pr-2 text-left text-xs font-semibold text-budget-muted">
                  {line.label}
                </th>
                {listings.map((l) => {
                  const isBest = best !== null && line.num?.(l) === best;
                  return (
                    <td key={l.id} className={`px-2 py-2.5 align-top ${isBest ? "font-bold text-[#9fe7a0]" : "text-budget-text"} ${line.label === "Note" ? "whitespace-pre-line text-[13px]" : "tabular-nums"}`}>
                      {line.value(l)}
                      {isBest && <span className="sr-only"> (meilleure valeur)</span>}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
