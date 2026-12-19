"use server";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { randomUUID } from "crypto";
import { STORAGE_BUCKET } from "@/lib/storage/config";
import { storageKindOf, type StorageUsage } from "@/lib/cloud/storage";
import { TRASH_RETENTION_DAYS } from "@/lib/cloud/dates";

// Colonnes lues par l'interface (created_at, updated_at, is_favorite : script supabase/cloud-lot3.sql)
const FILE_COLS = "id,name,ext,mime,size,folder_id,storage_path,created_at,updated_at,is_favorite";
const FOLDER_COLS = "id,name,path,parent_id,color,is_favorite";

/** Traduit une erreur Supabase ; une colonne manquante veut dire que le script du lot 3 n'a pas été exécuté. */
function dbError(error: { message: string; code?: string }) {
  if (error.code === "42703" || /column .* does not exist/i.test(error.message)) {
    return new Error("La base n'est pas à jour pour le Cloud : exécute le script supabase/cloud-lot3.sql dans Supabase (SQL Editor).");
  }
  return new Error(error.message);
}

// Auto rename utility (pattern: "name (n).ext")
function autoRename(base: string, existing: Set<string>): string {
  if (!existing.has(base.toLowerCase())) return base;
  const dot = base.lastIndexOf(".");
  const stem = dot === -1 ? base : base.slice(0, dot);
  const ext = dot === -1 ? "" : base.slice(dot);
  let i = 1;
  while (existing.has(`${stem} (${i})${ext}`.toLowerCase())) i++;
  return `${stem} (${i})${ext}`;
}

// Slugify filename segment for storage key safety (keep original name separately)
function sanitizeForStorage(name: string): string {
  // Remove leading/trailing spaces
  let base = name.trim();
  // Normalize accents
  base = base.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  // Replace forbidden / risky chars except dot, dash, underscore
  base = base.replace(/[^A-Za-z0-9._-]+/g, "-");
  // Collapse consecutive dashes
  base = base.replace(/-+/g, "-");
  // Limit length
  if (base.length > 120) base = base.slice(0, 120);
  // Prevent empty
  if (!base) base = "file";
  return base;
}

export async function createFolder(parentId: string | null, name: string) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Non authentifié");
  name = name.trim();
  if (!name) throw new Error("Nom requis");

  // Récupérer siblings actifs pour éviter collisions
  let siblingsQuery = supabase
    .from("folders")
    .select("name")
    .eq("user_id", user.id)
    .eq("is_trashed", false);
  if (parentId === null) {
    siblingsQuery = siblingsQuery.is("parent_id", null);
  } else {
    siblingsQuery = siblingsQuery.eq("parent_id", parentId);
  }
  const { data: siblings } = await siblingsQuery;
  const existing = new Set((siblings || []).map(s => s.name.toLowerCase()));
  const finalName = autoRename(name, existing);

  // Calcul path parent
  let parentPath = "/";
  if (parentId) {
    const { data: parent } = await supabase
      .from("folders")
      .select("path")
      .eq("id", parentId)
      .maybeSingle();
    parentPath = parent?.path || "/";
  }
  const path = parentPath === "/" ? `/${finalName}` : `${parentPath}/${finalName}`;

  const { error } = await supabase.from("folders").insert({ user_id: user.id, parent_id: parentId, name: finalName, path });
  if (error) throw new Error(error.message);
  revalidatePath("/cloud");
  return { name: finalName, path };
}

export async function listFolder(folderId: string | null) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { folders: [], files: [] };
  let foldersQuery = supabase
    .from("folders")
    .select(FOLDER_COLS)
    .eq("user_id", user.id)
    .eq("is_trashed", false);
  if (folderId === null) foldersQuery = foldersQuery.is("parent_id", null); else foldersQuery = foldersQuery.eq("parent_id", folderId);

  let filesQuery = supabase
    .from("files")
    .select(FILE_COLS)
    .eq("user_id", user.id)
    .eq("is_trashed", false);
  if (folderId === null) filesQuery = filesQuery.is("folder_id", null); else filesQuery = filesQuery.eq("folder_id", folderId);

  const [{ data: folders, error: foldersErr }, { data: files, error: filesErr }] = await Promise.all([
    foldersQuery.order("name"),
    filesQuery.order("name"),
  ]);
  if (foldersErr) throw dbError(foldersErr);
  if (filesErr) throw dbError(filesErr);
  const tagsByFile = await tagsForFiles(supabase, user.id, (files || []).map((f) => f.id));
  return { folders: folders || [], files: (files || []).map((f) => ({ ...f, tags: tagsByFile[f.id] || [] })) };
}

export async function getFolderBreadcrumb(folderId: string | null) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !folderId) return [];

  const { data: folder } = await supabase
    .from("folders")
    .select("id,name,path,parent_id")
    .eq("id", folderId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!folder) return [];

  // Tous les dossiers parents en une requête, à partir du chemin
  const parts = folder.path.split("/").filter(Boolean);
  const prefixes = parts.map((_: string, i: number) => "/" + parts.slice(0, i + 1).join("/"));
  const { data: chain } = await supabase
    .from("folders")
    .select("id,name,path")
    .eq("user_id", user.id)
    .eq("is_trashed", false)
    .in("path", prefixes);
  const byPath = new Map<string, { id: string; name: string }>((chain || []).map((c: { id: string; name: string; path: string }) => [c.path, c]));
  const breadcrumb: Array<{ id: string | null; name: string }> = [{ id: null, name: "Mon Drive" }];
  for (const p of prefixes) {
    const c = byPath.get(p);
    if (c) breadcrumb.push({ id: c.id, name: c.name });
  }

  return breadcrumb;
}

