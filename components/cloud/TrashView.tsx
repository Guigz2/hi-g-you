"use client";

import { useEffect, useState } from "react";
import { FolderClosed, RotateCcw, Trash2 } from "lucide-react";
import { listTrash, purgeExpiredTrash, purgeTrash, restoreFile, restoreFolder } from "@/app/(app)/cloud/actions";
import { TRASH_RETENTION_DAYS, formatRelative, trashDaysLeft } from "@/lib/cloud/dates";
import { DEFAULT_FOLDER_COLOR, fileKind, formatLocation, formatSize, type CloudFile, type CloudFolder } from "@/lib/cloud/files";
import { errorBoxClass, secondaryButtonClass } from "@/components/budget/ui";
import { ConfirmDialog, dangerButtonClass } from "@/components/cloud/Dialog";
import { notifyCloudChanged } from "@/lib/cloud/events";

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

export default function TrashView() {
  const [folders, setFolders] = useState<CloudFolder[]>([]);
  const [files, setFiles] = useState<CloudFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmPurge, setConfirmPurge] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listTrash();
      setFolders(data.folders as CloudFolder[]);
      setFiles(data.files as CloudFile[]);
    } catch (e: any) {
      setError(e?.message ?? "Impossible de charger la corbeille.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // Efface d'abord ce qui a dépassé 30 jours, puis affiche le reste.
    purgeExpiredTrash()
      .catch(() => null)
      .then((r) => {
        if (r && (r.purgedFiles || r.purgedFolders)) notifyCloudChanged();
        return load();
      });
  }, []);

  const expiry = (trashedAt: string | null | undefined) => {
    if (!trashedAt) return "";
    const left = trashDaysLeft(trashedAt);
    return `Supprimé ${formatRelative(trashedAt)} · ${left <= 1 ? "effacé définitivement sous 24 h" : `effacé définitivement dans ${left} jours`}`;
  };

  // Un dossier restauré ramène son contenu : on n'affiche que les éléments « racines » de la corbeille.
  const trashedFolderIds = new Set(folders.map((f) => f.id));
  const topFolders = folders.filter((f) => !f.parent_id || !trashedFolderIds.has(f.parent_id));
  const looseFiles = files.filter((f) => !f.folder_id || !trashedFolderIds.has(f.folder_id));
  const total = topFolders.length + looseFiles.length;

  const restore = async (kind: "file" | "folder", id: string, name: string) => {
    setBusyId(id);
    setError(null);
    try {
      const res = kind === "file" ? await restoreFile(id) : await restoreFolder(id);
      setNotice(`« ${res.name ?? name} » restauré${kind === "folder" ? " avec son contenu" : ""}`);
      notifyCloudChanged();
      await load();
    } catch (e: any) {
      setError(e?.message ?? "Restauration impossible.");
    } finally {
      setBusyId(null);
    }
  };

  const row = (key: string, icon: React.ReactNode, name: string, meta: string, onRestore: () => void, id: string, note = "") => (
    <li key={key} className="flex items-center gap-3 border-b border-budget-line py-2 pl-4 pr-2 last:border-b-0">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-budget-chip">{icon}</span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium text-budget-strong">{name}</span>
        <span className="truncate text-xs text-budget-muted">{meta}</span>
        {note && <span className="truncate text-xs text-budget-faint">{note}</span>}
      </span>
      <button type="button" onClick={onRestore} disabled={busyId === id} className={secondaryButtonClass}>
        <RotateCcw size={16} aria-hidden />
        <span className="sr-only sm:not-sr-only">Restaurer</span>
        <span className="sr-only">{name}</span>
      </button>
    </li>
  );

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-6 sm:px-8 sm:py-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-budget-display text-[30px] font-semibold leading-tight text-budget-strong">Corbeille</h1>
          <p className="text-[13px] text-budget-muted">
            {loading
              ? "Chargement…"
              : total
                ? `${plural(total, "élément")} · effacés définitivement ${TRASH_RETENTION_DAYS} jours après leur suppression`
                : "Rien à restaurer"}
          </p>
        </div>
        <button type="button" onClick={() => setConfirmPurge(true)} disabled={loading || !total} className={dangerButtonClass}>
          <Trash2 size={17} aria-hidden />
          Vider la corbeille
        </button>
      </header>

      {error && (
        <p role="alert" className={errorBoxClass}>
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-xl border border-budget-line-strong bg-budget-raised px-4 py-3 text-sm text-budget-text">
          {notice}
        </p>
      )}

      {!loading && total === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-budget-line-strong px-6 py-14 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-budget-chip text-budget-accent">
            <Trash2 size={22} aria-hidden />
          </span>
          <p className="font-budget-display text-lg font-semibold text-budget-strong">La corbeille est vide</p>
          <p className="text-sm text-budget-muted">Les éléments supprimés apparaissent ici jusqu'à ce que tu vides la corbeille.</p>
        </div>
      ) : (
        !loading && (
          <ul className="overflow-hidden rounded-2xl border border-budget-line bg-budget-surface">
            {topFolders.map((f) =>
              row(
                `d-${f.id}`,
                <FolderClosed size={22} aria-hidden style={{ color: f.color || DEFAULT_FOLDER_COLOR }} fill={f.color || DEFAULT_FOLDER_COLOR} />,
                f.name,
                `Dossier · était dans ${formatLocation(f.path.split("/").slice(0, -1).join("/") || "/")}`,
                () => restore("folder", f.id, f.name),
                f.id,
                expiry(f.trashed_at)
              )
            )}
            {looseFiles.map((f) => {
              const kind = fileKind(f);
              const Icon = kind.icon;
              return row(
                `f-${f.id}`,
                <Icon size={20} aria-hidden style={{ color: kind.ink }} />,
                f.name,
                `${kind.label} · ${formatSize(f.size)}`,
                () => restore("file", f.id, f.name),
                f.id,
                expiry(f.trashed_at)
              );
            })}
          </ul>
        )
      )}

      <ConfirmDialog
        open={confirmPurge}
        onClose={() => setConfirmPurge(false)}
        title="Vider la corbeille ?"
        danger
        confirmLabel="Supprimer définitivement"
        message={
          <p>
            {plural(total, "élément")} {total > 1 ? "seront supprimés" : "sera supprimé"} définitivement, fichiers compris. Cette action ne
            peut pas être annulée.
          </p>
        }
        onConfirm={async () => {
          const res = await purgeTrash();
          setNotice(`Corbeille vidée : ${plural(res.purgedFiles, "fichier")} et ${plural(res.purgedFolders, "dossier")} supprimés`);
          notifyCloudChanged();
          await load();
        }}
      />
    </div>
  );
}
