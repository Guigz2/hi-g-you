"use client";

import { useState } from "react";
import { addSearch, updateSearch } from "@/app/(app)/appart/actions";
import { Dialog } from "@/components/cloud/Dialog";
import { errorBoxClass, fieldClass, labelClass, primaryButtonClass, secondaryButtonClass } from "@/components/budget/ui";
import { OTHER_SITE, SITES, detectSite, siteById } from "@/lib/appart/sites";
import type { Criteria, SavedSearch } from "@/lib/appart/types";

export type SearchDialogMode = { kind: "add"; site: string } | { kind: "edit"; search: SavedSearch };

/** Enregistre l'adresse d'une recherche déjà filtrée sur un site (ou la modifie). */
export default function SearchDialog({
  mode,
  criteria,
  onClose,
  onSaved,
}: {
  mode: SearchDialogMode | null;
  criteria: Criteria;
  onClose: () => void;
  onSaved: (search: SavedSearch, how: "added" | "updated") => void;
}) {
  return (
    <Dialog open={mode !== null} onClose={onClose} title={mode?.kind === "edit" ? "Modifier la recherche" : "Ajouter une recherche"}>
      {mode && <SearchForm key={mode.kind === "edit" ? mode.search.id : mode.site} mode={mode} criteria={criteria} onClose={onClose} onSaved={onSaved} />}
    </Dialog>
  );
}

function SearchForm({
  mode,
  criteria,
  onClose,
  onSaved,
}: {
  mode: SearchDialogMode;
  criteria: Criteria;
  onClose: () => void;
  onSaved: (search: SavedSearch, how: "added" | "updated") => void;
}) {
  const editing = mode.kind === "edit" ? mode.search : null;
  const [site, setSite] = useState(editing?.site ?? (mode.kind === "add" ? mode.site : OTHER_SITE));
  const [url, setUrl] = useState(editing?.url ?? "");
  const [label, setLabel] = useState(editing?.label ?? (criteria.cities.length ? criteria.cities.map((c) => c.name).join(" · ") : ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const def = siteById(site);

  const onUrl = (value: string) => {
    setUrl(value);
    const detected = detectSite(value);
    if (detected && !editing) setSite(detected.site);
  };

  const submit = async (e: { preventDefault: () => void }) => {
    e.preventDefault();
    if (!detectSite(url)) return setError("Colle l'adresse complète de ta recherche (elle commence par https://).");
    setBusy(true);
    setError(null);
    try {
      if (editing) {
        await updateSearch(editing.id, { label, url });
        onSaved({ ...editing, label: label.trim() || "Ma recherche", url: url.trim() }, "updated");
      } else {
        onSaved(await addSearch({ site, label, url }), "added");
      }
      onClose();
    } catch (err: any) {
      setError(err?.message ?? "Enregistrement impossible.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 px-5 pb-5">
      {!editing && def && (
        <ol className="flex list-decimal flex-col gap-1 rounded-xl bg-budget-raised py-3 pl-8 pr-3 text-sm text-budget-soft">
          <li>
            <a href={def.startUrl(criteria)} target="_blank" rel="noopener noreferrer" className="font-semibold">
              Ouvre {def.name} ↗
            </a>{" "}
            et règle tes filtres.
          </li>
          <li>Copie l'adresse de la page de résultats.</li>
          <li>Colle-la ci-dessous.</li>
        </ol>
      )}
      <label className={labelClass}>
        Site
        <select value={site} onChange={(e) => setSite(e.target.value)} disabled={!!editing} className={fieldClass}>
          {SITES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
          <option value={OTHER_SITE}>Autre site</option>
        </select>
      </label>
      <label className={labelClass}>
        Adresse de la recherche filtrée
        <input value={url} onChange={(e) => onUrl(e.target.value)} inputMode="url" placeholder="https://…" autoFocus className={fieldClass} />
      </label>
      <label className={labelClass}>
        Nom de la recherche
        <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Ex. Puteaux avec balcon" maxLength={80} className={fieldClass} />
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
        <button type="submit" disabled={busy || !url.trim()} className={primaryButtonClass}>
          {busy ? "Enregistrement…" : "Enregistrer"}
        </button>
      </div>
    </form>
  );
}
