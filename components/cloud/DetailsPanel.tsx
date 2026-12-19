"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Copy, Download, FolderInput, Link2, Maximize2, Pencil, Plus, Star, Trash2, X } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { STORAGE_BUCKET } from "@/lib/storage/config";
import { fileKind, formatLocation, formatSize, previewKind, type CloudFile } from "@/lib/cloud/files";
import { tagHex, type TagRef } from "@/lib/cloud/tags";
import { formatDateTime } from "@/lib/cloud/dates";
import { iconButtonClass, primaryButtonClass, secondaryButtonClass } from "@/components/budget/ui";
import { Dialog } from "@/components/cloud/Dialog";
import TagPicker from "@/components/cloud/TagPicker";
import { formatExpiry, isLinkActive, type ShareLink } from "@/components/cloud/ShareDialog";

const TEXT_LIMIT = 200_000;

/**
 * Détails d'un fichier : aperçu (image, PDF, vidéo, audio, texte), étiquettes, lien de partage et actions.
 * Colonne à droite sur grand écran, panneau par-dessus la page ailleurs.
 * La visionneuse plein écran permet de passer au fichier précédent ou suivant.
 */
export default function DetailsPanel({
  file,
  locationPath,
  position,
  onPrev,
  onNext,
  allTags,
  onToggleTag,
  onCreateTag,
  shareLink,
  onShare,
  onToggleFavorite,
  onClose,
  onDownload,
  onMove,
  onRename,
  onTrash,
}: {
  file: CloudFile;
  locationPath: string | null;
  /** « 3 sur 12 » dans la visionneuse. */
  position?: string;
  onPrev?: () => void;
  onNext?: () => void;
  allTags: TagRef[];
  onToggleTag: (tag: TagRef, add: boolean) => Promise<void>;
  onCreateTag: (name: string) => Promise<void>;
  shareLink: ShareLink | null;
  onShare: () => void;
  onToggleFavorite: () => void;
  onClose: () => void;
  onDownload: () => void;
  onMove: () => void;
  onRename: () => void;
  onTrash: () => void;
}) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState(false);
  const [text, setText] = useState<{ body: string; truncated: boolean } | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [picking, setPicking] = useState(false);
  const [copied, setCopied] = useState(false);
  const kind = fileKind(file);
  const pk = previewKind(file);
  const tags = file.tags ?? [];
  const link = isLinkActive(shareLink) ? shareLink : null;

  // Nouvelle URL signée à chaque fichier (la visionneuse reste ouverte pendant la navigation).
  useEffect(() => {
    let cancelled = false;
    setPreviewUrl(null);
    setPreviewError(false);
    setText(null);
    setCopied(false);
    if (!pk || !file.storage_path) return;
    supabase.storage
      .from(STORAGE_BUCKET)
      .createSignedUrl(file.storage_path, 3600)
      .then(async ({ data }) => {
        if (cancelled) return;
        if (!data?.signedUrl) return setPreviewError(true);
        setPreviewUrl(data.signedUrl);
        if (pk === "text") {
          try {
            const res = await fetch(data.signedUrl, { headers: { Range: `bytes=0-${TEXT_LIMIT - 1}` } });
            const body = await res.text();
            if (!cancelled) setText({ body: body.slice(0, TEXT_LIMIT), truncated: file.size > TEXT_LIMIT });
          } catch {
            if (!cancelled) setPreviewError(true);
          }
        }
      });
    return () => {
      cancelled = true;
    };
  }, [file.id, file.storage_path, file.size, pk, supabase]);

  // Flèches gauche / droite dans la visionneuse.
  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "VIDEO" || el.tagName === "AUDIO")) return;
      if (e.key === "ArrowLeft" && onPrev) onPrev();
      if (e.key === "ArrowRight" && onNext) onNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded, onPrev, onNext]);

  useEffect(() => setPicking(false), [file.id]);

  const Icon = kind.icon;
  const placeholder = (big: boolean, label?: string) => (
    <span className="flex flex-col items-center gap-2 px-4 text-center text-budget-muted">
      <Icon size={big ? 56 : 44} aria-hidden style={{ color: kind.ink }} />
      <span className="text-xs">
        {label ?? (previewError ? "Aperçu indisponible" : pk ? "Chargement de l'aperçu…" : "Pas d'aperçu pour ce type de fichier")}
      </span>
    </span>
  );

  const preview = (big: boolean) => {
    if (!previewUrl || !pk) return placeholder(big);
    switch (pk) {
      case "image":
        // eslint-disable-next-line @next/next/no-img-element
        return <img src={previewUrl} alt={`Aperçu de ${file.name}`} className="h-full w-full object-contain" />;
      case "pdf":
        return big ? (
          <iframe src={previewUrl} title={`Aperçu de ${file.name}`} className="h-full w-full border-0 bg-white" />
        ) : (
          placeholder(false, "Ouvrir l'aperçu en plein écran")
        );
      case "video":
        return (
          <video key={previewUrl} src={previewUrl} controls playsInline preload="metadata" className="h-full w-full bg-black object-contain">
            Ton navigateur ne peut pas lire cette vidéo.
          </video>
        );
      case "audio":
        return (
          <span className="flex w-full flex-col items-center gap-4 px-4">
            <Icon size={big ? 64 : 40} aria-hidden style={{ color: kind.ink }} />
            <audio key={previewUrl} src={previewUrl} controls preload="metadata" className="w-full max-w-md" />
          </span>
        );
      case "text":
        if (!text) return placeholder(big);
        return (
          <pre
            className={`h-full w-full overflow-auto whitespace-pre-wrap break-words p-4 text-left font-mono text-budget-text ${big ? "text-sm" : "text-[11px] leading-snug"}`}
          >
            {big ? text.body : text.body.slice(0, 2000)}
            {big && text.truncated && "\n\n… (aperçu limité aux 200 premiers Ko, télécharge le fichier pour tout voir)"}
          </pre>
        );
      default:
        return placeholder(big);
    }
  };

  // Vidéo et audio gardent leurs propres contrôles : la zone n'est pas un bouton.
  const interactive = pk === "video" || pk === "audio";
  const boxStyle = { backgroundColor: previewUrl && (pk === "image" || pk === "video") ? "#0b0e1c" : pk === "text" && text ? "#10142a" : kind.tint };

  const copyLink = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(true);
    } catch {
      onShare();
    }
  };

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
            <button
              type="button"
              onClick={onToggleFavorite}
              aria-pressed={!!file.is_favorite}
              aria-label={file.is_favorite ? "Retirer des favoris" : "Ajouter aux favoris"}
              title={file.is_favorite ? "Retirer des favoris" : "Ajouter aux favoris"}
              className={
                file.is_favorite
                  ? "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#f2c14e] transition-colors hover:bg-budget-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-budget-accent"
                  : iconButtonClass
              }
            >
              <Star size={18} aria-hidden fill={file.is_favorite ? "currentColor" : "none"} />
            </button>
            {pk && (
              <button type="button" onClick={() => setExpanded(true)} aria-label="Aperçu en plein écran" className={iconButtonClass}>
                <Maximize2 size={18} aria-hidden />
              </button>
            )}
            <button type="button" onClick={onClose} aria-label="Fermer les détails" className={iconButtonClass}>
              <X size={18} aria-hidden />
            </button>
          </div>
        </div>

        {interactive ? (
          <div className="flex h-52 shrink-0 items-center justify-center overflow-hidden rounded-2xl" style={boxStyle}>
            {preview(false)}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => pk && setExpanded(true)}
            aria-label={pk ? "Ouvrir l'aperçu en plein écran" : `Fichier ${kind.label}`}
            className="flex h-52 shrink-0 items-center justify-center overflow-hidden rounded-2xl"
            style={boxStyle}
          >
            {preview(false)}
          </button>
        )}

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

        {/* Étiquettes */}
        <section aria-labelledby="details-tags" className="flex flex-col gap-2.5">
          <h3 id="details-tags" className="text-xs font-semibold uppercase tracking-[0.06em] text-budget-faint">
            Étiquettes
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {tags.map((t) => (
              <span key={t.id} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-budget-line-strong pl-2.5 text-[13px] text-budget-text">
                <span aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: tagHex(t.color) }} />
                {t.name}
                <button
                  type="button"
                  onClick={() => void onToggleTag(t, false).catch(() => {})}
                  aria-label={`Retirer l'étiquette ${t.name}`}
                  className="inline-flex h-8 w-7 items-center justify-center rounded-full text-budget-muted hover:text-budget-strong"
                >
                  <X size={13} aria-hidden />
                </button>
              </span>
            ))}
            <button
              type="button"
              onClick={() => setPicking((p) => !p)}
              aria-expanded={picking}
              className="inline-flex h-8 items-center gap-1 rounded-full border border-dashed border-budget-line-strong px-3 text-[13px] text-budget-soft hover:border-budget-accent hover:text-budget-strong"
            >
              <Plus size={14} aria-hidden />
              Ajouter
            </button>
          </div>
          {picking && (
            <div className="rounded-xl border border-budget-line-strong bg-budget-raised p-2.5">
              <TagPicker
                tags={allTags}
                stateOf={(id) => (tags.some((t) => t.id === id) ? "all" : "none")}
                onToggle={onToggleTag}
                onCreate={onCreateTag}
                onDone={() => setPicking(false)}
              />
            </div>
          )}
        </section>

        {/* Lien de partage */}
        <section aria-labelledby="details-share" className="flex flex-col gap-2.5">
          <h3 id="details-share" className="text-xs font-semibold uppercase tracking-[0.06em] text-budget-faint">
            Lien de partage
          </h3>
          {link ? (
            <div className="flex items-center gap-3 rounded-xl border border-budget-line-strong bg-budget-raised p-3">
              <Link2 size={18} aria-hidden className="shrink-0 text-budget-accent" />
              <button type="button" onClick={onShare} className="flex min-w-0 flex-1 flex-col text-left">
                <span className="text-[13px] font-semibold text-budget-strong">Lien actif</span>
                <span className="truncate text-xs text-budget-muted">Jusqu'au {formatExpiry(link.expiresAt)}</span>
              </button>
              <button
                type="button"
                onClick={copyLink}
                aria-label={copied ? "Lien copié" : "Copier le lien"}
                title={copied ? "Lien copié" : "Copier le lien"}
                className={`${iconButtonClass} h-10 w-10 border border-budget-line-strong`}
              >
                {copied ? <Check size={16} aria-hidden className="text-budget-accent" /> : <Copy size={16} aria-hidden />}
              </button>
            </div>
          ) : (
            <button type="button" onClick={onShare} className={`${secondaryButtonClass} justify-start`}>
              <Link2 size={16} aria-hidden />
              Créer un lien de partage
            </button>
          )}
        </section>

        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 border-t border-budget-line pt-4 text-[13px]">
          <dt className="text-budget-muted">Emplacement</dt>
          <dd className="break-words text-budget-text">{locationPath === null ? "—" : formatLocation(locationPath)}</dd>
          <dt className="text-budget-muted">Type</dt>
          <dd className="break-words text-budget-text">{file.mime || "Inconnu"}</dd>
          <dt className="text-budget-muted">Taille</dt>
          <dd className="text-budget-text">{formatSize(file.size)}</dd>
          {file.created_at && (
            <>
              <dt className="text-budget-muted">Ajouté le</dt>
              <dd className="text-budget-text">{formatDateTime(file.created_at)}</dd>
            </>
          )}
          {file.updated_at && file.created_at && file.updated_at.slice(0, 16) !== file.created_at.slice(0, 16) && (
            <>
              <dt className="text-budget-muted">Modifié le</dt>
              <dd className="text-budget-text">{formatDateTime(file.updated_at)}</dd>
            </>
          )}
        </dl>

        <button
          type="button"
          onClick={onTrash}
          className="mt-auto inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl text-sm font-semibold text-[#ff9a9a] hover:bg-[#3a2030]"
        >
          <Trash2 size={16} aria-hidden />
          Mettre à la corbeille
        </button>
      </aside>

      <Dialog
        open={expanded}
        onClose={() => setExpanded(false)}
        title={file.name}
        description={position}
        size="full"
        footer={
          <>
            <button type="button" onClick={onPrev} disabled={!onPrev} className={secondaryButtonClass}>
              <ChevronLeft size={17} aria-hidden />
              Précédent
            </button>
            <button type="button" onClick={onNext} disabled={!onNext} className={secondaryButtonClass}>
              Suivant
              <ChevronRight size={17} aria-hidden />
            </button>
            <button type="button" onClick={onDownload} className={primaryButtonClass}>
              <Download size={17} aria-hidden />
              Télécharger
            </button>
          </>
        }
      >
        <div className="flex h-[calc(100dvh-13rem)] items-center justify-center bg-[#0b0e1c]">{preview(true)}</div>
      </Dialog>
    </>
  );
}