export async function uploadMetadata(folderId: string | null, originalName: string, mime: string, size: number) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Non authentifié");
  const nameTrim = originalName.trim();
  const dot = nameTrim.lastIndexOf(".");
  const ext = dot === -1 ? "" : nameTrim.slice(dot + 1).toLowerCase();

  // collisions
  let filesQuery = supabase
    .from("files")
    .select("name")
    .eq("user_id", user.id)
    .eq("is_trashed", false);
  if (folderId === null) filesQuery = filesQuery.is("folder_id", null); else filesQuery = filesQuery.eq("folder_id", folderId);
  const { data: existingFiles } = await filesQuery;
  const existingSet = new Set((existingFiles || []).map(f => f.name.toLowerCase()));
  const finalName = autoRename(nameTrim, existingSet);
  const dot2 = finalName.lastIndexOf(".");
  const extForStorage = dot2 === -1 ? "" : finalName.slice(dot2 + 1);
  const baseForStorage = dot2 === -1 ? finalName : finalName.slice(0, dot2);
  const safeBase = sanitizeForStorage(baseForStorage);
  const safeFileName = extForStorage ? `${safeBase}.${extForStorage}` : safeBase;
  // storage path using uuid + sanitized filename segment
  const storagePath = `${user.id}/${folderId || "root"}/${randomUUID()}-${safeFileName}`;
  const { data: inserted, error } = await supabase
    .from("files")
    .insert({
      user_id: user.id,
      folder_id: folderId,
      name: finalName,
      ext,
      mime,
      size,
      storage_path: storagePath,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  revalidatePath("/cloud");
  return { id: inserted.id as string, finalName, storagePath };
}

export async function trashFile(id: string) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Non authentifié");
  const { error } = await supabase
    .from("files")
    .update({ is_trashed: true })
    .match({ id, user_id: user.id });
  if (error) throw new Error(error.message);
  revalidatePath("/cloud");
  return { id };
}

export async function trashFolder(id: string) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Non authentifié");
  // Récupérer chemin du dossier
  const { data: folder, error: fErr } = await supabase
    .from("folders")
    .select("path")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (fErr) throw new Error(fErr.message);
  if (!folder) throw new Error("Dossier introuvable");
  const basePath = folder.path;
  // Tous les dossiers descendants
  const { data: descendants } = await supabase
    .from("folders")
    .select("id")
    .eq("user_id", user.id)
    .like("path", `${basePath}/%`);
  const allFolderIds = [id, ...(descendants?.map(d => d.id) || [])];
  // Fichiers des dossiers impactés
  const { data: impactedFiles } = await supabase
    .from("files")
    .select("id")
    .eq("user_id", user.id)
    .in("folder_id", allFolderIds);
  const fileIds = impactedFiles?.map(f => f.id) || [];

  if (allFolderIds.length) {
    const { error: upFoldErr } = await supabase
      .from("folders")
      .update({ is_trashed: true })
      .in("id", allFolderIds);
    if (upFoldErr) throw new Error(upFoldErr.message);
  }
  if (fileIds.length) {
    const { error: upFileErr } = await supabase
      .from("files")
      .update({ is_trashed: true })
      .in("id", fileIds);
    if (upFileErr) throw new Error(upFileErr.message);
  }
  revalidatePath("/cloud");
  return { id };
}

export async function listTrash() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { folders: [], files: [] };
  const [foldersRes, filesRes] = await Promise.all([
    supabase.from("folders").select("id,name,parent_id,path,color,trashed_at").eq("user_id", user.id).eq("is_trashed", true).order("name"),
    supabase.from("files").select("id,name,folder_id,ext,mime,size,storage_path,trashed_at").eq("user_id", user.id).eq("is_trashed", true).order("name"),
  ]);
  if (foldersRes.error) throw dbError(foldersRes.error);
  if (filesRes.error) throw dbError(filesRes.error);
  return { folders: foldersRes.data || [], files: filesRes.data || [] };
}

export async function restoreFile(id: string) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Non authentifié");
  // récupérer fichier
  const { data: file, error: fErr } = await supabase
    .from("files")
    .select("id,name,folder_id")
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("is_trashed", true)
    .maybeSingle();
  if (fErr) throw new Error(fErr.message);
  if (!file) throw new Error("Fichier introuvable");
  // collisions actives
  let siblingsQuery = supabase.from("files").select("name").eq("user_id", user.id).eq("is_trashed", false);
  if (file.folder_id === null) siblingsQuery = siblingsQuery.is("folder_id", null); else siblingsQuery = siblingsQuery.eq("folder_id", file.folder_id);
  const { data: siblings } = await siblingsQuery;
  const existing = new Set((siblings || []).map(s => s.name.toLowerCase()));
  const finalName = autoRename(file.name, existing);
  const { error: upErr } = await supabase.from("files").update({ is_trashed: false, name: finalName }).eq("id", id);
  if (upErr) throw new Error(upErr.message);
  revalidatePath("/cloud");
  return { id, name: finalName };
}

