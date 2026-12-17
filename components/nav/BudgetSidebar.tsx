"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowDownLeft, ArrowUpRight, Home, PieChart, Repeat, type LucideIcon } from "lucide-react";

type NavItem = { href: string; label: string; icon: LucideIcon };

const sections: { title: string; items: NavItem[] }[] = [
  {
    title: "Suivi",
    items: [
      { href: "/budget/transactions", label: "Dépenses", icon: ArrowUpRight },
      { href: "/budget/credit", label: "Crédits", icon: ArrowDownLeft },
      { href: "/budget/mensualite", label: "Mensualités", icon: Repeat },
    ],
  },
  {
    title: "Analyse",
    items: [{ href: "/budget/finances", label: "Finances", icon: PieChart }],
  },
];

export default function BudgetSidebar() {
  const pathname = usePathname();

  return (
    <aside className="border-b border-budget-line bg-budget-side font-budget lg:w-60 lg:shrink-0 lg:border-b-0 lg:border-r">
      <div className="flex flex-col gap-3 px-4 py-4 lg:sticky lg:top-0 lg:max-h-screen lg:gap-8 lg:overflow-y-auto lg:py-7">
        <Link
          href="/"
          aria-label="Budget App, retour à l'accueil"
          className="flex items-center gap-3 self-start rounded-xl px-2 py-1 focus-visible:outline-2 focus-visible:outline-budget-accent"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-budget-accent text-budget-on-accent">
            <Home size={20} aria-hidden />
          </span>
          <span className="font-budget-pixel text-lg leading-tight text-budget-strong">Budget App</span>
        </Link>

        <nav aria-label="Navigation du budget" className="-mx-4 overflow-x-auto px-4 lg:mx-0 lg:overflow-visible lg:px-0">
          <div className="flex gap-1 lg:flex-col">
            {sections.map((section, i) => (
              <div key={section.title} className={`contents lg:flex lg:flex-col lg:gap-1 ${i > 0 ? "lg:mt-5" : ""}`}>
                <span className="hidden px-3 pb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-budget-faint lg:block">
                  {section.title}
                </span>
                {section.items.map(({ href, label, icon: Icon }) => {
                  const active = pathname === href || pathname.startsWith(`${href}/`);
                  return (
                    <Link
                      key={href}
                      href={href}
                      aria-current={active ? "page" : undefined}
                      className={`flex min-h-11 shrink-0 items-center gap-3 whitespace-nowrap rounded-xl px-3 text-[15px] transition-colors focus-visible:outline-2 focus-visible:outline-budget-accent ${
                        active ? "bg-budget-accent/15 font-semibold text-white" : "text-budget-soft hover:bg-budget-hover"
                      }`}
                    >
                      <Icon size={20} aria-hidden className={active ? "text-budget-accent" : "text-budget-faint"} />
                      {label}
                    </Link>
                  );
                })}
              </div>
            ))}
          </div>
        </nav>
      </div>
    </aside>
  );
}
