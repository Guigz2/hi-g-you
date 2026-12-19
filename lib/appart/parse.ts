/**
 * Lecture « au mieux » d'une page d'annonce : balises Open Graph, données structurées (JSON-LD)
 * et, à défaut, motifs courants dans le titre et la description (prix, m², pièces, ville, DPE).
 * Fonctions pures : aucune requête réseau ici.
 */

export type ParsedListing = {
  title: string | null;
  image_url: string | null;
  price: number | null;
  surface: number | null;
  rooms: number | null;
  city: string | null;
  postcode: string | null;
  floor: number | null;
  dpe: string | null;
};

const decode = (s: string) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");

const clean = (s: string | null | undefined) => {
  if (!s) return null;
  const t = decode(s).replace(/\s+/g, " ").trim();
  return t || null;
};

function metaContent(html: string, key: string): string | null {
  const k = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const a = new RegExp(`<meta[^>]+(?:property|name)=["']${k}["'][^>]*content=["']([^"']*)["']`, "i").exec(html);
  if (a) return clean(a[1]);
  const b = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${k}["']`, "i").exec(html);
  return b ? clean(b[1]) : null;
}

function jsonLdObjects(html: string): Record<string, any>[] {
  const out: Record<string, any>[] = [];
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  const walk = (v: any) => {
    if (!v || typeof v !== "object") return;
    if (Array.isArray(v)) return v.forEach(walk);
    out.push(v);
    if (v["@graph"]) walk(v["@graph"]);
    for (const key of ["offers", "itemOffered", "mainEntity", "containsPlace"]) if (v[key]) walk(v[key]);
  };
  while ((m = re.exec(html))) {
    try {
      walk(JSON.parse(m[1].trim()));
    } catch {
      // JSON-LD mal formé : ignoré
    }
  }
  return out;
}

const toNumber = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const n = Number(v.replace(/[\s\u00a0\u202f]/g, "").replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }
  return null;
};

/** « 489 000 € », « 489.000€ », « 489000 € » → 489000 */
export function parsePrice(text: string): number | null {
  const re = /(\d{1,3}(?:[\s\u00a0\u202f.]\d{3})+|\d{3,7})\s?(?:€|euros?\b)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const n = Number(m[1].replace(/[\s\u00a0\u202f.]/g, ""));
    if (n >= 300) return n;
  }
  return null;
}

/** « 58 m² », « 58,5 m2 » → 58 / 58.5 */
export function parseSurface(text: string): number | null {
  const m = /(\d{1,4}(?:[.,]\d{1,2})?)\s?m(?:²|2)(?![0-9a-z])/i.exec(text);
  if (!m) return null;
  const n = Number(m[1].replace(",", "."));
  return n >= 8 && n <= 2000 ? n : null;
}

export function parseRooms(text: string): number | null {
  const m = /(\d{1,2})\s?pi[eè]ces?/i.exec(text) ?? /\b[TF](\d)\b/.exec(text);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 && n <= 20 ? n : null;
}

export function parseDpe(text: string): string | null {
  const m = /\bDPE\s*(?:[:=]|classe|class|est|de)?\s*:?\s*([A-G])\b/i.exec(text);
  return m ? m[1].toUpperCase() : null;
}

export function parseFloor(text: string): number | null {
  if (/rez[- ]de[- ]chauss[ée]e/i.test(text)) return 0;
  const m = /(\d{1,2})\s?(?:e|è|ème|eme|er|ère)\s?[ée]tage/i.exec(text);
  return m ? Number(m[1]) : null;
}

/** « Puteaux (92800) », « 92800 Puteaux » → { city, postcode } */
export function parseCity(text: string): { city: string | null; postcode: string | null } {
  const a = /([A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-öø-ÿ'’-]+(?:[ -][A-Za-zÀ-ÖØ-öø-ÿ'’-]+){0,3})\s*\((\d{5})\)/.exec(text);
  if (a) return { city: a[1].trim(), postcode: a[2] };
  const b = /\b(\d{5})\s+([A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-öø-ÿ'’-]+(?:[ -][A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-öø-ÿ'’-]+){0,3})/.exec(text);
  if (b) return { city: b[2].trim(), postcode: b[1] };
  return { city: null, postcode: null };
}

const firstImage = (v: any): string | null => {
  if (!v) return null;
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return firstImage(v[0]);
  if (typeof v === "object") return firstImage(v.url ?? v.contentUrl);
  return null;
};

export function parseListingHtml(html: string, pageUrl: string): ParsedListing {
  const head = html.slice(0, 600_000);
  const ld = jsonLdObjects(head);
  const pick = <T>(fn: (o: Record<string, any>) => T | null | undefined): T | null => {
    for (const o of ld) {
      const v = fn(o);
      if (v !== null && v !== undefined && v !== "") return v;
    }
    return null;
  };

  const ogTitle = metaContent(head, "og:title") ?? clean(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1]);
  const ogDesc = metaContent(head, "og:description") ?? metaContent(head, "description");
  const text = `${ogTitle ?? ""} · ${ogDesc ?? ""}`;

  let image = metaContent(head, "og:image") ?? metaContent(head, "twitter:image") ?? pick((o) => firstImage(o.image));
  if (image) {
    try {
      image = new URL(image, pageUrl).toString();
    } catch {
      image = null;
    }
  }

  const ldPrice = pick((o) => toNumber(o.price ?? o.offers?.price ?? o.priceSpecification?.price));
  const ldSurface = pick((o) => toNumber(o.floorSize?.value ?? o.floorSize));
  const ldRooms = pick((o) => toNumber(o.numberOfRooms?.value ?? o.numberOfRooms));
  const ldCity = pick((o) => clean(o.address?.addressLocality));
  const ldPostcode = pick((o) => clean(o.address?.postalCode));
  const where = parseCity(text);

  return {
    title: ogTitle ? ogTitle.slice(0, 200) : null,
    image_url: image && /^https?:\/\//.test(image) ? image : null,
    price: ldPrice && ldPrice >= 300 ? Math.round(ldPrice) : parsePrice(text),
    surface: ldSurface && ldSurface >= 8 ? ldSurface : parseSurface(text),
    rooms: ldRooms && ldRooms >= 1 ? Math.round(ldRooms) : parseRooms(text),
    city: ldCity ?? where.city,
    postcode: ldPostcode && /^\d{5}$/.test(ldPostcode) ? ldPostcode : where.postcode,
    floor: parseFloor(text),
    dpe: parseDpe(text),
  };
}
