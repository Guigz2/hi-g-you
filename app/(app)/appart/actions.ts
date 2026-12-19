"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { parseListingHtml } from "@/lib/appart/parse";
import { detectSite } from "@/lib/appart/sites";
import {
  EMPTY_CRITERIA,
  STATUSES,
  type City,
  type Criteria,
  type Listing,
  type ListingInput,
  type ListingPreview,
  type ListingStatus,
  type SavedSearch,
  type SiteState,
} from "@/lib/appart/types";

const LISTING_COLS =
  "id,url,extra_urls,site,title,image_url,price,surface,rooms,city,postcode,floor,dpe,status,visit_at,note,created_at,updated_at";

/** Traduit une erreur Supabase ; une table absente veut dire que le script SQL n'a pas encore été exécuté. */
function dbError(error: { message: string; code?: string }) {
  if (error.code === "42P01" || error.code === "PGRST205" || /relation .* does not exist|could not find the table/i.test(error.message)) {
    return new Error("La base n'est pas prête pour Appart : exécute le script supabase/appart.sql dans Supabase (SQL Editor).");
  }
  return new Error(error.message);
}

async function session() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Non authentifié");
  return { supabase, userId: user.id };
}

// --- Nettoyage des saisies

const int = (v: unknown, max = 100_000_000): number | null => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n) : null;
};
const dec = (v: unknown, max = 100_000): number | null => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) && n > 0 && n <= max ? Math.round(n * 100) / 100 : null;
};
const text = (v: unknown, max = 500): string | null => {
  if (typeof v !== "string") return null;
  const t = v.trim().slice(0, max);
  return t || null;
};

function cleanUrl(raw: string): string {
  const value = (raw || "").trim();
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    throw new Error("Ce lien n'est pas une adresse valide.");
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("Le lien doit commencer par https://");
  if (value.length > 2000) throw new Error("Ce lien est trop long.");
  u.hash = "";
  return u.toString();
}

