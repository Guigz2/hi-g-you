"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, Copy, ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import { deleteSearch, getHubData, markSiteOpened, setSiteAlert } from "@/app/(app)/appart/actions";
import { errorBoxClass, fieldClass, primaryButtonClass, secondaryButtonClass } from "@/components/budget/ui";
import { ConfirmDialog } from "@/components/cloud/Dialog";
import ItemMenu from "@/components/cloud/ItemMenu";
import ListingDialog, { type ListingDialogMode } from "@/components/appart/ListingDialog";
import SearchDialog, { type SearchDialogMode } from "@/components/appart/SearchDialog";
import { formatRelative } from "@/lib/cloud/dates";
import { criteriaChips, isToday } from "@/lib/appart/format";
import { OTHER_SITE, SITES, detectSite, extractUrl, type SiteDef } from "@/lib/appart/sites";
import { EMPTY_CRITERIA, type Criteria, type SavedSearch, type SiteState } from "@/lib/appart/types";

type Row = { key: string; label: string; origin: string; url: string; search?: SavedSearch };

/** « Mes recherches » : une carte par site avec les liens filtrés, l'ajout d'annonces par lien et la tournée du jour. */
export default function SearchHub() {
  const router = useRouter();
  const params = useSearchParams();
  const [criteria, setCriteria] = useState<Criteria>(EMPTY_CRITERIA);
  const [states, setStates] = useState<Record<string, SiteState>>({});
  const [searches, setSearches] = useState<SavedSearch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; link?: boolean } | null>(null);
  const [paste, setPaste] = useState("");
  const [pasteError, setPasteError] = useState<string | null>(null);
  const [listingMode, setListingMode] = useState<ListingDialogMode | null>(null);
  const [searchMode, setSearchMode] = useState<SearchDialogMode | null>(null);
  const [toDelete, setToDelete] = useState<SavedSearch | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await getHubData();
      setCriteria(data.criteria);
      setStates(Object.fromEntries(data.sites.map((s) => [s.site, s])));
      setSearches(data.searches);
    } catch (e: any) {
      setError(e?.message ?? "Impossible de charger tes recherches.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // /appart?ajouter=<lien> ouvre directement l'ajout (pratique depuis le bouton Partager du téléphone).
  useEffect(() => {
    const shared = extractUrl(params.get("ajouter") ?? "");
    if (shared && detectSite(shared)) {
      setListingMode({ kind: "add", url: shared });
      router.replace("/appart");
    }
  }, [params, router]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  const opened = (site: string) => {
    const now = new Date().toISOString();
    setStates((prev) => ({ ...prev, [site]: { site, alert_created: prev[site]?.alert_created ?? false, last_opened_at: now } }));
    markSiteOpened(site).catch(() => {});
  };

  const toggleAlert = (site: string, value: boolean) => {
    setStates((prev) => ({ ...prev, [site]: { site, last_opened_at: prev[site]?.last_opened_at ?? null, alert_created: value } }));
    setSiteAlert(site, value).catch((e) => setError(e?.message ?? "Impossible d'enregistrer."));
  };

  const copy = async (key: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(key);
      setTimeout(() => setCopied((k) => (k === key ? null : k)), 2000);
    } catch {
      setError("Copie impossible : ouvre le lien et copie l'adresse depuis le navigateur.");
    }
  };

  const submitPaste = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    const url = extractUrl(paste);
    if (!detectSite(url)) return setPasteError("Colle l'adresse complète de l'annonce (elle commence par https://).");
    setPasteError(null);
    setListingMode({ kind: "add", url });
  };

  const rowsFor = (def: SiteDef): Row[] => {
    const rows: Row[] = [];
    const generated = def.buildUrl?.(criteria);
    if (generated) rows.push({ key: `${def.id}:gen`, label: "Selon tes critères", origin: "Lien généré depuis tes critères", url: generated });
    for (const s of searches.filter((q) => q.site === def.id)) rows.push({ key: s.id, label: s.label, origin: "Ta recherche, filtres réglés sur le site", url: s.url, search: s });
    return rows;
  };

  const others = searches.filter((q) => !SITES.some((s) => s.id === q.site));
  const configured = SITES.filter((s) => rowsFor(s).length > 0).map((s) => s.id);
  if (others.length) configured.push(OTHER_SITE);
  const seenToday = configured.filter((id) => isToday(states[id]?.last_opened_at)).length;

  const chips = criteriaChips(criteria);

  const rowView = (row: Row, site: string) => (
    <li key={row.key} className="flex items-center gap-2 rounded-xl bg-budget-raised py-2 pl-3 pr-2">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-semibold text-budget-text">{row.label}</span>
        <span className="truncate text-xs text-budget-muted">{row.origin}</span>
      </span>
      <button
        type="button"
        onClick={() => copy(row.key, row.url)}
        aria-label={copied === row.key ? "Lien copié" : `Copier le lien ${row.label}`}
        title={copied === row.key ? "Lien copié" : "Copier le lien"}
        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-budget-line-strong text-budget-soft hover:bg-budget-hover"
      >
        {copied === row.key ? <Check size={15} aria-hidden className="text-budget-accent" /> : <Copy size={15} aria-hidden />}
      </button>
      {row.search && (
        <ItemMenu
          label={`Actions pour ${row.label}`}
          triggerClassName="inline-flex h-10 w-9 items-center justify-center rounded-lg text-budget-muted hover:bg-budget-hover hover:text-budget-strong"
          actions={[
            { label: "Modifier", icon: Pencil, onSelect: () => setSearchMode({ kind: "edit", search: row.search! }) },
            { label: "Supprimer", icon: Trash2, onSelect: () => setToDelete(row.search!), danger: true },
          ]}
        />
      )}
      <a
        href={row.url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => opened(site)}
        className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg bg-budget-accent px-3.5 text-sm font-bold text-budget-on-accent hover:brightness-110"
      >
        Ouvrir
        <ExternalLink size={14} aria-hidden />
      </a>
    </li>
  );

  const footer = (site: string) => {
    const st = states[site];
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-budget-muted">
        <span>{st?.last_opened_at ? `Ouvert ${formatRelative(st.last_opened_at)}` : "Jamais ouvert depuis Appart"}</span>
        <label className="flex min-h-9 cursor-pointer items-center gap-2 text-budget-soft">
          <input type="checkbox" checked={!!st?.alert_created} onChange={(e) => toggleAlert(site, e.target.checked)} className="h-4 w-4 accent-[#00d4ff]" />
          Alerte créée sur le site
        </label>
      </div>
    );
  };

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-6 sm:px-8 sm:py-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex max-w-3xl flex-col gap-1">
          <h1 className="font-budget-display text-[30px] font-semibold leading-tight text-budget-strong">Mes recherches</h1>
          <p className="text-sm text-budget-muted">Tes recherches déjà filtrées sur chaque site, à ouvrir en un clic. Une annonce te plaît ? Colle son lien ici.</p>
        </div>
        {configured.length > 0 && (
          <div className="flex min-w-48 flex-col gap-1.5" aria-label="Tournée du jour">
            <span className="text-xs font-semibold text-budget-soft">
              Tournée du jour · {seenToday} site{seenToday > 1 ? "s" : ""} sur {configured.length}
            </span>
            <span aria-hidden className="h-1.5 overflow-hidden rounded-full bg-budget-line">
              <span className="block h-full rounded-full bg-budget-accent transition-[width]" style={{ width: `${Math.round((seenToday / configured.length) * 100)}%` }} />
            </span>
          </div>
        )}
      </header>

      <form onSubmit={submitPaste} className="flex flex-wrap gap-2.5 rounded-2xl border border-budget-line-strong bg-budget-surface p-4">
        <label htmlFor="appart-paste" className="basis-full text-sm font-semibold text-budget-strong">
          Ajouter une annonce
        </label>
        <input
          id="appart-paste"
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
          inputMode="url"
          placeholder="Colle le lien d'une annonce (Leboncoin, SeLoger, PAP…)"
          className={`${fieldClass} h-12 flex-[1_1_280px]`}
        />
        <button type="submit" className={`${primaryButtonClass} h-12`}>
          Ajouter
        </button>
        {pasteError && <p className="basis-full text-sm text-[#ffb3b3]">{pasteError}</p>}
      </form>

      {notice && (
        <p role="status" className="rounded-xl border border-budget-line-strong bg-budget-raised px-4 py-3 text-sm text-budget-text">
          {notice.text}
          {notice.link && (
            <>
              {" "}
              <Link href="/appart/annonces" className="font-semibold text-budget-accent">
                Voir mes annonces
              </Link>
            </>
          )}
        </p>
      )}
      {error && (
        <p role="alert" className={errorBoxClass}>
          {error}
        </p>
      )}

      {!loading && (
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          {chips.length > 1 ? (
            <>
              <span className="text-budget-muted">Liens générés avec :</span>
              {chips.map((c, i) => (
                <span key={c} className={`rounded-full px-2.5 py-1.5 ${i === 0 ? "bg-[#12344a] text-[#7fe9ff]" : "bg-budget-chip text-budget-soft"}`}>
                  {c}
                </span>
              ))}
              <Link href="/appart/criteres" className="font-semibold text-budget-accent">
                Modifier
              </Link>
            </>
          ) : (
            <span className="text-budget-soft">
              <Link href="/appart/criteres" className="font-semibold text-budget-accent">
                Indique tes critères
              </Link>{" "}
              (villes, budget, surface) pour générer automatiquement le lien Leboncoin.
            </span>
          )}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-budget-muted">Chargement…</p>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
          {SITES.map((def) => {
            const rows = rowsFor(def);
            const seen = isToday(states[def.id]?.last_opened_at);
            return (
              <article key={def.id} className="flex flex-col gap-3.5 rounded-2xl border border-budget-line bg-budget-surface p-4">
                <div className="flex items-center gap-3">
                  <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-budget-chip font-budget-display text-[15px] font-bold text-budget-text">
                    {def.initials}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <h2 className="text-base font-bold text-budget-strong">{def.name}</h2>
                    <span className="text-[13px] text-budget-muted">{def.tagline}</span>
                  </div>
                  {seen && <span className="shrink-0 rounded-full bg-[#173a2c] px-2 py-1 text-xs font-semibold text-[#9fe7a0]">Vu aujourd'hui</span>}
                </div>
                {rows.length ? (
                  <>
                    <ul className="flex flex-col gap-2">{rows.map((r) => rowView(r, def.id))}</ul>
                    <button type="button" onClick={() => setSearchMode({ kind: "add", site: def.id })} className="inline-flex items-center gap-1.5 self-start text-[13px] font-semibold text-budget-accent">
                      <Plus size={14} aria-hidden />
                      Ajouter une recherche
                    </button>
                  </>
                ) : (
                  <div className="flex flex-col gap-2.5 rounded-xl border border-dashed border-budget-line-strong p-3">
                    <p className="text-[13px] text-budget-soft">Fais ta recherche une fois sur le site, puis colle son adresse ici pour la retrouver en un clic.</p>
                    <div className="flex flex-wrap gap-2">
                      <a href={def.startUrl(criteria)} target="_blank" rel="noopener noreferrer" onClick={() => opened(def.id)} className={`${secondaryButtonClass} h-10`}>
                        Ouvrir {def.name}
                        <ExternalLink size={14} aria-hidden />
                      </a>
                      <button type="button" onClick={() => setSearchMode({ kind: "add", site: def.id })} className={`${primaryButtonClass} h-10 px-4`}>
                        Coller ma recherche
                      </button>
                    </div>
                  </div>
                )}
                {footer(def.id)}
              </article>
            );
          })}

          <article className="flex flex-col gap-3.5 rounded-2xl border border-dashed border-budget-line-strong p-4">
            <div className="flex flex-col">
              <h2 className="text-base font-bold text-budget-strong">Autres sites</h2>
              <span className="text-[13px] text-budget-muted">Agences, réseaux, sites locaux : colle l'adresse de n'importe quelle recherche.</span>
            </div>
            {others.length > 0 && (
              <ul className="flex flex-col gap-2">
                {others.map((s) =>
                  rowView({ key: s.id, label: s.label, origin: detectSite(s.url)?.host ?? "Autre site", url: s.url, search: s }, OTHER_SITE)
                )}
              </ul>
            )}
            <button type="button" onClick={() => setSearchMode({ kind: "add", site: OTHER_SITE })} className={`${secondaryButtonClass} self-start`}>
              <Plus size={16} aria-hidden />
              Ajouter un site
            </button>
          </article>
        </div>
      )}

      <ListingDialog
        mode={listingMode}
        onClose={() => setListingMode(null)}
        onSaved={(l, how) => {
          setPaste("");
          setNotice({
            text: how === "merged" ? `Lien ajouté à « ${l.title || "ton annonce"} » (même bien sur un autre site).` : `« ${l.title || "Annonce"} » ajoutée à tes annonces.`,
            link: true,
          });
        }}
      />
      <SearchDialog
        mode={searchMode}
        criteria={criteria}
        onClose={() => setSearchMode(null)}
        onSaved={(s, how) => {
          setSearches((prev) => (how === "added" ? [...prev, s] : prev.map((q) => (q.id === s.id ? s : q))));
          setNotice({ text: how === "added" ? `Recherche « ${s.label} » enregistrée.` : "Recherche modifiée." });
        }}
      />
      <ConfirmDialog
        open={toDelete !== null}
        onClose={() => setToDelete(null)}
        title="Supprimer cette recherche ?"
        danger
        confirmLabel="Supprimer"
        message={<p>« {toDelete?.label} » disparaîtra d'Appart. Ta recherche et tes alertes sur le site ne changent pas.</p>}
        onConfirm={async () => {
          if (!toDelete) return;
          await deleteSearch(toDelete.id);
          setSearches((prev) => prev.filter((q) => q.id !== toDelete.id));
        }}
      />
    </div>
  );
}
