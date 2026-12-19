"use client";

import { Heart, Home, Search, Share, SlidersHorizontal, TrendingUp } from "lucide-react";
import AppSidebar from "@/components/nav/AppSidebar";

/** Barre latérale d'Appart : recherches, annonces gardées, prix du marché, critères et raccourci iPad. */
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
            { href: "/appart/marche", label: "Prix du marché", icon: TrendingUp },
            { href: "/appart/criteres", label: "Mes critères", icon: SlidersHorizontal },
            { href: "/appart/raccourci", label: "Depuis l'iPad", icon: Share },
          ],
        },
      ]}
    />
  );
}
