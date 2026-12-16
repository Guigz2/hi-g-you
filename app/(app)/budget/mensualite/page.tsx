"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Pencil, Plus, Repeat, Trash2 } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  CategoryChip,
  CategoryDot,
  KpiCard,
  PageHeader,
  Segmented,
  cardClass,
  cardTitleClass,
  containerClass,
  errorBoxClass,
  eyebrowClass,
  fieldClass,
  iconButtonClass,
  labelClass,
  pageClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/budget/ui";
import {
  CREDIT_CATEGORIES,
  EXPENSE_CATEGORIES,
  type Kind,
  formatEUR,
  formatMonthShort,
  formatSigned,
  toNumber,
} from "@/lib/budget/format";
import { detectRecurring, type RecurringSuggestion } from "@/lib/budget/recurring";

interface MonthlyPaymentRow {
  id: string;
  desc: string;
  amount: number | string;
  category: string;
  type: string;
}

interface MonthlyPayment {
  id?: string;
  description: string;
  amount: string; // keep string for input
  category: string;
  type: string; // "Dépense" | "Crédit"
}

const paymentTypes = ["Dépense", "Crédit"] as const;
type PaymentType = (typeof paymentTypes)[number];

const kindOf = (type: string): Kind => (type === "Crédit" ? "credit" : "expense");
const emptyForm = (): MonthlyPayment => ({ description: "", amount: "", category: "", type: "" });

const th = "border-b border-budget-line bg-budget-raised px-4 py-3 text-xs font-semibold uppercase tracking-[0.06em] text-budget-faint";
const td = "border-b border-budget-line px-4 py-1.5 align-middle";
const tf = "border-t border-budget-line-strong px-4 py-3.5";

