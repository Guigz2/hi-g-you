/** Types partagés entre les actions serveur et l'interface d'Appart. */

export type City = { name: string; postcode: string; insee?: string };

export type Criteria = {
  project: "achat" | "location";
  price_min: number | null;
  price_max: number | null;
  surface_min: number | null;
  rooms_min: number | null;
  rooms_max: number | null;
  cities: City[];
};

export const EMPTY_CRITERIA: Criteria = {
  project: "achat",
  price_min: null,
  price_max: null,
  surface_min: null,
  rooms_min: null,
  rooms_max: null,
  cities: [],
};

export type SiteState = { site: string; alert_created: boolean; last_opened_at: string | null };

export type SavedSearch = { id: string; site: string; label: string; url: string; created_at: string };

export type ListingStatus = "gardee" | "a_visiter" | "visite_prevue" | "offre" | "ecartee";

export const STATUSES: { id: ListingStatus; label: string; bg: string; ink: string }[] = [
  { id: "gardee", label: "Gardée", bg: "#12344a", ink: "#7fe9ff" },
  { id: "a_visiter", label: "À visiter", bg: "#3a3420", ink: "#f2c14e" },
  { id: "visite_prevue", label: "Visite prévue", bg: "#2a2450", ink: "#d6c8ff" },
  { id: "offre", label: "Offre faite", bg: "#173a2c", ink: "#9fe7a0" },
  { id: "ecartee", label: "Écartée", bg: "#2a2f4a", ink: "#a3abcc" },
];

export const statusOf = (id: string) => STATUSES.find((s) => s.id === id) ?? STATUSES[0];

export type Listing = {
  id: string;
  url: string;
  extra_urls: string[];
  site: string | null;
  title: string | null;
  image_url: string | null;
  price: number | null;
  surface: number | null;
  rooms: number | null;
  city: string | null;
  postcode: string | null;
  floor: number | null;
  dpe: string | null;
  status: ListingStatus;
  visit_at: string | null;
  note: string | null;
  created_at: string;
  updated_at: string;
  /** Dernière vérification du lien (null tant que la vérification n'a jamais tourné). */
  check_state: CheckState | null;
  checked_at: string | null;
  /** Prix lu sur la page lors de la dernière vérification, quand le site le laisse lire. */
  checked_price: number | null;
};

/** ok : l'annonce répond ; gone : retirée ; blocked : le site refuse la lecture automatique ; error : pas de réponse. */
export type CheckState = "ok" | "gone" | "blocked" | "error";

/** Champs saisis ou repris de l'annonce, à l'ajout comme à la modification. */
export type ListingInput = {
  url: string;
  site: string | null;
  title: string | null;
  image_url: string | null;
  price: number | null;
  surface: number | null;
  rooms: number | null;
  city: string | null;
  postcode: string | null;
  floor: number | null;
  dpe: string | null;
  status: ListingStatus;
  visit_at: string | null;
  note: string | null;
};

/** Ce que l'aperçu automatique a pu lire sur la page de l'annonce. */
export type ListingPreview = {
  ok: boolean;
  reason?: string;
  site: string | null;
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

/** Une vente réelle (DVF) : un appartement ancien vendu seul. */
export type MarketSale = { date: string; price: number; surface: number; ppm: number; rooms: number | null };

/** Prix au m² des ventes d'appartements anciens d'une commune (ou d'un arrondissement). */
export type MarketStats = {
  code: string;
  name: string;
  /** Période retenue pour la médiane : les 12 derniers mois connus, ou 24 s'il y a trop peu de ventes. */
  from: string;
  to: string;
  months: 12 | 24;
  count: number;
  median: number;
  q1: number;
  q3: number;
  /** Médiane des 12 mois précédents, pour l'évolution sur un an (null si trop peu de ventes). */
  prevMedian: number | null;
  semesters: { label: string; median: number; count: number }[];
  /** 1 à 5 pièces (5 = 5 pièces et plus) ; médiane null sous 5 ventes. */
  byRooms: { rooms: number; median: number | null; count: number }[];
  /** Ventes de la période, les plus récentes d'abord (150 au plus). */
  sales: MarketSale[];
};