function cleanListing(input: ListingInput): Omit<ListingInput, "url"> & { url: string } {
  const status = STATUSES.some((s) => s.id === input.status) ? input.status : "gardee";
  const dpe = input.dpe && /^[A-G]$/.test(input.dpe) ? input.dpe : null;
  const postcode = input.postcode && /^\d{5}$/.test(input.postcode.trim()) ? input.postcode.trim() : null;
  let image = text(input.image_url, 2000);
  if (image && !/^https?:\/\//.test(image)) image = null;
  let visit: string | null = null;
  if (input.visit_at) {
    const d = new Date(input.visit_at);
    if (!Number.isNaN(d.getTime())) visit = d.toISOString();
  }
  const url = cleanUrl(input.url);
  return {
    url,
    site: detectSite(url)?.site ?? null,
    title: text(input.title, 200),
    image_url: image,
    price: int(input.price),
    surface: dec(input.surface),
    rooms: int(input.rooms, 50),
    city: text(input.city, 80),
    postcode,
    floor: int(input.floor, 99),
    dpe,
    status,
    visit_at: status === "visite_prevue" ? visit : null,
    note: text(input.note, 2000),
  };
}

// --- Critères, sites et recherches

export async function getHubData(): Promise<{ criteria: Criteria; sites: SiteState[]; searches: SavedSearch[] }> {
  const { supabase } = await session();
  const [c, s, q] = await Promise.all([
    supabase.from("appart_criteria").select("project,price_min,price_max,surface_min,rooms_min,rooms_max,cities").maybeSingle(),
    supabase.from("appart_sites").select("site,alert_created,last_opened_at"),
    supabase.from("appart_searches").select("id,site,label,url,created_at").order("created_at"),
  ]);
  for (const r of [c, s, q]) if (r.error) throw dbError(r.error);
  return {
    criteria: c.data ? ({ ...EMPTY_CRITERIA, ...c.data, cities: Array.isArray(c.data.cities) ? c.data.cities : [] } as Criteria) : EMPTY_CRITERIA,
    sites: (s.data || []) as SiteState[],
    searches: (q.data || []) as SavedSearch[],
  };
}

export async function getCriteria(): Promise<Criteria> {
  return (await getHubData()).criteria;
}

export async function saveCriteria(input: Criteria) {
  const { supabase, userId } = await session();
  const cities: City[] = (Array.isArray(input.cities) ? input.cities : [])
    .filter((c) => c && typeof c.name === "string" && /^\d{5}$/.test(String(c.postcode)))
    .slice(0, 20)
    .map((c) => ({ name: c.name.trim().slice(0, 80), postcode: String(c.postcode), ...(c.insee ? { insee: String(c.insee).slice(0, 5) } : {}) }));
  let priceMin = int(input.price_min);
  let priceMax = int(input.price_max);
  if (priceMin && priceMax && priceMin > priceMax) [priceMin, priceMax] = [priceMax, priceMin];
  let roomsMin = int(input.rooms_min, 20);
  let roomsMax = int(input.rooms_max, 20);
  if (roomsMin && roomsMax && roomsMin > roomsMax) [roomsMin, roomsMax] = [roomsMax, roomsMin];
  const row = {
    user_id: userId,
    project: input.project === "location" ? "location" : "achat",
    price_min: priceMin,
    price_max: priceMax,
    surface_min: int(input.surface_min, 2000),
    rooms_min: roomsMin,
    rooms_max: roomsMax,
    cities,
    updated_at: new Date().toISOString(),
  };
  const { error } = await supabase.from("appart_criteria").upsert(row, { onConflict: "user_id" });
  if (error) throw dbError(error);
  revalidatePath("/appart");
  return row;
}

export async function markSiteOpened(site: string) {
  const { supabase, userId } = await session();
  const now = new Date().toISOString();
  const { error } = await supabase
    .from("appart_sites")
    .upsert({ user_id: userId, site: site.slice(0, 40), last_opened_at: now }, { onConflict: "user_id,site" });
  if (error) throw dbError(error);
  return { site, last_opened_at: now };
}

export async function setSiteAlert(site: string, value: boolean) {
  const { supabase, userId } = await session();
  const { error } = await supabase
    .from("appart_sites")
    .upsert({ user_id: userId, site: site.slice(0, 40), alert_created: !!value }, { onConflict: "user_id,site" });
  if (error) throw dbError(error);
  return { site, alert_created: !!value };
}

export async function addSearch(input: { site: string; label: string; url: string }): Promise<SavedSearch> {
  const { supabase, userId } = await session();
  const url = cleanUrl(input.url);
  const detected = detectSite(url);
  const label = text(input.label, 80) ?? "Ma recherche";
  const site = text(input.site, 40) ?? detected?.site ?? "autre";
  const { data, error } = await supabase
    .from("appart_searches")
    .insert({ user_id: userId, site, label, url })
    .select("id,site,label,url,created_at")
    .single();
  if (error) throw dbError(error);
  revalidatePath("/appart");
  return data as SavedSearch;
}

export async function updateSearch(id: string, input: { label: string; url: string }) {
  const { supabase, userId } = await session();
  const { error } = await supabase
    .from("appart_searches")
    .update({ label: text(input.label, 80) ?? "Ma recherche", url: cleanUrl(input.url) })
    .match({ id, user_id: userId });
  if (error) throw dbError(error);
  revalidatePath("/appart");
  return { id };
}

export async function deleteSearch(id: string) {
  const { supabase, userId } = await session();
  const { error } = await supabase.from("appart_searches").delete().match({ id, user_id: userId });
  if (error) throw dbError(error);
  revalidatePath("/appart");
  return { id };
}

// --- Aperçu d'une annonce à partir de son lien

const USER_AGENT = "Mozilla/5.0 (compatible; hi-g-you-apercu/1.0; +https://hi-g-you.eguguillaume.com)";
const MAX_BYTES = 1_500_000;

function isPublicHost(u: URL) {
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (u.username || u.password) return false;
  if (u.port && u.port !== "80" && u.port !== "443") return false;
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return false;
  if (/^(127|10|0)\.|^169\.254\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\./.test(h)) return false;
  if (h === "::1" || /^f[cd][0-9a-f]{2}:/.test(h) || /^fe80:/.test(h)) return false;
  return h.includes(".");
}

/** Lit la page (adresses publiques seulement, 3 redirections, 7 s, 1,5 Mo au plus). */
async function fetchPage(rawUrl: string): Promise<{ status: number; html?: string; finalUrl: string }> {
  let current = new URL(rawUrl);
  for (let hop = 0; hop < 4; hop++) {
    if (!isPublicHost(current)) throw new Error("Adresse non autorisée.");
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7000);
    try {
      const res = await fetch(current, {
        redirect: "manual",
        signal: ctrl.signal,
        headers: { "user-agent": USER_AGENT, accept: "text/html,application/xhtml+xml", "accept-language": "fr-FR,fr;q=0.9" },
        cache: "no-store",
      });
      const location = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && location) {
        current = new URL(location, current);
        continue;
      }
      const type = res.headers.get("content-type") || "";
      if (!res.ok || !/html/i.test(type) || !res.body) return { status: res.status, finalUrl: current.toString() };
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (size < MAX_BYTES) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        chunks.push(value);
        size += value.length;
      }
      await reader.cancel().catch(() => {});
      const buf = new Uint8Array(Math.min(size, MAX_BYTES));
      let offset = 0;
      for (const c of chunks) {
        const part = c.subarray(0, Math.min(c.length, buf.length - offset));
        buf.set(part, offset);
        offset += part.length;
        if (offset >= buf.length) break;
      }
      return { status: res.status, html: new TextDecoder("utf-8").decode(buf), finalUrl: current.toString() };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("Trop de redirections.");
}

