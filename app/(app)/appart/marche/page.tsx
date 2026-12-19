import MarketView from "@/components/appart/MarketView";

export const metadata = { title: "Appart · Prix du marché" };
// La première lecture des ventes d'une ville peut prendre quelques secondes.
export const maxDuration = 60;

export default function MarchePage() {
  return <MarketView />;
}
