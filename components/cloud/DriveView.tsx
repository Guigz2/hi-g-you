"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  FolderClosed,
  FolderInput,
  FolderOpen,
  FolderPlus,
  LayoutGrid,
  Link2,
  List,
  Palette,
  Pencil,
  Plus,
  Search,
  Star,
  Tag,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { STORAGE_BUCKET } from "@/lib/storage/config";
import {
  assignTagToFiles,
  createFolder,
  createTag,
  deleteTag,
  getDownloadUrl,
  getFolderBreadcrumb,
  getStorageUsage,
  listAllFolders,
  listFavorites,
  listFilesByTag,
  listFolder,
  listRecentFiles,
  listTags,
  removeTagFromFiles,
  moveFile,
  moveFolder,
  renameFile,
  renameFolder,
  searchFiles,
  setFavorite,
  setFolderColor,
  trashMultipleFiles,
  trashMultipleFolders,
  updateTag,
} from "@/app/(app)/cloud/actions";
import {
  DEFAULT_FOLDER_COLOR,
  FOLDER_COLORS,
  TYPE_FILTERS,
  fileKind,
  formatLocation,
  formatSize,
  isImage,
  matchesType,
  type CloudFile,
  type CloudFolder,
  type TypeFilter,
} from "@/lib/cloud/files";
import { useUploads } from "@/lib/cloud/useUploads";
import { notifyCloudChanged } from "@/lib/cloud/events";
import { TAG_COLORS, nextTagColor, sortTags, tagHex, type TagRef } from "@/lib/cloud/tags";
import type { StorageUsage } from "@/lib/cloud/storage";
import { RECENCY_GROUPS, formatDateTime, formatRelative, recencyGroup } from "@/lib/cloud/dates";
import { errorBoxClass, fieldClass, primaryButtonClass, secondaryButtonClass } from "@/components/budget/ui";
import { ConfirmDialog, Dialog, PromptDialog } from "@/components/cloud/Dialog";
import TagPicker, { type TagState } from "@/components/cloud/TagPicker";
import ShareDialog, { type ShareLink } from "@/components/cloud/ShareDialog";
import StorageGauge from "@/components/cloud/StorageGauge";
import MoveDialog from "@/components/cloud/MoveDialog";
import DetailsPanel from "@/components/cloud/DetailsPanel";
import UploadTray from "@/components/cloud/UploadTray";
import ItemMenu, { type MenuAction } from "@/components/cloud/ItemMenu";

type Crumb = { id: string | null; name: string };
type Target = { id: string | null; path: string };
/** "f:<id>" pour un fichier, "d:<id>" pour un dossier. */
type Key = string;
type SortBy = "name" | "size" | "type" | "date";
type PromptState =
  | null
  | { kind: "new" }
  | { kind: "rename-file"; id: string; name: string }
  | { kind: "rename-folder"; id: string; name: string }
  | { kind: "rename-tag"; id: string; name: string };

const DRAG_MIME = "application/x-hi-g-you-cloud";
const fileKey = (id: string) => `f:${id}`;
const folderKey = (id: string) => `d:${id}`;
const idsOf = (keys: Key[], prefix: "f" | "d") => keys.filter((k) => k.startsWith(`${prefix}:`)).map((k) => k.slice(2));
const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;
const changedAt = (f: CloudFile) => f.updated_at ?? f.created_at ?? null;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const reveal = "opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100";
const barButton =
  "inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-budget-strong transition-colors hover:bg-budget-hover focus-visible:outline-2 focus-visible:outline-budget-accent";

/**
 * Vue principale du Cloud.
 * - mode « drive » : un dossier (/cloud?dossier=…) ou une étiquette (/cloud?tag=…) ;
 * - « recents » et « favorites » : collections de fichiers venant de tous les dossiers.
 */
