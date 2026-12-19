import ListingsView from "@/components/appart/ListingsView";

export const metadata = { title: "Appart · Mes annonces" };
// Vérification des liens et lecture des ventes : quelques secondes par appel au plus.
export const maxDuration = 60;

export default function AnnoncesPage() {
  return <ListingsView />;
}
