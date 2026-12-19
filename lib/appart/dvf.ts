// Ventes réelles d'appartements : DVF+ open data du Cerema (données DGFiP), sans clé ni inscription.
// Module serveur : appelé uniquement depuis les actions d'Appart.
import type { MarketSale, MarketStats } from "./types";

const API_HOST = "apidf-preprod.cerema.fr";
const API = `https://${API_HOST}/dvf_opendata/mutations/`;
const WEEK = 60 * 60 * 24 * 7;
const PAGES_PER_YEAR = 4;

const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : null;
};

const ord = (n: number) => (n === 1 ? "1er" : `${n}e`);

/**
 * Code de commune utilisé par DVF. Paris, Lyon et Marseille n'y existent que par arrondissement :
 * on le déduit du code postal (75015 → 75115, 69003 → 69383, 13008 → 13208).
 */
export function dvfPlace(insee: string | null, postcode: string | null, name: string | null): { code: string; name: string } | null {
  const cp = postcode && /^\d{5}$/.test(postcode) ? postcode : null;
  if (cp && (/^750(0[1-9]|1\d|20)$/.test(cp) || cp === "75116")) {
    const n = Number(cp.slice(3));
    return { code: `751${String(n).padStart(2, "0")}`, name: `Paris ${ord(n)}` };
  }
  if (cp && /^6900[1-9]$/.test(cp)) return { code: `6938${cp[4]}`, name: `Lyon ${ord(Number(cp[4]))}` };
  if (cp && /^130(0[1-9]|1[0-6])$/.test(cp)) {
    const n = Number(cp.slice(3));
    return { code: `132${String(n).padStart(2, "0")}`, name: `Marseille ${ord(n)}` };
  }
  if (insee && /^(\d{5}|2[AB]\d{3})$/.test(insee)) return { code: insee, name: name || insee };
  return null;
}

