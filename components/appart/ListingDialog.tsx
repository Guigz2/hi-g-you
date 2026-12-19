"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Building2, RefreshCw, TriangleAlert } from "lucide-react";
import { addListing, findDuplicate, mergeListingUrl, previewListing, updateListing } from "@/app/(app)/appart/actions";
import { Dialog } from "@/components/cloud/Dialog";
import { errorBoxClass, fieldClass, labelClass, primaryButtonClass, secondaryButtonClass } from "@/components/budget/ui";
import { euro, numberField, ppmLabel, readNumber } from "@/lib/appart/format";
import { detectSite, siteName } from "@/lib/appart/sites";
import { STATUSES, type Listing, type ListingInput, type ListingStatus } from "@/lib/appart/types";

export type ListingDialogMode = { kind: "add"; url: string } | { kind: "edit"; listing: Listing };

/** Ajoute une annonce à partir de son lien (aperçu automatique quand le site le permet), ou la modifie. */
export default function ListingDialog({
  mode,
  onClose,
  onSaved,
}: {
  mode: ListingDialogMode | null;
  onClose: () => void;
  onSaved: (listing: Listing, how: "added" | "updated" | "merged") => void;
}) {
  return (
    <Dialog open={mode !== null} onClose={onClose} title={mode?.kind === "edit" ? "Modifier l'annonce" : "Ajouter une annonce"} size="lg">
      {mode && <ListingForm key={mode.kind === "edit" ? mode.listing.id : mode.url} mode={mode} onClose={onClose} onSaved={onSaved} />}
    </Dialog>
  );
}

type Fields = {
  url: string;
  title: string;
  image_url: string;
  price: string;
  surface: string;
  rooms: string;
  city: string;
  postcode: string;
  floor: string;
  dpe: string;
  status: ListingStatus;
  visit_at: string;
  note: string;
};

const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

function fromListing(l: Listing): Fields {
  return {
    url: l.url,
    title: l.title ?? "",
    image_url: l.image_url ?? "",
    price: numberField(l.price),
    surface: numberField(l.surface),
    rooms: numberField(l.rooms),
    city: l.city ?? "",
    postcode: l.postcode ?? "",
    floor: l.floor === null ? "" : String(l.floor),
    dpe: l.dpe ?? "",
    status: l.status,
    visit_at: toLocalInput(l.visit_at),
    note: l.note ?? "",
  };
}

const blank = (url: string): Fields => ({
  url,
  title: "",
  image_url: "",
  price: "",
  surface: "",
  rooms: "",
  city: "",
  postcode: "",
  floor: "",
  dpe: "",
  status: "gardee",
  visit_at: "",
  note: "",
});

