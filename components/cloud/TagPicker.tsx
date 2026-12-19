"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Minus, Plus } from "lucide-react";
import { fieldClass } from "@/components/budget/ui";
import { sortTags, tagHex, type TagRef } from "@/lib/cloud/tags";

export type TagState = "all" | "some" | "none";

/**
 * Liste d'étiquettes à cocher, avec recherche et création à la volée.
 * Sert pour un fichier (panneau de détails) comme pour une sélection (« some » = sur une partie des fichiers).
 */
export default function TagPicker({
  tags,
  stateOf,
  onToggle,
  onCreate,
  onDone,
}: {
  tags: TagRef[];
  stateOf: (tagId: string) => TagState;
  onToggle: (tag: TagRef, add: boolean) => Promise<void> | void;
  onCreate: (name: string) => Promise<void> | void;
  onDone?: () => void;
}) {
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const q = query.trim();
  const shown = useMemo(() => sortTags(tags).filter((t) => t.name.toLowerCase().includes(q.toLowerCase())), [tags, q]);
  const exact = tags.some((t) => t.name.toLowerCase() === q.toLowerCase());

  const run = async (key: string, fn: () => Promise<void> | void) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (e: any) {
      setError(e?.message ?? "Une erreur est survenue.");
    } finally {
      setBusy(null);
    }
  };

  const create = () =>
    run("new", async () => {
      await onCreate(q);
      setQuery("");
    });

  return (
    <div
      className="flex flex-col gap-2"
      onKeyDown={(e) => {
        if (e.key === "Escape" && onDone) {
          e.stopPropagation();
          onDone();
        }
      }}
    >
      <input
        ref={inputRef}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            if (q && !exact) void create();
            else if (shown.length === 1) void run(shown[0].id, () => onToggle(shown[0], stateOf(shown[0].id) !== "all"));
          }
        }}
        placeholder={tags.length ? "Chercher ou créer une étiquette" : "Nom de la première étiquette"}
        aria-label="Chercher ou créer une étiquette"
        className={`${fieldClass} h-10 text-sm`}
      />
      <ul role="listbox" aria-multiselectable="true" aria-label="Étiquettes" className="flex max-h-52 flex-col overflow-y-auto">
        {shown.map((t) => {
          const state = stateOf(t.id);
          return (
            <li key={t.id}>
              <button
                type="button"
                role="option"
                aria-selected={state === "all"}
                disabled={busy !== null}
                onClick={() => run(t.id, () => onToggle(t, state !== "all"))}
                className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2 text-left text-sm text-budget-text hover:bg-budget-hover disabled:opacity-60"
              >
                <span
                  aria-hidden
                  className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] border ${
                    state === "none" ? "border-budget-line-strong" : "border-budget-accent bg-budget-accent text-budget-on-accent"
                  }`}
                >
                  {state === "all" ? <Check size={13} strokeWidth={3} /> : state === "some" ? <Minus size={13} strokeWidth={3} /> : null}
                </span>
                <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: tagHex(t.color) }} />
                <span className="truncate">{t.name}</span>
                {state === "some" && <span className="ml-auto text-xs text-budget-faint">sur une partie</span>}
              </button>
            </li>
          );
        })}
        {q && !exact && (
          <li>
            <button
              type="button"
              disabled={busy !== null}
              onClick={create}
              className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2 text-left text-sm font-semibold text-budget-strong hover:bg-budget-hover disabled:opacity-60"
            >
              <Plus size={16} aria-hidden className="text-budget-accent" />
              <span className="truncate">Créer « {q} »</span>
            </button>
          </li>
        )}
        {!shown.length && !q && <li className="px-2 py-2 text-sm text-budget-muted">Aucune étiquette pour l'instant : tape un nom pour en créer une.</li>}
      </ul>
      {error && (
        <p role="alert" className="text-xs text-[#ffb3b3]">
          {error}
        </p>
      )}
    </div>
  );
}
