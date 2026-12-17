"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  CategoryChip,
  CategoryDot,
  KpiCard,
  MonthSwitcher,
  PageHeader,
  cardClass,
  cardTitleClass,
  containerClass,
  fieldBaseClass,
  fieldClass,
  iconButtonClass,
  labelClass,
  pageClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/budget/ui";
import {
  type Kind,
  currentMonthKey,
  formatDayLong,
  formatDayShort,
  formatEUR,
  formatMonth,
  formatPct,
  monthKey,
  shiftMonth,
  toNumber,
  todayISO,
} from "@/lib/budget/format";

export type LedgerConfig = {
  /** Table Supabase : mêmes colonnes (id, desc, amount, category, date, user_id). */
  table: "transactions" | "credits";
  kind: Kind;
  title: string;
  eyebrow: string;
  newLabel: string;
  editLabel: string;
  emptyLabel: string;
  topLabel: string;
  placeholder: string;
  categories: readonly string[];
};

type Row = {
  id: string;
  desc: string;
  amount: number | string;
  category: string;
  date: string;
};

interface Entry {
  id?: string;
  description: string;
  amount: string; // keep string for input; cast to number on write
  category: string;
  date: string; // yyyy-mm-dd
}

const emptyForm = (): Entry => ({ description: "", amount: "", category: "", date: todayISO() });
const byDateDesc = (a: Entry, b: Entry) => b.date.localeCompare(a.date);
const sumAmounts = (list: Entry[]) => list.reduce((sum, t) => sum + toNumber(t.amount), 0);

const th = "border-b border-budget-line bg-budget-raised px-4 py-3 text-xs font-semibold uppercase tracking-[0.06em] text-budget-faint";
const td = "border-b border-budget-line px-4 py-1.5 align-middle";
const tf = "border-t border-budget-line-strong px-4 py-3.5";

