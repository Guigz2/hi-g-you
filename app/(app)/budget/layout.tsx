import BudgetSidebar from "@/components/nav/BudgetSidebar";
import { budgetFontVariables } from "@/lib/budget/fonts";

export default function BudgetLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className={`${budgetFontVariables} min-h-screen lg:flex`}>
      <BudgetSidebar />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