export async function restoreFolder(id: string) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Non authentifié");
  // dossier ciblé
  const { data: folder, error: fErr } = await supabase
    .from("folders")
    .select("id,name,parent_id,path")
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("is_trashed", true)
    .maybeSingle();
  if (fErr) throw new Error(fErr.message);
  if (!folder) throw new Error("Dossier introuvable");
  // siblings actifs
  let siblingsQuery = supabase
    .from("folders")
    .select("name")
    .eq("user_id", user.id)
    .eq("is_trashed", false);
  if (folder.parent_id === null) siblingsQuery = siblingsQuery.is("parent_id", null); else siblingsQuery = siblingsQuery.eq("parent_id", folder.parent_id);
  const { data: siblings } = await siblingsQuery;
  const existing = new Set((siblings || []).map(s => s.name.toLowerCase()));
  const finalName = autoRename(folder.name, existing);

  // si renommé, recalcul path + descendants
  let newPath = folder.path;
  if (finalName !== folder.name) {
    const parentPath = (() => {
      if (!folder.parent_id) return "/";
      // récupérer parent
      return folder.path.split("/").slice(0, -1).join("/") || "/";
    })();
    newPath = parentPath === "/" ? `/${finalName}` : `${parentPath}/${finalName}`;
    // descendants
    const { data: descendants } = await supabase
      .from("folders")
      .select("id,path")
      .eq("user_id", user.id)
      .like("path", `${folder.path}/%`);
    // mise à jour dossier cible
    const { error: upMainErr } = await supabase.from("folders").update({ name: finalName, path: newPath }).eq("id", id);
    if (upMainErr) throw new Error(upMainErr.message);
    // mise à jour descendants paths
    for (const d of descendants || []) {
      const replaced = d.path.replace(folder.path + "/", newPath + "/");
      await supabase.from("folders").update({ path: replaced }).eq("id", d.id);
    }
  }
  // restaurer dossier + descendants + fichiers
  const { data: allDesc } = await supabase.from("folders").select("id").eq("user_id", user.id).like("path", `${newPath}/%`);
  const folderIds = [id, ...(allDesc?.map(d => d.id) || [])];
  if (folderIds.length) await supabase.from("folders").update({ is_trashed: false }).in("id", folderIds);
  // fichiers
  const { data: impactedFiles } = await supabase.from("files").select("id").eq("user_id", user.id).in("folder_id", folderIds);
  const fileIds = impactedFiles?.map(f => f.id) || [];
  if (fileIds.length) await supabase.from("files").update({ is_trashed: false }).in("id", fileIds);
  revalidatePath("/cloud");
  return { id, name: finalName };
}

export async function purgeTrash() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Non authentifié");
  const { data: trashedFiles } = await supabase
    .from("files")
    .select("id,storage_path")
    .eq("user_id", user.id)
    .eq("is_trashed", true);
  const { data: trashedFolders } = await supabase
    .from("folders")
    .select("id")
    .eq("user_id", user.id)
    .eq("is_trashed", true);
  const pathsToRemove = (trashedFiles || []).map(f => f.storage_path);
  if (pathsToRemove.length) {
    await supabase.storage.from(STORAGE_BUCKET).remove(pathsToRemove);
  }
  if (trashedFiles?.length) await supabase.from("files").delete().in("id", trashedFiles.map(f => f.id));
  if (trashedFolders?.length) await supabase.from("folders").delete().in("id", trashedFolders.map(f => f.id));
  revalidatePath("/cloud");
  return { purgedFiles: trashedFiles?.length || 0, purgedFolders: trashedFolders?.length || 0 };
}

// --- Rename & Move utilities ---
export async function renameFile(id: string, newName: string) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Non authentifié");
  newName = newName.trim();
  if (!newName) throw new Error("Nom requis");
  const { data: file, error: fErr } = await supabase
    .from("files")
    .select("id,name,folder_id")
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("is_trashed", false)
    .maybeSingle();
  if (fErr) throw new Error(fErr.message);
  if (!file) throw new Error("Fichier introuvable");
  let siblingsQuery = supabase.from("files").select("name").eq("user_id", user.id).eq("is_trashed", false);
  if (file.folder_id === null) siblingsQuery = siblingsQuery.is("folder_id", null); else siblingsQuery = siblingsQuery.eq("folder_id", file.folder_id);
  const { data: siblings } = await siblingsQuery;
  const existing = new Set((siblings || []).filter(s => s.name.toLowerCase() !== file.name.toLowerCase()).map(s => s.name.toLowerCase()));
  const finalName = autoRename(newName, existing);
  const { error: upErr } = await supabase.from("files").update({ name: finalName }).eq("id", id);
  if (upErr) throw new Error(upErr.message);
  revalidatePath("/cloud");
  return { id, name: finalName };
}

export async function setFolderColor(id: string, color: string | null) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Non authentifié");
  const { error } = await supabase
    .from("folders")
    .update({ color })
    .eq("id", id)
    .eq("user_id", user.id);
  if (error) throw new Error(error.message);
  revalidatePath("/cloud");
  return { id, color };
}

export async function trashMultipleFiles(ids: string[]) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Non authentifié");
  const { error } = await supabase
    .from("files")
    .update({ is_trashed: true })
    .in("id", ids)
    .eq("user_id", user.id);
  if (error) throw new Error(error.message);
  revalidatePath("/cloud");
  return { ids };
}

export async function trashMultipleFolders(ids: string[]) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Non authentifié");
  
  for (const id of ids) {
    await trashFolder(id);
  }
  
  return { ids };
}

