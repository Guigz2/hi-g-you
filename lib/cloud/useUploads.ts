"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { STORAGE_BUCKET } from "@/lib/storage/config";
import { discardUpload, uploadMetadata } from "@/app/(app)/cloud/actions";

export type UploadItem = {
  key: string;
  name: string;
  size: number;
  folderId: string | null;
  progress: number; // 0 à 1
  status: "pending" | "uploading" | "done" | "error";
  error?: string;
};

/**
 * Envoie le fichier au stockage Supabase avec suivi de progression.
 * Même requête que supabase-js (POST /storage/v1/object), mais en XMLHttpRequest
 * pour connaître l'avancement. En cas d'échec, repli sur supabase-js.
 */
async function uploadWithProgress(
  supabase: ReturnType<typeof createSupabaseBrowserClient>,
  storagePath: string,
  file: File,
  onProgress: (ratio: number) => void
) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const {
    data: { session },
  } = await supabase.auth.getSession();

  // Envoi d'origine via supabase-js (sans progression).
  const fallback = async () => {
    const { error } = await supabase.storage.from(STORAGE_BUCKET).upload(storagePath, file, { upsert: false });
    if (error) {
      if (/bucket not found/i.test(error.message)) {
        throw new Error(`Espace de stockage « ${STORAGE_BUCKET} » introuvable dans Supabase`);
      }
      throw new Error(error.message);
    }
    onProgress(1);
  };

  if (!base || !anonKey || !session) return fallback();

  const ok = await new Promise<boolean>((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${base}/storage/v1/object/${STORAGE_BUCKET}/${storagePath}`);
    xhr.setRequestHeader("Authorization", `Bearer ${session.access_token}`);
    xhr.setRequestHeader("apikey", anonKey);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    // Au moindre échec (réseau, CORS ou réponse d'erreur), on retente avec supabase-js.
    xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300);
    xhr.onerror = () => resolve(false);
    const form = new FormData();
    form.append("cacheControl", "3600");
    form.append("", file);
    xhr.send(form);
  });

  if (!ok) {
    onProgress(0);
    return fallback();
  }
  onProgress(1);
}

/** File d'attente d'import : un fichier à la fois, progression, et nettoyage si l'envoi échoue. */
export function useUploads(onUploaded: (folderId: string | null) => void) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [items, setItems] = useState<UploadItem[]>([]);
  const queue = useRef<{ key: string; file: File; folderId: string | null }[]>([]);
  const running = useRef(false);
  const onUploadedRef = useRef(onUploaded);

  useEffect(() => {
    onUploadedRef.current = onUploaded;
  }, [onUploaded]);

  const update = useCallback((key: string, patch: Partial<UploadItem>) => {
    setItems((prev) => prev.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  }, []);

  const pump = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    while (queue.current.length) {
      const { key, file, folderId } = queue.current.shift()!;
      update(key, { status: "uploading", progress: 0 });
      let fileId: string | null = null;
      try {
        const meta = await uploadMetadata(folderId, file.name, file.type || "application/octet-stream", file.size);
        fileId = meta.id;
        update(key, { name: meta.finalName });
        await uploadWithProgress(supabase, meta.storagePath, file, (p) => update(key, { progress: p }));
        update(key, { status: "done", progress: 1 });
        onUploadedRef.current(folderId);
      } catch (e: any) {
        // La fiche a été créée mais le fichier n'est pas arrivé : on la retire.
        if (fileId) {
          try {
            await discardUpload(fileId);
          } catch {}
        }
        update(key, { status: "error", error: e?.message || "Échec de l'envoi" });
      }
    }
    running.current = false;
  }, [supabase, update]);

  const add = useCallback(
    (files: FileList | File[], folderId: string | null) => {
      const list = Array.from(files).filter((f) => f.size > 0 || f.type);
      if (!list.length) return;
      const added = list.map((file) => ({
        key: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        file,
        folderId,
      }));
      queue.current.push(...added);
      setItems((prev) => [
        ...prev,
        ...added.map(({ key, file }) => ({
          key,
          name: file.name,
          size: file.size,
          folderId,
          progress: 0,
          status: "pending" as const,
        })),
      ]);
      void pump();
    },
    [pump]
  );

  const clearFinished = useCallback(() => {
    setItems((prev) => prev.filter((i) => i.status === "pending" || i.status === "uploading"));
  }, []);

  return { items, add, clearFinished };
}