export async function previewListing(rawUrl: string): Promise<ListingPreview> {
  await session();
  const url = cleanUrl(rawUrl);
  const site = detectSite(url)?.site ?? null;
  const empty: ListingPreview = { ok: false, site, title: null, image_url: null, price: null, surface: null, rooms: null, city: null, postcode: null, floor: null, dpe: null };
  try {
    const page = await fetchPage(url);
    if (!page.html) {
      const reason =
        page.status === 403 || page.status === 429 || page.status === 401
          ? "Ce site bloque la lecture automatique de ses annonces. Complète les infos à la main."
          : page.status >= 400
            ? `La page répond « erreur ${page.status} » : l'annonce a peut-être été retirée.`
            : "Cette page ne ressemble pas à une annonce lisible.";
      return { ...empty, reason };
    }
    const parsed = parseListingHtml(page.html, page.finalUrl);
    const found = [parsed.title, parsed.price, parsed.surface, parsed.city].filter(Boolean).length;
    return { ...empty, ...parsed, site, ok: found > 0, reason: found ? undefined : "Rien de lisible sur cette page : complète les infos à la main." };
  } catch (e: any) {
    return { ...empty, reason: e?.name === "AbortError" ? "Le site n'a pas répondu à temps. Complète les infos à la main." : e?.message || "Aperçu indisponible." };
  }
}

// --- Annonces

export async function listListings(): Promise<Listing[]> {
  const { supabase } = await session();
  const { data, error } = await supabase.from("appart_listings").select(LISTING_COLS).order("created_at", { ascending: false });
  if (error) throw dbError(error);
  return (data || []) as Listing[];
}