export async function renameFolder(id: string, newName: string) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Non authentifié");
  newName = newName.trim();
  if (!newName) throw new Error("Nom requis");
  const { data: folder, error: fErr } = await supabase
    .from("folders")
    .select("id,name,parent_id,path")
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("is_trashed", false)
    .maybeSingle();
  if (fErr) throw new Error(fErr.message);
  if (!folder) throw new Error("Dossier introuvable");
  let siblingsQuery = supabase.from("folders").select("name").eq("user_id", user.id).eq("is_trashed", false);
  if (folder.parent_id === null) siblingsQuery = siblingsQuery.is("parent_id", null); else siblingsQuery = siblingsQuery.eq("parent_id", folder.parent_id);
  const { data: siblings } = await siblingsQuery;
  const existing = new Set((siblings || []).filter(s => s.name.toLowerCase() !== folder.name.toLowerCase()).map(s => s.name.toLowerCase()));
  const finalName = autoRename(newName, existing);
  if (finalName === folder.name) return { id, name: finalName };
  const oldPath = folder.path;
  const parentPath = oldPath.split("/").slice(0, -1).join("/") || "/"; // path includes folder name
  const newPath = parentPath === "/" ? `/${finalName}` : `${parentPath}/${finalName}`;
  // Update folder name/path
  const { error: upMain } = await supabase.from("folders").update({ name: finalName, path: newPath }).eq("id", id);
  if (upMain) throw new Error(upMain.message);
  // Update descendants paths
  const { data: descendants } = await supabase
    .from("folders")
    .select("id,path")
    .eq("user_id", user.id)
    .like("path", `${oldPath}/%`);
  for (const d of descendants || []) {
    const replaced = d.path.replace(oldPath + "/", newPath + "/");
    await supabase.from("folders").update({ path: replaced }).eq("id", d.id);
  }
  revalidatePath("/cloud");
  return { id, name: finalName };
}

async function resolveFolderPathRaw(userId: string, path: string) {
  if (path === "/" || path.trim() === "") return null;
  const supabase = await createSupabaseServerClient();
  const { data: folder } = await supabase
    .from("folders")
    .select("id")
    .eq("user_id", userId)
    .eq("path", path)
    .eq("is_trashed", false)
    .maybeSingle();
  return folder?.id || null;
}

export async function moveFile(id: string, targetParentPath: string) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Non authentifié");
  const { data: file, error: fErr } = await supabase
    .from("files")
    .select("id,name,folder_id")
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("is_trashed", false)
    .maybeSingle();
  if (fErr) throw new Error(fErr.message);
  if (!file) throw new Error("Fichier introuvable");
  const targetFolderId = await resolveFolderPathRaw(user.id, targetParentPath.trim());
  // collisions in target
  let siblingsQuery = supabase.from("files").select("name").eq("user_id", user.id).eq("is_trashed", false);
  if (targetFolderId === null) siblingsQuery = siblingsQuery.is("folder_id", null); else siblingsQuery = siblingsQuery.eq("folder_id", targetFolderId);
  const { data: siblings } = await siblingsQuery;
  const existing = new Set((siblings || []).map(s => s.name.toLowerCase()));
  const finalName = autoRename(file.name, existing);
  const { error: upErr } = await supabase
    .from("files")
    .update({ folder_id: targetFolderId, name: finalName })
    .eq("id", id);
  if (upErr) throw new Error(upErr.message);
  revalidatePath("/cloud");
  return { id, name: finalName, folder_id: targetFolderId };
}

export async function moveFolder(id: string, targetParentPath: string) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Non authentifié");
  const { data: folder, error: fErr } = await supabase
    .from("folders")
    .select("id,name,parent_id,path")
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("is_trashed", false)
    .maybeSingle();
  if (fErr) throw new Error(fErr.message);
  if (!folder) throw new Error("Dossier introuvable");
  const targetPathTrim = targetParentPath.trim();
  const newParentId = await resolveFolderPathRaw(user.id, targetPathTrim);
  // Safety: cannot move into own subtree
  if (targetPathTrim === folder.path || targetPathTrim.startsWith(folder.path + "/")) throw new Error("Impossible de déplacer dans un sous-dossier du dossier lui-même");
  // Siblings collisions in new parent
  let siblingsQuery = supabase.from("folders").select("name").eq("user_id", user.id).eq("is_trashed", false);
  if (newParentId === null) siblingsQuery = siblingsQuery.is("parent_id", null); else siblingsQuery = siblingsQuery.eq("parent_id", newParentId);
  const { data: siblings } = await siblingsQuery;
  const existing = new Set((siblings || []).map(s => s.name.toLowerCase()));
  const finalName = autoRename(folder.name, existing);
  // Build new path
  const parentPath = targetPathTrim === "/" || targetPathTrim === "" ? "/" : targetPathTrim;
  const newPath = parentPath === "/" ? `/${finalName}` : `${parentPath}/${finalName}`;
  const oldPath = folder.path;
  // Update folder record
  const { error: upMain } = await supabase
    .from("folders")
    .update({ parent_id: newParentId, name: finalName, path: newPath })
    .eq("id", id);
  if (upMain) throw new Error(upMain.message);
  // Update descendants
  const { data: descendants } = await supabase
    .from("folders")
    .select("id,path")
    .eq("user_id", user.id)
    .like("path", `${oldPath}/%`);
  for (const d of descendants || []) {
    const replaced = d.path.replace(oldPath + "/", newPath + "/");
    await supabase.from("folders").update({ path: replaced }).eq("id", d.id);
  }
  revalidatePath("/cloud");
  return { id, name: finalName, parent_id: newParentId };
}

// --- Tags management ---
const TAG_COLORS = ["blue","green","red","yellow","purple","pink","indigo","gray"] as const;
type TagColor = typeof TAG_COLORS[number];

