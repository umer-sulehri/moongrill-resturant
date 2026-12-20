import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AdminLayout, Panel } from "@/components/admin-layout";
import { todayLocal, niceDate } from "@/lib/format";
import { useAdminScope } from "@/lib/store";
import { erpApi } from "@/lib/erp-api";
import { rs } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { Plus, TrendingUp, TrendingDown, Wallet, Landmark, Smartphone, Trash2, X } from "lucide-react";

const EXPENSE_CATEGORIES = ["Rent", "Utilities", "Salaries", "Purchases", "Maintenance", "Marketing", "Delivery", "Wastage", "Other"];
const INCOME_CATEGORIES = ["Sales", "Catering & Events", "Other Income"];

export default function FinancePage() {
  const { scope } = useAdminScope();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [showAdd, setShowAdd] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["erp", "finance", scope],
    queryFn: () => erpApi.getFinance(scope),
  });

  const [form, setForm] = useState({
    type: "expense" as "income" | "expense",
    category: "Utilities",
    account: "cash" as "cash" | "bank" | "mobile_wallet",
    amount: "",
    description: "",
    reference: "",
    transactionDate: todayLocal(),
  });

  const recordTx = useMutation({
    mutationFn: () =>
      erpApi.createFinanceTransaction({
        branchId: scope,
        type: form.type,
        category: form.category,
        account: form.account,
        amount: Number(form.amount),
        description: form.description,
        reference: form.reference || null,
        transactionDate: form.transactionDate,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp", "finance"] });
      setShowAdd(false);
      setForm({ type: "expense", category: "Utilities", account: "cash", amount: "", description: "", reference: "", transactionDate: todayLocal() });
      toast({ title: "Saved" });
    },
    onError: (e: Error) => toast({ title: "Not saved", description: e.message, variant: "destructive" }),
  });

  const deleteTx = useMutation({
    mutationFn: (id: number) => erpApi.deleteFinanceTransaction(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp", "finance"] });
      toast({ title: "Deleted" });
    },
  });

  const pnl = data?.pnl;
  const accounts = data?.accounts;

  return (
    <AdminLayout
      title="Money in and out"
      requiredPermission="finance.view"
      actions={
        <button onClick={() => setShowAdd(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-foreground px-3.5 py-2 text-xs font-medium">
          <Plus className="h-3.5 w-3.5" /> Add money in or out
        </button>
      }
    >
      {/* Profit & Loss Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        <div className="rounded-xl border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Money in</span>
            <TrendingUp className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-emerald-700">{rs(pnl?.totalIncome ?? 0)}</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">Paid orders: {rs(pnl?.orderRevenue ?? 0)} + other: {rs(pnl?.ledgerIncome ?? 0)}</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Money out</span>
            <TrendingDown className="h-4 w-4 text-rose-600" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-rose-700">{rs(pnl?.totalExpenses ?? 0)}</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">Salaries: {rs(pnl?.salaryExpenses ?? 0)} · Purchases: {rs(pnl?.purchaseExpenses ?? 0)}</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">Profit or loss</p>
          <p className={`mt-2 font-mono text-2xl font-semibold ${(pnl?.netProfit ?? 0) >= 0 ? "text-primary" : "text-rose-700"}`}>
            {rs(pnl?.netProfit ?? 0)}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">Net Margin: {pnl?.profitMarginPercent ?? 0}%</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">Still to pay</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-amber-700">
            {rs((pnl?.supplierPayables ?? 0) + (pnl?.unpaidPayroll ?? 0))}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">Suppliers: {rs(pnl?.supplierPayables ?? 0)} · Payroll: {rs(pnl?.unpaidPayroll ?? 0)}</p>
        </div>
      </div>

      {/* Cash / Bank / Wallet Account Balances + Expense Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-5">
        <Panel title="Where the money is">
          <div className="p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between rounded-lg border p-3">
              <span className="flex items-center gap-2 font-medium"><Wallet className="h-4 w-4 text-primary" /> Cash</span>
              <span className="font-mono font-semibold">{rs(accounts?.cash ?? 0)}</span>
            </div>
            <div className="flex items-center justify-between rounded-lg border p-3">
              <span className="flex items-center gap-2 font-medium"><Landmark className="h-4 w-4 text-blue-600" /> Bank</span>
              <span className="font-mono font-semibold">{rs(accounts?.bank ?? 0)}</span>
            </div>
            <div className="flex items-center justify-between rounded-lg border p-3">
              <span className="flex items-center gap-2 font-medium"><Smartphone className="h-4 w-4 text-emerald-600" /> QR and mobile wallet</span>
              <span className="font-mono font-semibold">{rs(accounts?.mobile_wallet ?? 0)}</span>
            </div>
          </div>
        </Panel>

        <Panel title="How the profit is worked out" className="lg:col-span-1">
          <div className="p-5 space-y-2 text-xs font-mono">
            <div className="flex justify-between"><span>Paid orders</span><span className="text-emerald-700">{rs(pnl?.orderRevenue ?? 0)}</span></div>
            <div className="flex justify-between"><span>Other money in</span><span className="text-emerald-700">{rs(pnl?.ledgerIncome ?? 0)}</span></div>
            <div className="flex justify-between border-t pt-2 font-semibold"><span>All money in</span><span>{rs(pnl?.totalIncome ?? 0)}</span></div>
            <div className="flex justify-between text-rose-700"><span>Less: buying stock</span><span>-{rs(pnl?.purchaseExpenses ?? 0)}</span></div>
            <div className="flex justify-between border-t pt-2 font-semibold"><span>Left after buying</span><span>{rs(pnl?.grossProfit ?? 0)}</span></div>
            <div className="flex justify-between text-rose-700"><span>Less: salaries, bills and rent</span><span>-{rs(pnl?.operatingExpenses ?? 0)}</span></div>
            <div className="flex justify-between border-t pt-2 text-sm font-bold text-primary">
              <span>Profit or loss</span>
              <span>{rs(pnl?.netProfit ?? 0)}</span>
            </div>
            <div className="border-t pt-2 space-y-1 text-muted-foreground" data-testid="finance-notes">
              <div className="flex justify-between"><span>Orders not paid yet (not counted)</span><span>{rs(pnl?.unpaidOrders ?? 0)}</span></div>
              <div className="flex justify-between"><span>Food wasted (already in purchases)</span><span>{rs(pnl?.wastageCost ?? 0)}</span></div>
            </div>
          </div>
        </Panel>

        <Panel title="What the money was spent on">
          <div className="p-5 space-y-2.5 text-xs">
            {(data?.expensesByCategory ?? []).map((c) => {
              const pct = pnl && pnl.totalExpenses > 0 ? Math.round((c.amount / pnl.totalExpenses) * 100) : 0;
              return (
                <div key={c.category}>
                  <div className="flex justify-between mb-1">
                    <span className="font-medium">{c.category}</span>
                    <span className="font-mono">{rs(c.amount)} ({pct}%)</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                    <div className="h-full bg-primary rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>
      </div>

      {/* Ledger Table */}
      <Panel title="All records">
        {isLoading ? (
          <div className="p-8 text-center text-muted-foreground">Loading...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/50 text-muted-foreground border-b">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Account</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3">Receipt number</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data?.transactions.map((t) => (
                  <tr key={t.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3 font-mono text-muted-foreground">{niceDate(t.transactionDate)}</td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${t.type === "income" ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}`}>
                        {t.type}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-medium">{t.category}</td>
                    <td className="px-4 py-3 uppercase text-[11px] text-muted-foreground">{t.account.replace("_", " ")}</td>
                    <td className="px-4 py-3">{t.description}</td>
                    <td className="px-4 py-3 font-mono text-muted-foreground">{t.reference ?? "—"}</td>
                    <td className={`px-4 py-3 text-right font-mono font-semibold ${t.type === "income" ? "text-emerald-700" : "text-rose-700"}`}>
                      {t.type === "income" ? "+" : "-"}{rs(t.amount)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button onClick={() => confirm("Delete this ledger transaction?") && deleteTx.mutate(t.id)} className="rounded-md border border-rose-200 text-rose-700 p-1 hover:bg-rose-50" title="Delete transaction">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* Record Transaction Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-foreground/40 flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl border max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-2xl">Add money in or out</h3>
              <button aria-label="Close" onClick={() => setShowAdd(false)}><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setForm({ ...form, type: "income", category: "Sales" })}
                  className={`rounded-lg border py-2 font-medium ${form.type === "income" ? "bg-emerald-600 text-white border-emerald-600" : "bg-background"}`}
                >
                  Money in
                </button>
                <button
                  type="button"
                  onClick={() => setForm({ ...form, type: "expense", category: "Utilities" })}
                  className={`rounded-lg border py-2 font-medium ${form.type === "expense" ? "bg-rose-600 text-white border-rose-600" : "bg-background"}`}
                >
                  Money out
                </button>
              </div>
              <div>
                <label className="block mb-1 font-medium">What for? *</label>
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background">
                  {(form.type === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block mb-1 font-medium">From or to *</label>
                  <select value={form.account} onChange={(e) => setForm({ ...form, account: e.target.value as typeof form.account })} className="w-full rounded-lg border px-3 py-2 bg-background">
                    <option value="cash">Cash</option>
                    <option value="bank">Bank</option>
                    <option value="mobile_wallet">Mobile wallet</option>
                  </select>
                </div>
                <div>
                  <label className="block mb-1 font-medium">Date *</label>
                  <input type="date" value={form.transactionDate} onChange={(e) => setForm({ ...form, transactionDate: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
                </div>
              </div>
              <div>
                <label className="block mb-1 font-medium">Amount (Rs.) *</label>
                <input type="number" placeholder="e.g. 15000" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Details *</label>
                <input placeholder="e.g. Monthly electricity bill" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Receipt number (optional)</label>
                <input placeholder="e.g. INV-2026-11" value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setShowAdd(false)} className="rounded-lg border px-4 py-2 text-xs">Cancel</button>
              <button disabled={!Number(form.amount) || !form.description.trim()} onClick={() => recordTx.mutate()} className="rounded-lg bg-primary text-primary-foreground px-4 py-2 text-xs font-medium disabled:opacity-50">
                {!Number(form.amount) ? "Type the amount" : !form.description.trim() ? "Type what it was for" : "Save"}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
