import type { Criteria } from "@/lib/appart/types";

/**
 * Sites d'annonces suivis dans Appart.
 * - buildUrl : lien de recherche entièrement filtré depuis les critères (seulement là où le format est connu) ;
 * - startUrl : page où commencer une recherche, pour ensuite coller l'adresse filtrée dans Appart.
 */
export type SiteDef = {
  id: string;
  name: string;
  initials: string;
  tagline: string;
  hosts: string[];
  startUrl: (c: Criteria) => string;
  buildUrl?: (c: Criteria) => string | null;
};

const slug = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const range = (min: number | null, max: number | null) => (min || max ? `${min ?? "min"}-${max ?? "max"}` : null);

export const SITES: SiteDef[] = [
  {
    id: "leboncoin",
    name: "Leboncoin",
    initials: "LB",
    tagline: "Beaucoup d'annonces de particuliers",
    hosts: ["leboncoin.fr"],
    startUrl: (c) => `https://www.leboncoin.fr/recherche?category=${c.project === "location" ? 10 : 9}&real_estate_type=2`,
    buildUrl: (c) => {
      if (!c.cities.length) return null;
      const p = new URLSearchParams();
      p.set("category", c.project === "location" ? "10" : "9");
      p.set("real_estate_type", "2");
      p.set("locations", c.cities.map((city) => `${city.name}_${city.postcode}`).join(","));
      const price = range(c.price_min, c.price_max);
      if (price) p.set("price", price);
      const square = range(c.surface_min, null);
      if (square) p.set("square", square);
      const rooms = range(c.rooms_min, c.rooms_max);
      if (rooms) p.set("rooms", rooms);
      return `https://www.leboncoin.fr/recherche?${p.toString().replace(/%2C/g, ",")}`;
    },
  },
  {
    id: "seloger",
    name: "SeLoger",
    initials: "SL",
    tagline: "Surtout des agences",
    hosts: ["seloger.com"],
    startUrl: () => "https://www.seloger.com/",
  },
  {
    id: "pap",
    name: "PAP",
    initials: "PA",
    tagline: "Uniquement entre particuliers",
    hosts: ["pap.fr"],
    startUrl: (c) => (c.project === "location" ? "https://www.pap.fr/" : "https://www.pap.fr/annonce/vente-appartements"),
  },
  {
    id: "bienici",
    name: "Bien'ici",
    initials: "BI",
    tagline: "Recherche sur carte",
    hosts: ["bienici.com"],
    startUrl: (c) => {
      const city = c.cities[0];
      const kind = c.project === "location" ? "location" : "achat";
      return city ? `https://www.bienici.com/recherche/${kind}/${slug(city.name)}-${city.postcode}` : `https://www.bienici.com/recherche/${kind}/france`;
    },
  },
  {
    id: "logicimmo",
    name: "Logic-Immo",
    initials: "LI",
    tagline: "Annonces d'agences",
    hosts: ["logic-immo.com"],
    startUrl: () => "https://www.logic-immo.com/",
  },
  {
    id: "jinka",
    name: "Jinka",
    initials: "JK",
    tagline: "Agrégateur d'annonces",
    hosts: ["jinka.fr"],
    startUrl: () => "https://www.jinka.fr/",
  },
  {
    id: "notaires",
    name: "Immobilier des notaires",
    initials: "NO",
    tagline: "Biens vendus par des notaires",
    hosts: ["immobilier.notaires.fr", "notaires.fr"],
    startUrl: () => "https://www.immobilier.notaires.fr/",
  },
];

export const OTHER_SITE = "autre";

export const siteById = (id: string | null | undefined) => SITES.find((s) => s.id === id) ?? null;

/** Reconnaît le site d'une adresse (null si l'adresse n'est pas valide). */
/** Premier lien http(s) d'un texte partagé (« Regarde cette annonce https://… »), ou le texte lui-même. */
export function extractUrl(raw: string): string {
  const m = raw.match(/https?:\/\/[^\s<>"']+/i);
  return (m ? m[0] : raw).trim().replace(/[).,;!?»]+$/, "");
}

export function detectSite(rawUrl: string): { site: string; host: string } | null {
  let host: string;
  try {
    host = new URL(rawUrl.trim()).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
  const match = SITES.find((s) => s.hosts.some((h) => host === h || host.endsWith(`.${h}`)));
  return { site: match?.id ?? OTHER_SITE, host };
}

export const siteName = (id: string | null | undefined, url?: string) => {
  const def = siteById(id);
  if (def) return def.name;
  if (url) {
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch {}
  }
  return "Autre site";
};
