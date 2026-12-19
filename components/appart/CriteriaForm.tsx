"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { MapPin, X } from "lucide-react";
import { getCriteria, saveCriteria } from "@/app/(app)/appart/actions";
import { errorBoxClass, fieldClass, labelClass, primaryButtonClass, secondaryButtonClass } from "@/components/budget/ui";
import { numberField, readNumber } from "@/lib/appart/format";
import { SITES } from "@/lib/appart/sites";
import { EMPTY_CRITERIA, type City, type Criteria } from "@/lib/appart/types";

type Suggestion = City & { key: string; label: string };

/** Communes françaises par nom ou code postal (API publique geo.api.gouv.fr, sans clé). */
async function searchCommunes(q: string, signal: AbortSignal): Promise<Suggestion[]> {
  const byPostcode = /^\d{5}$/.test(q);
  const params = new URLSearchParams({ fields: "nom,codesPostaux,code", limit: "6", boost: "population" });
  params.set(byPostcode ? "codePostal" : "nom", q);
  const res = await fetch(`https://geo.api.gouv.fr/communes?${params}`, { signal });
  if (!res.ok) return [];
  const data = (await res.json()) as { nom: string; code: string; codesPostaux: string[] }[];
  const out: Suggestion[] = [];
  for (const c of data) {
    const codes = byPostcode ? [q] : c.codesPostaux.slice(0, 3);
    for (const cp of codes) out.push({ key: `${c.code}-${cp}`, name: c.nom, postcode: cp, insee: c.code, label: `${c.nom} (${cp})` });
  }
  return out.slice(0, 8);
}

