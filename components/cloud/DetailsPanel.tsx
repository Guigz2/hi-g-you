"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, FolderInput, Maximize2, Pencil, Trash2, X } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { STORAGE_BUCKET } from "@/lib/storage/config";
import { fileKind, formatLocation, formatSize, isImage, isPdf, type CloudFile } from "@/lib/cloud/files";
import { iconButtonClass, primaryButtonClass, secondaryButtonClass } from "@/components/budget/ui";
import { Dialog } from "@/components/cloud/Dialog";

/**
 * Détails d'un fichier : aperçu (image, PDF), infos réelles et actions.
 * Colonne à droite sur grand écran, panneau par-dessus la page ailleurs.
 */
export default function DetailsPanel({
  file,
  locationPath,
  onClose,
  onDownload,
  onMove,
  onRename,
  onTrash,
}: {
  file: CloudFile;
  locationPath: string | null;
  onClose: () => void;
  onDownload: () => void;
  onMove: () => void;
  onRename: () => void;
  onTrash: () => void;
}) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const kind = fileKind(file);
  const canPreview = isImage(file) || isPdf(file);

  useEffect(() => {
    let cancelled = false;
    setPreviewUrl(null);
    if (!canPreview || !file.storage_path) return;
    supabase.storage
      .from(STORAGE_BUCKET)
      .createSignedUrl(file.storage_path, 600)
      .then(({ data }) => {
        if (!cancelled && data?.signedUrl) setPreviewUrl(data.signedUrl);
      });
    return () => {
      cancelled = true;
    };
  }, [file.id, file.storage_path, canPreview, supabase]);

  const Icon = kind.icon;
  const preview = (big: boolean) =>
    previewUrl && isImage(file) ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={previewUrl} alt={`Aperçu de ${file.name}`} className="h-full w-full object-contain" />
    ) : previewUrl && isPdf(file) && big ? (
      <iframe src={previewUrl} title={`Aperçu de ${file.name}`} className="h-full w-full border-0 bg-white" />
    ) : (
      <span className="flex flex-col items-center gap-2 text-budget-muted">
        <Icon size={big ? 56 : 44} aria-hidden style={{ color: kind.ink }} />
        <span className="text-xs">{canPreview && !previewUrl ? "Chargement de l'aperçu…" : isPdf(file) ? "Aperçu en plein écran" : "Pas d'aperçu pour ce type"}</span>
      </span>
    );

  return (
    <>
      <button type="button" aria-label="Fermer les détails" onClick={onClose} className="fixed inset-0 z-30 bg-black/50 xl:hidden" />
      <aside
        aria-label="Détails du fichier"
        className="fixed inset-y-0 right-0 z-40 flex w-full max-w-sm flex-col gap-5 overflow-y-auto border-l border-budget-line bg-budget-side p-5 xl:sticky xl:top-0 xl:z-auto xl:h-screen xl:w-80 xl:shrink-0"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-budget-display text-[17px] font-semibold text-budget-strong">Détails</h2>
          <div className="flex">
            {canPreview && (
              <button type="button" onClick={() => setExpanded(true)} aria-label="Aperçu en plein écran" className={iconButtonClass}>
                <Maximize2 size={18} aria-hidden />
              </button>
            )}
            <button type="button" onClick={onClose} aria-label="Fermer les détails" className={iconButtonClass}>
              <X size={18} aria-hidden />
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => canPreview && setExpanded(true)}
          aria-label={canPreview ? "Ouvrir l'aperçu en plein écran" : `Fichier ${kind.label}`}
          className="flex h-52 shrink-0 items-center justify-center overflow-hidden rounded-2xl"
          style={{ backgroundColor: previewUrl && isImage(file) ? "#0b0e1c" : kind.tint }}
        >
          {preview(false)}
        </button>

        <div className="flex flex-col gap-1">
          <p className="break-words text-[17px] font-semibold text-budget-strong">{file.name}</p>
          <p className="text-[13px] text-budget-muted">
            {kind.label} · {formatSize(file.size)}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onDownload} className={`${primaryButtonClass} col-span-2`}>
            <Download size={17} aria-hidden />
            Télécharger
          </button>
          <button type="button" onClick={onMove} className={secondaryButtonClass}>
            <FolderInput size={16} aria-hidden />
            Déplacer
          </button>
          <button type="button" onClick={onRename} className={secondaryButtonClass}>
            <Pencil size={16} aria-hidden />
            Renommer
          </button>
        </div>

        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 border-t border-budget-line pt-4 text-[13px]">
          <dt className="text-budget-muted">Emplacement</dt>
          <dd className="break-words text-budget-text">{locationPath === null ? "—" : formatLocation(locationPath)}</dd>
          <dt className="text-budget-muted">Type</dt>
          <dd className="break-words text-budget-text">{file.mime || "Inconnu"}</dd>
          <dt className="text-budget-muted">Taille</dt>
          <dd className="text-budget-text">{formatSize(file.size)}</dd>
        </dl>

        <button
          type="button"
          onClick={onTrash}
          className="mt-auto inline-flex min-h-11 items-center justify-center gap-2 rounded-xl text-sm font-semibold text-[#ff9a9a] hover:bg-[#3a2030]"
        >
          <Trash2 size={16} aria-hidden />
          Mettre à la corbeille
        </button>
      </aside>

      <Dialog open={expanded} onClose={() => setExpanded(false)} title={file.name} size="full">
        <div className="flex h-[calc(100dvh-9rem)] items-center justify-center bg-[#0b0e1c] p-2">{preview(true)}</div>
      </Dialog>
    </>
  );
}
