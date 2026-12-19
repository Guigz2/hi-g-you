"use client";

import { Heart, Home, Search, SlidersHorizontal } from "lucide-react";
import AppSidebar from "@/components/nav/AppSidebar";

/** Barre latérale d'Appart : recherches, annonces gardées et critères. */
export default function AppartSidebar() {
  return (
    <AppSidebar
      brand="Appart"
      brandIcon={Home}
      brandLabel="Appart, retour à l'accueil"
      navLabel="Navigation d'Appart"
      sections={[
        {
          items: [
            { href: "/appart", label: "Mes recherches", icon: Search, exact: true },
            { href: "/appart/annonces", label: "Mes annonces", icon: Heart },
            { href: "/appart/criteres", label: "Mes critères", icon: SlidersHorizontal },
          ],
        },
      ]}
    />
  );
}
