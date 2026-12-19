import CloudSidebar from "@/components/nav/CloudSidebar";
import { budgetFontVariables } from "@/lib/budget/fonts";

export default function CloudLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className={`${budgetFontVariables} min-h-screen bg-budget-bg font-budget text-budget-text [color-scheme:dark] lg:flex`}>
      <CloudSidebar />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
