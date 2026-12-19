"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { errorBoxClass, fieldClass, iconButtonClass, primaryButtonClass, secondaryButtonClass } from "@/components/budget/ui";

export const dangerButtonClass =
  "inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#ff8a8a] px-5 text-[15px] font-semibold text-[#2a0f14] transition hover:brightness-110 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ff8a8a]";

/** Fenêtre modale native (<dialog>) : focus piégé, Échap et clic à côté pour fermer. */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: "md" | "lg" | "full";
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const width = size === "full" ? "max-w-6xl h-[calc(100dvh-2rem)]" : size === "lg" ? "max-w-xl" : "max-w-md";

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className={`m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] ${width} overflow-hidden rounded-2xl border border-budget-line-strong bg-budget-surface p-0 font-budget text-budget-text shadow-2xl backdrop:bg-black/60`}
    >
      {open && (
        <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
          <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-5">
            <div className="flex min-w-0 flex-col gap-1">
              <h2 id={titleId} className="font-budget-display text-xl font-semibold text-budget-strong">
                {title}
              </h2>
              {description && <div className="truncate text-[13px] text-budget-muted">{description}</div>}
            </div>
            <button type="button" onClick={onClose} aria-label="Fermer" className={`${iconButtonClass} -mr-2 -mt-2`}>
              <X size={18} aria-hidden />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
          {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-budget-line px-5 py-4">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

/** Saisie d'un nom (nouveau dossier, renommer). */
export function PromptDialog({
  open,
  onClose,
  title,
  label,
  initialValue = "",
  confirmLabel,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  label: string;
  initialValue?: string;
  confirmLabel: string;
  onConfirm: (value: string) => Promise<void>;
}) {
  return (
    <Dialog open={open} onClose={onClose} title={title}>
      {/* Le formulaire est monté à l'ouverture : il part toujours de la bonne valeur. */}
      <PromptForm label={label} initialValue={initialValue} confirmLabel={confirmLabel} onConfirm={onConfirm} onClose={onClose} />
    </Dialog>
  );
}

function PromptForm({
  label,
  initialValue,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  label: string;
  initialValue: string;
  confirmLabel: string;
  onConfirm: (value: string) => Promise<void>;
  onClose: () => void;
}) {
  const [value, setValue] = useState(initialValue);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // Sélectionne le nom sans l'extension, comme un explorateur de fichiers.
    const frame = requestAnimationFrame(() => {
      const input = inputRef.current;
      if (!input) return;
      input.focus();
      const dot = initialValue.lastIndexOf(".");
      input.setSelectionRange(0, dot > 0 ? dot : initialValue.length);
    });
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = value.trim();
    if (!v) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm(v);
      onClose();
    } catch (err: any) {
      setError(err?.message ?? "Une erreur est survenue.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 px-5 pb-5">
      <label className="flex flex-col gap-1.5 text-xs font-medium text-budget-muted">
        {label}
        <input ref={inputRef} value={value} onChange={(e) => setValue(e.target.value)} required className={fieldClass} />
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
        <button type="submit" disabled={busy || !value.trim()} className={primaryButtonClass}>
          {confirmLabel}
        </button>
      </div>
    </form>
  );
}

/** Confirmation d'une action (corbeille, vidage…). */
export function ConfirmDialog({
  open,
  onClose,
  title,
  message,
  confirmLabel,
  danger,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  message: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) setError(null);
  }, [open]);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      onClose();
    } catch (err: any) {
      setError(err?.message ?? "Une erreur est survenue.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <button type="button" onClick={onClose} className={secondaryButtonClass}>
            Annuler
          </button>
          <button
            type="button"
            onClick={confirm}
            disabled={busy}
            className={danger ? dangerButtonClass : primaryButtonClass}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3 px-5 pb-5 text-sm leading-relaxed text-budget-soft">
        {message}
        {error && (
          <p role="alert" className={errorBoxClass}>
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