function validateTagColor(color: string): TagColor {
  const c = color.trim().toLowerCase();
  if ((TAG_COLORS as readonly string[]).includes(c)) return c as TagColor;
  throw new Error("Couleur invalide (utiliser: " + TAG_COLORS.join(", ") + ")");
}

export async function listTags() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];
  const { data, error } = await supabase
    .from("tags")
    .select("id,name,color")
    .eq("user_id", user.id)
    .order("name");
  if (error) throw new Error(error.message);
  return data || [];
}

export async function createTag(name: string, color: string) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Non authentifié");
  name = name.trim();
  if (!name) throw new Error("Nom requis");
  const finalColor = validateTagColor(color);
  // collision nom (par user)
  const { data: existing } = await supabase
    .from("tags")
    .select("id")
    .eq("user_id", user.id)
    .ilike("name", name);
  if (existing && existing.length) throw new Error("Cette étiquette existe déjà");
  const { data: inserted, error } = await supabase
    .from("tags")
    .insert({ user_id: user.id, name, color: finalColor })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  revalidatePath("/cloud");
  return { id: inserted.id as string, name, color: finalColor };
}

export async function updateTag(id: string, name: string, color: string) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Non authentifié");
  name = name.trim();
  if (!name) throw new Error("Nom requis");
  const finalColor = validateTagColor(color);
  const { error } = await supabase
    .from("tags")
    .update({ name, color: finalColor })
    .match({ id, user_id: user.id });
  if (error) throw new Error(error.message);
  revalidatePath("/cloud");
  return { id, name, color: finalColor };
}

export async function deleteTag(id: string) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Non authentifié");
  // Vérifier que l'étiquette appartient bien à l'utilisateur avant de toucher aux liaisons (file_tags sans user_id)
  const { data: owned } = await supabase.from("tags").select("id").match({ id, user_id: user.id }).maybeSingle();
  if (!owned) throw new Error("Étiquette introuvable");
  await supabase.from("file_tags").delete().eq("tag_id", id);
  const { error } = await supabase.from("tags").delete().match({ id, user_id: user.id });
  if (error) throw new Error(error.message);
  revalidatePath("/cloud");
  return { id };
}

export async function getFileWithTags(fileId: string) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: file, error: fErr } = await supabase
    .from("files")
    .select("id,name,ext,mime,size,folder_id")
    .eq("id", fileId)
    .eq("user_id", user.id)
    .eq("is_trashed", false)
    .maybeSingle();
  if (fErr) throw new Error(fErr.message);
  if (!file) return null;
  // Join file_tags -> tags, filtrer tags par user
  const { data: tagLinks } = await supabase
    .from("file_tags")
    .select("tag_id, tags(id,name,color,user_id)")
    .eq("file_id", fileId)
    .eq("tags.user_id", user.id);
  const tags = (tagLinks || []).map((t: any) => t.tags).filter((t: any) => t && t.user_id === user.id).map((t: any) => ({ id: t.id, name: t.name, color: t.color }));
  return { ...file, tags };
}

export async function getFileMeta(fileId: string) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Non authentifié");
  const { data: file, error } = await supabase
    .from("files")
    .select("id,name,ext,mime,size,storage_path")
    .eq("id", fileId)
    .eq("user_id", user.id)
    .eq("is_trashed", false)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!file) throw new Error("Fichier introuvable");
  return file;
}

// Download URL (signed if private bucket, fallback public if bucket is public)
export async function getDownloadUrl(fileId: string, expiresIn: number = 600) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Non authentifié");
  const { data: file, error } = await supabase
    .from("files")
    .select("id,name,storage_path,user_id")
    .eq("id", fileId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!file) throw new Error("Fichier introuvable");
  const { data, error: signErr } = await supabase.storage
    .from(STORAGE_BUCKET)
    .createSignedUrl(file.storage_path, expiresIn, { download: file.name });
  if (data?.signedUrl) return { url: data.signedUrl };
  // Fallback to public URL (works only if bucket is public)
  const pub = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(file.storage_path, { download: file.name });
  if (pub?.data?.publicUrl) return { url: pub.data.publicUrl };
  throw new Error(signErr?.message || "Impossible de générer l'URL de téléchargement");
}

// Generate signed URL (server-side) with clearer errors

export async function assignTag(fileId: string, tagId: string) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Non authentifié");
  // Vérifier que fichier et tag appartiennent bien à user
  const { data: file, error: fErr } = await supabase.from("files").select("id").eq("id", fileId).eq("user_id", user.id).eq("is_trashed", false).maybeSingle();
  if (fErr) throw new Error(fErr.message);
  if (!file) throw new Error("Fichier introuvable");
  const { data: tag, error: tErr } = await supabase.from("tags").select("id").eq("id", tagId).eq("user_id", user.id).maybeSingle();
  if (tErr) throw new Error(tErr.message);
  if (!tag) throw new Error("Tag introuvable");
  // Vérifier existence relation
  const { data: existing } = await supabase
    .from("file_tags")
    .select("file_id")
    .eq("file_id", fileId)
    .eq("tag_id", tagId)
    .limit(1);
  if (existing && existing.length) return { fileId, tagId, status: "already" };
  const { error } = await supabase.from("file_tags").insert({ file_id: fileId, tag_id: tagId });
  if (error) throw new Error(error.message);
  revalidatePath("/cloud");
  return { fileId, tagId };
}

export async function removeTag(fileId: string, tagId: string) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Non authentifié");
  // Vérifier que fichier appartient à user (sécurité)
  const { data: file } = await supabase.from("files").select("id").eq("id", fileId).eq("user_id", user.id).maybeSingle();
  if (!file) throw new Error("Fichier introuvable ou accès interdit");
  const { error } = await supabase
    .from("file_tags")
    .delete()
    .eq("file_id", fileId)
    .eq("tag_id", tagId);
  if (error) throw new Error(error.message);
  revalidatePath("/cloud");
  return { fileId, tagId };
}