function ListingForm({ mode, onClose, onSaved }: { mode: ListingDialogMode; onClose: () => void; onSaved: (l: Listing, how: "added" | "updated" | "merged") => void }) {
  const editing = mode.kind === "edit" ? mode.listing : null;
  const [f, setF] = useState<Fields>(editing ? fromListing(editing) : blank(mode.kind === "add" ? mode.url : ""));
  const [preview, setPreview] = useState<{ state: "idle" | "loading" | "ok" | "partial"; reason?: string }>({ state: "idle" });
  const [dup, setDup] = useState<{ kind: "same-url" | "similar"; listing: Listing } | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imgBroken, setImgBroken] = useState(false);
  const firstRun = useRef(true);

  const set = (key: keyof Fields) => (e: { target: { value: string } }) => setF((prev) => ({ ...prev, [key]: e.target.value }));

  const readPage = async (url: string) => {
    if (!detectSite(url)) return;
    setPreview({ state: "loading" });
    try {
      const p = await previewListing(url);
      // On ne remplace que les champs encore vides : une saisie de l'utilisateur prime toujours.
      setF((prev) => ({
        ...prev,
        title: prev.title || p.title || "",
        image_url: prev.image_url || p.image_url || "",
        price: prev.price || numberField(p.price),
        surface: prev.surface || numberField(p.surface),
        rooms: prev.rooms || numberField(p.rooms),
        city: prev.city || p.city || "",
        postcode: prev.postcode || p.postcode || "",
        floor: prev.floor || (p.floor === null ? "" : String(p.floor)),
        dpe: prev.dpe || p.dpe || "",
      }));
      setImgBroken(false);
      setPreview(p.ok ? { state: p.price && p.surface ? "ok" : "partial", reason: p.reason } : { state: "partial", reason: p.reason });
    } catch (e: any) {
      setPreview({ state: "partial", reason: e?.message ?? "Aperçu indisponible." });
    }
  };

  useEffect(() => {
    if (firstRun.current && !editing && f.url) void readPage(f.url);
    firstRun.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Doublons : même lien, ou même ville avec un prix et une surface quasi identiques.
  const price = readNumber(f.price);
  const surface = readNumber(f.surface);
  useEffect(() => {
    const t = setTimeout(() => {
      findDuplicate({ url: f.url, price, surface, city: f.city || null, postcode: f.postcode || null, excludeId: editing?.id })
        .then(setDup)
        .catch(() => setDup(null));
    }, 500);
    return () => clearTimeout(t);
  }, [f.url, price, surface, f.city, f.postcode, editing?.id]);

  const site = detectSite(f.url);
  const showDup = dup && dismissed !== dup.listing.id;

  const input = (): ListingInput => ({
    url: f.url,
    site: site?.site ?? null,
    title: f.title || null,
    image_url: f.image_url || null,
    price,
    surface,
    rooms: readNumber(f.rooms),
    city: f.city || null,
    postcode: f.postcode || null,
    floor: f.floor === "" ? null : readNumber(f.floor),
    dpe: f.dpe || null,
    status: f.status,
    visit_at: f.status === "visite_prevue" && f.visit_at ? new Date(f.visit_at).toISOString() : null,
    note: f.note || null,
  });

  const save = async (e: { preventDefault: () => void }) => {
    e.preventDefault();
    if (!site) return setError("Colle d'abord un lien valide (https://…).");
    setBusy(true);
    setError(null);
    try {
      const saved = editing ? await updateListing(editing.id, input()) : await addListing(input());
      onSaved(saved, editing ? "updated" : "added");
      onClose();
    } catch (err: any) {
      setError(err?.message ?? "Enregistrement impossible.");
    } finally {
      setBusy(false);
    }
  };

  const merge = async () => {
    if (!dup) return;
    setBusy(true);
    setError(null);
    try {
      const merged = await mergeListingUrl(dup.listing.id, f.url);
      onSaved(merged, "merged");
      onClose();
    } catch (err: any) {
      setError(err?.message ?? "Regroupement impossible.");
    } finally {
      setBusy(false);
    }
  };

  const small = "min-h-11";
  return (
    <form onSubmit={save} className="flex flex-col gap-4 px-5 pb-5">
      <label className={labelClass}>
        Lien de l'annonce
        <span className="flex gap-2">
          <input value={f.url} onChange={set("url")} inputMode="url" placeholder="https://…" className={`${fieldClass} ${small}`} />
          {!editing && (
            <button type="button" onClick={() => readPage(f.url)} disabled={!site || preview.state === "loading"} aria-label="Relire la page de l'annonce" title="Relire la page" className={`${secondaryButtonClass} w-11 px-0`}>
              <RefreshCw size={16} aria-hidden className={preview.state === "loading" ? "animate-spin motion-reduce:animate-none" : ""} />
            </button>
          )}
        </span>
      </label>

      <div className="flex gap-4 rounded-2xl border border-budget-line bg-budget-surface p-3">
        <div className="flex h-24 w-32 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-budget-chip">
          {f.image_url && !imgBroken ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={f.image_url} alt="" referrerPolicy="no-referrer" onError={() => setImgBroken(true)} className="h-full w-full object-cover" />
          ) : (
            <Building2 size={30} aria-hidden className="text-budget-faint" />
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-budget-chip px-2 py-1 font-semibold text-budget-soft">{site ? siteName(site.site, f.url) : "Lien à vérifier"}</span>
            {preview.state === "loading" && <span className="text-budget-muted">Lecture de la page…</span>}
            {preview.state === "ok" && <span className="font-semibold text-[#9fe7a0]">Aperçu récupéré</span>}
            {preview.state === "partial" && <span className="font-semibold text-[#f2c14e]">Aperçu incomplet</span>}
          </span>
          <input value={f.title} onChange={set("title")} placeholder="Titre (ex. 3 pièces avec balcon)" aria-label="Titre de l'annonce" className={`${fieldClass} min-h-10 font-semibold`} />
          <p className="text-xs leading-snug text-budget-muted">
            {preview.reason ?? (editing ? "Modifie ce qui a changé." : "Vérifie les infos reprises de l'annonce : tous les sites ne laissent pas tout lire.")}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <label className={labelClass}>
          Prix
          <input value={f.price} onChange={set("price")} inputMode="numeric" placeholder="Ex. 489 000" className={`${fieldClass} ${small}`} />
        </label>
        <label className={labelClass}>
          Surface (m²)
          <input value={f.surface} onChange={set("surface")} inputMode="decimal" placeholder="Ex. 58" className={`${fieldClass} ${small}`} />
        </label>
        <label className={labelClass}>
          Pièces
          <input value={f.rooms} onChange={set("rooms")} inputMode="numeric" placeholder="Ex. 3" className={`${fieldClass} ${small}`} />
        </label>
        <label className={labelClass}>
          Ville
          <input value={f.city} onChange={set("city")} placeholder="Ex. Puteaux" className={`${fieldClass} ${small}`} />
        </label>
        <label className={labelClass}>
          Code postal
          <input value={f.postcode} onChange={set("postcode")} inputMode="numeric" maxLength={5} placeholder="Ex. 92800" className={`${fieldClass} ${small}`} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className={labelClass}>
            Étage
            <input value={f.floor} onChange={set("floor")} inputMode="numeric" placeholder="—" className={`${fieldClass} ${small}`} />
          </label>
          <label className={labelClass}>
            DPE
            <select value={f.dpe} onChange={set("dpe")} className={`${fieldClass} ${small}`}>
              <option value="">—</option>
              {["A", "B", "C", "D", "E", "F", "G"].map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      {price && surface ? (
        <p className="-mt-1 text-sm text-budget-soft">
          Soit <strong className="text-budget-strong">{ppmLabel(price, surface)}</strong>
        </p>
      ) : null}

      {showDup && dup && (
        <div role="note" className="flex gap-3 rounded-xl border border-[#5a4a1e] bg-[#2f2a1a] p-3">
          <TriangleAlert size={18} aria-hidden className="mt-0.5 shrink-0 text-[#f2c14e]" />
          <div className="flex min-w-0 flex-col gap-2 text-sm text-[#f6e2a8]">
            {dup.kind === "same-url" ? (
              <>
                <span>Ce lien est déjà dans tes annonces : « {dup.listing.title || siteName(dup.listing.site, dup.listing.url)} ».</span>
                <Link href="/appart/annonces" onClick={onClose} className="self-start font-semibold underline">
                  Voir mes annonces
                </Link>
              </>
            ) : (
              <>
                <span>
                  Ressemble à « {dup.listing.title || "une annonce"} », gardée depuis {siteName(dup.listing.site, dup.listing.url)} ({euro(dup.listing.price)} ·{" "}
                  {numberField(dup.listing.surface)} m²).
                </span>
                <span className="flex flex-wrap gap-2">
                  <button type="button" onClick={merge} disabled={busy} className="min-h-9 rounded-lg bg-[#f2c14e] px-3 text-[13px] font-bold text-[#2a2208]">
                    Regrouper les deux liens
                  </button>
                  <button type="button" onClick={() => setDismissed(dup.listing.id)} className="min-h-9 rounded-lg border border-[#5a4a1e] px-3 text-[13px] font-semibold">
                    Ce n'est pas la même
                  </button>
                </span>
              </>
            )}
          </div>
        </div>
      )}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-xs font-medium text-budget-muted">Statut</legend>
        <div className="flex flex-wrap gap-2">
          {STATUSES.map((s) => (
            <label
              key={s.id}
              className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-full border px-3.5 text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-budget-accent ${
                f.status === s.id ? "border-budget-accent bg-[#12344a] text-budget-strong" : "border-budget-field-line text-budget-soft"
              }`}
            >
              <input type="radio" name="statut" value={s.id} checked={f.status === s.id} onChange={() => setF((p) => ({ ...p, status: s.id }))} className="sr-only" />
              {s.label}
            </label>
          ))}
        </div>
      </fieldset>
      {f.status === "visite_prevue" && (
        <label className={labelClass}>
          Date de la visite
          <input type="datetime-local" value={f.visit_at} onChange={set("visit_at")} className={`${fieldClass} ${small}`} />
        </label>
      )}

      <label className={labelClass}>
        Note
        <textarea value={f.note} onChange={set("note")} rows={2} placeholder="Ce qui t'a plu, questions à poser…" className={`${fieldClass} min-h-16 py-2.5`} />
      </label>

      {error && (
        <p role="alert" className={errorBoxClass}>
          {error}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className={secondaryButtonClass}>
          Annuler
        </button>
        <button type="submit" disabled={busy || !site || dup?.kind === "same-url"} className={primaryButtonClass}>
          {busy ? "Enregistrement…" : editing ? "Enregistrer" : "Ajouter à mes annonces"}
        </button>
      </div>
    </form>
  );
}