export default function LedgerPage({ config }: { config: LedgerConfig }) {
  const { table, kind } = config;
  const sign = kind === "credit" ? "+" : "−";
  const amountTone = kind === "credit" ? "text-budget-income" : "text-budget-strong";
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const formRef = useRef<HTMLFormElement>(null);

  const [entries, setEntries] = useState<Entry[]>([]);
  const [formData, setFormData] = useState<Entry>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [month, setMonth] = useState(currentMonthKey);
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");

  useEffect(() => {
    const fetchEntries = async () => {
      setError(null);
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        setEntries([]);
        setFetching(false);
        return;
      }
      const { data, error } = await supabase
        .from(table)
        .select("id, desc, amount, category, date")
        .eq("user_id", user.id)
        .order("date", { ascending: false });

      if (error) {
        setError(error.message);
      } else if (data) {
        const mapped: Entry[] = data.map((t: Row) => ({
          id: String(t.id),
          description: t.desc,
          amount: String(t.amount ?? ""),
          category: t.category,
          date: t.date,
        }));
        setEntries(mapped);
      }
      setFetching(false);
    };
    fetchEntries();
  }, [supabase, table]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const payload = {
      desc: formData.description,
      amount: parseFloat(formData.amount),
      category: formData.category,
      date: formData.date,
      user_id: (await supabase.auth.getUser()).data.user?.id,
    };

    try {
      if (editingId) {
        const userId = (await supabase.auth.getUser()).data.user?.id;
        const { error } = await supabase
          .from(table)
          .update(payload)
          .eq("id", editingId)
          .eq("user_id", userId);
        if (error) throw error;

        setEntries((prev) =>
          prev.map((t) => (t.id === editingId ? { ...formData, id: editingId } : t)).sort(byDateDesc)
        );
        setEditingId(null);
      } else {
        const { data, error } = await supabase
          .from(table)
          .insert([payload])
          .select("id, desc, amount, category, date")
          .single();
        if (error) throw error;
        if (data) {
          const inserted: Entry = {
            id: String(data.id),
            description: data.desc,
            amount: String(data.amount ?? ""),
            category: data.category,
            date: data.date,
          };
          setEntries((prev) => [...prev, inserted].sort(byDateDesc));
        }
      }

      // Affiche le mois de l'opération enregistrée pour qu'elle reste visible.
      setMonth(monthKey(formData.date));
      setFormData(emptyForm());
    } catch (err: any) {
      setError(err.message ?? "Une erreur est survenue.");
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (transaction?: Entry) => {
    if (!transaction?.id) return;
    const confirmText = `Confirmer la suppression :\n\nDescription : ${transaction.description}\nMontant : ${formatEUR(toNumber(transaction.amount))}\nCatégorie : ${transaction.category}\nDate : ${formatDayLong(transaction.date)}`;
    if (typeof window !== "undefined" && !window.confirm(confirmText)) return;
    const userId = (await supabase.auth.getUser()).data.user?.id;
    const { error } = await supabase.from(table).delete().eq("id", transaction.id).eq("user_id", userId);
    if (error) {
      setError(error.message);
      return;
    }
    setEntries((prev) => prev.filter((t) => t.id !== transaction.id));
  };

  const handleEdit = (transaction: Entry) => {
    setFormData(transaction);
    setEditingId(transaction.id || null);
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setFormData(emptyForm());
  };

  // --- Chiffres du mois affiché
  const monthTx = useMemo(() => entries.filter((t) => monthKey(t.date) === month), [entries, month]);
  const prevMonth = shiftMonth(month, -1);
  const prevTotal = useMemo(
    () => sumAmounts(entries.filter((t) => monthKey(t.date) === prevMonth)),
    [entries, prevMonth]
  );
  const total = sumAmounts(monthTx);

  const topCategory = useMemo(() => {
    const sums = new Map<string, number>();
    monthTx.forEach((t) => sums.set(t.category, (sums.get(t.category) ?? 0) + toNumber(t.amount)));
    let best: [string, number] | null = null;
    for (const entry of sums) if (!best || entry[1] > best[1]) best = entry;
    return best;
  }, [monthTx]);

  const monthCategories = useMemo(() => Array.from(new Set(monthTx.map((t) => t.category))).sort(), [monthTx]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return monthTx.filter(
      (t) => (!categoryFilter || t.category === categoryFilter) && (!q || t.description.toLowerCase().includes(q))
    );
  }, [monthTx, query, categoryFilter]);
  const visibleTotal = sumAmounts(visible);
  const isFiltered = visible.length !== monthTx.length;

  // Le plus récent mois avec des opérations (la liste est triée par date décroissante).
  const latestMonth = entries[0] ? monthKey(entries[0].date) : null;

  const countLabel = (n: number) => `${n} opération${n > 1 ? "s" : ""}`;

  return (
    <div className={pageClass}>
      <div className={containerClass}>
        <PageHeader eyebrow={config.eyebrow} title={config.title}>
          <MonthSwitcher month={month} onChange={setMonth} />
        </PageHeader>

        {error && (
          <div role="alert" className="rounded-xl border border-[#5a2a3a] bg-[#3a2030] px-4 py-3 text-sm text-[#ffb3b3]">
            {error}
          </div>
        )}

        <section aria-label="Résumé du mois" className="grid gap-4 sm:grid-cols-3">
          <KpiCard label="Total du mois" value={formatEUR(total)} valueClassName={amountTone} hint={countLabel(monthTx.length)} />
          <KpiCard
            label={config.topLabel}
            value={topCategory ? topCategory[0] : "—"}
            hint={
              topCategory
                ? `${formatEUR(topCategory[1])} · ${formatPct(total ? topCategory[1] / total : 0)} du mois`
                : "Rien ce mois-ci"
            }
          />
          <KpiCard label="Mois précédent" value={formatEUR(prevTotal)} hint={formatMonth(prevMonth)} />
        </section>

        <form
          ref={formRef}
          onSubmit={handleSubmit}
          aria-label={editingId ? config.editLabel : config.newLabel}
          className={`${cardClass} flex scroll-mt-6 flex-col gap-4 p-5 ${editingId ? "ring-2 ring-budget-accent/40" : ""}`}
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className={cardTitleClass}>{editingId ? config.editLabel : config.newLabel}</h2>
            {editingId && (
              <button type="button" onClick={handleCancelEdit} className={secondaryButtonClass}>
                Annuler
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className={`${labelClass} flex-[2_1_220px]`}>
              Description
              <input
                type="text"
                name="description"
                placeholder={config.placeholder}
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                required
                className={fieldClass}
              />
            </label>
            <label className={`${labelClass} flex-[1_1_120px]`}>
              Montant (€)
              <input
                type="number"
                step="0.01"
                inputMode="decimal"
                name="amount"
                placeholder="0,00"
                value={formData.amount}
                onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                required
                className={`${fieldClass} text-right tabular-nums`}
              />
            </label>
            <label className={`${labelClass} flex-[1_1_170px]`}>
              Catégorie
              <select
                name="category"
                value={formData.category}
                onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                required
                className={fieldClass}
              >
                <option value="" disabled>
                  Choisir…
                </option>
                {config.categories.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </label>
            <label className={`${labelClass} flex-[1_1_150px]`}>
              Date
              <input
                type="date"
                name="date"
                value={formData.date}
                onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                required
                className={fieldClass}
              />
            </label>
            <button type="submit" disabled={loading} className={primaryButtonClass}>
              {editingId ? <Check size={18} aria-hidden /> : <Plus size={18} aria-hidden />}
              {editingId ? "Enregistrer" : "Ajouter"}
            </button>
          </div>
        </form>

        <section aria-label="Opérations du mois" className={`${cardClass} overflow-hidden`}>
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5">
            <h2 className={cardTitleClass}>
              Opérations <span className="font-budget text-sm font-medium text-budget-muted">· {visible.length}</span>
            </h2>
            <div className="flex w-full flex-wrap gap-2 sm:w-auto">
              <label className="relative flex min-w-0 flex-1 items-center sm:flex-none">
                <Search size={16} aria-hidden className="pointer-events-none absolute left-3 text-budget-faint" />
                <input
                  type="search"
                  aria-label="Rechercher une opération"
                  placeholder="Rechercher"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className={`${fieldClass} pl-9 text-sm sm:w-52`}
                />
              </label>
              <select
                aria-label="Filtrer par catégorie"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className={`${fieldBaseClass} flex-1 text-sm sm:flex-none`}
              >
                <option value="">Toutes catégories</option>
                {monthCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {fetching ? (
            <p className="border-t border-budget-line px-5 py-8 text-sm text-budget-muted">Chargement…</p>
          ) : monthTx.length === 0 ? (
            <div className="flex flex-col items-center gap-3 border-t border-budget-line px-5 py-10 text-center">
              <p className="font-budget-display text-base font-semibold text-budget-strong">
                {config.emptyLabel} {formatMonth(month).toLowerCase()}
              </p>
              {latestMonth && latestMonth !== month && (
                <button type="button" onClick={() => setMonth(latestMonth)} className={secondaryButtonClass}>
                  Voir {formatMonth(latestMonth).toLowerCase()}, le dernier mois renseigné
                </button>
              )}
            </div>
          ) : visible.length === 0 ? (
            <p className="border-t border-budget-line px-5 py-8 text-sm text-budget-muted">
              Aucune opération ne correspond à ta recherche.
            </p>
          ) : (
            <>
              {/* Liste mobile */}
              <ul className="border-t border-budget-line sm:hidden">
                {visible.map((t) => (
                  <li key={t.id} className="flex items-center gap-2 border-b border-budget-line py-2 pl-4 pr-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-budget-strong">{t.description}</p>
                      <p className="mt-0.5 flex items-center gap-2 text-xs text-budget-muted">
                        <CategoryDot category={t.category} kind={kind} />
                        <span className="truncate">
                          {t.category} · {formatDayShort(t.date)}
                        </span>
                      </p>
                    </div>
                    <span className={`whitespace-nowrap font-semibold tabular-nums ${amountTone}`}>
                      {sign}{formatEUR(toNumber(t.amount))}
                    </span>
                    <button type="button" onClick={() => handleEdit(t)} aria-label={`Modifier ${t.description}`} className={iconButtonClass}>
                      <Pencil size={17} aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(t)}
                      aria-label={`Supprimer ${t.description}`}
                      className={`${iconButtonClass} hover:text-budget-danger`}
                    >
                      <Trash2 size={17} aria-hidden />
                    </button>
                  </li>
                ))}
                <li className="flex items-center justify-between px-4 py-3.5 font-semibold text-budget-strong">
                  <span>{isFiltered ? "Total filtré" : "Total"}</span>
                  <span className={`tabular-nums ${amountTone}`}>{sign}{formatEUR(visibleTotal)}</span>
                </li>
              </ul>

              {/* Tableau à partir de la tablette */}
              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full min-w-[640px] border-separate border-spacing-0 text-sm">
                  <thead>
                    <tr>
                      <th scope="col" className={`${th} w-[14%] text-left`}>Date</th>
                      <th scope="col" className={`${th} w-[34%] text-left`}>Description</th>
                      <th scope="col" className={`${th} w-[26%] text-left`}>Catégorie</th>
                      <th scope="col" className={`${th} w-[14%] text-right`}>Montant</th>
                      <th scope="col" className={`${th} w-[12%]`}>
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="[&>tr:last-child>*]:border-b-0">
                    {visible.map((t) => (
                      <tr key={t.id} className="hover:bg-budget-raised">
                        <td className={`${td} whitespace-nowrap text-budget-muted`}>{formatDayShort(t.date)}</td>
                        <th
                          scope="row"
                          title={t.description}
                          className={`${td} max-w-[280px] truncate text-left font-medium text-budget-strong`}
                        >
                          {t.description}
                        </th>
                        <td className={td}>
                          <CategoryChip category={t.category} kind={kind} />
                        </td>
                        <td className={`${td} whitespace-nowrap text-right font-semibold tabular-nums ${amountTone}`}>
                          {sign}{formatEUR(toNumber(t.amount))}
                        </td>
                        <td className={`${td} text-right`}>
                          <div className="inline-flex gap-0.5">
                            <button type="button" onClick={() => handleEdit(t)} aria-label={`Modifier ${t.description}`} className={iconButtonClass}>
                              <Pencil size={17} aria-hidden />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(t)}
                              aria-label={`Supprimer ${t.description}`}
                              className={`${iconButtonClass} hover:text-budget-danger`}
                            >
                              <Trash2 size={17} aria-hidden />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th scope="row" className={`${tf} text-left font-semibold text-budget-strong`}>
                        {isFiltered ? "Total filtré" : "Total"}
                      </th>
                      <td className={tf} />
                      <td className={tf} />
                      <td className={`${tf} whitespace-nowrap text-right font-bold tabular-nums ${amountTone}`}>
                        {sign}{formatEUR(visibleTotal)}
                      </td>
                      <td className={tf} />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
