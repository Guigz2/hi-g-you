import { File, FileText, Film, Image as ImageIcon, Music, type LucideIcon } from "lucide-react";
import type { TagRef } from "@/lib/cloud/tags";

export type CloudFile = {
  id: string;
  name: string;
  ext: string;
  mime: string;
  size: number;
  storage_path?: string;
  folder_id?: string | null;
  folder_path?: string | null;
  tags?: TagRef[];
  created_at?: string | null;
  updated_at?: string | null;
  is_favorite?: boolean;
  trashed_at?: string | null;
};

export type CloudFolder = {
  id: string;
  name: string;
  path: string;
  parent_id?: string | null;
  color?: string | null;
  is_favorite?: boolean;
  trashed_at?: string | null;
};

export type TypeFilter = "all" | "image" | "pdf" | "video" | "audio";

export const TYPE_FILTERS: { id: TypeFilter; label: string; mimePrefix: string | null }[] = [
  { id: "all", label: "Tout", mimePrefix: null },
  { id: "image", label: "Images", mimePrefix: "image/" },
  { id: "pdf", label: "PDF", mimePrefix: "application/pdf" },
  { id: "video", label: "Vidéos", mimePrefix: "video/" },
  { id: "audio", label: "Audio", mimePrefix: "audio/" },
];

export const matchesType = (file: Pick<CloudFile, "mime" | "ext">, filter: TypeFilter) => {
  const mime = (file.mime || "").toLowerCase();
  switch (filter) {
    case "image":
      return mime.startsWith("image/");
    case "pdf":
      return mime === "application/pdf" || file.ext === "pdf";
    case "video":
      return mime.startsWith("video/");
    case "audio":
      return mime.startsWith("audio/");
    default:
      return true;
  }
};

export const isImage = (file: Pick<CloudFile, "mime">) => (file.mime || "").startsWith("image/");
export const isPdf = (file: Pick<CloudFile, "mime" | "ext">) => file.mime === "application/pdf" || file.ext === "pdf";
export const isVideo = (file: Pick<CloudFile, "mime">) => (file.mime || "").startsWith("video/");
export const isAudio = (file: Pick<CloudFile, "mime">) => (file.mime || "").startsWith("audio/");
const TEXT_EXTS = ["txt", "md", "csv", "json", "log", "xml", "yml", "yaml", "ini", "tsv"];
export const isText = (file: Pick<CloudFile, "mime" | "ext">) =>
  (file.mime || "").startsWith("text/") || file.mime === "application/json" || TEXT_EXTS.includes((file.ext || "").toLowerCase());

/** Type d'aperçu possible dans le navigateur, ou null. */
export function previewKind(file: Pick<CloudFile, "mime" | "ext">): "image" | "pdf" | "video" | "audio" | "text" | null {
  if (isImage(file)) return "image";
  if (isPdf(file)) return "pdf";
  if (isVideo(file)) return "video";
  if (isAudio(file)) return "audio";
  if (isText(file)) return "text";
  return null;
}

/** Icône et teinte de vignette selon le type de fichier. */
export function fileKind(file: Pick<CloudFile, "mime" | "ext">): { label: string; icon: LucideIcon; tint: string; ink: string } {
  const mime = (file.mime || "").toLowerCase();
  if (mime.startsWith("image/")) return { label: "Image", icon: ImageIcon, tint: "#1d2a52", ink: "#7fb4ff" };
  if (mime.startsWith("video/")) return { label: "Vidéo", icon: Film, tint: "#3a2236", ink: "#f39bc0" };
  if (mime.startsWith("audio/")) return { label: "Audio", icon: Music, tint: "#2f2a1a", ink: "#f0c060" };
  if (isPdf(file)) return { label: "PDF", icon: FileText, tint: "#3a1f24", ink: "#ff9a9a" };
  if (isText(file)) {
    return { label: "Texte", icon: FileText, tint: "#17302e", ink: "#5fd6bf" };
  }
  return { label: (file.ext || "Fichier").toUpperCase(), icon: File, tint: "#232948", ink: "#a3abcc" };
}

/** 2048 -> "2 Ko" ; 3 500 000 -> "3,3 Mo" */
export function formatSize(bytes: number) {
  const fmt = (n: number, digits: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: digits });
  if (!Number.isFinite(bytes) || bytes < 1024) return `${Math.max(0, Math.round(bytes || 0))} o`;
  if (bytes < 1024 ** 2) return `${fmt(bytes / 1024, 0)} Ko`;
  if (bytes < 1024 ** 3) return `${fmt(bytes / 1024 ** 2, 1)} Mo`;
  return `${fmt(bytes / 1024 ** 3, 2)} Go`;
}

/** "/Documents/Banque" -> "Mon Drive › Documents › Banque" */
export const formatLocation = (path: string | null | undefined) =>
  ["Mon Drive", ...(path ?? "/").split("/").filter(Boolean)].join(" › ");

/** Couleurs proposées pour les dossiers (déjà utilisées par l'ancienne interface). */
export const FOLDER_COLORS: { name: string; value: string | null }[] = [
  { name: "Par défaut", value: null },
  { name: "Rouge", value: "#ef4444" },
  { name: "Orange", value: "#f97316" },
  { name: "Jaune", value: "#eab308" },
  { name: "Vert", value: "#22c55e" },
  { name: "Bleu", value: "#3b82f6" },
  { name: "Violet", value: "#a855f7" },
  { name: "Rose", value: "#ec4899" },
];

export const DEFAULT_FOLDER_COLOR = "#7f9fd8";