export default function DriveView({ mode = "drive" }: { mode?: "drive" | "recents" | "favorites" }) {
  const router = useRouter();
  const params = useSearchParams();
  const folderId = mode === "drive" ? params.get("dossier") : null;
  /** Vue « fichiers d'une étiquette » (/cloud?tag=…), tous dossiers confondus. */
  const tagId = mode === "drive" && !folderId ? params.get("tag") : null;
  const tagMode = tagId !== null;
  const collection: "tag" | "recents" | "favorites" | null = mode === "recents" ? "recents" : mode === "favorites" ? "favorites" : tagMode ? "tag" : null;
  const collectionMode = collection !== null;
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);

  const [folders, setFolders] = useState<CloudFolder[]>([]);
  const [files, setFiles] = useState<CloudFile[]>([]);
  const [crumbs, setCrumbs] = useState<Crumb[]>([{ id: null, name: "Mon Drive" }]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});

  const [view, setView] = useState<"grid" | "list">("grid");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [sortBy, setSortBy] = useState<SortBy>("name");

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ files: CloudFile[]; folders: CloudFolder[] } | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchNonce, setSearchNonce] = useState(0);
  const searchSeq = useRef(0);
  const allFoldersCache = useRef<CloudFolder[] | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const [selection, setSelection] = useState<Set<Key>>(new Set());
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<PromptState>(null);
  const [confirmTrash, setConfirmTrash] = useState<Key[] | null>(null);
  const [moveKeys, setMoveKeys] = useState<Key[] | null>(null);
  const [colorOpen, setColorOpen] = useState(false);
  const [fileDragOver, setFileDragOver] = useState(false);
  const [dropToken, setDropToken] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const [currentTag, setCurrentTag] = useState<TagRef | null>(null);
  const [allTags, setAllTags] = useState<TagRef[]>([]);
  const [tagPickerOpen, setTagPickerOpen] = useState(false);
  const tagPickerRef = useRef<HTMLDivElement>(null);
  const [tagColorOpen, setTagColorOpen] = useState(false);
  const [confirmDeleteTag, setConfirmDeleteTag] = useState(false);
  const [shareLinks, setShareLinks] = useState<Record<string, ShareLink>>({});
  const [shareId, setShareId] = useState<string | null>(null);
  const [usage, setUsage] = useState<StorageUsage | null>(null);

  const searchMode = results !== null || query.trim() !== "";
  const currentName = crumbs[crumbs.length - 1]?.name ?? "Mon Drive";
  const crumbPath = (index: number) => (index === 0 ? "/" : "/" + crumbs.slice(1, index + 1).map((c) => c.name).join("/"));
  const currentPath = crumbPath(crumbs.length - 1);

  // --- Chargement du dossier courant
  const load = useCallback(
    async (quiet = false) => {
      if (!quiet) setLoading(true);
      setError(null);
      try {
        if (mode === "recents") {
          const list = await listRecentFiles();
          setCurrentTag(null);
          setFolders([]);
          setFiles(list as CloudFile[]);
          setCrumbs([{ id: null, name: "Mon Drive" }]);
          return;
        }
        if (mode === "favorites") {
          const res = await listFavorites();
          setCurrentTag(null);
          setFolders(res.folders as CloudFolder[]);
          setFiles(res.files as CloudFile[]);
          setCrumbs([{ id: null, name: "Mon Drive" }]);
          return;
        }
        if (tagId) {
          const res = await listFilesByTag(tagId);
          setCurrentTag(res.tag as TagRef);
          setFolders([]);
          setFiles(res.files as CloudFile[]);
          setCrumbs([{ id: null, name: "Mon Drive" }]);
          return;
        }
        const [data, bc] = await Promise.all([
          listFolder(folderId),
          folderId ? getFolderBreadcrumb(folderId) : Promise.resolve([{ id: null, name: "Mon Drive" }]),
        ]);
        setCurrentTag(null);
        setFolders(data.folders as CloudFolder[]);
        setFiles(data.files as CloudFile[]);
        setCrumbs(bc.length ? bc : [{ id: null, name: "Mon Drive" }]);
      } catch (e: any) {
        setError(e?.message ?? (tagId ? "Impossible de charger cette étiquette." : "Impossible de charger le dossier."));
      } finally {
        setLoading(false);
      }
    },
    [mode, folderId, tagId]
  );

  useEffect(() => {
    setSelection(new Set());
    setDetailsId(null);
    void load();
  }, [load]);

  const refresh = useCallback(() => {
    allFoldersCache.current = null;
    setSearchNonce((n) => n + 1);
    void load(true);
    notifyCloudChanged();
  }, [load]);

  const loadTags = useCallback(() => {
    listTags()
      .then((t) => setAllTags(sortTags(t as TagRef[])))
      .catch(() => {});
  }, []);
  useEffect(loadTags, [loadTags]);

  // Jauge d'espace sous Mon Drive sur tablette et téléphone (la barre latérale l'affiche sur grand écran).
  const atRoot = mode === "drive" && !folderId && !tagMode;
  useEffect(() => {
    if (!atRoot || window.matchMedia("(min-width: 1024px)").matches) return;
    getStorageUsage()
      .then(setUsage)
      .catch(() => {});
  }, [atRoot, files]);

  // --- Préférence grille / liste
  useEffect(() => {
    try {
      const saved = localStorage.getItem("cloud:view");
      if (saved === "grid" || saved === "list") setView(saved);
    } catch {}
  }, []);
  const changeView = (v: "grid" | "list") => {
    setView(v);
    try {
      localStorage.setItem("cloud:view", v);
    } catch {}
  };

  // --- Raccourci ⌘K / Ctrl+K vers la recherche
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  // --- Recherche globale (fichiers de tous les dossiers + noms de dossiers)
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    const seq = ++searchSeq.current;
    const t = setTimeout(async () => {
      try {
        const mimePrefix = TYPE_FILTERS.find((f) => f.id === typeFilter)?.mimePrefix ?? null;
        const [found, all] = await Promise.all([
          searchFiles({ q, mimePrefix, limit: 100 }),
          allFoldersCache.current ? Promise.resolve(allFoldersCache.current) : listAllFolders(),
        ]);
        if (seq !== searchSeq.current) return;
        allFoldersCache.current = all as CloudFolder[];
        const lq = q.toLowerCase();
        setResults({
          files: found as CloudFile[],
          folders: typeFilter === "all" ? (all as CloudFolder[]).filter((f) => f.name.toLowerCase().includes(lq)).slice(0, 20) : [],
        });
      } catch (e: any) {
        if (seq === searchSeq.current) setError(e?.message ?? "La recherche a échoué.");
      } finally {
        if (seq === searchSeq.current) setSearching(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [query, typeFilter, searchNonce]);

  // --- Miniatures des images (URL signées, en une requête)
  useEffect(() => {
    const images = [...files, ...(results?.files ?? [])].filter((f) => isImage(f) && f.storage_path && !thumbs[f.id]);
    if (!images.length) return;
    let cancelled = false;
    supabase.storage
      .from(STORAGE_BUCKET)
      .createSignedUrls(
        images.map((f) => f.storage_path!),
        3600
      )
      .then(({ data }) => {
        if (cancelled || !data) return;
        const next: Record<string, string> = {};
        data.forEach((d, i) => {
          if (d.signedUrl) next[images[i].id] = d.signedUrl;
        });
        setThumbs((prev) => ({ ...prev, ...next }));
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [files, results, supabase]);

  // --- Imports
  const uploads = useUploads(
    useCallback(
      (uploadedTo: string | null) => {
        if (!collectionMode && (uploadedTo ?? null) === (folderId ?? null)) void load(true);
        notifyCloudChanged();
      },
      [folderId, collectionMode, load]
    )
  );

  // --- Accès aux éléments
  const findFile = (id: string) => files.find((f) => f.id === id) ?? results?.files.find((f) => f.id === id) ?? null;
  const findFolder = (id: string) =>
    folders.find((f) => f.id === id) ??
    results?.folders.find((f) => f.id === id) ??
    allFoldersCache.current?.find((f) => f.id === id) ??
    null;
  const nameOf = (key: Key) => (key.startsWith("f:") ? findFile(key.slice(2))?.name : findFolder(key.slice(2))?.name) ?? "élément";

  const openFolder = (id: string | null) => {
    setQuery("");
    router.push(id ? `/cloud?dossier=${id}` : "/cloud");
  };

  // --- Tri et filtre
  const collator = useMemo(() => new Intl.Collator("fr", { numeric: true, sensitivity: "base" }), []);
  const sortedFolders = useMemo(() => [...folders].sort((a, b) => collator.compare(a.name, b.name)), [folders, collator]);
  const effectiveSort: SortBy = collection === "recents" ? "date" : sortBy;
  const visibleFiles = useMemo(() => {
    const list = files.filter((f) => matchesType(f, typeFilter));
    return list.sort((a, b) => {
      if (effectiveSort === "date") return (changedAt(b) ?? "").localeCompare(changedAt(a) ?? "") || collator.compare(a.name, b.name);
      if (effectiveSort === "size") return b.size - a.size;
      if (effectiveSort === "type") return collator.compare(fileKind(a).label, fileKind(b).label) || collator.compare(a.name, b.name);
      return collator.compare(a.name, b.name);
    });
  }, [files, typeFilter, effectiveSort, collator]);

  // --- Sélection
  const toggle = (key: Key) =>
    setSelection((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const selected = Array.from(selection);
  const selectedFileIds = idsOf(selected, "f");
  const selectedFolderIds = idsOf(selected, "d");
  const selectionActive = selection.size > 0;

  // --- Étiquettes
  const patchFileTags = (ids: string[], fn: (tags: TagRef[]) => TagRef[]) => {
    const apply = (list: CloudFile[]) => list.map((f) => (ids.includes(f.id) ? { ...f, tags: fn(f.tags ?? []) } : f));
    setFiles(apply);
    setResults((r) => (r ? { ...r, files: apply(r.files) } : r));
  };

  const toggleTag = async (fileIds: string[], tag: TagRef, add: boolean) => {
    try {
      if (add) {
        await assignTagToFiles(fileIds, tag.id);
        patchFileTags(fileIds, (ts) => (ts.some((t) => t.id === tag.id) ? ts : sortTags([...ts, tag])));
      } else {
        await removeTagFromFiles(fileIds, tag.id);
        patchFileTags(fileIds, (ts) => ts.filter((t) => t.id !== tag.id));
        if (tagMode && tag.id === tagId) setFiles((prev) => prev.filter((f) => !fileIds.includes(f.id)));
      }
      notifyCloudChanged();
    } catch (e: any) {
      setError(e?.message ?? "Impossible de modifier les étiquettes.");
      throw e;
    }
  };

  const createTagFor = async (fileIds: string[], name: string) => {
    const created = await createTag(name, nextTagColor(allTags));
    const tag: TagRef = { id: created.id, name: created.name, color: created.color };
    setAllTags((prev) => sortTags([...prev, tag]));
    if (fileIds.length) await toggleTag(fileIds, tag, true);
    else notifyCloudChanged();
  };

  const selectionTagState = (tid: string): TagState => {
    const list = selectedFileIds.map(findFile).filter(Boolean) as CloudFile[];
    const n = list.filter((f) => f.tags?.some((t) => t.id === tid)).length;
    return n === 0 ? "none" : n === list.length ? "all" : "some";
  };

  const saveCurrentTag = async (name: string, color: string) => {
    if (!currentTag) return;
    const updated = await updateTag(currentTag.id, name, color);
    const tag: TagRef = { id: updated.id, name: updated.name, color: updated.color };
    setCurrentTag(tag);
    setAllTags((prev) => sortTags(prev.map((t) => (t.id === tag.id ? tag : t))));
    patchFileTags(
      files.map((f) => f.id),
      (ts) => ts.map((t) => (t.id === tag.id ? tag : t))
    );
    notifyCloudChanged();
  };

  useEffect(() => {
    if (!tagPickerOpen) return;
    const onDown = (e: PointerEvent) => {
      if (tagPickerRef.current && !tagPickerRef.current.contains(e.target as Node)) setTagPickerOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [tagPickerOpen]);

  useEffect(() => {
    if (!selectionActive) {
      setTagPickerOpen(false);
      setColorOpen(false);
    }
  }, [selectionActive]);

  // --- Favoris
  const isFavoriteKey = (key: Key) => (key.startsWith("f:") ? findFile(key.slice(2))?.is_favorite : findFolder(key.slice(2))?.is_favorite) ?? false;
  const toggleFavorite = async (keys: Key[], value: boolean) => {
    const fIds = idsOf(keys, "f");
    const dIds = idsOf(keys, "d");
    try {
      await setFavorite(fIds, dIds, value);
      const patchFiles = (list: CloudFile[]) =>
        list.map((f) => (fIds.includes(f.id) ? { ...f, is_favorite: value } : f)).filter((f) => value || collection !== "favorites" || !fIds.includes(f.id));
      const patchFolders = (list: CloudFolder[]) =>
        list.map((d) => (dIds.includes(d.id) ? { ...d, is_favorite: value } : d)).filter((d) => value || collection !== "favorites" || !dIds.includes(d.id));
      setFiles(patchFiles);
      setFolders(patchFolders);
      setResults((r) => (r ? { files: patchFiles(r.files), folders: patchFolders(r.folders) } : r));
      if (keys.length > 1) setNotice(value ? `${plural(keys.length, "élément")} ajoutés aux favoris` : `${plural(keys.length, "élément")} retirés des favoris`);
    } catch (e: any) {
      setError(e?.message ?? "Impossible de modifier les favoris.");
    }
  };

  // --- Actions
  const download = async (ids: string[]) => {
    try {
      for (const id of ids) {
        const { url } = await getDownloadUrl(id);
        const a = document.createElement("a");
        a.href = url;
        a.rel = "noopener";
        document.body.appendChild(a);
        a.click();
        a.remove();
        if (ids.length > 1) await sleep(400);
      }
    } catch (e: any) {
      setError(e?.message ?? "Téléchargement impossible.");
    }
  };

  const trash = async (keys: Key[]) => {
    const fileIds = idsOf(keys, "f");
    const folderIds = idsOf(keys, "d");
    if (fileIds.length) await trashMultipleFiles(fileIds);
    if (folderIds.length) await trashMultipleFolders(folderIds);
    if (detailsId && fileIds.includes(detailsId)) setDetailsId(null);
    setSelection(new Set());
    setNotice(`${plural(keys.length, "élément")} mis à la corbeille`);
    refresh();
  };

  const moveTo = async (keys: Key[], target: Target) => {
    const fileIds = idsOf(keys, "f");
    const folderIds = idsOf(keys, "d").filter((id) => {
      const f = findFolder(id);
      return f && f.path !== target.path && !target.path.startsWith(`${f.path}/`) && (f.parent_id ?? null) !== target.id;
    });
    const movableFiles = fileIds.filter((id) => {
      const f = findFile(id);
      const parent = f?.folder_id !== undefined ? f.folder_id : folderId;
      return (parent ?? null) !== target.id;
    });
    if (!movableFiles.length && !folderIds.length) {
      setNotice("Rien à déplacer : les éléments sont déjà dans ce dossier.");
      return;
    }
    for (const id of movableFiles) await moveFile(id, target.path);
    for (const id of folderIds) await moveFolder(id, target.path);
    setSelection(new Set());
    setNotice(`${plural(movableFiles.length + folderIds.length, "élément")} déplacé${movableFiles.length + folderIds.length > 1 ? "s" : ""} vers ${formatLocation(target.path)}`);
    refresh();
  };

  const applyColor = async (color: string | null) => {
    setColorOpen(false);
    try {
      for (const id of selectedFolderIds) await setFolderColor(id, color);
      setFolders((prev) => prev.map((f) => (selectedFolderIds.includes(f.id) ? { ...f, color } : f)));
    } catch (e: any) {
      setError(e?.message ?? "Impossible de changer la couleur.");
    }
  };

  const renameKey = (key: Key) => {
    const id = key.slice(2);
    if (key.startsWith("f:")) {
      const f = findFile(id);
      if (f) setPrompt({ kind: "rename-file", id, name: f.name });
    } else {
      const f = findFolder(id);
      if (f) setPrompt({ kind: "rename-folder", id, name: f.name });
    }
  };

  // --- Glisser-déposer : déplacement interne et import depuis l'ordinateur
  const isInternalDrag = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes(DRAG_MIME);
  const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes("Files");
  const dragStart = (e: React.DragEvent, key: Key) => {
    const keys = selection.has(key) ? selected : [key];
    e.dataTransfer.setData(DRAG_MIME, JSON.stringify(keys));
    e.dataTransfer.effectAllowed = "move";
  };
  const dropProps = (target: Target, token: string) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!isInternalDrag(e) && !hasFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = isInternalDrag(e) ? "move" : "copy";
      setDropToken(token);
      setFileDragOver(false);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropToken((t) => (t === token ? null : t));
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setDropToken(null);
      setFileDragOver(false);
      if (isInternalDrag(e)) {
        try {
          const keys = JSON.parse(e.dataTransfer.getData(DRAG_MIME)) as Key[];
          moveTo(keys, target).catch((err) => setError(err?.message ?? "Le déplacement a échoué."));
        } catch {}
      } else if (e.dataTransfer.files?.length) {
        uploads.add(e.dataTransfer.files, target.id);
        setNotice(`Import vers ${formatLocation(target.path)}`);
      }
    },
  });

  // --- Menus d'actions par élément
  const fileActions = (f: CloudFile, inSearch = false): MenuAction[] => [
    { label: "Télécharger", icon: Download, onSelect: () => download([f.id]) },
    ...(inSearch ? [{ label: "Ouvrir l'emplacement", icon: FolderOpen, onSelect: () => openFolder(f.folder_id ?? null) }] : []),
    { label: "Partager…", icon: Link2, onSelect: () => setShareId(f.id) },
    {
      label: f.is_favorite ? "Retirer des favoris" : "Ajouter aux favoris",
      icon: Star,
      onSelect: () => toggleFavorite([fileKey(f.id)], !f.is_favorite),
    },
    { label: "Déplacer…", icon: FolderInput, onSelect: () => setMoveKeys([fileKey(f.id)]) },
    { label: "Renommer", icon: Pencil, onSelect: () => setPrompt({ kind: "rename-file", id: f.id, name: f.name }) },
    { label: "Mettre à la corbeille", icon: Trash2, onSelect: () => setConfirmTrash([fileKey(f.id)]), danger: true },
  ];
  const folderActions = (f: CloudFolder): MenuAction[] => [
    { label: "Ouvrir", icon: FolderOpen, onSelect: () => openFolder(f.id) },
    {
      label: f.is_favorite ? "Retirer des favoris" : "Ajouter aux favoris",
      icon: Star,
      onSelect: () => toggleFavorite([folderKey(f.id)], !f.is_favorite),
    },
    { label: "Déplacer…", icon: FolderInput, onSelect: () => setMoveKeys([folderKey(f.id)]) },
    { label: "Renommer", icon: Pencil, onSelect: () => setPrompt({ kind: "rename-folder", id: f.id, name: f.name }) },
    { label: "Mettre à la corbeille", icon: Trash2, onSelect: () => setConfirmTrash([folderKey(f.id)]), danger: true },
  ];

  const checkbox = (key: Key, label: string) => (
    <input
      type="checkbox"
      checked={selection.has(key)}
      onChange={() => toggle(key)}
      onClick={(e) => e.stopPropagation()}
      aria-label={`Sélectionner ${label}`}
      className="h-5 w-5 cursor-pointer accent-[#00d4ff]"
    />
  );

  const thumbFor = (f: CloudFile, size: "card" | "row") => {
    const kind = fileKind(f);
    const Icon = kind.icon;
    const url = thumbs[f.id];
    if (url) {
      // eslint-disable-next-line @next/next/no-img-element
      return <img src={url} alt="" loading="lazy" className="h-full w-full object-cover" />;
    }
    return <Icon size={size === "card" ? 38 : 20} aria-hidden style={{ color: kind.ink }} />;
  };

  const favStar = (size = 12) => <Star size={size} aria-label="Favori" fill="currentColor" className="shrink-0 text-[#f2c14e]" />;
  const tagDots = (f: CloudFile) =>
    f.tags?.length ? (
      <span className="flex shrink-0 items-center gap-1" title={f.tags.map((t) => t.name).join(", ")}>
        {f.tags.slice(0, 3).map((t) => (
          <span key={t.id} aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: tagHex(t.color) }} />
        ))}
        {f.tags.length > 3 && <span className="text-[11px] text-budget-faint">+{f.tags.length - 3}</span>}
        <span className="sr-only">Étiquettes : {f.tags.map((t) => t.name).join(", ")}</span>
      </span>
    ) : null;

  // --- Rendu
  const detailsFile = detailsId ? findFile(detailsId) : null;
  const navList = searchMode ? (results?.files ?? []) : visibleFiles;
  const navIndex = detailsFile ? navList.findIndex((f) => f.id === detailsFile.id) : -1;
  const detailsLocation = detailsFile
    ? detailsFile.folder_path !== undefined
      ? detailsFile.folder_path
      : detailsFile.folder_id === undefined || (detailsFile.folder_id ?? null) === (folderId ?? null)
        ? currentPath
        : null
    : null;

  const moveDescription = moveKeys
    ? moveKeys.length === 1
      ? nameOf(moveKeys[0])
      : `${plural(moveKeys.length, "élément")} : ${moveKeys.slice(0, 2).map(nameOf).join(", ")}${moveKeys.length > 2 ? "…" : ""}`
    : "";

  const folderTile = (f: CloudFolder) => {
    const key = folderKey(f.id);
    const isSel = selection.has(key);
    const color = f.color || DEFAULT_FOLDER_COLOR;
    return (
      <div
        key={f.id}
        draggable
        onDragStart={(e) => dragStart(e, key)}
        {...dropProps({ id: f.id, path: f.path }, f.id)}
        className={`group relative flex items-center rounded-2xl border transition-colors ${
          isSel ? "border-budget-accent bg-budget-accent/10" : "border-budget-line bg-budget-surface hover:border-budget-line-strong"
        } ${dropToken === f.id ? "ring-2 ring-budget-accent" : ""}`}
      >
        <label className={`flex h-11 w-9 shrink-0 cursor-pointer items-center justify-center ${selectionActive ? "" : reveal}`}>
          {checkbox(key, f.name)}
        </label>
        <button type="button" onClick={() => openFolder(f.id)} className="flex min-h-16 min-w-0 flex-1 items-center gap-3 py-2 text-left">
          <FolderClosed size={30} aria-hidden className="shrink-0" style={{ color }} fill={color} />
          <span className="truncate text-[15px] font-semibold text-budget-strong" title={f.name}>
            {f.name}
          </span>
          {f.is_favorite && favStar(13)}
        </button>
        <ItemMenu
          label={`Actions pour ${f.name}`}
          actions={folderActions(f)}
          className={`mr-0.5 ${reveal}`}
          triggerClassName="inline-flex h-11 w-9 items-center justify-center rounded-xl text-budget-muted transition-colors hover:bg-budget-hover hover:text-budget-strong"
        />
      </div>
    );
  };

  const fileTile = (f: CloudFile) => {
    const key = fileKey(f.id);
    const isSel = selection.has(key);
    const kind = fileKind(f);
    const active = detailsId === f.id;
    return (
      <div
        key={f.id}
        draggable
        onDragStart={(e) => dragStart(e, key)}
        className={`group relative flex flex-col overflow-hidden rounded-2xl border transition-colors ${
          isSel || active ? "border-budget-accent" : "border-budget-line hover:border-budget-line-strong"
        } ${isSel ? "bg-budget-accent/10" : "bg-budget-surface"}`}
      >
        <button type="button" onClick={() => setDetailsId(f.id)} className="flex min-w-0 flex-col text-left">
          <span className="flex h-32 items-center justify-center overflow-hidden" style={{ backgroundColor: thumbs[f.id] ? "#0b0e1c" : kind.tint }}>
            {thumbFor(f, "card")}
          </span>
          <span className="flex min-w-0 flex-col gap-1 px-3 pb-3 pt-2.5">
            <span className="truncate text-sm font-semibold text-budget-strong" title={f.name}>
              {f.name}
            </span>
            <span className="flex items-center justify-between gap-2 text-xs text-budget-muted">
              <span className="truncate" title={collection === "recents" ? formatDateTime(changedAt(f)) : undefined}>
                {collection === "recents" ? formatRelative(changedAt(f)) : kind.label} · {formatSize(f.size)}
              </span>
              <span className="flex shrink-0 items-center gap-1.5">
                {f.is_favorite && favStar()}
                {tagDots(f)}
              </span>
            </span>
          </span>
        </button>
        <label
          className={`absolute left-1.5 top-1.5 flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl bg-[#0b0e1c]/70 ${selectionActive ? "" : reveal}`}
        >
          {checkbox(key, f.name)}
        </label>
        <ItemMenu
          label={`Actions pour ${f.name}`}
          actions={fileActions(f)}
          className={`absolute right-1.5 top-1.5 ${reveal}`}
          triggerClassName="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#0b0e1c]/70 text-budget-text hover:bg-[#0b0e1c]"
        />
      </div>
    );
  };

  const th = "border-b border-budget-line px-3 py-3 text-xs font-semibold uppercase tracking-[0.06em] text-budget-faint";
  const td = "border-b border-budget-line px-3 py-1";

  const listView = (
    <div className="relative overflow-x-auto rounded-2xl border border-budget-line bg-budget-surface">
      <table className="w-full min-w-[560px] border-separate border-spacing-0 text-sm">
        <thead className="bg-budget-raised">
          <tr>
            <th scope="col" className={`${th} w-12`}>
              <span className="sr-only">Sélection</span>
            </th>
            <th scope="col" className={`${th} text-left`}>Nom</th>
            <th scope="col" className={`${th} hidden w-48 text-left md:table-cell`}>Étiquettes</th>
            <th scope="col" className={`${th} w-32 text-left`}>Type</th>
            <th scope="col" className={`${th} hidden w-36 text-left lg:table-cell`}>Modifié</th>
            <th scope="col" className={`${th} w-28 text-right`}>Taille</th>
            <th scope="col" className={`${th} w-14`}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="[&>tr:last-child>*]:border-b-0">
          {sortedFolders.map((f) => {
            const key = folderKey(f.id);
            const color = f.color || DEFAULT_FOLDER_COLOR;
            return (
              <tr
                key={key}
                draggable
                onDragStart={(e) => dragStart(e, key)}
                {...dropProps({ id: f.id, path: f.path }, f.id)}
                className={`group ${selection.has(key) ? "bg-budget-accent/10" : "hover:bg-budget-raised"} ${dropToken === f.id ? "outline outline-2 outline-budget-accent" : ""}`}
              >
                <td className={`${td} text-center`}>{checkbox(key, f.name)}</td>
                <th scope="row" className={`${td} text-left font-medium`}>
                  <button type="button" onClick={() => openFolder(f.id)} className="flex min-h-11 w-full min-w-0 items-center gap-3 text-left text-budget-strong">
                    <FolderClosed size={20} aria-hidden className="shrink-0" style={{ color }} fill={color} />
                    <span className="truncate">{f.name}</span>
                    {f.is_favorite && favStar()}
                  </button>
                </th>
                <td className={`${td} hidden md:table-cell`} />
                <td className={`${td} text-budget-muted`}>Dossier</td>
                <td className={`${td} hidden text-budget-muted lg:table-cell`}>—</td>
                <td className={`${td} text-right text-budget-muted`}>—</td>
                <td className={td}>
                  <ItemMenu label={`Actions pour ${f.name}`} actions={folderActions(f)} />
                </td>
              </tr>
            );
          })}
          {visibleFiles.map((f) => {
            const key = fileKey(f.id);
            const kind = fileKind(f);
            return (
              <tr
                key={key}
                draggable
                onDragStart={(e) => dragStart(e, key)}
                className={`group ${selection.has(key) || detailsId === f.id ? "bg-budget-accent/10" : "hover:bg-budget-raised"}`}
              >
                <td className={`${td} text-center`}>{checkbox(key, f.name)}</td>
                <th scope="row" className={`${td} text-left font-medium`}>
                  <button type="button" onClick={() => setDetailsId(f.id)} className="flex min-h-11 w-full min-w-0 items-center gap-3 text-left text-budget-strong">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg" style={{ backgroundColor: kind.tint }}>
                      {thumbFor(f, "row")}
                    </span>
                    <span className="truncate">{f.name}</span>
                    {f.is_favorite && favStar()}
                  </button>
                </th>
                <td className={`${td} hidden md:table-cell`}>
                  <span className="flex flex-wrap items-center gap-1">
                    {(f.tags ?? []).slice(0, 2).map((t) => (
                      <span key={t.id} className="inline-flex h-6 max-w-[7.5rem] items-center gap-1.5 rounded-full bg-budget-chip px-2 text-xs text-budget-soft">
                        <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: tagHex(t.color) }} />
                        <span className="truncate">{t.name}</span>
                      </span>
                    ))}
                    {(f.tags?.length ?? 0) > 2 && <span className="text-xs text-budget-faint">+{(f.tags?.length ?? 0) - 2}</span>}
                  </span>
                </td>
                <td className={`${td} text-budget-muted`}>{kind.label}</td>
                <td className={`${td} hidden whitespace-nowrap text-budget-muted lg:table-cell`} title={formatDateTime(changedAt(f))}>
                  {formatRelative(changedAt(f))}
                </td>
                <td className={`${td} whitespace-nowrap text-right tabular-nums text-budget-muted`}>{formatSize(f.size)}</td>
                <td className={td}>
                  <ItemMenu label={`Actions pour ${f.name}`} actions={fileActions(f)} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  const searchView = results && (
    <div className="flex flex-col gap-6">
      {results.folders.length > 0 && (
        <section aria-label="Dossiers trouvés" className="flex flex-col gap-3">
          <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-budget-faint">Dossiers</h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {results.folders.map((f) => (
              <li key={f.id}>
                <button
                  type="button"
                  onClick={() => openFolder(f.id)}
                  className="flex min-h-16 w-full items-center gap-3 rounded-2xl border border-budget-line bg-budget-surface px-4 text-left hover:border-budget-line-strong"
                >
                  <FolderClosed size={28} aria-hidden className="shrink-0" style={{ color: f.color || DEFAULT_FOLDER_COLOR }} fill={f.color || DEFAULT_FOLDER_COLOR} />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-semibold text-budget-strong">{f.name}</span>
                    <span className="truncate text-xs text-budget-muted">{formatLocation(f.path.split("/").slice(0, -1).join("/") || "/")}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section aria-label="Fichiers trouvés" className="flex flex-col gap-3">
        <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-budget-faint">Fichiers</h2>
        {results.files.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-budget-line-strong px-4 py-8 text-center text-sm text-budget-muted">
            Aucun fichier ne correspond{typeFilter !== "all" ? " avec ce filtre" : ""}.
          </p>
        ) : (
          <ul className="overflow-hidden rounded-2xl border border-budget-line bg-budget-surface">
            {results.files.map((f) => {
              const kind = fileKind(f);
              return (
                <li key={f.id} className={`flex items-center gap-2 border-b border-budget-line pr-1 last:border-b-0 ${detailsId === f.id ? "bg-budget-accent/10" : ""}`}>
                  <button type="button" onClick={() => setDetailsId(f.id)} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-4 py-2 text-left hover:bg-budget-raised">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg" style={{ backgroundColor: kind.tint }}>
                      {thumbFor(f, "row")}
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate font-medium text-budget-strong">{f.name}</span>
                      <span className="flex items-center gap-2 text-xs text-budget-muted">
                        <span className="truncate">
                          {formatLocation(f.folder_path)} · {formatSize(f.size)}
                        </span>
                        {f.is_favorite && favStar()}
                        {tagDots(f)}
                      </span>
                    </span>
                  </button>
                  <ItemMenu label={`Actions pour ${f.name}`} actions={fileActions(f, true)} />
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );

  const isEmpty = !folders.length && !files.length;

  return (
    <div className="flex min-h-screen">
      <main
        className="relative min-w-0 flex-1"
        onDragOver={(e) => {
          if (!collectionMode && hasFiles(e) && !isInternalDrag(e)) {
            e.preventDefault();
            setFileDragOver(true);
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFileDragOver(false);
        }}
        onDrop={(e) => {
          if (collectionMode || !hasFiles(e) || isInternalDrag(e)) return;
          e.preventDefault();
          setFileDragOver(false);
          if (e.dataTransfer.files?.length) uploads.add(e.dataTransfer.files, folderId);
        }}
      >
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 pb-28 pt-6 sm:px-8 sm:pt-8">
          {/* Barre d'outils */}
          <div className="flex flex-wrap items-center gap-3">
            <label className="relative flex min-w-0 flex-[1_1_260px] items-center">
              <Search size={18} aria-hidden className="pointer-events-none absolute left-3.5 text-budget-faint" />
              <input
                ref={searchRef}
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelection(new Set());
                }}
                placeholder="Rechercher dans tout le Cloud"
                aria-label="Rechercher dans tout le Cloud"
                className={`${fieldClass} pl-11 pr-4 ${query ? "" : "lg:pr-16"}`}
              />
              {!query && (
                <kbd className="pointer-events-none absolute right-3 hidden rounded-md border border-budget-line-strong px-1.5 py-0.5 font-budget text-xs text-budget-muted lg:block">
                  ⌘ K
                </kbd>
              )}
            </label>
            <div role="group" aria-label="Affichage" className="flex gap-0.5 rounded-xl border border-budget-field-line bg-budget-field p-0.5">
              {(
                [
                  ["grid", "Vue grille", LayoutGrid],
                  ["list", "Vue liste", List],
                ] as const
              ).map(([v, label, Icon]) => (
                <button
                  key={v}
                  type="button"
                  aria-label={label}
                  aria-pressed={view === v}
                  onClick={() => changeView(v)}
                  className={`inline-flex h-11 w-11 items-center justify-center rounded-[10px] transition-colors ${
                    view === v ? "bg-[#2a3157] text-budget-strong" : "text-budget-muted hover:text-budget-strong"
                  }`}
                >
                  <Icon size={18} aria-hidden />
                </button>
              ))}
            </div>
            {!collectionMode && (
            <ItemMenu
              label="Nouveau"
              trigger={
                <>
                  <Plus size={18} aria-hidden />
                  Nouveau
                  <ChevronDown size={16} aria-hidden />
                </>
              }
              triggerClassName={primaryButtonClass}
              actions={[
                { label: "Nouveau dossier", icon: FolderPlus, onSelect: () => setPrompt({ kind: "new" }) },
                { label: "Importer des fichiers", icon: Upload, onSelect: () => fileInput.current?.click() },
              ]}
            />
            )}
            <input
              ref={fileInput}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files?.length) uploads.add(e.target.files, folderId);
                e.target.value = "";
              }}
            />
          </div>

          {/* En-tête : fil d'Ariane, titre, filtres */}
          <header className="flex flex-col gap-3">
            {!searchMode && crumbs.length > 1 && (
              <nav aria-label="Fil d'Ariane" className="-ml-2 flex flex-wrap items-center gap-0.5 text-sm">
                {crumbs.map((c, i) => {
                  const token = `crumb-${c.id ?? "root"}`;
                  return (
                    <Fragment key={token}>
                      {i > 0 && <ChevronRight size={14} aria-hidden className="text-budget-faint" />}
                      {i < crumbs.length - 1 ? (
                        <button
                          type="button"
                          onClick={() => openFolder(c.id)}
                          {...dropProps({ id: c.id, path: crumbPath(i) }, token)}
                          className={`min-h-9 rounded-lg px-2 text-budget-muted transition-colors hover:bg-budget-hover hover:text-budget-strong ${
                            dropToken === token ? "ring-2 ring-budget-accent" : ""
                          }`}
                        >
                          {c.name}
                        </button>
                      ) : (
                        <span aria-current="page" className="px-2 font-medium text-budget-text">
                          {c.name}
                        </span>
                      )}
                    </Fragment>
                  );
                })}
              </nav>
            )}
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-1">
                {tagMode && !searchMode ? (
                  <div className="flex min-w-0 items-center gap-3">
                    <span aria-hidden className="h-3.5 w-3.5 shrink-0 rounded-full" style={{ backgroundColor: tagHex(currentTag?.color) }} />
                    <h1 className="truncate font-budget-display text-[30px] font-semibold leading-tight text-budget-strong">
                      <span className="sr-only">Étiquette </span>
                      {currentTag?.name ?? "Étiquette"}
                    </h1>
                    {currentTag && (
                      <ItemMenu
                        label={`Actions pour l'étiquette ${currentTag.name}`}
                        actions={[
                          { label: "Renommer", icon: Pencil, onSelect: () => setPrompt({ kind: "rename-tag", id: currentTag.id, name: currentTag.name }) },
                          { label: "Changer la couleur", icon: Palette, onSelect: () => setTagColorOpen(true) },
                          { label: "Supprimer l'étiquette", icon: Trash2, onSelect: () => setConfirmDeleteTag(true), danger: true },
                        ]}
                      />
                    )}
                  </div>
                ) : (
                  <h1 className="truncate font-budget-display text-[30px] font-semibold leading-tight text-budget-strong">
                    {searchMode
                      ? `Résultats pour « ${query.trim()} »`
                      : collection === "recents"
                        ? "Récents"
                        : collection === "favorites"
                          ? "Favoris"
                          : currentName}
                  </h1>
                )}
                <p className="text-[13px] text-budget-muted" aria-live="polite">
                  {searchMode
                    ? searching
                      ? "Recherche…"
                      : results
                        ? `${plural(results.folders.length, "dossier")} · ${plural(results.files.length, "fichier")}`
                        : ""
                    : loading
                      ? "Chargement…"
                      : collection === "recents"
                        ? files.length
                          ? `${plural(files.length, "fichier")} ajouté${files.length > 1 ? "s" : ""} ou modifié${files.length > 1 ? "s" : ""} récemment`
                          : "Rien de récent"
                      : collection === "favorites"
                        ? isEmpty
                          ? "Aucun favori"
                          : [folders.length && plural(folders.length, "dossier"), files.length && plural(files.length, "fichier")].filter(Boolean).join(" · ")
                      : tagMode
                        ? `${plural(files.length, "fichier")} dans tout le Cloud`
                      : isEmpty
                        ? "Dossier vide"
                        : [folders.length && plural(folders.length, "dossier"), files.length && plural(files.length, "fichier")].filter(Boolean).join(" · ")}
                  {!searchMode && !collectionMode && <span className="hidden lg:inline"> · glisse des fichiers ici pour les importer</span>}
                </p>
              </div>
              <div role="group" aria-label="Filtrer par type" className="flex flex-wrap gap-1.5">
                {TYPE_FILTERS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={typeFilter === t.id}
                    onClick={() => setTypeFilter(t.id)}
                    className={`h-9 rounded-full border px-3.5 text-[13px] transition-colors ${
                      typeFilter === t.id
                        ? "border-budget-accent bg-budget-accent/15 font-semibold text-budget-strong"
                        : "border-budget-field-line text-budget-soft hover:border-budget-line-strong"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          </header>

          {error && (
            <div role="alert" className={`${errorBoxClass} flex items-start justify-between gap-3`}>
              <span>{error}</span>
              <button type="button" onClick={() => setError(null)} aria-label="Fermer le message" className="shrink-0">
                <X size={16} aria-hidden />
              </button>
            </div>
          )}
          {notice && (
            <p role="status" className="rounded-xl border border-budget-line-strong bg-budget-raised px-4 py-3 text-sm text-budget-text">
              {notice}
            </p>
          )}

          {/* Contenu */}
          {searchMode ? (
            searchView ?? <p className="text-sm text-budget-muted">Recherche…</p>
          ) : loading ? (
            <p className="text-sm text-budget-muted">Chargement…</p>
          ) : collection === "recents" && !files.length ? (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-budget-line-strong px-6 py-14 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-budget-chip text-budget-accent">
                <Clock size={22} aria-hidden />
              </span>
              <p className="font-budget-display text-lg font-semibold text-budget-strong">Rien de récent</p>
              <p className="max-w-sm text-sm text-budget-muted">Les fichiers que tu importes, renommes ou déplaces apparaîtront ici.</p>
            </div>
          ) : collection === "favorites" && isEmpty ? (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-budget-line-strong px-6 py-14 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-budget-chip text-[#f2c14e]">
                <Star size={22} aria-hidden />
              </span>
              <p className="font-budget-display text-lg font-semibold text-budget-strong">Aucun favori</p>
              <p className="max-w-sm text-sm text-budget-muted">
                Ajoute un fichier ou un dossier aux favoris depuis son menu « ⋯ » ou le panneau de détails.
              </p>
            </div>
          ) : tagMode && !files.length ? (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-budget-line-strong px-6 py-14 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-budget-chip text-budget-accent">
                <Tag size={22} aria-hidden />
              </span>
              <p className="font-budget-display text-lg font-semibold text-budget-strong">Aucun fichier avec cette étiquette</p>
              <p className="max-w-sm text-sm text-budget-muted">
                Ajoute-la depuis le panneau de détails d'un fichier, ou sélectionne plusieurs fichiers puis « Étiquette ».
              </p>
            </div>
          ) : isEmpty ? (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-budget-line-strong px-6 py-14 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-budget-chip text-budget-accent">
                <Upload size={22} aria-hidden />
              </span>
              <p className="font-budget-display text-lg font-semibold text-budget-strong">Ce dossier est vide</p>
              <p className="text-sm text-budget-muted">Glisse des fichiers ici, ou :</p>
              <div className="flex flex-wrap justify-center gap-2">
                <button type="button" onClick={() => fileInput.current?.click()} className={primaryButtonClass}>
                  <Upload size={17} aria-hidden />
                  Importer des fichiers
                </button>
                <button type="button" onClick={() => setPrompt({ kind: "new" })} className={secondaryButtonClass}>
                  <FolderPlus size={17} aria-hidden />
                  Nouveau dossier
                </button>
              </div>
            </div>
          ) : view === "list" ? (
            listView
          ) : (
            <>
              {sortedFolders.length > 0 && (
                <section aria-label="Dossiers" className="flex flex-col gap-3">
                  <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-budget-faint">Dossiers</h2>
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-3">{sortedFolders.map(folderTile)}</div>
                </section>
              )}
              {collection === "recents" ? (
                RECENCY_GROUPS.map((group) => {
                  const items = visibleFiles.filter((f) => recencyGroup(changedAt(f)) === group);
                  if (!items.length) return null;
                  return (
                    <section key={group} aria-label={group} className="flex flex-col gap-3">
                      <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-budget-faint">{group}</h2>
                      <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-3.5">{items.map(fileTile)}</div>
                    </section>
                  );
                })
              ) : (
              <section aria-label="Fichiers" className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-budget-faint">Fichiers</h2>
                  <label className="flex items-center gap-2 text-[13px] text-budget-muted">
                    Trier par
                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as SortBy)}
                      className="h-9 rounded-lg border border-budget-field-line bg-budget-field px-2 text-[13px] text-budget-strong"
                    >
                      <option value="name">nom</option>
                      <option value="date">date</option>
                      <option value="size">taille</option>
                      <option value="type">type</option>
                    </select>
                  </label>
                </div>
                {visibleFiles.length ? (
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-3.5">{visibleFiles.map(fileTile)}</div>
                ) : (
                  <p className="rounded-2xl border border-dashed border-budget-line-strong px-4 py-8 text-center text-sm text-budget-muted">
                    {files.length ? "Aucun fichier de ce type ici." : "Pas encore de fichier dans ce dossier."}
                  </p>
                )}
              </section>
              )}
            </>
          )}

          {atRoot && !searchMode && <StorageGauge usage={usage} className="rounded-2xl border border-budget-line bg-budget-surface p-4 lg:hidden" />}
        </div>

        {fileDragOver && (
          <div className="pointer-events-none absolute inset-3 z-20 flex items-center justify-center rounded-3xl border-2 border-dashed border-budget-accent bg-budget-bg/85">
            <p className="flex items-center gap-3 font-budget-display text-xl font-semibold text-budget-strong">
              <Upload size={24} aria-hidden className="text-budget-accent" />
              Dépose tes fichiers pour les importer dans {currentName}
            </p>
          </div>
        )}
      </main>

      {detailsFile && (
        <DetailsPanel
          file={detailsFile}
          locationPath={detailsLocation}
          position={navIndex >= 0 ? `${navIndex + 1} sur ${navList.length}` : undefined}
          onPrev={navIndex > 0 ? () => setDetailsId(navList[navIndex - 1].id) : undefined}
          onNext={navIndex >= 0 && navIndex < navList.length - 1 ? () => setDetailsId(navList[navIndex + 1].id) : undefined}
          allTags={allTags}
          onToggleTag={(tag, add) => toggleTag([detailsFile.id], tag, add)}
          onCreateTag={(name) => createTagFor([detailsFile.id], name)}
          shareLink={shareLinks[detailsFile.id] ?? null}
          onToggleFavorite={() => toggleFavorite([fileKey(detailsFile.id)], !detailsFile.is_favorite)}
          onShare={() => setShareId(detailsFile.id)}
          onClose={() => setDetailsId(null)}
          onDownload={() => download([detailsFile.id])}
          onMove={() => setMoveKeys([fileKey(detailsFile.id)])}
          onRename={() => setPrompt({ kind: "rename-file", id: detailsFile.id, name: detailsFile.name })}
          onTrash={() => setConfirmTrash([fileKey(detailsFile.id)])}
        />
      )}

      {/* Barre d'actions sur la sélection */}
      {selectionActive && !searchMode && (
        <div
          role="toolbar"
          aria-label="Actions sur la sélection"
          className="fixed inset-x-3 bottom-4 z-30 mx-auto flex w-fit max-w-[calc(100%-1.5rem)] flex-wrap items-center gap-0.5 rounded-2xl border border-budget-line-strong bg-budget-raised p-1.5 pl-4 shadow-2xl"
        >
          <span className="pr-2 text-sm font-semibold text-budget-strong">{selection.size} sélectionné{selection.size > 1 ? "s" : ""}</span>
          {selectedFolderIds.length === 0 && (
            <button type="button" onClick={() => download(selectedFileIds)} className={barButton}>
              <Download size={17} aria-hidden />
              <span className="sr-only sm:not-sr-only">Télécharger</span>
            </button>
          )}
          <button type="button" onClick={() => setMoveKeys(selected)} className={barButton}>
            <FolderInput size={17} aria-hidden />
            <span className="sr-only sm:not-sr-only">Déplacer</span>
          </button>
          {selectedFolderIds.length === 0 && (
            <div ref={tagPickerRef} className="relative">
              <button type="button" onClick={() => setTagPickerOpen((o) => !o)} aria-expanded={tagPickerOpen} className={barButton}>
                <Tag size={17} aria-hidden />
                <span className="sr-only sm:not-sr-only">Étiquette</span>
              </button>
              {tagPickerOpen && (
                <div className="absolute bottom-full left-1/2 mb-2 w-72 max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-xl border border-budget-line-strong bg-budget-raised p-3 shadow-2xl">
                  <TagPicker
                    tags={allTags}
                    stateOf={selectionTagState}
                    onToggle={(tag, add) => toggleTag(selectedFileIds, tag, add)}
                    onCreate={(name) => createTagFor(selectedFileIds, name)}
                    onDone={() => setTagPickerOpen(false)}
                  />
                </div>
              )}
            </div>
          )}
          {(() => {
            const allFav = selected.length > 0 && selected.every(isFavoriteKey);
            return (
              <button type="button" onClick={() => toggleFavorite(selected, !allFav)} className={barButton}>
                <Star size={17} aria-hidden fill={allFav ? "currentColor" : "none"} className={allFav ? "text-[#f2c14e]" : undefined} />
                <span className="sr-only sm:not-sr-only">{allFav ? "Retirer des favoris" : "Favori"}</span>
              </button>
            );
          })()}
          {tagMode && currentTag && selectedFolderIds.length === 0 && (
            <button
              type="button"
              onClick={() => {
                const ids = selectedFileIds;
                setSelection(new Set());
                toggleTag(ids, currentTag, false)
                  .then(() => setNotice(`Étiquette « ${currentTag.name} » retirée de ${plural(ids.length, "fichier")}`))
                  .catch(() => {});
              }}
              className={barButton}
            >
              <X size={17} aria-hidden />
              <span className="sr-only sm:not-sr-only">Retirer l'étiquette</span>
            </button>
          )}
          {selectedFileIds.length === 0 && (
            <div className="relative">
              <button type="button" onClick={() => setColorOpen((o) => !o)} aria-expanded={colorOpen} className={barButton}>
                <Palette size={17} aria-hidden />
                <span className="sr-only sm:not-sr-only">Couleur</span>
              </button>
              {colorOpen && (
                <div role="group" aria-label="Couleur du dossier" className="absolute bottom-full left-1/2 mb-2 grid -translate-x-1/2 grid-cols-4 gap-2 rounded-xl border border-budget-line-strong bg-budget-raised p-3 shadow-2xl">
                  {FOLDER_COLORS.map((c) => (
                    <button
                      key={c.name}
                      type="button"
                      aria-label={c.name}
                      title={c.name}
                      onClick={() => applyColor(c.value)}
                      className="h-10 w-10 rounded-lg border-2 border-budget-line-strong transition-transform hover:scale-110"
                      style={{ backgroundColor: c.value ?? DEFAULT_FOLDER_COLOR }}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
          {selection.size === 1 && (
            <button type="button" onClick={() => renameKey(selected[0])} className={barButton}>
              <Pencil size={17} aria-hidden />
              <span className="sr-only sm:not-sr-only">Renommer</span>
            </button>
          )}
          <button type="button" onClick={() => setConfirmTrash(selected)} className={`${barButton} text-[#ff9a9a]`}>
            <Trash2 size={17} aria-hidden />
            <span className="sr-only sm:not-sr-only">Corbeille</span>
          </button>
          <button type="button" onClick={() => setSelection(new Set())} aria-label="Tout désélectionner" className={barButton}>
            <X size={17} aria-hidden />
          </button>
        </div>
      )}

      <UploadTray items={uploads.items} onClear={uploads.clearFinished} raised={selectionActive && !searchMode} />

      <PromptDialog
        open={prompt !== null}
        onClose={() => setPrompt(null)}
        title={prompt?.kind === "new" ? "Nouveau dossier" : prompt?.kind === "rename-tag" ? "Renommer l'étiquette" : "Renommer"}
        label={prompt?.kind === "new" ? `Nom du dossier (dans ${currentName})` : "Nouveau nom"}
        initialValue={prompt && prompt.kind !== "new" ? prompt.name : ""}
        confirmLabel={prompt?.kind === "new" ? "Créer" : "Renommer"}
        onConfirm={async (value) => {
          if (!prompt) return;
          if (prompt.kind === "rename-tag") {
            await saveCurrentTag(value, currentTag?.color ?? "gray");
            return;
          }
          if (prompt.kind === "new") {
            const res = await createFolder(folderId, value);
            setNotice(`Dossier « ${res.name} » créé`);
          } else if (prompt.kind === "rename-file") {
            await renameFile(prompt.id, value);
          } else {
            await renameFolder(prompt.id, value);
          }
          setSelection(new Set());
          refresh();
        }}
      />

      <ConfirmDialog
        open={confirmTrash !== null}
        onClose={() => setConfirmTrash(null)}
        title="Mettre à la corbeille ?"
        danger
        confirmLabel="Mettre à la corbeille"
        message={
          confirmTrash && (
            <p>
              {confirmTrash.length === 1
                ? `« ${nameOf(confirmTrash[0])} » ira dans la corbeille`
                : `${plural(confirmTrash.length, "élément")} iront dans la corbeille`}
              {idsOf(confirmTrash, "d").length ? ", avec tout leur contenu" : ""}. Tu pourras{" "}
              {confirmTrash.length === 1 ? "le" : "les"} restaurer depuis la Corbeille.
            </p>
          )
        }
        onConfirm={async () => {
          if (confirmTrash) await trash(confirmTrash);
        }}
      />

      <Dialog open={tagColorOpen} onClose={() => setTagColorOpen(false)} title="Couleur de l'étiquette" description={currentTag?.name}>
        <div className="grid grid-cols-4 gap-2 px-5 pb-5">
          {TAG_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={currentTag?.color === c.id}
              onClick={async () => {
                setTagColorOpen(false);
                if (currentTag) await saveCurrentTag(currentTag.name, c.id).catch((e) => setError(e?.message ?? "Impossible de changer la couleur."));
              }}
              className={`flex min-h-16 flex-col items-center justify-center gap-1.5 rounded-xl border text-xs text-budget-soft hover:bg-budget-hover ${
                currentTag?.color === c.id ? "border-budget-accent" : "border-budget-line-strong"
              }`}
            >
              <span aria-hidden className="h-5 w-5 rounded-full" style={{ backgroundColor: c.hex }} />
              {c.label}
            </button>
          ))}
        </div>
      </Dialog>

      <ConfirmDialog
        open={confirmDeleteTag}
        onClose={() => setConfirmDeleteTag(false)}
        title="Supprimer l'étiquette ?"
        danger
        confirmLabel="Supprimer l'étiquette"
        message={
          <p>
            « {currentTag?.name} » sera retirée de {plural(files.length, "fichier")}. Les fichiers eux-mêmes ne sont pas touchés.
          </p>
        }
        onConfirm={async () => {
          if (!currentTag) return;
          await deleteTag(currentTag.id);
          setAllTags((prev) => prev.filter((t) => t.id !== currentTag.id));
          notifyCloudChanged();
          router.push("/cloud");
        }}
      />

      <ShareDialog
        open={shareId !== null}
        onClose={() => setShareId(null)}
        file={shareId ? findFile(shareId) : null}
        link={shareId ? shareLinks[shareId] ?? null : null}
        onCreated={(link) => {
          if (shareId) setShareLinks((prev) => ({ ...prev, [shareId]: link }));
        }}
      />

      <MoveDialog
        open={moveKeys !== null}
        onClose={() => setMoveKeys(null)}
        description={moveDescription}
        currentFolderId={(() => {
          if (!moveKeys || moveKeys.length !== 1 || !moveKeys[0].startsWith("f:")) return folderId;
          const f = findFile(moveKeys[0].slice(2));
          return f && f.folder_id !== undefined ? (f.folder_id ?? null) : folderId;
        })()}
        movingFolderPaths={moveKeys ? (idsOf(moveKeys, "d").map((id) => findFolder(id)?.path).filter(Boolean) as string[]) : []}
        onMove={async (target) => {
          if (moveKeys) await moveTo(moveKeys, target);
        }}
      />
    </div>
  );
}
