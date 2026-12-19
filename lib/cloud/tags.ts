/** Étiquettes : couleurs enregistrées en base (noms anglais) et leur rendu sur fond sombre. */

export type TagRef = { id: string; name: string; color: string };
export type TagWithCount = TagRef & { count: number };

export const TAG_COLORS: { id: string; label: string; hex: string }[] = [
  { id: "blue", label: "Bleu", hex: "#4c9bff" },
  { id: "green", label: "Vert", hex: "#3ccf8e" },
  { id: "red", label: "Rouge", hex: "#ff6b6b" },
  { id: "yellow", label: "Jaune", hex: "#f2c14e" },
  { id: "purple", label: "Violet", hex: "#a98bff" },
  { id: "pink", label: "Rose", hex: "#f07ab6" },
  { id: "indigo", label: "Indigo", hex: "#7c86ff" },
  { id: "gray", label: "Gris", hex: "#9aa3c7" },
];

export const tagHex = (color: string | null | undefined) => TAG_COLORS.find((c) => c.id === color)?.hex ?? "#9aa3c7";

/** Couleur proposée pour une nouvelle étiquette : la première pas encore prise. */
export function nextTagColor(existing: { color: string }[]) {
  const used = new Set(existing.map((t) => t.color));
  return (TAG_COLORS.find((c) => !used.has(c.id)) ?? TAG_COLORS[existing.length % TAG_COLORS.length]).id;
}

export const sortTags = <T extends { name: string }>(tags: T[]) =>
  [...tags].sort((a, b) => a.name.localeCompare(b.name, "fr", { sensitivity: "base" }));