// --- Search Files ---
interface SearchOptions { q?: string; tagIds?: string[]; mimePrefix?: string | null; limit?: number; }
export async function searchFiles(opts: SearchOptions) {
  const { q = "", tagIds = [], mimePrefix = null, limit = 50 } = opts;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];

  // Base query (name like) & mime prefix
  let filesQuery = supabase
    .from("files")
    .select(FILE_COLS)
    .eq("user_id", user.id)
    .eq("is_trashed", false)
    .order("name")
    .limit(limit);
  if (q.trim()) filesQuery = filesQuery.ilike("name", `%${q.trim()}%`);
  if (mimePrefix) filesQuery = filesQuery.ilike("mime", `${mimePrefix}%`);
  const { data: baseFiles, error: baseErr } = await filesQuery;
  if (baseErr) throw dbError(baseErr);
  let filtered = baseFiles || [];

  // Tag filtering (intersection: file must have all tagIds)
  if (tagIds.length) {
    const { data: tagLinks } = await supabase
      .from("file_tags")
      .select("file_id, tag_id")
      .in("tag_id", tagIds);
    const counts = new Map<string, number>();
    (tagLinks || []).forEach(l => counts.set(l.file_id, (counts.get(l.file_id) || 0) + 1));
    const validIds = Array.from(counts.entries()).filter(([_, c]) => c === tagIds.length).map(([id]) => id);
    filtered = filtered.filter(f => validIds.includes(f.id));
  }

  // Retrieve tags for filtered files
  const fileIds = filtered.map(f => f.id);
  let tagsByFile: Record<string, { id: string; name: string; color: string }[]> = {};
  if (fileIds.length) {
    const { data: links } = await supabase
      .from("file_tags")
      .select("file_id, tags(id,name,color,user_id)")
      .in("file_id", fileIds)
      .eq("tags.user_id", user.id);
    (links || []).forEach((l: any) => {
      if (!l.tags) return;
      if (!tagsByFile[l.file_id]) tagsByFile[l.file_id] = [];
      tagsByFile[l.file_id].push({ id: l.tags.id, name: l.tags.name, color: l.tags.color });
    });
  }

  // Emplacement de chaque résultat (chemin du dossier parent)
  const folderIds = Array.from(new Set(filtered.map((f) => f.folder_id).filter(Boolean))) as string[];
  const pathById = new Map<string, string>();
  if (folderIds.length) {
    const { data: parents } = await supabase.from("folders").select("id,path").eq("user_id", user.id).in("id", folderIds);
    (parents || []).forEach((p) => pathById.set(p.id, p.path));
  }

  return filtered.map(f => ({
    ...f,
    tags: tagsByFile[f.id] || [],
    folder_path: f.folder_id ? pathById.get(f.folder_id) ?? null : "/",
  }));
}

// --- Utilitaires pour l'interface ---

/** Tous les dossiers actifs, pour l'arborescence de « Déplacer vers… ». */
export async function listAllFolders() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];
  const { data, error } = await supabase
    .from("folders")
    .select("id,name,path,parent_id,color")
    .eq("user_id", user.id)
    .eq("is_trashed", false)
    .order("path");
  if (error) throw new Error(error.message);
  return data || [];
}

/** Supprime la fiche d'un fichier dont l'envoi a échoué, pour ne pas laisser de fichier fantôme. */
export async function discardUpload(fileId: string) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Non authentifié");
  const { error } = await supabase.from("files").delete().match({ id: fileId, user_id: user.id });
  if (error) throw new Error(error.message);
  revalidatePath("/cloud");
  return { id: fileId };
}

// --- Lot 2 : étiquettes, espace utilisé, partage ---

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;
type TagRef = { id: string; name: string; color: string };
type FileRow = {
  id: string;
  name: string;
  ext: string;
  mime: string;
  size: number;
  folder_id: string | null;
  storage_path: string;
  created_at?: string;
  updated_at?: string;
  is_favorite?: boolean;
};

/** Ajoute à chaque fichier ses étiquettes et l'emplacement de son dossier. */
async function withContext(supabase: ServerClient, userId: string, files: FileRow[]) {
  const folderIds = Array.from(new Set(files.map((f) => f.folder_id).filter(Boolean))) as string[];
  const pathById = new Map<string, string>();
  for (const ids of chunk(folderIds)) {
    const { data } = await supabase.from("folders").select("id,path").eq("user_id", userId).in("id", ids);
    (data || []).forEach((p: { id: string; path: string }) => pathById.set(p.id, p.path));
  }
  const tagsByFile = await tagsForFiles(supabase, userId, files.map((f) => f.id));
  return files.map((f) => ({
    ...f,
    tags: tagsByFile[f.id] || [],
    folder_path: f.folder_id ? pathById.get(f.folder_id) ?? null : "/",
  }));
}

function chunk<T>(items: T[], size = 150): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Lit toutes les lignes d'une requête, par pages de 1000 (limite par défaut de Supabase). */
async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data || []));
    if (!data || data.length < 1000) return rows;
  }
}

