"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";

export type SidebarItem = {
  href: string;
  label: string;
  /** Icône, ou à défaut une pastille de couleur (`dot`). */
  icon?: LucideIcon;
  dot?: string;
  /** Nombre affiché à droite (ex. fichiers d'une étiquette). */
  count?: number;
  exact?: boolean;
  /** Force l'état actif quand le chemin seul ne suffit pas (paramètres d'URL). */
  active?: boolean;
};
export type SidebarSection = { title?: string; items: SidebarItem[] };

/**
 * Barre latérale commune aux espaces du site (Budget, Cloud…).
 * Sur ordinateur : colonne fixe à gauche. Sur mobile : bandeau en haut avec onglets défilants.
 */
export default function AppSidebar({
  brand,
  brandIcon: BrandIcon,
  brandHref = "/",
  brandLabel,
  navLabel,
  sections,
  footer,
}: {
  brand: string;
  brandIcon: LucideIcon;
  brandHref?: string;
  brandLabel: string;
  navLabel: string;
  sections: SidebarSection[];
  footer?: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <aside className="border-b border-budget-line bg-budget-side font-budget lg:w-60 lg:shrink-0 lg:border-b-0 lg:border-r">
      <div className="flex flex-col gap-3 px-4 py-4 lg:sticky lg:top-0 lg:max-h-screen lg:min-h-screen lg:gap-8 lg:overflow-y-auto lg:py-7">
        <Link
          href={brandHref}
          aria-label={brandLabel}
          className="flex items-center gap-3 self-start rounded-xl px-2 py-1 focus-visible:outline-2 focus-visible:outline-budget-accent"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-budget-accent text-budget-on-accent">
            <BrandIcon size={20} aria-hidden />
          </span>
          <span className="font-budget-pixel text-lg leading-tight text-budget-strong">{brand}</span>
        </Link>

        <nav aria-label={navLabel} className="relative -mx-4 overflow-x-auto px-4 lg:mx-0 lg:overflow-visible lg:px-0">
          <div className="flex gap-1 lg:flex-col">
            {sections.map((section, i) => (
              <div key={section.title ?? i} className={`contents lg:flex lg:flex-col lg:gap-1 ${i > 0 ? "lg:mt-5" : ""}`}>
                {section.title && (
                  <span className="hidden px-3 pb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-budget-faint lg:block">
                    {section.title}
                  </span>
                )}
                {section.items.map(({ href, label, icon: Icon, dot, count, exact, active: forced }) => {
                  const active = forced ?? (pathname === href || (!exact && pathname.startsWith(`${href}/`)));
                  return (
                    <Link
                      key={href}
                      href={href}
                      aria-current={active ? "page" : undefined}
                      className={`flex min-h-11 shrink-0 items-center gap-3 whitespace-nowrap rounded-xl px-3 text-[15px] transition-colors focus-visible:outline-2 focus-visible:outline-budget-accent ${
                        active ? "bg-budget-accent/15 font-semibold text-white" : "text-budget-soft hover:bg-budget-hover"
                      }`}
                    >
                      {Icon ? (
                        <Icon size={20} aria-hidden className={active ? "text-budget-accent" : "text-budget-faint"} />
                      ) : (
                        <span aria-hidden className="mx-[5px] h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: dot }} />
                      )}
                      <span className="lg:min-w-0 lg:truncate">{label}</span>
                      {count !== undefined && (
                        <span className="ml-auto pl-1 text-xs tabular-nums text-budget-faint">
                          {count}
                          <span className="sr-only"> fichier{count > 1 ? "s" : ""}</span>
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            ))}
          </div>
        </nav>

        {footer && <div className="hidden lg:mt-auto lg:block">{footer}</div>}
      </div>
    </aside>
  );
}
