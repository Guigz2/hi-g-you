/** Dates du Cloud : affichage relatif, regroupement de Récents et délai de la corbeille. */

/** Les éléments de la corbeille sont effacés définitivement après ce délai. */
export const TRASH_RETENTION_DAYS = 30;

const DAY = 86_400_000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

const time = (d: Date) => d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

/** « à l'instant », « il y a 5 min », « il y a 3 h », « hier à 14:05 », « 12 déc. », « 12 déc. 2025 ». */
export function formatRelative(iso: string | null | undefined, now = new Date()) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const diff = now.getTime() - d.getTime();
  if (diff < 60_000) return "à l'instant";
  if (diff < 3_600_000) return `il y a ${Math.floor(diff / 60_000)} min`;
  const days = Math.round((startOfDay(now) - startOfDay(d)) / DAY);
  if (days === 0) return `il y a ${Math.floor(diff / 3_600_000)} h`;
  if (days === 1) return `hier à ${time(d)}`;
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
}

/** « 12 déc. 2026 à 14:05 » */
export function formatDateTime(iso: string | null | undefined) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return `${d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })} à ${time(d)}`;
}

export const RECENCY_GROUPS = ["Aujourd'hui", "Hier", "Cette semaine", "Ce mois-ci", "Plus ancien"] as const;
export type RecencyGroup = (typeof RECENCY_GROUPS)[number];

export function recencyGroup(iso: string | null | undefined, now = new Date()): RecencyGroup {
  if (!iso) return "Plus ancien";
  const days = Math.round((startOfDay(now) - startOfDay(new Date(iso))) / DAY);
  if (days <= 0) return "Aujourd'hui";
  if (days === 1) return "Hier";
  if (days < 7) return "Cette semaine";
  if (days < 31) return "Ce mois-ci";
  return "Plus ancien";
}

/** Jours restants avant l'effacement définitif d'un élément de la corbeille (0 = au prochain passage). */
export function trashDaysLeft(trashedAt: string | null | undefined, now = new Date()) {
  if (!trashedAt) return TRASH_RETENTION_DAYS;
  const left = TRASH_RETENTION_DAYS - (now.getTime() - new Date(trashedAt).getTime()) / DAY;
  return Math.max(0, Math.ceil(left));
}