/** Étiquettes des fichiers donnés, regroupées par fichier et triées par nom. */
async function tagsForFiles(supabase: ServerClient, userId: string, fileIds: string[]) {
  const byFile: Record<string, TagRef[]> = {};
  for (const ids of chunk(fileIds)) {
    const { data } = await supabase.from("file_tags").select("file_id, tags(id,name,color,user_id)").in("file_id", ids);
    (data || []).forEach((link: any) => {
      const tag = Array.isArray(link.tags) ? link.tags[0] : link.tags;
      if (!tag || tag.user_id !== userId) return;
      if (!byFile[link.file_id]) byFile[link.file_id] = [];
      byFile[link.file_id].push({ id: tag.id, name: tag.name, color: tag.color });
    });
  }
  Object.values(byFile).forEach((tags) => tags.sort((a, b) => a.name.localeCompare(b.name, "fr", { sensitivity: "base" })));
  return byFile;
}

/** Étiquettes avec le nombre de fichiers (hors corbeille) qui les portent. */
export async function listTagsWithCounts() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];
  const { data: tags, error } = await supabase.from("tags").select("id,name,color").eq("user_id", user.id).order("name");
  if (error) throw new Error(error.message);
  if (!tags?.length) return [];

  const links: { file_id: string; tag_id: string }[] = [];
  for (const ids of chunk(tags.map((t) => t.id))) {
    links.push(...(await fetchAll<{ file_id: string; tag_id: string }>((from, to) =>
      supabase.from("file_tags").select("file_id,tag_id").in("tag_id", ids).range(from, to)
    )));
  }
  const trashed = new Set(
    (await fetchAll<{ id: string }>((from, to) =>
      supabase.from("files").select("id").eq("user_id", user.id).eq("is_trashed", true).range(from, to)
    )).map((f) => f.id)
  );
  const counts = new Map<string, number>();
  links.forEach((l) => {
    if (!trashed.has(l.file_id)) counts.set(l.tag_id, (counts.get(l.tag_id) || 0) + 1);
  });
  return tags.map((t) => ({ ...t, count: counts.get(t.id) || 0 }));
}

/** Tous les fichiers (hors corbeille) qui portent une étiquette, avec leur emplacement. */
export async function listFilesByTag(tagId: string) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Non authentifié");
  const { data: tag, error: tErr } = await supabase.from("tags").select("id,name,color").match({ id: tagId, user_id: user.id }).maybeSingle();
  if (tErr) throw new Error(tErr.message);
  if (!tag) throw new Error("Étiquette introuvable");

  const links = await fetchAll<{ file_id: string }>((from, to) =>
    supabase.from("file_tags").select("file_id").eq("tag_id", tagId).range(from, to)
  );
  const fileIds = Array.from(new Set(links.map((l) => l.file_id)));
  const files: FileRow[] = [];
  for (const ids of chunk(fileIds)) {
    const { data, error } = await supabase
      .from("files")
      .select(FILE_COLS)
      .eq("user_id", user.id)
      .eq("is_trashed", false)
      .in("id", ids);
    if (error) throw dbError(error);
    files.push(...((data || []) as FileRow[]));
  }

  files.sort((a, b) => a.name.localeCompare(b.name, "fr", { numeric: true, sensitivity: "base" }));
  return { tag, files: await withContext(supabase, user.id, files) };
}

/** Ajoute une étiquette à plusieurs fichiers d'un coup (ceux qui l'ont déjà sont ignorés). */
export async function assignTagToFiles(fileIds: string[], tagId: string) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Non authentifié");
  const { data: tag } = await supabase.from("tags").select("id").match({ id: tagId, user_id: user.id }).maybeSingle();
  if (!tag) throw new Error("Étiquette introuvable");
  let added = 0;
  for (const ids of chunk(Array.from(new Set(fileIds)))) {
    const { data: owned, error } = await supabase.from("files").select("id").eq("user_id", user.id).eq("is_trashed", false).in("id", ids);
    if (error) throw new Error(error.message);
    const { data: existing } = await supabase.from("file_tags").select("file_id").eq("tag_id", tagId).in("file_id", ids);
    const already = new Set((existing || []).map((l) => l.file_id));
    const rows = (owned || []).filter((f) => !already.has(f.id)).map((f) => ({ file_id: f.id, tag_id: tagId }));
    if (rows.length) {
      const { error: insErr } = await supabase.from("file_tags").insert(rows);
      if (insErr) throw new Error(insErr.message);
      added += rows.length;
    }
  }
  revalidatePath("/cloud");
  return { added };
}

/** Retire une étiquette de plusieurs fichiers. */
export async function removeTagFromFiles(fileIds: string[], tagId: string) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Non authentifié");
  const { data: tag } = await supabase.from("tags").select("id").match({ id: tagId, user_id: user.id }).maybeSingle();
  if (!tag) throw new Error("Étiquette introuvable");
  for (const ids of chunk(Array.from(new Set(fileIds)))) {
    const { data: owned } = await supabase.from("files").select("id").eq("user_id", user.id).in("id", ids);
    const ownedIds = (owned || []).map((f) => f.id);
    if (!ownedIds.length) continue;
    const { error } = await supabase.from("file_tags").delete().eq("tag_id", tagId).in("file_id", ownedIds);
    if (error) throw new Error(error.message);
  }
  revalidatePath("/cloud");
  return { tagId };
}