export default function MonthlyPaymentsPage() {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const formRef = useRef<HTMLFormElement>(null);

  const [payments, setPayments] = useState<MonthlyPayment[]>([]);
  const [recentTx, setRecentTx] = useState<{ desc: string; amount: number | string; category: string; date: string }[]>([]);
  const [formData, setFormData] = useState<MonthlyPayment>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(true);
  const [addingSuggestion, setAddingSuggestion] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchAll = async () => {
      setError(null);
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        setPayments([]);
        setFetching(false);
        return;
      }
      const [{ data, error }, { data: txData }] = await Promise.all([
        supabase
          .from("monthly_payment")
          .select("id, desc, amount, category, type")
          .eq("user_id", user.id)
          .order("id", { ascending: false }),
        // Dernières dépenses, pour repérer celles qui reviennent chaque mois.
        supabase
          .from("transactions")
          .select("desc, amount, category, date")
          .eq("user_id", user.id)
          .order("date", { ascending: false })
          .limit(400),
      ]);

      if (error) {
        setError(error.message);
      } else if (data) {
        setPayments(
          data.map((p: MonthlyPaymentRow) => ({
            id: String(p.id),
            description: p.desc,
            amount: String(p.amount ?? ""),
            category: p.category,
            type: p.type,
          }))
        );
      }
      setRecentTx(txData ?? []);
      setFetching(false);
    };
    fetchAll();
  }, [supabase]);

  const availableCategories: readonly string[] =
    formData.type === "Dépense" ? EXPENSE_CATEGORIES : formData.type === "Crédit" ? CREDIT_CATEGORIES : [];

  const insertPayment = async (payload: { desc: string; amount: number; category: string; type: string; user_id?: string }) => {
    const { data, error } = await supabase
      .from("monthly_payment")
      .insert([payload])
      .select("id, desc, amount, category, type")
      .single();
    if (error) throw error;
    if (data) {
      const inserted: MonthlyPayment = {
        id: String(data.id),
        description: data.desc,
        amount: String(data.amount ?? ""),
        category: data.category,
        type: data.type,
      };
      setPayments((prev) => [inserted, ...prev]);
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const payload = {
      desc: formData.description,
      amount: parseFloat(formData.amount),
      category: formData.category,
      type: formData.type,
      user_id: (await supabase.auth.getUser()).data.user?.id,
    };

    try {
      if (editingId) {
        const userId = (await supabase.auth.getUser()).data.user?.id;
        const { error } = await supabase
          .from("monthly_payment")
          .update(payload)
          .eq("id", editingId)
          .eq("user_id", userId);
        if (error) throw error;
        setPayments((prev) => prev.map((p) => (p.id === editingId ? { ...formData, id: editingId } : p)));
        setEditingId(null);
      } else {
        await insertPayment(payload);
      }
      setFormData(emptyForm());
    } catch (err: any) {
      setError(err.message ?? "Une erreur est survenue.");
    } finally {
      setLoading(false);
    }
  };

  const handleAddSuggestion = async (s: RecurringSuggestion) => {
    setAddingSuggestion(s.description);
    setError(null);
    try {
      await insertPayment({
        desc: s.description,
        amount: s.amount,
        category: s.category,
        type: "Dépense",
        user_id: (await supabase.auth.getUser()).data.user?.id,
      });
    } catch (err: any) {
      setError(err.message ?? "Une erreur est survenue.");
    } finally {
      setAddingSuggestion(null);
    }
  };

  const handleDelete = async (payment?: MonthlyPayment) => {
    if (!payment?.id) return;
    const confirmText = `Confirmer la suppression :\n\nDescription : ${payment.description}\nMontant : ${formatEUR(toNumber(payment.amount))}\nCatégorie : ${payment.category}\nType : ${payment.type}`;
    if (typeof window !== "undefined" && !window.confirm(confirmText)) return;
    const userId = (await supabase.auth.getUser()).data.user?.id;
    const { error } = await supabase.from("monthly_payment").delete().eq("id", payment.id).eq("user_id", userId);
    if (error) {
      setError(error.message);
      return;
    }
    setPayments((prev) => prev.filter((p) => p.id !== payment.id));
  };

  const handleEdit = (payment: MonthlyPayment) => {
    setFormData(payment);
    setEditingId(payment.id || null);
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setFormData(emptyForm());
  };

  const totals = payments.reduce(
    (acc, p) => {
      const amt = toNumber(p.amount);
      if (p.type === "Dépense") acc.expenses += amt;
      else if (p.type === "Crédit") acc.credits += amt;
      return acc;
    },
    { expenses: 0, credits: 0 }
  );
  const balance = totals.credits - totals.expenses;
  const countOf = (type: string) => payments.filter((p) => p.type === type).length;
  const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

  const suggestions = useMemo(
    () => detectRecurring(recentTx, payments.map((p) => p.description)),
    [recentTx, payments]
  );

  const signedAmount = (p: MonthlyPayment) => (p.type === "Crédit" ? 1 : -1) * toNumber(p.amount);

  return (
    <div className={pageClass}>
      <div className={containerClass}>
        <PageHeader eyebrow="Tes charges et revenus fixes, chaque mois" title="Mensualités" />

        {error && (
          <div role="alert" className={errorBoxClass}>
            {error}
          </div>
        )}

        <section aria-label="Résumé des mensualités" className="grid gap-4 sm:grid-cols-3">
          <KpiCard label="Dépenses fixes" value={formatEUR(totals.expenses)} hint={plural(countOf("Dépense"), "mensualité")} />
          <KpiCard
            label="Crédits fixes"
            value={formatEUR(totals.credits)}
            valueClassName="text-budget-income"
            hint={plural(countOf("Crédit"), "mensualité")}
          />
          <KpiCard label="Solde mensuel" value={formatSigned(balance)} hint="Crédits fixes − dépenses fixes" />
        </section>

        <form
          ref={formRef}
          onSubmit={handleSubmit}
          aria-label={editingId ? "Modifier la mensualité" : "Nouvelle mensualité"}
          className={`${cardClass} flex scroll-mt-6 flex-col gap-4 p-5 ${editingId ? "ring-2 ring-budget-accent/40" : ""}`}
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className={cardTitleClass}>{editingId ? "Modifier la mensualité" : "Nouvelle mensualité"}</h2>
            {editingId && (
              <button type="button" onClick={handleCancelEdit} className={secondaryButtonClass}>
                Annuler
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className={`${labelClass} flex-[2_1_200px]`}>
              Description
              <input
                type="text"
                name="description"
                placeholder="Ex. Loyer, Navigo…"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                required
                className={fieldClass}
              />
            </label>
            <label className={`${labelClass} flex-[1_1_110px]`}>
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
            <div className="min-w-0 flex-[1_1_190px]">
              <Segmented<PaymentType>
                name="type"
                legend="Type"
                options={paymentTypes}
                value={formData.type as PaymentType | ""}
                onChange={(type) => setFormData({ ...formData, type, category: "" })}
                required
              />
            </div>
            <label className={`${labelClass} flex-[1_1_160px]`}>
              Catégorie
              <select
                name="category"
                value={formData.category}
                onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                required
                disabled={!formData.type}
                className={fieldClass}
              >
                <option value="" disabled>
                  Choisir…
                </option>
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" disabled={loading} className={primaryButtonClass}>
              {editingId ? <Check size={18} aria-hidden /> : <Plus size={18} aria-hidden />}
              {editingId ? "Enregistrer" : "Ajouter"}
            </button>
          </div>
        </form>

        <section aria-label="Mes mensualités" className={`${cardClass} overflow-hidden`}>
          <div className="p-4 sm:px-5">
            <h2 className={cardTitleClass}>
              Mes mensualités <span className="font-budget text-sm font-medium text-budget-muted">· {payments.length}</span>
            </h2>
          </div>

          {fetching ? (
            <p className="border-t border-budget-line px-5 py-8 text-sm text-budget-muted">Chargement…</p>
          ) : payments.length === 0 ? (
            <div className="mx-4 mb-5 flex flex-col items-center gap-2.5 rounded-xl border border-dashed border-budget-line-strong px-4 py-8 text-center sm:mx-5">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-budget-chip text-budget-accent">
                <Repeat size={22} aria-hidden />
              </span>
              <p className="font-budget-display text-base font-semibold text-budget-strong">Aucune mensualité pour l'instant</p>
              <p className="max-w-md text-sm leading-relaxed text-budget-muted">
                Ajoute tes charges fixes (loyer, abonnements, transport) et tes revenus réguliers pour connaître ton reste à vivre chaque mois.
              </p>
            </div>
          ) : (
            <>
              <ul className="border-t border-budget-line sm:hidden">
                {payments.map((p) => (
                  <li key={p.id} className="flex items-center gap-2 border-b border-budget-line py-2 pl-4 pr-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-budget-strong">{p.description}</p>
                      <p className="mt-0.5 flex items-center gap-2 text-xs text-budget-muted">
                        <CategoryDot category={p.category} kind={kindOf(p.type)} />
                        <span className="truncate">
                          {p.category} · {p.type}
                        </span>
                      </p>
                    </div>
                    <span className={`whitespace-nowrap font-semibold tabular-nums ${p.type === "Crédit" ? "text-budget-income" : "text-budget-strong"}`}>
                      {formatSigned(signedAmount(p))}
                    </span>
                    <button type="button" onClick={() => handleEdit(p)} aria-label={`Modifier ${p.description}`} className={iconButtonClass}>
                      <Pencil size={17} aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(p)}
                      aria-label={`Supprimer ${p.description}`}
                      className={`${iconButtonClass} hover:text-budget-danger`}
                    >
                      <Trash2 size={17} aria-hidden />
                    </button>
                  </li>
                ))}
                <li className="flex items-center justify-between px-4 py-3.5 font-semibold text-budget-strong">
                  <span>Solde mensuel</span>
                  <span className="tabular-nums">{formatSigned(balance)}</span>
                </li>
              </ul>

              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full min-w-[640px] border-separate border-spacing-0 text-sm">
                  <thead>
                    <tr>
                      <th scope="col" className={`${th} w-[34%] text-left`}>Description</th>
                      <th scope="col" className={`${th} w-[26%] text-left`}>Catégorie</th>
                      <th scope="col" className={`${th} w-[12%] text-left`}>Type</th>
                      <th scope="col" className={`${th} w-[16%] text-right`}>Montant</th>
                      <th scope="col" className={`${th} w-[12%]`}>
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="[&>tr:last-child>*]:border-b-0">
                    {payments.map((p) => (
                      <tr key={p.id} className="hover:bg-budget-raised">
                        <th scope="row" title={p.description} className={`${td} max-w-[280px] truncate text-left font-medium text-budget-strong`}>
                          {p.description}
                        </th>
                        <td className={td}>
                          <CategoryChip category={p.category} kind={kindOf(p.type)} />
                        </td>
                        <td className={`${td} text-budget-muted`}>{p.type}</td>
                        <td
                          className={`${td} whitespace-nowrap text-right font-semibold tabular-nums ${
                            p.type === "Crédit" ? "text-budget-income" : "text-budget-strong"
                          }`}
                        >
                          {formatSigned(signedAmount(p))}
                        </td>
                        <td className={`${td} text-right`}>
                          <div className="inline-flex gap-0.5">
                            <button type="button" onClick={() => handleEdit(p)} aria-label={`Modifier ${p.description}`} className={iconButtonClass}>
                              <Pencil size={17} aria-hidden />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(p)}
                              aria-label={`Supprimer ${p.description}`}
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
                        Solde mensuel
                      </th>
                      <td className={tf} />
                      <td className={tf} />
                      <td className={`${tf} whitespace-nowrap text-right font-bold tabular-nums text-budget-strong`}>{formatSigned(balance)}</td>
                      <td className={tf} />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </>
          )}

          {!fetching && suggestions.length > 0 && (
            <div className="flex flex-col gap-2.5 border-t border-budget-line p-4 sm:px-5">
              <span className={eyebrowClass}>Repérées dans tes dépenses</span>
              <ul className="flex flex-col gap-2">
                {suggestions.map((s) => (
                  <li
                    key={s.description}
                    className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-budget-line bg-budget-raised px-4 py-3"
                  >
                    <div className="min-w-0 flex-[1_1_200px]">
                      <p className="truncate text-[15px] font-medium text-budget-strong">{s.description}</p>
                      <p className="mt-0.5 flex items-center gap-2 text-[13px] text-budget-muted">
                        <CategoryDot category={s.category} />
                        <span className="truncate">
                          {s.category} · vue en {s.months.map(formatMonthShort).join(", ")}
                        </span>
                      </p>
                    </div>
                    <span className="whitespace-nowrap text-[15px] font-semibold tabular-nums text-budget-strong">
                      {formatEUR(s.amount)} <span className="font-normal text-budget-muted">/ mois</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleAddSuggestion(s)}
                      disabled={addingSuggestion !== null}
                      aria-label={`Ajouter ${s.description} aux mensualités`}
                      className={secondaryButtonClass}
                    >
                      <Plus size={16} aria-hidden className="text-budget-accent" />
                      Ajouter
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
