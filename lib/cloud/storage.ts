/** Répartition de l'espace utilisé : utilisé côté serveur (calcul) et côté interface (jauge). */

export type StorageKind = "image" | "video" | "doc" | "other";

export type StorageUsage = {
  /** Octets stockés, corbeille comprise. */
  total: number;
  /** Octets des fichiers en corbeille. */
  trash: number;
  /** Nombre de fichiers hors corbeille. */
  files: number;
  /** Octets hors corbeille, par type. */
  byKind: Record<StorageKind, number>;
};

/** Couleurs validées (contraste et daltonisme) sur les fonds sombres du site. */
export const STORAGE_KINDS: { id: StorageKind; label: string; color: string }[] = [
  { id: "image", label: "Images", color: "#338ced" },
  { id: "video", label: "Vidéos", color: "#e76624" },
  { id: "doc", label: "Documents", color: "#00a888" },
  { id: "other", label: "Autres", color: "#d28e05" },
];

export const TRASH_COLOR = "#5b6390";

const DOC_EXTS = ["pdf", "txt", "md", "csv", "json", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "odp", "rtf", "pages", "numbers", "key"];

export function storageKindOf(mime: string | null | undefined, ext: string | null | undefined): StorageKind {
  const m = (mime || "").toLowerCase();
  const e = (ext || "").toLowerCase();
  if (m.startsWith("image/")) return "image";
  if (m.startsWith("video/")) return "video";
  if (
    m === "application/pdf" ||
    m.startsWith("text/") ||
    m.includes("officedocument") ||
    m.includes("opendocument") ||
    m.includes("msword") ||
    m.includes("ms-excel") ||
    m.includes("ms-powerpoint") ||
    DOC_EXTS.includes(e)
  ) {
    return "doc";
  }
  return "other";
}
