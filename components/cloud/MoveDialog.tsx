"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, ChevronRight, FolderClosed, Plus, Search } from "lucide-react";
import { createFolder, listAllFolders } from "@/app/(app)/cloud/actions";
import { DEFAULT_FOLDER_COLOR, formatLocation, type CloudFolder } from "@/lib/cloud/files";
import { errorBoxClass, fieldClass, primaryButtonClass, secondaryButtonClass } from "@/components/budget/ui";
import { Dialog } from "@/components/cloud/Dialog";

type Target = { id: string | null; path: string };

/**
 * « Déplacer vers… » : arborescence des dossiers, recherche, création d'un dossier sur place.
 * Les dossiers déplacés et leurs sous-dossiers ne peuvent pas être choisis comme destination.
 */
export default function MoveDialog({
  open,
  onClose,
  description,
  currentFolderId,
  movingFolderPaths,
  onMove,
}: {
  open: boolean;
  onClose: () => void;
  description: string;
  currentFolderId: string | null;
  movingFolderPaths: string[];
  onMove: (target: Target) => Promise<void>;
}) {
  const [folders, setFolders] = useState<CloudFolder[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState<Target | null>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async (selectPath?: string) => {
    setLoading(true);
    try {
      const all = (await listAllFolders()) as CloudFolder[];
      setFolders(all);
      if (selectPath) {
        const created = all.find((f) => f.path === selectPath);
        if (created) setTarget({ id: created.id, path: created.path });
      }
    } catch (e: any) {
      setError(e?.message ?? "Impossible de charger les dossiers.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setTarget(null);
    setError(null);
    setCreating(false);
    void load();
  }, [open]);

  // Ouvre l'arborescence jusqu'au dossier courant.
  useEffect(() => {
    if (!open || !folders.length) return;
    const current = folders.find((f) => f.id === currentFolderId);
    if (!current) return;
    const byPath = new Map(folders.map((f) => [f.path, f.id]));
    const parts = current.path.split("/").filter(Boolean);
    const ids = parts.map((_, i) => byPath.get("/" + parts.slice(0, i + 1).join("/"))).filter(Boolean) as string[];
    setExpanded(new Set(ids));
  }, [open, folders, currentFolderId]);

  const children = useMemo(() => {
    const map = new Map<string | null, CloudFolder[]>();
    for (const f of folders) {
      const key = f.parent_id ?? null;
      map.set(key, [...(map.get(key) ?? []), f]);
    }
    map.forEach((list) => list.sort((a, b) => a.name.localeCompare(b.name, "fr")));
    return map;
  }, [folders]);

  const isBlocked = (path: string) => movingFolderPaths.some((p) => path === p || path.startsWith(`${p}/`));
  const targetIsCurrent = target !== null && (target.id ?? null) === currentFolderId;

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const createHere = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    setBusy(true);
    setError(null);
    try {
      const parent = target ?? { id: null, path: "/" };
      const res = await createFolder(parent.id, name);
      if (parent.id) setExpanded((prev) => new Set(prev).add(parent.id!));
      setCreating(false);
      setNewName("");
      await load(res.path);
    } catch (err: any) {
      setError(err?.message ?? "Impossible de créer le dossier.");
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    if (!target) return;
    setBusy(true);
    setError(null);
    try {
      await onMove(target);
      onClose();
    } catch (err: any) {
      setError(err?.message ?? "Le déplacement a échoué.");
    } finally {
      setBusy(false);
    }
  };

  // Fonction de rendu (et non composant) pour ne pas remonter l'arbre à chaque saisie.
  const renderRow = (folder: CloudFolder | null, depth: number): React.ReactNode => {
    const id = folder?.id ?? null;
    const path = folder?.path ?? "/";
    const kids = children.get(id) ?? [];
    const open = id === null || expanded.has(id);
    const blocked = folder ? isBlocked(path) : false;
    const selected = target !== null && (target.id ?? null) === id;
    const isCurrent = (currentFolderId ?? null) === id;
    return (
      <li key={id ?? "root"} role="treeitem" aria-expanded={kids.length ? open : undefined} aria-selected={selected}>
        <div className="flex items-center" style={{ paddingLeft: depth * 20 }}>
          {kids.length && folder ? (
            <button
              type="button"
              onClick={() => toggle(folder.id)}
              aria-label={open ? `Replier ${folder.name}` : `Déplier ${folder.name}`}
              className="inline-flex h-11 w-8 shrink-0 items-center justify-center rounded-lg text-budget-faint hover:text-budget-strong"
            >
              {open ? <ChevronDown size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}
            </button>
          ) : (
            <span className="w-8 shrink-0" />
          )}
          <button
            type="button"
            disabled={blocked}
            onClick={() => setTarget({ id, path })}
            className={`flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-xl border px-2.5 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
              selected ? "border-budget-accent bg-budget-accent/15 font-semibold text-white" : "border-transparent text-budget-text hover:bg-budget-hover"
            }`}
          >
            <FolderClosed
              size={20}
              aria-hidden
              className="shrink-0"
              style={{ color: folder ? folder.color || DEFAULT_FOLDER_COLOR : "#c3c9e2" }}
              fill={folder ? folder.color || DEFAULT_FOLDER_COLOR : "none"}
            />
            <span className="truncate">{folder ? folder.name : "Mon Drive"}</span>
            {isCurrent && <span className="ml-auto shrink-0 pl-2 text-xs font-normal text-budget-faint">emplacement actuel</span>}
            {selected && !isCurrent && <Check size={18} aria-hidden className="ml-auto shrink-0 text-budget-accent" />}
          </button>
        </div>
        {open && kids.length > 0 && (
          <ul role="group" className="flex flex-col gap-0.5">
            {kids.map((k) => renderRow(k, depth + 1))}
          </ul>
        )}
      </li>
    );
  };

  const q = query.trim().toLowerCase();
  const matches = q ? folders.filter((f) => f.name.toLowerCase().includes(q) && !isBlocked(f.path)).slice(0, 50) : [];

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Déplacer vers…"
      description={description}
      size="lg"
      footer={
        <>
          <span className="mr-auto min-w-0 truncate text-[13px] text-budget-muted">
            {target ? (
              <>
                Vers : <span className="font-semibold text-budget-strong">{formatLocation(target.path)}</span>
              </>
            ) : (
              "Choisis un dossier de destination"
            )}
          </span>
          <button type="button" onClick={onClose} className={secondaryButtonClass}>
            Annuler
          </button>
          <button type="button" onClick={confirm} disabled={!target || targetIsCurrent || busy} className={primaryButtonClass}>
            Déplacer ici
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3 px-5 pb-4">
        <label className="relative flex items-center">
          <Search size={16} aria-hidden className="pointer-events-none absolute left-3 text-budget-faint" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Chercher un dossier"
            aria-label="Chercher un dossier"
            className={`${fieldClass} pl-9 text-sm`}
          />
        </label>
        {error && (
          <p role="alert" className={errorBoxClass}>
            {error}
          </p>
        )}
        {loading && !folders.length ? (
          <p className="py-6 text-center text-sm text-budget-muted">Chargement…</p>
        ) : q ? (
          <ul className="flex flex-col gap-0.5">
            {matches.length === 0 && <li className="py-6 text-center text-sm text-budget-muted">Aucun dossier ne correspond.</li>}
            {matches.map((f) => {
              const selected = target?.id === f.id;
              return (
                <li key={f.id}>
                  <button
                    type="button"
                    onClick={() => setTarget({ id: f.id, path: f.path })}
                    className={`flex min-h-11 w-full items-center gap-2.5 rounded-xl border px-2.5 text-left text-sm ${
                      selected ? "border-budget-accent bg-budget-accent/15 text-white" : "border-transparent hover:bg-budget-hover"
                    }`}
                  >
                    <FolderClosed size={20} aria-hidden className="shrink-0" style={{ color: f.color || DEFAULT_FOLDER_COLOR }} fill={f.color || DEFAULT_FOLDER_COLOR} />
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate font-medium">{f.name}</span>
                      <span className="truncate text-xs text-budget-muted">{formatLocation(f.path)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <ul role="tree" aria-label="Dossiers" className="flex flex-col gap-0.5">
            {renderRow(null, 0)}
          </ul>
        )}

        {creating ? (
          <form onSubmit={createHere} className="flex gap-2">
            <input
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nom du dossier"
              aria-label="Nom du nouveau dossier"
              className={`${fieldClass} text-sm`}
            />
            <button type="submit" disabled={busy || !newName.trim()} className={secondaryButtonClass}>
              Créer
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="inline-flex min-h-11 items-center gap-2 self-start text-sm font-semibold text-[#7fe9ff] hover:text-white"
          >
            <Plus size={16} aria-hidden />
            Nouveau dossier dans {target && target.path !== "/" ? target.path.split("/").pop() : "Mon Drive"}
          </button>
        )}
      </div>
    </Dialog>
  );
}