const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Retrouve le code INSEE d'une commune à partir de son code postal et/ou de son nom (API publique geo.api.gouv.fr). */
export async function resolveCommune(postcode: string | null, city: string | null): Promise<{ insee: string; name: string } | null> {
  const params = new URLSearchParams({ fields: "nom,code", format: "json" });
  if (postcode && /^\d{5}$/.test(postcode)) params.set("codePostal", postcode);
  else if (city) {
    params.set("nom", city);
    params.set("boost", "population");
    params.set("limit", "5");
  } else return null;
  const res = await fetch(`https://geo.api.gouv.fr/communes?${params}`, { next: { revalidate: WEEK * 4 }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) return null;
  const list = (await res.json()) as { nom: string; code: string }[];
  if (!list.length) return null;
  const wanted = city ? normalize(city) : "";
  const hit = (wanted && list.find((c) => normalize(c.nom) === wanted)) || (wanted && list.find((c) => normalize(c.nom).startsWith(wanted))) || list[0];
  return { insee: hit.code, name: hit.nom };
}

/** Une mutation DVF+ ne compte que si c'est la vente d'un seul appartement ancien, sans maison ni local d'activité. */
function toSale(r: Record<string, unknown>): MarketSale | null {
  if (r.libnatmut && r.libnatmut !== "Vente") return null;
  if (r.vefa === true || r.vefa === "true") return null;
  const type = String(r.codtypbien ?? "");
  if (type && !type.startsWith("121")) return null;
  if (r.nblocapt != null && num(r.nblocapt) !== 1) return null;
  if ((num(r.nblocmai) ?? 0) > 0 || (num(r.nblocact) ?? 0) > 0) return null;
  if (Array.isArray(r.l_codinsee) && r.l_codinsee.length > 1) return null;
  const price = num(r.valeurfonc);
  const surface = num(r.sbati);
  if (!price || !surface || surface < 9 || surface > 400) return null;
  const ppm = price / surface;
  if (ppm < 500 || ppm > 30000) return null;
  const date = String(r.datemut ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  let rooms: number | null = null;
  for (let k = 1; k <= 5; k++) if (num(r[`nbapt${k}pp`]) === 1) rooms = k;
  return { date, price: Math.round(price), surface: Math.round(surface * 10) / 10, ppm: Math.round(ppm), rooms };
}

/** Une année de ventes, page par page (500 par page). Au-delà de PAGES_PER_YEAR pages, l'échantillon suffit pour une médiane. */
async function fetchYear(code: string, year: number, withType = true): Promise<MarketSale[]> {
  const sales: MarketSale[] = [];
  const first = new URL(API);
  const params = new URLSearchParams({ code_insee: code, anneemut_min: String(year), anneemut_max: String(year), page_size: "500" });
  if (withType) params.set("codtypbien", "121");
  first.search = params.toString();
  let next: URL | null = first;
  for (let page = 0; next && page < PAGES_PER_YEAR; page++) {
    const res: Response = await fetch(next, { headers: { accept: "application/json" }, next: { revalidate: WEEK }, signal: AbortSignal.timeout(20000) });
    if (res.status === 400 && page === 0 && withType) return fetchYear(code, year, false);
    if (!res.ok) throw new Error(`Le service des ventes immobilières a répondu « erreur ${res.status} ».`);
    const json = (await res.json()) as { results?: Record<string, unknown>[]; next?: string | null };
    for (const r of json.results ?? []) {
      const s = toSale(r);
      if (s) sales.push(s);
    }
    next = null;
    if (json.next) {
      const u = new URL(json.next);
      if (u.hostname === API_HOST) {
        u.protocol = "https:";
        next = u;
      }
    }
  }
  return sales;
}

/** Les 4 dernières années (la plus récente est souvent partielle : DVF est publié avec environ 6 mois de retard). */
async function fetchSales(code: string): Promise<MarketSale[]> {
  const y = new Date().getUTCFullYear();
  const years = await Promise.all([y, y - 1, y - 2, y - 3].map((year) => fetchYear(code, year)));
  return years.flat();
}

function quantile(sorted: number[], q: number) {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return Math.round(sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo));
}

const medianOf = (values: number[]) => quantile([...values].sort((a, b) => a - b), 0.5);

const shiftMonths = (iso: string, months: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
};

export function computeStats(code: string, name: string, all: MarketSale[]): MarketStats | null {
  if (all.length < 5) return null;
  const sales = [...all].sort((a, b) => b.date.localeCompare(a.date));
  const to = sales[0].date;
  const from12 = shiftMonths(to, -12);
  const last12 = sales.filter((s) => s.date > from12);
  const months: 12 | 24 = last12.length >= 20 ? 12 : 24;
  const from = months === 12 ? from12 : shiftMonths(to, -24);
  const period = months === 12 ? last12 : sales.filter((s) => s.date > from);
  if (period.length < 5) return null;
  const ppms = period.map((s) => s.ppm).sort((a, b) => a - b);
  const prev = months === 12 ? sales.filter((s) => s.date <= from12 && s.date > shiftMonths(to, -24)) : [];

  const bySemester = new Map<string, number[]>();
  for (const s of sales) {
    const key = `${s.date.slice(0, 4)}-${Number(s.date.slice(5, 7)) <= 6 ? 1 : 2}`;
    bySemester.set(key, [...(bySemester.get(key) ?? []), s.ppm]);
  }
  const semesters = [...bySemester.entries()]
    .filter(([, v]) => v.length >= 8)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => ({ label: `S${k.slice(5)} ${k.slice(0, 4)}`, median: medianOf(v), count: v.length }));

  const byRooms = [1, 2, 3, 4, 5].map((rooms) => {
    const v = period.filter((s) => s.rooms === rooms).map((s) => s.ppm);
    return { rooms, median: v.length >= 5 ? medianOf(v) : null, count: v.length };
  });

  return {
    code,
    name,
    from,
    to,
    months,
    count: period.length,
    median: quantile(ppms, 0.5),
    q1: quantile(ppms, 0.25),
    q3: quantile(ppms, 0.75),
    prevMedian: prev.length >= 20 ? medianOf(prev.map((s) => s.ppm)) : null,
    semesters,
    byRooms,
    sales: period.slice(0, 150),
  };
}

// Petit cache en mémoire en plus du cache HTTP de Next : les chiffres ne changent que deux fois par an.
const memo = new Map<string, { at: number; value: MarketStats | null }>();

export async function marketFor(code: string, name: string): Promise<MarketStats | null> {
  const hit = memo.get(code);
  if (hit && Date.now() - hit.at < 12 * 3600_000) return hit.value;
  const value = computeStats(code, name, await fetchSales(code));
  memo.set(code, { at: Date.now(), value });
  return value;
}
