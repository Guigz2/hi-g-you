"use client";

import { ArrowDownLeft, ArrowUpRight, Home, PieChart, Repeat } from "lucide-react";
import AppSidebar from "@/components/nav/AppSidebar";

export default function BudgetSidebar() {
  return (
    <AppSidebar
      brand="Budget App"
      brandIcon={Home}
      brandLabel="Budget App, retour à l'accueil"
      navLabel="Navigation du budget"
      sections={[
        {
          title: "Suivi",
          items: [
            { href: "/budget/transactions", label: "Dépenses", icon: ArrowUpRight },
            { href: "/budget/credit", label: "Crédits", icon: ArrowDownLeft },
            { href: "/budget/mensualite", label: "Mensualités", icon: Repeat },
          ],
        },
        { title: "Analyse", items: [{ href: "/budget/finances", label: "Finances", icon: PieChart }] },
      ]}
    />
  );
}
