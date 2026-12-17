// Outils partagés par les pages /budget : catégories, couleurs, montants, périodes.

export const EXPENSE_CATEGORIES = [
  "Loisir",
  "Logement",
  "Santé/bien-être",
  "Transport",
  "Alimentation",
  "Frais bancaires exceptionnels",
  "Abonnement",
  "Retrait",
  "Autres",
] as const;

export const CREDIT_CATEGORIES = ["Salaire", "Prime", "Remboursement", "Revenu passif", "Autres"] as const;

export type Kind = "expense" | "credit";

/** Couleurs validées pour le fond bleu nuit (contraste et daltonisme). */
const EXPENSE_COLORS: Record<string, string> = {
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

const CREDIT_COLORS: Record<string, string> = {
  Salaire: "#00a888",
  Remboursement: "#9887ef",
  Prime: "#d28e05",
  "Revenu passif": "#e24d8b",
  Autres: "#8b93b5",
};

export const NEUTRAL_COLOR = "#8b93b5";

export const categoryColor = (category: string, kind: Kind = "expense") =>
  (kind === "credit" ? CREDIT_COLORS : EXPENSE_COLORS)[category] ?? NEUTRAL_COLOR;

const eur = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const eurRounded = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const pct = new Intl.NumberFormat("fr-FR", {
  style: "percent",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** 1234.5 -> "1 234,50 €" */
export const formatEUR = (value: number) => eur.format(value);

/** 1234.5 -> "1 235 €" */
export const formatEURRounded = (value: number) => eurRounded.format(value);

/** Montant avec signe : "+12,00 €" / "−12,00 €" */
export const formatSigned = (value: number) =>
  Math.abs(value) < 0.005 ? eur.format(0) : `${value < 0 ? "−" : "+"}${eur.format(Math.abs(value))}`;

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

/** Nombre de jours du mois "yyyy-mm". */
export const daysInMonth = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m, 0).getDate();
};

/** "2026-02" -> "Février 2026" */
export const formatMonth = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  const label = new Date(y, m - 1, 1).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  return label.charAt(0).toUpperCase() + label.slice(1);
};

/** "2026-02" -> "févr." */
export const formatMonthShort = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("fr-FR", { month: "short" });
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

/** Additionne des montants par clé, trié du plus gros au plus petit. */
export function sumBy<T>(rows: T[], key: (row: T) => string, amount: (row: T) => number) {
  const map = new Map<string, number>();
  for (const row of rows) {
    const k = key(row);
    map.set(k, (map.get(k) ?? 0) + amount(row));
  }
  return Array.from(map, ([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
}