/** Espace occupé dans le stockage, corbeille comprise, réparti par type. */
export async function getStorageUsage(): Promise<StorageUsage> {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  const usage: StorageUsage = { total: 0, trash: 0, files: 0, byKind: { image: 0, video: 0, doc: 0, other: 0 } };
  if (!user) return usage;
  const rows = await fetchAll<{ size: number | null; mime: string | null; ext: string | null; is_trashed: boolean }>((from, to) =>
    supabase.from("files").select("size,mime,ext,is_trashed").eq("user_id", user.id).range(from, to)
  );
  for (const r of rows) {
    const size = Number(r.size) || 0;
    usage.total += size;
    if (r.is_trashed) {
      usage.trash += size;
    } else {
      usage.files += 1;
      usage.byKind[storageKindOf(r.mime, r.ext)] += size;
    }
  }
  return usage;
}

const SHARE_DURATIONS = [3600, 86400, 604800];

/** Lien temporaire pour ouvrir un fichier sans compte. Il reste valable jusqu'à son expiration. */
export async function createShareLink(fileId: string, seconds: number) {
  if (!SHARE_DURATIONS.includes(seconds)) throw new Error("Durée non prise en charge");
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Non authentifié");
  const { data: file, error } = await supabase
    .from("files")
    .select("id,storage_path")
    .match({ id: fileId, user_id: user.id })
    .eq("is_trashed", false)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!file) throw new Error("Fichier introuvable");
  const { data, error: signErr } = await supabase.storage.from(STORAGE_BUCKET).createSignedUrl(file.storage_path, seconds);
  if (signErr || !data?.signedUrl) throw new Error(signErr?.message || "Impossible de créer le lien");
  return { url: data.signedUrl, expiresAt: new Date(Date.now() + seconds * 1000).toISOString() };
}

// --- Lot 3 : Récents, Favoris, corbeille datée ---

/** Derniers fichiers ajoutés ou modifiés (renommés, déplacés), du plus récent au plus ancien. */
export async function listRecentFiles(limit = 60) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];
  const { data, error } = await supabase
    .from("files")
    .select(FILE_COLS)
    .eq("user_id", user.id)
    .eq("is_trashed", false)
    .order("updated_at", { ascending: false })
    .limit(Math.min(Math.max(limit, 1), 200));
  if (error) throw dbError(error);
  return withContext(supabase, user.id, (data || []) as FileRow[]);
}

/** Dossiers et fichiers marqués en favori. */
export async function listFavorites() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { folders: [], files: [] };
  const [foldersRes, filesRes] = await Promise.all([
    supabase.from("folders").select(FOLDER_COLS).eq("user_id", user.id).eq("is_trashed", false).eq("is_favorite", true).order("name"),
    supabase.from("files").select(FILE_COLS).eq("user_id", user.id).eq("is_trashed", false).eq("is_favorite", true).order("name"),
  ]);
  if (foldersRes.error) throw dbError(foldersRes.error);
  if (filesRes.error) throw dbError(filesRes.error);
  return {
    folders: foldersRes.data || [],
    files: await withContext(supabase, user.id, (filesRes.data || []) as FileRow[]),
  };
}

/** Ajoute ou retire des fichiers et des dossiers des favoris. */
export async function setFavorite(fileIds: string[], folderIds: string[], value: boolean) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Non authentifié");
  for (const ids of chunk(Array.from(new Set(fileIds)))) {
    const { error } = await supabase.from("files").update({ is_favorite: value }).eq("user_id", user.id).in("id", ids);
    if (error) throw dbError(error);
  }
  for (const ids of chunk(Array.from(new Set(folderIds)))) {
    const { error } = await supabase.from("folders").update({ is_favorite: value }).eq("user_id", user.id).in("id", ids);
    if (error) throw dbError(error);
  }
  revalidatePath("/cloud");
  return { value };
}

/**
 * Efface définitivement ce qui est dans la corbeille depuis plus de 30 jours.
 * Appelé à chaque visite du Cloud : pas besoin de tâche planifiée ni de clé de service.
 */
export async function purgeExpiredTrash() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { purgedFiles: 0, purgedFolders: 0 };
  const cutoff = new Date(Date.now() - TRASH_RETENTION_DAYS * 86_400_000).toISOString();

  const expiredFiles = await fetchAll<{ id: string; storage_path: string }>((from, to) =>
    supabase.from("files").select("id,storage_path").eq("user_id", user.id).eq("is_trashed", true).lt("trashed_at", cutoff).range(from, to)
  );
  let purgedFiles = 0;
  for (const batch of chunk(expiredFiles, 100)) {
    const paths = batch.map((f) => f.storage_path).filter(Boolean);
    if (paths.length) {
      const { error: rmErr } = await supabase.storage.from(STORAGE_BUCKET).remove(paths);
      if (rmErr) throw new Error(rmErr.message); // on garde les fiches si le stockage n'a pas pu être vidé
    }
    const ids = batch.map((f) => f.id);
    await supabase.from("file_tags").delete().in("file_id", ids);
    const { error } = await supabase.from("files").delete().eq("user_id", user.id).in("id", ids);
    if (error) throw dbError(error);
    purgedFiles += ids.length;
  }

  const { data: expiredFolders, error: fErr } = await supabase
    .from("folders")
    .select("id")
    .eq("user_id", user.id)
    .eq("is_trashed", true)
    .lt("trashed_at", cutoff);
  if (fErr) throw dbError(fErr);
  let purgedFolders = 0;
  if (expiredFolders?.length) {
    // Un dossier encore référencé (fichier restauré entre-temps…) est simplement retenté à la prochaine visite.
    const { error } = await supabase.from("folders").delete().eq("user_id", user.id).in("id", expiredFolders.map((f: { id: string }) => f.id));
    if (!error) purgedFolders = expiredFolders.length;
  }

  if (purgedFiles || purgedFolders) revalidatePath("/cloud");
  return { purgedFiles, purgedFolders };
}
