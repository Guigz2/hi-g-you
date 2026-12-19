import type { Listing, MarketStats } from "./types";

const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

/** « juil. 2025 – juin 2026 » */
export function periodLabel(m: Pick<MarketStats, "from" | "to">) {
  const f = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
  return `${f(m.from)} – ${f(m.to)}`;
}

export const monthLabel = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

export const roomsLabel = (rooms: number) => (rooms >= 5 ? "5 pièces et +" : rooms === 1 ? "1 pièce" : `${rooms} pièces`);

/** Clé de lieu d'une annonce (code postal + ville) pour regrouper les appels au marché. */
export const placeKey = (l: Pick<Listing, "postcode" | "city">) => (l.postcode || l.city ? `${l.postcode ?? ""}|${(l.city ?? "").trim().toLowerCase()}` : null);

export type MarketGap = { gap: number; median: number; scope: string; count: number; place: string; period: string };

/**
 * Écart du prix au m² de l'annonce à la médiane des ventes : même nombre de pièces quand il y a
 * au moins 10 ventes comparables, sinon tous les appartements de la commune.
 */
export function marketGap(l: Pick<Listing, "price" | "surface" | "rooms">, m: MarketStats): MarketGap | null {
  if (!l.price || !l.surface) return null;
  const ppm = l.price / l.surface;
  const byRooms = l.rooms ? m.byRooms.find((b) => b.rooms === Math.min(l.rooms!, 5)) : null;
  const ref =
    byRooms?.median && byRooms.count >= 10
      ? { median: byRooms.median, scope: `appartements ${byRooms.rooms === 1 ? "d'1 pièce" : `de ${roomsLabel(byRooms.rooms)}`}`, count: byRooms.count }
      : { median: m.median, scope: "appartements", count: m.count };
  return { gap: (ppm - ref.median) / ref.median, ...ref, place: m.name, period: periodLabel(m) };
}

/** « −6 % », « +12 % », « ≈ » sous 3 % d'écart. */
export function gapShort(gap: number) {
  if (Math.abs(gap) < 0.03) return "≈ marché";
  const pct = Math.round(Math.abs(gap) * 100);
  return `${gap < 0 ? "−" : "+"}${pct} %`;
}

/** Couleur du texte : sous le marché = bonne affaire (vert), au-dessus = à négocier (ambre). */
export const gapInk = (gap: number) => (Math.abs(gap) < 0.03 ? "text-budget-soft" : gap < 0 ? "text-[#9fe7a0]" : "text-[#f2c14e]");

export function gapSentence(g: MarketGap) {
  const pct = Math.round(Math.abs(g.gap) * 100);
  const where = Math.abs(g.gap) < 0.03 ? "dans la médiane" : `${pct} % ${g.gap < 0 ? "sous" : "au-dessus de"} la médiane`;
  return `${where} des ${g.scope} vendus à ${g.place} (${g.median.toLocaleString("fr-FR")} €/m², ${g.count} ventes, ${g.period})`;
}
