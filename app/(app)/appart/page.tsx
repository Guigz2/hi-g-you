import { Suspense } from "react";
import SearchHub from "@/components/appart/SearchHub";

export const metadata = { title: "Appart · Mes recherches" };

export default function AppartPage() {
  return (
    <Suspense fallback={<p className="px-8 py-8 text-sm text-budget-muted">Chargement…</p>}>
      <SearchHub />
    </Suspense>
  );
}
