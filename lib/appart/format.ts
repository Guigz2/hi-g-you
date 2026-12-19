/** Affichage des montants et surfaces d'Appart (format français). */

const nf = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

export const euro = (n: number | null | undefined) => (n || n === 0 ? `${nf.format(n)} €` : "—");

export const shortEuro = (n: number | null | undefined) => {
  if (!n && n !== 0) return "—";
  return n >= 10_000 ? `${nf1.format(n / 1000)} k€` : euro(n);
};

export const area = (n: number | null | undefined) => (n ? `${nf1.format(n)} m²` : "—");

export const pricePerM2 = (price: number | null | undefined, surface: number | null | undefined) =>
  price && surface ? Math.round(price / surface) : null;

export const ppmLabel = (price: number | null | undefined, surface: number | null | undefined) => {
  const v = pricePerM2(price, surface);
  return v ? `${nf.format(v)} €/m²` : "—";
};

/** Lit un nombre tapé librement : « 489 000 € », « 58,5 m² », « 3 » → 489000, 58.5, 3. Vide → null. */
export function readNumber(input: string): number | null {
  const cleaned = input.replace(/[^\d,.-]/g, "").replace(",", ".");
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** « 489000 » → « 489 000 » pour remplir un champ. */
export const numberField = (n: number | null | undefined) => (n || n === 0 ? nf1.format(n) : "");

export const isToday = (iso: string | null | undefined) => {
  if (!iso) return false;
  const d = new Date(iso);
  const now = new Date();
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
};

/** Résumé lisible des critères, une puce par critère renseigné (le type de projet en premier). */
export function criteriaChips(c: {
  project: "achat" | "location";
  price_min: number | null;
  price_max: number | null;
  surface_min: number | null;
  rooms_min: number | null;
  rooms_max: number | null;
  cities: { name: string }[];
}): string[] {
  const chips = [c.project === "location" ? "Location" : "Achat"];
  if (c.price_min && c.price_max) chips.push(`${shortEuro(c.price_min)} – ${shortEuro(c.price_max)}`);
  else if (c.price_max) chips.push(`≤ ${shortEuro(c.price_max)}`);
  else if (c.price_min) chips.push(`≥ ${shortEuro(c.price_min)}`);
  if (c.surface_min) chips.push(`≥ ${area(c.surface_min)}`);
  if (c.rooms_min && c.rooms_max) chips.push(c.rooms_min === c.rooms_max ? `${c.rooms_min} pièces` : `${c.rooms_min} à ${c.rooms_max} pièces`);
  else if (c.rooms_min) chips.push(`${c.rooms_min} pièces et +`);
  else if (c.rooms_max) chips.push(`≤ ${c.rooms_max} pièces`);
  if (c.cities.length) chips.push(c.cities.map((x) => x.name).join(", "));
  return chips;
}
