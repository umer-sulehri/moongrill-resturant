import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, X } from "lucide-react";
import { Panel } from "@/components/admin-layout";
import { Field } from "@/components/field";
import { useToast } from "@/hooks/use-toast";
import { erpApi, type HrResponse } from "@/lib/erp-api";
import { niceDate, rs, todayLocal } from "@/lib/format";

type Advance = HrResponse["advances"][number];
const PAID_FROM = [["cash", "Cash"], ["bank", "Bank transfer"], ["mobile_wallet", "Mobile wallet"]] as const;

/** What an employee took before payday and no salary slip has taken off yet. */
export const advanceLeft = (advances: Advance[] | undefined, employeeId: number) =>
  (advances ?? []).reduce((s, a) => (a.employeeId === employeeId ? s + a.amount - a.takenOff : s), 0);

const refresh = (qc: ReturnType<typeof useQueryClient>) => {
  qc.invalidateQueries({ queryKey: ["erp", "hr"] });
  qc.invalidateQueries({ queryKey: ["erp", "finance"] });
};

export function GiveAdvance({ data, employeeId, onClose }: { data: HrResponse; employeeId: number | null; onClose: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [d, setD] = useState({ employeeId: employeeId ? String(employeeId) : "", amount: "", date: todayLocal(), paymentMethod: "cash", note: "" });
  const person = data.employees.find((e) => e.id === Number(d.employeeId));
  const before = person ? advanceLeft(data.advances, person.id) : 0;
  const amount = Number(d.amount) || 0;
  const save = useMutation({
    mutationFn: () => erpApi.giveAdvance({ employeeId: Number(d.employeeId), amount, date: d.date, paymentMethod: d.paymentMethod, note: d.note.trim() || null }),
    onSuccess: () => {
      refresh(qc);
      toast({ title: `${rs(amount)} advance saved for ${person?.name}`, description: "It is also in Money in and out." });
      onClose();
    },
    onError: (e: Error) => toast({ title: "Not saved", description: e.message, variant: "destructive" }),
  });
  const missing = !person ? "Choose an employee" : amount <= 0 ? "Type how much" : !d.date ? "Choose the day" : "";
  const box = "w-full rounded-lg border bg-background px-3 py-2 text-sm font-normal";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4">
      <form role="dialog" aria-modal="true" aria-label="Give advance" onSubmit={(e) => { e.preventDefault(); if (!missing && !save.isPending) save.mutate(); }} className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-2xl border bg-card p-6 shadow-xl">
        <div className="mb-1 flex items-center justify-between gap-3">
          <h3 className="font-display text-2xl">Give advance</h3>
          <button type="button" aria-label="Close" onClick={onClose}><X className="h-5 w-5" /></button>
        </div>
        <p className="mb-4 text-sm text-muted-foreground">Money taken before payday. It is taken off the next salary slip.</p>
        <div className="space-y-3">
          <Field label="Employee *"><select value={d.employeeId} onChange={(e) => setD({ ...d, employeeId: e.target.value })} className={box} data-testid="advance-employee">
            <option value="">Choose employee...</option>
            {data.employees.map((e) => <option key={e.id} value={e.id}>{e.name} ({e.department})</option>)}
          </select></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="How much? (Rs.) *"><input type="number" inputMode="numeric" min={1} autoFocus={!!employeeId} placeholder="e.g. 5000" value={d.amount} onChange={(e) => setD({ ...d, amount: e.target.value })} className={box} data-testid="advance-amount" /></Field>
            <Field label="Day *"><input type="date" max={todayLocal()} value={d.date} onChange={(e) => setD({ ...d, date: e.target.value })} className={box} /></Field>
          </div>
          <Field label="Paid from"><select value={d.paymentMethod} onChange={(e) => setD({ ...d, paymentMethod: e.target.value })} className={box}>
            {PAID_FROM.map(([id, l]) => <option key={id} value={id}>{l}</option>)}
          </select></Field>
          <Field label="What for? (optional)"><input maxLength={200} placeholder="e.g. medicine" value={d.note} onChange={(e) => setD({ ...d, note: e.target.value })} className={box} data-testid="advance-note" /></Field>
          {person && (before > 0 || amount > 0) && (
            <div className="space-y-1 rounded-lg border bg-secondary/40 p-3 text-sm" data-testid="advance-sum">
              {before > 0 && <p className="flex justify-between"><span>Already taken</span><span>{rs(before)}</span></p>}
              <p className="flex justify-between font-semibold"><span>To take off salary</span><span>{rs(before + amount)}</span></p>
              {before + amount > person.baseSalary && <p className="text-amber-800">This is more than one month&apos;s salary ({rs(person.baseSalary)}).</p>}
            </div>
          )}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border px-4 py-2 text-sm">Cancel</button>
          <button disabled={!!missing || save.isPending} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50" data-testid="advance-save">{save.isPending ? "Saving..." : missing || "Save advance"}</button>
        </div>
      </form>
    </div>
  );
}

export function AdvanceList({ data, canChange, onGive }: { data: HrResponse; canChange: boolean; onGive: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const del = useMutation({
    mutationFn: (id: number) => erpApi.deleteAdvance(id),
    onSuccess: () => toast({ title: "Advance deleted" }),
    onError: (e: Error) => toast({ title: "Not deleted", description: e.message, variant: "destructive" }),
    onSettled: () => refresh(qc),
  });
  const rows = data.advances ?? []; // missing until the server is restarted
  const total = rows.reduce((s, a) => s + a.amount - a.takenOff, 0);
  return (
    <Panel title={`Advances · ${rs(total)} still to take off`} action={canChange && <button onClick={onGive} className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"><Plus className="h-3.5 w-3.5" /> Give advance</button>}>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs" data-testid="advance-list">
          <thead className="border-b bg-muted/50 text-muted-foreground"><tr>{["Day", "Employee", "Took", "Taken off salary", "Left", "What for", "Given by", ""].map((h, i) => <th key={i} className="whitespace-nowrap px-4 py-3">{h}</th>)}</tr></thead>
          <tbody className="divide-y">
            {rows.map((a) => (
              <tr key={a.id}>
                <td className="whitespace-nowrap px-4 py-3">{niceDate(a.date)}</td>
                <td className="px-4 py-3 font-medium">{a.employeeName}</td>
                <td className="whitespace-nowrap px-4 py-3 font-mono">{rs(a.amount)}</td>
                <td className="whitespace-nowrap px-4 py-3 font-mono text-emerald-700">{rs(a.takenOff)}</td>
                <td className="whitespace-nowrap px-4 py-3 font-mono font-semibold">{a.takenOff >= a.amount ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-sans font-medium text-emerald-800">Finished</span> : rs(a.amount - a.takenOff)}</td>
                <td className="px-4 py-3 text-muted-foreground">{a.note ?? "—"}</td>
                <td className="px-4 py-3 text-muted-foreground">{a.givenBy}</td>
                <td className="px-4 py-3 text-right">{canChange && a.takenOff === 0 && <button aria-label={`Delete the ${rs(a.amount)} advance of ${a.employeeName}`} title="Delete, if it was a mistake" disabled={del.isPending} onClick={() => confirm(`Delete the ${rs(a.amount)} advance of ${a.employeeName}? It is also removed from Money in and out.`) && del.mutate(a.id)} className="rounded-md border border-rose-200 p-1 text-rose-700 hover:bg-rose-50"><Trash2 className="h-3.5 w-3.5" /></button>}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={8} className="p-8 text-center text-muted-foreground">No one has taken an advance.</td></tr>}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
