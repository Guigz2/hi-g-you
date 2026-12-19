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
};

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
