"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Clock, Cloud, FolderClosed, Star, Trash2 } from "lucide-react";
import AppSidebar, { type SidebarSection } from "@/components/nav/AppSidebar";
import StorageGauge from "@/components/cloud/StorageGauge";
import { getStorageUsage, listTagsWithCounts, purgeExpiredTrash } from "@/app/(app)/cloud/actions";
import { notifyCloudChanged, useCloudChanged } from "@/lib/cloud/events";
import { tagHex, type TagWithCount } from "@/lib/cloud/tags";
import type { StorageUsage } from "@/lib/cloud/storage";

/** Barre latérale du Cloud : Mon Drive, Corbeille, étiquettes et espace utilisé. */
export default function CloudSidebar() {
  const [tags, setTags] = useState<TagWithCount[]>([]);
  const [usage, setUsage] = useState<StorageUsage | null>(null);

  const load = useCallback(() => {
    listTagsWithCounts()
      .then((t) => setTags(t as TagWithCount[]))
      .catch(() => {});
    getStorageUsage()
      .then(setUsage)
      .catch(() => {});
  }, []);

  useEffect(load, [load]);
  useCloudChanged(load);

  // Efface ce qui est dans la corbeille depuis plus de 30 jours, une fois par visite du Cloud.
  useEffect(() => {
    purgeExpiredTrash()
      .then((r) => {
        if (r.purgedFiles || r.purgedFolders) notifyCloudChanged();
      })
      .catch(() => {});
  }, []);

  return (
    <Suspense fallback={<SidebarView tags={tags} usage={usage} tagParam={null} />}>
      <SidebarWithParams tags={tags} usage={usage} />
    </Suspense>
  );
}

function SidebarWithParams({ tags, usage }: { tags: TagWithCount[]; usage: StorageUsage | null }) {
  const tagParam = useSearchParams().get("tag");
  return <SidebarView tags={tags} usage={usage} tagParam={tagParam} />;
}

function SidebarView({ tags, usage, tagParam }: { tags: TagWithCount[]; usage: StorageUsage | null; tagParam: string | null }) {
  const sections: SidebarSection[] = [
    {
      items: [
        { href: "/cloud", label: "Mon Drive", icon: FolderClosed, exact: true, ...(tagParam ? { active: false } : {}) },
        { href: "/cloud/recents", label: "Récents", icon: Clock },
        { href: "/cloud/favoris", label: "Favoris", icon: Star },
        { href: "/cloud/corbeille", label: "Corbeille", icon: Trash2 },
      ],
    },
  ];
  if (tags.length) {
    sections.push({
      title: "Étiquettes",
      items: tags.map((t) => ({
        href: `/cloud?tag=${t.id}`,
        label: t.name,
        dot: tagHex(t.color),
        count: t.count,
        active: tagParam === t.id,
      })),
    });
  }

  return (
    <AppSidebar
      brand="Cloud"
      brandIcon={Cloud}
      brandLabel="Cloud, retour à l'accueil"
      navLabel="Navigation du Cloud"
      sections={sections}
      footer={<StorageGauge usage={usage} />}
    />
  );
}
