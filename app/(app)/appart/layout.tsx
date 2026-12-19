import AppartSidebar from "@/components/nav/AppartSidebar";
import { budgetFontVariables } from "@/lib/budget/fonts";

export default function AppartLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className={`${budgetFontVariables} min-h-screen bg-budget-bg font-budget text-budget-text [color-scheme:dark] lg:flex`}>
      <AppartSidebar />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
