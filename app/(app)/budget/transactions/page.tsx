import LedgerPage from "@/components/budget/LedgerPage";
import { EXPENSE_CATEGORIES } from "@/lib/budget/format";

export default function BudgetTransactionsPage() {
  return (
    <LedgerPage
      config={{
        table: "transactions",
        kind: "expense",
        title: "Dépenses",
        eyebrow: "Toutes tes sorties d'argent, mois par mois",
        newLabel: "Nouvelle dépense",
        editLabel: "Modifier la dépense",
        emptyLabel: "Aucune dépense en",
        topLabel: "Plus gros poste",
        placeholder: "Ex. Franprix, Navigo…",
        categories: EXPENSE_CATEGORIES,
      }}
    />
  );
}