export default function CriteriaForm() {
  const router = useRouter();
  const [c, setC] = useState<Criteria>(EMPTY_CRITERIA);
  const [text, setText] = useState({ price_min: "", price_max: "", surface_min: "", rooms_min: "", rooms_max: "" });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getCriteria()
      .then((saved) => {
        setC(saved);
        setText({
          price_min: numberField(saved.price_min),
          price_max: numberField(saved.price_max),
          surface_min: numberField(saved.surface_min),
          rooms_min: numberField(saved.rooms_min),
          rooms_max: numberField(saved.rooms_max),
        });
      })
      .catch((e) => setError(e?.message ?? "Impossible de charger tes critères."))
      .finally(() => setLoading(false));
  }, []);

  const set = (key: keyof typeof text) => (e: { target: { value: string } }) => setText((p) => ({ ...p, [key]: e.target.value }));

  const submit = async (e: { preventDefault: () => void }) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await saveCriteria({
        ...c,
        price_min: readNumber(text.price_min),
        price_max: readNumber(text.price_max),
        surface_min: readNumber(text.surface_min),
        rooms_min: readNumber(text.rooms_min),
        rooms_max: readNumber(text.rooms_max),
      });
      router.push("/appart");
    } catch (err: any) {
      setError(err?.message ?? "Enregistrement impossible.");
      setBusy(false);
    }
  };

  const generated = SITES.filter((s) => s.buildUrl).map((s) => s.name);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6 sm:px-8 sm:py-8">
      <header className="flex flex-col gap-1">
        <h1 className="font-budget-display text-[30px] font-semibold leading-tight text-budget-strong">Mes critères</h1>
        <p className="text-sm text-budget-muted">
          Ils servent à générer ton lien {generated.join(", ")} et à pré-remplir la recherche quand un site le permet. Pour les autres sites, règle les filtres sur place puis colle l'adresse.
        </p>
      </header>

      {loading ? (
        <p className="text-sm text-budget-muted">Chargement…</p>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-5 rounded-2xl border border-budget-line bg-budget-surface p-5">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-xs font-medium text-budget-muted">Projet</legend>
            <div className="inline-flex self-start rounded-xl border border-budget-field-line bg-budget-field p-1">
              {(["achat", "location"] as const).map((p) => (
                <label
                  key={p}
                  className={`flex min-h-10 cursor-pointer items-center rounded-lg px-4 text-sm font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-budget-accent ${
                    c.project === p ? "bg-budget-accent text-budget-on-accent" : "text-budget-soft"
                  }`}
                >
                  <input type="radio" name="projet" value={p} checked={c.project === p} onChange={() => setC((x) => ({ ...x, project: p }))} className="sr-only" />
                  {p === "achat" ? "Acheter" : "Louer"}
                </label>
              ))}
            </div>
          </fieldset>

          <CityPicker cities={c.cities} onChange={(cities) => setC((x) => ({ ...x, cities }))} />

          <div className="grid gap-4 sm:grid-cols-2">
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-xs font-medium text-budget-muted">{c.project === "location" ? "Loyer mensuel (€)" : "Budget (€)"}</legend>
              <div className="grid grid-cols-2 gap-2">
                <input value={text.price_min} onChange={set("price_min")} inputMode="numeric" placeholder="Min" aria-label="Budget minimum" className={fieldClass} />
                <input value={text.price_max} onChange={set("price_max")} inputMode="numeric" placeholder="Max" aria-label="Budget maximum" className={fieldClass} />
              </div>
            </fieldset>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-xs font-medium text-budget-muted">Pièces</legend>
              <div className="grid grid-cols-2 gap-2">
                <input value={text.rooms_min} onChange={set("rooms_min")} inputMode="numeric" placeholder="Min" aria-label="Pièces minimum" className={fieldClass} />
                <input value={text.rooms_max} onChange={set("rooms_max")} inputMode="numeric" placeholder="Max" aria-label="Pièces maximum" className={fieldClass} />
              </div>
            </fieldset>
            <label className={labelClass}>
              Surface minimum (m²)
              <input value={text.surface_min} onChange={set("surface_min")} inputMode="numeric" placeholder="Ex. 45" className={fieldClass} />
            </label>
          </div>

          {error && (
            <p role="alert" className={errorBoxClass}>
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => router.push("/appart")} className={secondaryButtonClass}>
              Annuler
            </button>
            <button type="submit" disabled={busy} className={primaryButtonClass}>
              {busy ? "Enregistrement…" : "Enregistrer"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function CityPicker({ cities, onChange }: { cities: City[]; onChange: (cities: City[]) => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [status, setStatus] = useState<string | null>(null);
  const listId = useId();
  const inputId = useId();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) {
      setResults([]);
      setStatus(null);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      searchCommunes(query, ctrl.signal)
        .then((r) => {
          const fresh = r.filter((s) => !cities.some((c) => c.postcode === s.postcode && c.name === s.name));
          setResults(fresh);
          setActive(0);
          setOpen(true);
          setStatus(fresh.length ? null : "Aucune commune trouvée.");
        })
        .catch((e) => {
          if (e?.name !== "AbortError") setStatus("Recherche de communes indisponible pour le moment.");
        });
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, cities]);

  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);

  const pick = (s: Suggestion) => {
    onChange([...cities, { name: s.name, postcode: s.postcode, insee: s.insee }]);
    setQ("");
    setResults([]);
    setOpen(false);
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!open || !results.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => (i + 1) % results.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (i - 1 + results.length) % results.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      pick(results[active]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={inputId} className="text-xs font-medium text-budget-muted">
        Villes
      </label>
      {cities.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Villes choisies">
          {cities.map((c) => (
            <li key={`${c.name}-${c.postcode}`} className="inline-flex items-center gap-1 rounded-full bg-budget-chip py-1 pl-3 pr-1 text-sm text-budget-text">
              {c.name} <span className="text-budget-muted">{c.postcode}</span>
              <button
                type="button"
                onClick={() => onChange(cities.filter((x) => x !== c))}
                aria-label={`Retirer ${c.name}`}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full text-budget-muted hover:bg-budget-hover hover:text-budget-strong"
              >
                <X size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div ref={box} className="relative">
        <MapPin size={16} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-budget-faint" />
        <input
          id={inputId}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={onKey}
          onFocus={() => results.length && setOpen(true)}
          placeholder="Ajoute une ville ou un code postal"
          autoComplete="off"
          role="combobox"
          aria-expanded={open && results.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && results[active] ? `${listId}-${active}` : undefined}
          className={`${fieldClass} pl-9`}
        />
        {open && results.length > 0 && (
          <ul id={listId} role="listbox" className="absolute left-0 right-0 top-full z-20 mt-1 overflow-hidden rounded-xl border border-budget-line-strong bg-budget-raised py-1 shadow-xl">
            {results.map((s, i) => (
              <li
                key={s.key}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => pick(s)}
                onMouseEnter={() => setActive(i)}
                className={`flex min-h-11 cursor-pointer items-center justify-between px-3 text-sm ${i === active ? "bg-budget-hover text-budget-strong" : "text-budget-text"}`}
              >
                {s.name}
                <span className="text-budget-muted">{s.postcode}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p aria-live="polite" className="text-xs text-budget-muted">
        {status ?? "Plusieurs villes possibles : le lien Leboncoin les cherche toutes en même temps. Pour Paris, Lyon ou Marseille, tape le code postal de l'arrondissement (ex. 75015)."}
      </p>
    </div>
  );
}
