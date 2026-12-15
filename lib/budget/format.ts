// Outils partagés par les pages /budget : couleurs de catégorie, montants, mois.

/** Couleurs des catégories (validées pour le fond bleu nuit, lisibles en daltonisme). */
const CATEGORY_COLORS: Record<string, string> = {
  Logement: "#338ced",
  Alimentation: "#e76624",
  Transport: "#00a888",
  Loisir: "#d28e05",
  "Frais bancaires exceptionnels": "#e24d8b",
  Abonnement: "#0aac23",
  "Santé/bien-être": "#9887ef",
  Autres: "#eb6263",
  Retrait: "#8b93b5",
};

export const categoryColor = (category: string) =>
  CATEGORY_COLORS[category] ?? "#8b93b5";

const eur = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const pct = new Intl.NumberFormat("fr-FR", {
  style: "percent",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** 1234.5 -> "1 234,50 €" */
export const formatEUR = (value: number) => eur.format(value);

/** 0.629 -> "62,9 %" */
export const formatPct = (ratio: number) => pct.format(Number.isFinite(ratio) ? ratio : 0);

/** Accepte "12.5", "12,5" ou un nombre ; renvoie 0 si illisible. */
export const toNumber = (value: number | string | null | undefined) => {
  const n = typeof value === "number" ? value : parseFloat(String(value ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

const pad = (n: number) => String(n).padStart(2, "0");

/** Date du jour en heure locale, au format yyyy-mm-dd. */
export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** "2026-02-05" -> "2026-02" */
export const monthKey = (isoDate: string) => isoDate.slice(0, 7);

export const currentMonthKey = () => monthKey(todayISO());

/** Décale un mois "yyyy-mm" de `delta` mois. */
export const shiftMonth = (key: string, delta: number) => {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};

/** "2026-02" -> "Février 2026" */
export const formatMonth = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  const label = new Date(y, m - 1, 1).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  return label.charAt(0).toUpperCase() + label.slice(1);
};

const parseLocalDate = (isoDate: string) => {
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
};

/** "2026-02-05" -> "05 févr." */
export const formatDayShort = (isoDate: string) =>
  parseLocalDate(isoDate).toLocaleDateString("fr-FR", { day: "2-digit", month: "short" });

/** "2026-02-05" -> "05/02/2026" */
export const formatDayLong = (isoDate: string) => parseLocalDate(isoDate).toLocaleDateString("fr-FR");