/** Même lien déjà gardé, ou bien très ressemblant (même ville, prix à 1 % près, surface à 1 m² près). */
export async function findDuplicate(input: {
  url: string;
  price: number | null;
  surface: number | null;
  city: string | null;
  postcode: string | null;
  excludeId?: string;
}): Promise<{ kind: "same-url" | "similar"; listing: Listing } | null> {
  const { supabase } = await session();
  let url: string | null = null;
  try {
    url = cleanUrl(input.url);
  } catch {}
  if (url) {
    const [byUrl, byExtra] = await Promise.all([
      supabase.from("appart_listings").select(LISTING_COLS).eq("url", url).limit(2),
      supabase.from("appart_listings").select(LISTING_COLS).contains("extra_urls", [url]).limit(2),
    ]);
    const hit = [...(byUrl.data || []), ...(byExtra.data || [])].find((l: Listing) => l.id !== input.excludeId);
    if (hit) return { kind: "same-url", listing: hit as Listing };
  }
  const price = int(input.price);
  const surface = dec(input.surface);
  if (!price || !surface || (!input.city && !input.postcode)) return null;
  const { data, error } = await supabase
    .from("appart_listings")
    .select(LISTING_COLS)
    .gte("price", Math.floor(price * 0.99))
    .lte("price", Math.ceil(price * 1.01))
    .gte("surface", surface - 1)
    .lte("surface", surface + 1)
    .limit(10);
  if (error) throw dbError(error);
  const norm = (s: string | null) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const hit = (data || []).find(
    (l: Listing) =>
      l.id !== input.excludeId &&
      ((input.postcode && l.postcode === input.postcode) || (input.city && norm(l.city) === norm(input.city)))
  );
  return hit ? { kind: "similar", listing: hit as Listing } : null;
}

export async function addListing(input: ListingInput): Promise<Listing> {
  const { supabase, userId } = await session();
  const row = cleanListing(input);
  const { data, error } = await supabase
    .from("appart_listings")
    .insert({ ...row, user_id: userId })
    .select(LISTING_COLS)
    .single();
  if (error) {
    if (error.code === "23505") throw new Error("Cette annonce est déjà dans tes annonces.");
    throw dbError(error);
  }
  revalidatePath("/appart/annonces");
  return data as Listing;
}

export async function updateListing(id: string, input: ListingInput): Promise<Listing> {
  const { supabase, userId } = await session();
  const row = cleanListing(input);
  const { data, error } = await supabase
    .from("appart_listings")
    .update(row)
    .match({ id, user_id: userId })
    .select(LISTING_COLS)
    .single();
  if (error) {
    if (error.code === "23505") throw new Error("Une autre de tes annonces a déjà ce lien.");
    throw dbError(error);
  }
  revalidatePath("/appart/annonces");
  return data as Listing;
}

export async function setListingStatus(id: string, status: ListingStatus) {
  const { supabase, userId } = await session();
  if (!STATUSES.some((s) => s.id === status)) throw new Error("Statut inconnu.");
  const patch: Record<string, unknown> = { status };
  if (status !== "visite_prevue") patch.visit_at = null;
  const { error } = await supabase.from("appart_listings").update(patch).match({ id, user_id: userId });
  if (error) throw dbError(error);
  revalidatePath("/appart/annonces");
  return { id, status };
}

/** Rattache le lien d'un autre site à une annonce déjà gardée (même bien). */
export async function mergeListingUrl(id: string, rawUrl: string): Promise<Listing> {
  const { supabase, userId } = await session();
  const url = cleanUrl(rawUrl);
  const { data: current, error: readErr } = await supabase.from("appart_listings").select(LISTING_COLS).match({ id, user_id: userId }).maybeSingle();
  if (readErr) throw dbError(readErr);
  if (!current) throw new Error("Annonce introuvable.");
  const extra = Array.from(new Set([...(current.extra_urls || []), url])).filter((u) => u !== current.url).slice(0, 10);
  const { data, error } = await supabase.from("appart_listings").update({ extra_urls: extra }).match({ id, user_id: userId }).select(LISTING_COLS).single();
  if (error) throw dbError(error);
  revalidatePath("/appart/annonces");
  return data as Listing;
}

export async function deleteListing(id: string) {
  const { supabase, userId } = await session();
  const { error } = await supabase.from("appart_listings").delete().match({ id, user_id: userId });
  if (error) throw dbError(error);
  revalidatePath("/appart/annonces");
  return { id };
}
