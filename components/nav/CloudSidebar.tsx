"use client";

import { Cloud, FolderClosed, Trash2 } from "lucide-react";
import AppSidebar from "@/components/nav/AppSidebar";

export default function CloudSidebar() {
  return (
    <AppSidebar
      brand="Cloud"
      brandIcon={Cloud}
      brandLabel="Cloud, retour à l'accueil"
      navLabel="Navigation du Cloud"
      sections={[
        {
          items: [
            { href: "/cloud", label: "Mon Drive", icon: FolderClosed, exact: true },
            { href: "/cloud/corbeille", label: "Corbeille", icon: Trash2 },
          ],
        },
      ]}
    />
  );
}
