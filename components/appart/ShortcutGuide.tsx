"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";

const PROD = "https://hi-g-you.eguguillaume.com";

/** « Depuis l'iPad » : envoyer une annonce dans Appart depuis le bouton Partager ou un favori Safari. */
export default function ShortcutGuide() {
  // Adresse du site en cours (prod ou aperçu Vercel), pour que le raccourci pointe au bon endroit.
  const [origin, setOrigin] = useState(PROD);
  useEffect(() => setOrigin(window.location.origin), []);
  const base = `${origin}/appart?ajouter=`;
  const bookmarklet = `javascript:location.href='${base}'+encodeURIComponent(location.href)`;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6 sm:px-8 sm:py-8">
      <header className="flex flex-col gap-1">
        <h1 className="font-budget-display text-[30px] font-semibold leading-tight text-budget-strong">Depuis l'iPad ou l'iPhone</h1>
        <p className="text-sm text-budget-muted">
          Envoie une annonce dans Appart sans copier-coller : la fenêtre d'ajout s'ouvre directement avec le lien. À installer une fois par appareil.
        </p>
      </header>

      <Section
        title="Raccourci « Ajouter à Appart »"
        badge="Recommandé"
        intro="Marche depuis Safari et depuis les apps d'annonces (Leboncoin, SeLoger…), via le bouton Partager."
      >
        <ol className="flex list-decimal flex-col gap-2.5 pl-5 text-sm leading-relaxed text-budget-text marker:text-budget-muted">
          <li>
            Ouvre l'app <strong>Raccourcis</strong> et touche <strong>+</strong> pour créer un raccourci. Touche son nom en haut et appelle-le <strong>Ajouter à Appart</strong>.
          </li>
          <li>
            Touche <strong>ⓘ</strong> (Détails) et active <strong>Afficher dans la feuille de partage</strong>. Dans <em>Types de feuille de partage</em>, garde <strong>URL</strong> et{" "}
            <strong>Texte</strong>, puis reviens.
          </li>
          <li>
            Ajoute l'action qui encode une URL : tape <strong>encoder</strong> dans la recherche d'actions et choisis l'encodage d'URL (laisse-la sur <em>Encoder</em>). Elle prend
            l'entrée du raccourci.
          </li>
          <li>
            Ajoute l'action <strong>URL</strong> et colle l'adresse ci-dessous, puis, juste après, insère le résultat de l'étape précédente (il est proposé au-dessus du clavier).
            <CopyField value={base} label="Copier l'adresse du raccourci" />
          </li>
          <li>
            Ajoute l'action <strong>Ouvrir les URL</strong>, puis touche <strong>OK</strong>.
          </li>
        </ol>
        <Usage>Sur une annonce : bouton Partager, puis « Ajouter à Appart ».</Usage>
      </Section>

      <Section title="Favori Safari" intro="Plus rapide à installer, mais seulement depuis Safari (pas depuis les apps).">
        <ol className="flex list-decimal flex-col gap-2.5 pl-5 text-sm leading-relaxed text-budget-text marker:text-budget-muted">
          <li>
            Copie ce code :
            <CopyField value={bookmarklet} label="Copier le code du favori" />
          </li>
          <li>
            Dans Safari, ajoute n'importe quelle page en signet (bouton Partager, puis <strong>Ajouter un signet</strong>) et nomme-le <strong>→ Appart</strong>.
          </li>
          <li>
            Ouvre tes signets, touche <strong>Modifier</strong>, choisis <strong>→ Appart</strong> et remplace son adresse par le code copié.
          </li>
        </ol>
        <Usage>Sur une annonce dans Safari : ouvre tes signets et touche « → Appart ».</Usage>
      </Section>

      <Section title="Appart sur l'écran d'accueil" intro="Pour l'ouvrir comme une app.">
        <p className="text-sm leading-relaxed text-budget-text">
          Dans Safari, sur cette page : bouton Partager, puis <strong>Sur l'écran d'accueil</strong>.
        </p>
      </Section>

      <p className="text-xs text-budget-faint">
        Si tu n'es pas connecté, le site te demande de te connecter puis rouvre l'ajout avec ton annonce.
      </p>
    </div>
  );
}

function Section({ title, badge, intro, children }: { title: string; badge?: string; intro: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-budget-line bg-budget-surface p-5">
      <div className="flex flex-col gap-1">
        <h2 className="flex flex-wrap items-center gap-2 text-base font-bold text-budget-strong">
          {title}
          {badge && <span className="rounded-full bg-[#12344a] px-2 py-0.5 text-xs font-semibold text-[#7fe9ff]">{badge}</span>}
        </h2>
        <p className="text-[13px] text-budget-muted">{intro}</p>
      </div>
      {children}
    </section>
  );
}

function Usage({ children }: { children: ReactNode }) {
  return <p className="rounded-xl bg-budget-raised px-3.5 py-2.5 text-[13px] text-budget-soft">{children}</p>;
}

function CopyField({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setFailed(false);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setFailed(true);
    }
  };
  return (
    <span className="mt-2 flex items-stretch gap-2">
      <code className="min-w-0 flex-1 select-all overflow-x-auto whitespace-nowrap rounded-lg border border-budget-field-line bg-budget-field px-3 py-2.5 font-mono text-[13px] text-budget-strong">
        {value}
      </code>
      <button
        type="button"
        onClick={copy}
        aria-label={copied ? "Copié" : label}
        title={copied ? "Copié" : label}
        className="inline-flex w-11 shrink-0 items-center justify-center rounded-lg border border-budget-line-strong text-budget-soft hover:bg-budget-hover"
      >
        {copied ? <Check size={16} aria-hidden className="text-budget-accent" /> : <Copy size={16} aria-hidden />}
      </button>
      {failed && <span className="sr-only">Copie impossible : sélectionne le texte et copie-le.</span>}
    </span>
  );
}
