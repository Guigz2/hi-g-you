import LedgerPage from "@/components/budget/LedgerPage";
import { CREDIT_CATEGORIES } from "@/lib/budget/format";

export default function BudgetCreditsPage() {
  return (
    <LedgerPage
      config={{
        table: "credits",
        kind: "credit",
        title: "Crédits",
        eyebrow: "Tout l'argent qui rentre, mois par mois",
        newLabel: "Nouveau crédit",
        editLabel: "Modifier le crédit",
        emptyLabel: "Aucun crédit en",
        topLabel: "Première source",
        placeholder: "Ex. Salaire, remboursement…",
        categories: CREDIT_CATEGORIES,
      }}
    />
  );
}
