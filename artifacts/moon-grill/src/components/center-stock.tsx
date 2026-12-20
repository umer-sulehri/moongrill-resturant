import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Panel } from "@/components/admin-layout";
import { useToast } from "@/hooks/use-toast";
import { erpApi, type InventoryResponse, type LedgerRow } from "@/lib/erp-api";
import { rs, todayLocal } from "@/lib/format";
import { Field } from "@/components/field";
import { cn } from "@/lib/utils";

const num = (n: number) => (Math.round(n * 1000) / 1000).toLocaleString("en-US", { maximumFractionDigits: 3 });
const daysAgo = (n: number) => { const d = new Date(`${todayLocal()}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
const th = "px-3 py-3 font-medium", td = "px-3 py-2.5";
const chip = (on: boolean) => cn("rounded-lg border px-3 py-2 text-xs font-medium", on ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted");

function useSave() {
  const qc = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: ({ run }: { run: () => Promise<unknown>; done: string; then?: () => void }) => run(),
    onSuccess: (_r, v) => { toast({ title: v.done }); v.then?.(); },
    onError: (e: Error) => toast({ title: "Not saved", description: e.message, variant: "destructive" }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["erp"] }),
  });
}

/** One table for each center: what it got, used, wasted, has left, should keep and needs. */
export function CenterTable({ data, branchId, canChange, onWaste }: { data: InventoryResponse; branchId: number; canChange: boolean; onWaste: (storeId: number, itemId: number) => void }) {
  const centers = data.stores.filter((s) => s.storeType === "kitchen_center");
  const [id, setId] = useState<number | null>(null);
  const [days, setDays] = useState(0);
  const [left, setLeft] = useState<Record<number, string>>({});
  const [keep, setKeep] = useState<Record<number, string>>({});
  const save = useSave();
  const { data: usage } = useQuery({ queryKey: ["erp", "usage", branchId, days], queryFn: () => erpApi.getUsage(branchId, daysAgo(days), todayLocal()) });
  const center = centers.find((c) => c.id === id) ?? centers[0];
  if (!center) return null;
  const used = (usage?.rows ?? []).filter((r) => r.storeId === center.id);
  const rows = data.items.flatMap((item) => {
    const bal = data.storeBalances.find((b) => b.storeId === center.id && b.inventoryItemId === item.id);
    const u = used.find((r) => r.inventoryItemId === item.id);
    if (!u && !(bal && (bal.quantity > 0 || bal.keepQuantity > 0))) return [];
    return [{ item, u, has: bal?.quantity ?? 0, keeps: bal?.keepQuantity ?? 0, need: data.toBuy.find((p) => p.inventoryItemId === item.id)?.centers.find((c) => c.storeId === center.id) }];
  });
  const counted = rows.flatMap((r) => { const v = left[r.item.id]; return v !== undefined && v !== "" && Number(v) >= 0 ? [{ inventoryItemId: r.item.id, left: Number(v) }] : []; });
  const saveKeep = (itemId: number, old: number) => {
    const v = keep[itemId];
    if (v === undefined || (Number(v) || 0) === old || Number(v) < 0) return;
    save.mutate({ run: () => erpApi.setKeep(center.id, itemId, Number(v) || 0), done: "Saved", then: () => setKeep(({ [itemId]: _, ...rest }) => rest) });
  };
  return (
    <Panel title={`${center.name} stock`} action={<div className="flex gap-1.5">{([[0, "Today"], [6, "7 days"], [29, "30 days"]] as const).map(([d, l]) => <button key={d} onClick={() => setDays(d)} aria-pressed={days === d} className={chip(days === d)}>{l}</button>)}</div>}>
      <div className="flex flex-wrap gap-1.5 border-b p-3">
        {centers.map((c) => <button key={c.id} data-testid={`center-${c.code}`} aria-pressed={c.id === center.id} onClick={() => { setId(c.id); setLeft({}); setKeep({}); }} className={chip(c.id === center.id)}>{c.name} ({data.storeBalances.filter((b) => b.storeId === c.id && b.quantity > 0).length})</button>)}
      </div>
      <p className="border-b px-4 py-2 text-xs text-muted-foreground">Stock here <b className="text-foreground">{rs(rows.reduce((n, r) => n + r.has * r.item.unitCost, 0))}</b> · Used <b className="text-foreground">{rs(used.reduce((n, r) => n + r.usedCost, 0))}</b> · Wasted <b className="text-foreground">{rs(used.reduce((n, r) => n + r.wastedCost, 0))}</b></p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs" data-testid="center-table">
          <thead className="border-b bg-muted/50 text-muted-foreground"><tr>{["Raw material", "Received", "Used", "Wasted", "Left now", "Always keep", "To buy", ...(canChange ? ["Count", ""] : [])].map((h, i) => <th key={i} className={th}>{h}</th>)}</tr></thead>
          <tbody className="divide-y">
            {rows.map(({ item, u, has, keeps, need }) => (
              <tr key={item.id} data-testid={`center-row-${item.id}`}>
                <td className={td}><p className="font-medium">{item.name}</p><p className="text-[11px] text-muted-foreground">{item.unit}</p></td>
                <td className={td}>{u?.got ? num(u.got) : "0"}</td>
                <td className={cn(td, "font-semibold text-primary")}>{u?.used ? num(u.used) : "0"}</td>
                <td className={cn(td, !!u?.wasted && "text-rose-700")}>{u?.wasted ? num(u.wasted) : "0"}</td>
                <td className={cn(td, "font-semibold", need ? "text-amber-700" : "text-emerald-700")}>{num(has)}{need && <span className="block text-[10px] font-normal">{num(need.short)} short</span>}</td>
                <td className={td}>{canChange ? <input type="number" min={0} aria-label={`${item.name} always keep`} data-testid={`keep-${item.id}`} value={keep[item.id] ?? (keeps || "")} placeholder="Set" onChange={(e) => setKeep({ ...keep, [item.id]: e.target.value })} onBlur={() => saveKeep(item.id, keeps)} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} className="h-9 w-16 rounded-lg border bg-background px-2" /> : keeps || "—"}</td>
                <td className={cn(td, !!need?.buy && "font-semibold text-amber-800")}>{need?.buy ? num(need.buy) : need ? <span className="whitespace-nowrap">Store has it</span> : "0"}</td>
                {canChange && <td className={td}><input type="number" min={0} aria-label={`${item.name} left`} data-testid={`count-${item.id}`} value={left[item.id] ?? ""} placeholder="Left?" onChange={(e) => setLeft({ ...left, [item.id]: e.target.value })} className="h-9 w-16 rounded-lg border bg-background px-2" /></td>}
                {canChange && <td className={td}><button disabled={!has} onClick={() => onWaste(center.id, item.id)} className="rounded-md border border-rose-200 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-40">Wastage</button></td>}
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={9} className="p-8 text-center text-muted-foreground">{center.name} has no stock yet. Use the form to give it some.</td></tr>}
          </tbody>
        </table>
      </div>
      {canChange && !!rows.length && (
        <div className="flex flex-wrap items-center gap-3 border-t p-3">
          <button data-testid="count-save" disabled={!counted.length || save.isPending} onClick={() => save.mutate({ run: () => erpApi.countStock(center.id, counted), done: "Count saved", then: () => setLeft({}) })} className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50">Save count</button>
          <p className="min-w-0 flex-1 text-xs text-muted-foreground">At closing, type what is left in the Count boxes. What is gone is saved as used.</p>
        </div>
      )}
    </Panel>
  );
}

/** What to buy, with a column for each center. */
export function BuyTable({ data }: { data: InventoryResponse }) {
  const centers = data.stores.filter((s) => s.storeType === "kitchen_center");
  const rows = data.toBuy.flatMap((p) => { const item = data.items.find((i) => i.id === p.inventoryItemId); return item && p.buy > 0 ? [{ p, item }] : []; });
  return (
    <Panel title="What to buy">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs" data-testid="buy-table">
          <thead className="border-b bg-muted/50 text-muted-foreground"><tr><th className={th}>Raw material</th>{centers.map((c) => <th key={c.id} className={th}>{c.name}</th>)}<th className={th}>Main Store</th><th className={th}>On order</th><th className={th}>Total to buy</th><th className={th}>About</th></tr></thead>
          <tbody className="divide-y">
            {rows.map(({ p, item }) => (
              <tr key={item.id}>
                <td className={td}><p className="font-medium">{item.name}</p><p className="text-[11px] text-muted-foreground">{item.supplierName ?? "No supplier"}</p></td>
                {centers.map((c) => { const n = p.centers.find((x) => x.storeId === c.id)?.buy; return <td key={c.id} className={td}>{n ? num(n) : <span className="text-muted-foreground">—</span>}</td>; })}
                <td className={td}>{p.forStore ? num(p.forStore) : <span className="text-muted-foreground">—</span>}</td>
                <td className={td}>{p.onOrder ? num(p.onOrder) : <span className="text-muted-foreground">—</span>}</td>
                <td className={cn(td, "whitespace-nowrap text-sm font-bold text-amber-800")}>{num(p.buy)} {item.unit}</td>
                <td className={cn(td, "whitespace-nowrap")}>{rs(p.buy * item.unitCost)}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={centers.length + 5} className="p-8 text-center text-muted-foreground">Nothing to buy. The store and the centers have enough.</td></tr>}
          </tbody>
          {!!rows.length && <tfoot className="border-t font-semibold"><tr><td colSpan={centers.length + 4} className={cn(td, "text-right")}>Total, about</td><td className={cn(td, "whitespace-nowrap")}>{rs(rows.reduce((n, { p, item }) => n + p.buy * item.unitCost, 0))}</td></tr></tfoot>}
        </table>
      </div>
      <p className="border-t px-4 py-3 text-xs text-muted-foreground">What the store has and what is on order is already taken off.</p>
    </Panel>
  );
}

const WHAT: Record<string, string> = { purchase_receipt: "Bought", stock_out: "Given out", stock_in: "Received", stock_return: "Sent back", sale_consumption: "Cooked", sale_return: "Order cancelled", center_use: "Used", wastage: "Wasted", damage: "Damaged", manual_adjustment: "Corrected" };
const where = (m: LedgerRow) => (m.movementType === "stock_out" ? `To ${m.toStoreName ?? "a center"}` : m.movementType === "stock_in" ? `From ${m.fromStoreName ?? "the store"}` : (m.reason ?? ""));

/** Every change of every item, with what was left after it. */
export function LedgerTable({ data, branchId, wasteOnly }: { data: InventoryResponse; branchId: number; wasteOnly?: boolean }) {
  const [place, setPlace] = useState("");
  const [item, setItem] = useState("");
  const { data: all, isLoading, error } = useQuery({ queryKey: ["erp", "ledger", branchId, item, place], queryFn: () => erpApi.getLedger(branchId, Number(item) || null, place) });
  const rows = (all ?? []).filter((m) => !wasteOnly || m.movementType === "wastage" || m.movementType === "damage");
  const select = "h-9 rounded-md border bg-background px-2 text-xs";
  return (
    <Panel title={wasteOnly ? "Wastage and damage" : "Stock ledger"} action={
      <div className="flex flex-wrap justify-end gap-2">
        <Field label="Place"><select aria-label="Place" data-testid="ledger-place" value={place} onChange={(e) => setPlace(e.target.value)} className={select}><option value="">Store and all centers</option>{data.stores.map((s) => <option key={s.id} value={s.storeType === "main" ? "main" : s.id}>{s.name}</option>)}</select></Field>
        <Field label="Raw material"><select aria-label="Raw material" data-testid="ledger-item" value={item} onChange={(e) => setItem(e.target.value)} className={select}><option value="">All raw materials</option>{data.items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select></Field>
      </div>
    }>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs" data-testid="ledger">
          <thead className="border-b bg-muted/50 text-muted-foreground"><tr>{["Date", "Raw material", "Place", "What happened", "In", "Out", "Left after", "Cost", "By"].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
          <tbody className="divide-y">
            {rows.map((m) => (
              <tr key={m.id}>
                <td className={cn(td, "whitespace-nowrap text-muted-foreground")}>{new Date(m.createdAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Karachi" })}</td>
                <td className={cn(td, "font-medium")}>{data.items.find((i) => i.id === m.inventoryItemId)?.name ?? "Removed item"}</td>
                <td className={td}>{(m.storeId === null ? data.stores.find((s) => s.storeType === "main") : data.stores.find((s) => s.id === m.storeId))?.name ?? "Closed place"}</td>
                <td className={td}><b>{WHAT[m.movementType] ?? m.movementType}</b><span className="block text-[11px] text-muted-foreground">{where(m)}</span></td>
                <td className={cn(td, "font-semibold text-emerald-700")}>{m.quantity > 0 ? `${num(m.quantity)} ${m.unit}` : ""}</td>
                <td className={cn(td, "font-semibold text-rose-700")}>{m.quantity < 0 ? `${num(-m.quantity)} ${m.unit}` : ""}</td>
                <td className={cn(td, "font-semibold")}>{num(m.balance)} {m.unit}</td>
                <td className={td}>{rs(m.totalCost)}</td>
                <td className={cn(td, "text-muted-foreground")}>{m.actor === "Auto-Recipe Engine" ? "Recipe" : m.actor}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={9} className="p-8 text-center text-muted-foreground">{isLoading ? "Loading..." : error ? (error as Error).message : "Nothing recorded."}</td></tr>}
          </tbody>
        </table>
      </div>
      {(all?.length ?? 0) >= 200 && <p className="border-t px-4 py-2 text-xs text-muted-foreground">Showing the newest 200 records. Choose a place or a raw material to see older ones.</p>}
    </Panel>
  );
}
