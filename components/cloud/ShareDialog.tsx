"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Share } from "lucide-react";
import { createShareLink } from "@/app/(app)/cloud/actions";
import { errorBoxClass, fieldClass, primaryButtonClass, secondaryButtonClass } from "@/components/budget/ui";
import { Dialog } from "@/components/cloud/Dialog";

export type ShareLink = { url: string; expiresAt: string };

const DURATIONS = [
  { seconds: 3600, label: "1 heure" },
  { seconds: 86400, label: "1 jour" },
  { seconds: 604800, label: "7 jours" },
];

export const formatExpiry = (iso: string) =>
  new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

export const isLinkActive = (link: ShareLink | null | undefined): link is ShareLink => !!link && new Date(link.expiresAt).getTime() > Date.now();

/** Crée un lien temporaire pour ouvrir un fichier sans compte, puis le copie ou l'envoie. */
export default function ShareDialog({
  open,
  onClose,
  file,
  link,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  file: { id: string; name: string } | null;
  link: ShareLink | null;
  onCreated: (link: ShareLink) => void;
}) {
  const [seconds, setSeconds] = useState(86400);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [regenerate, setRegenerate] = useState(false);
  const [canShare, setCanShare] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setCopied(false);
    setRegenerate(false);
    setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
  }, [open]);

  const active = isLinkActive(link) && !regenerate ? link : null;

  const create = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const created = await createShareLink(file.id, seconds);
      onCreated(created);
      setRegenerate(false);
      setCopied(false);
    } catch (e: any) {
      setError(e?.message ?? "Impossible de créer le lien.");
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!active) return;
    try {
      await navigator.clipboard.writeText(active.url);
      setCopied(true);
    } catch {
      setError("Copie impossible : sélectionne le lien et copie-le à la main.");
    }
  };

  const shareNative = async () => {
    if (!active || !file) return;
    try {
      await navigator.share({ title: file.name, url: active.url });
    } catch {
      // Partage annulé : rien à faire.
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title="Partager" description={file?.name} size="md">
      <div className="flex flex-col gap-4 px-5 pb-5">
        {active ? (
          <>
            <label className="flex flex-col gap-1.5 text-xs font-medium text-budget-muted">
              Lien de partage
              <input readOnly value={active.url} onFocus={(e) => e.currentTarget.select()} className={`${fieldClass} text-sm`} />
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={copy} className={primaryButtonClass}>
                {copied ? <Check size={17} aria-hidden /> : <Copy size={17} aria-hidden />}
                {copied ? "Copié" : "Copier le lien"}
              </button>
              {canShare && (
                <button type="button" onClick={shareNative} className={secondaryButtonClass}>
                  <Share size={16} aria-hidden />
                  Envoyer…
                </button>
              )}
            </div>
            <p className="text-[13px] text-budget-muted">
              Valable jusqu'au <strong className="font-semibold text-budget-text">{formatExpiry(active.expiresAt)}</strong>. Toute personne qui a ce
              lien peut ouvrir le fichier jusque-là ; il ne peut pas être désactivé avant, sauf en supprimant définitivement le fichier.
            </p>
            <button type="button" onClick={() => setRegenerate(true)} className="self-start text-[13px] font-semibold text-budget-accent hover:underline">
              Créer un autre lien
            </button>
          </>
        ) : (
          <>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-xs font-medium text-budget-muted">Durée de validité</legend>
              <div className="flex gap-1 rounded-xl border border-budget-field-line bg-budget-field p-1">
                {DURATIONS.map((d) => (
                  <label
                    key={d.seconds}
                    className={`flex h-10 flex-1 cursor-pointer items-center justify-center rounded-lg text-sm transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-budget-accent ${
                      seconds === d.seconds ? "bg-[#2a3157] font-semibold text-budget-strong" : "text-budget-muted hover:text-budget-strong"
                    }`}
                  >
                    <input type="radio" name="share-duration" value={d.seconds} checked={seconds === d.seconds} onChange={() => setSeconds(d.seconds)} className="sr-only" />
                    {d.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <p className="text-[13px] text-budget-muted">
              Toute personne qui reçoit le lien pourra ouvrir ce fichier, sans compte, pendant cette durée. Le lien ne peut pas être désactivé avant.
            </p>
            {error && (
              <p role="alert" className={errorBoxClass}>
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={onClose} className={secondaryButtonClass}>
                Annuler
              </button>
              <button type="button" onClick={create} disabled={busy || !file} className={primaryButtonClass}>
                {busy ? "Création…" : "Créer le lien"}
              </button>
            </div>
          </>
        )}
        {active && error && (
          <p role="alert" className={errorBoxClass}>
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
