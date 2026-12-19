import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Pencil, Phone, Plus, Trash2, Truck } from "lucide-react";
import { AdminLayout } from "@/components/admin-layout";
import { Amount, Box, Btn, ChosenLine, Empty, Field, input, isCenter, ItemPicker, num, Pic, PicTabs, qty, typed, useInventory, useSave, useStockBranch } from "@/components/stock/parts";
import { erpApi, type InventoryResponse, type PurchasingResponse } from "@/lib/erp-api";
import { rs } from "@/lib/format";
import { cn } from "@/lib/utils";

type Supplier = PurchasingResponse["suppliers"][number];
type Order = PurchasingResponse["purchaseOrders"][number];
type Method = "cash" | "bank" | "mobile_wallet";
const METHODS: Array<[Method, string, string]> = [["cash", "Cash", "💵"], ["bank", "Bank", "🏦"], ["mobile_wallet", "Mobile wallet", "📱"]];
const methodName = (m: string) => METHODS.find(([id]) => id === m)?.[1] ?? m;
const day = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Karachi" });
type Tab = "buy" | "coming" | "bought" | "suppliers";

export default function PurchasingPage() {
  const { branchId, choice } = useStockBranch();
  const { data, isLoading, error } = useQuery({ queryKey: ["erp", "purchasing", branchId], queryFn: () => erpApi.getPurchasing(branchId), enabled: branchId !== null });
  const { data: stock } = useInventory(branchId);
  const [tab, setTab] = useState<Tab>("buy");
  const [pay, setPay] = useState<{ supplier: Supplier; order?: Order } | null>(null);
  const [edit, setEdit] = useState<Supplier | "new" | null>(null);
  const [came, setCame] = useState<Order | null>(null);
  const { save, saving } = useSave();

  const coming = data?.purchaseOrders.filter((o) => o.status === "sent") ?? [];
  const bought = data?.purchaseOrders.filter((o) => o.status === "received") ?? [];
  const supplierOf = (o: Order) => data?.suppliers.find((s) => s.id === o.supplierId) ?? ({ id: o.supplierId, name: o.supplierName, category: "", outstandingBalance: o.outstandingAmount } as Supplier);
  const look = (o: Order) => ({ name: o.items[0]?.inventoryItemName ?? "", ...(stock?.items.find((i) => i.id === o.items[0]?.inventoryItemId) ?? {}) });

  return (
    <AdminLayout title="Suppliers and buying" requiredPermission="purchasing.manage" actions={<Btn onClick={() => setEdit("new")} data-testid="supplier-add"><Plus className="h-4 w-4" /> Add supplier</Btn>}>
      {choice}
      <PicTabs<Tab> value={tab} onChange={setTab} tabs={[
        { id: "buy", label: "Buy", icon: "🛒" }, { id: "coming", label: "On the way", icon: "🚚", count: coming.length },
        { id: "bought", label: "Bought and paid", icon: "🧾" }, { id: "suppliers", label: "Suppliers", icon: "🤝" },
      ]} />
      {!!data?.summary.totalOutstanding && tab !== "buy" && <p className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">You owe suppliers <b data-testid="owed-total">{rs(data.summary.totalOutstanding)}</b> for goods that arrived.</p>}

      {isLoading || ((!data || !stock) && !error) ? <div className="p-10 text-center text-muted-foreground">Loading…</div>
        : !data || !stock || !branchId ? <Empty icon="⚠️">{(error as Error)?.message ?? "Could not load this page."}</Empty>
        : tab === "buy" ? <Buy key={branchId} data={data} stock={stock} branchId={branchId} onAdd={() => setEdit("new")} onDone={setTab} />
        : tab === "coming" ? (
          <div className="grid gap-3 lg:grid-cols-2">
            {coming.map((o) => (
              <div key={o.id} data-testid={`coming-${o.id}`} className="rounded-2xl border bg-card p-4">
                <div className="flex items-center gap-3"><Pic of={look(o)} /><div className="min-w-0 flex-1"><p className="font-semibold">{o.supplierName}</p><p className="text-xs text-muted-foreground">{o.poNumber}, ordered {day(o.createdAt)}{o.expectedDate ? `, expected ${day(o.expectedDate)}` : ""}{o.collectorName ? `, ${o.collectorName} collects` : ""}</p></div><p className="font-bold">{rs(o.totalAmount)}</p></div>
                <ul className="mt-3 space-y-1 text-sm">{o.items.map((l) => <li key={l.inventoryItemId} className="flex justify-between gap-3"><span>{l.inventoryItemName}</span><b>{qty(l.quantity, l.unit)}</b></li>)}</ul>
                {o.paidAmount > 0 && <p className="mt-2 text-xs font-semibold text-emerald-700">{rs(o.paidAmount)} already paid</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Btn tone="good" className="flex-1" onClick={() => setCame(o)} data-testid={`came-${o.id}`}><Check className="h-4 w-4" /> Goods came</Btn>
                  {o.outstandingAmount > 0 && <Btn onClick={() => setPay({ supplier: supplierOf(o), order: o })}>Pay first</Btn>}
                  <Btn tone="bad" disabled={saving} onClick={() => confirm(`Cancel ${o.poNumber} from ${o.supplierName}?`) && save("Order cancelled", () => erpApi.cancelPurchaseOrder(o.id))}>Cancel</Btn>
                </div>
              </div>
            ))}
            {!coming.length && <div className="lg:col-span-2"><Empty icon="🚚">Nothing is on the way.</Empty></div>}
          </div>
        ) : tab === "bought" ? (
          <div className="space-y-6">
            <div className="space-y-2">
              {bought.map((o) => (
                <div key={o.id} data-testid={`bought-${o.id}`} className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-3">
                  <Pic of={look(o)} />
                  <div className="min-w-52 flex-1"><p className="text-sm font-semibold">{o.supplierName}</p>
                    <p className="text-sm">{o.items.map((l) => { const got = l.receivedQuantity ?? l.quantity; return `${l.inventoryItemName} ${qty(got, l.unit)}${got !== l.quantity ? ` (asked ${num(l.quantity)})` : ""}`; }).join(", ")}</p>
                    <p className="text-xs text-muted-foreground">{o.poNumber}{o.invoiceNumber ? `, bill ${o.invoiceNumber}` : ""}, {day(o.receivedAt ?? o.createdAt)}{o.receivedBy ? `, received by ${o.receivedBy}` : ""}</p></div>
                  <div className="text-right"><p className="font-bold">{rs(o.totalAmount)}</p>{o.outstandingAmount > 0 ? <p className="text-xs font-semibold text-rose-700">{rs(o.outstandingAmount)} to pay</p> : <p className="text-xs font-semibold text-emerald-700">Paid{o.paidAmount > o.totalAmount ? `, ${rs(o.paidAmount - o.totalAmount)} too much` : ""}</p>}</div>
                  {o.outstandingAmount > 0 && <Btn tone="main" onClick={() => setPay({ supplier: supplierOf(o), order: o })} data-testid={`pay-${o.id}`}>Pay</Btn>}
                </div>
              ))}
              {!bought.length && <Empty icon="🧾">Nothing bought yet.</Empty>}
            </div>
            {!!data.payments.length && <div><h2 className="mb-2 text-sm font-semibold">Payments made</h2><div className="divide-y rounded-2xl border bg-card">{data.payments.map((p) => (
              <div key={p.id} className="flex items-center gap-3 px-4 py-2.5 text-sm"><span aria-hidden className="text-xl">{METHODS.find(([id]) => id === p.paymentMethod)?.[2] ?? "💵"}</span><div className="flex-1"><p className="font-medium">{data.suppliers.find((s) => s.id === p.supplierId)?.name ?? "Old supplier"}</p><p className="text-xs text-muted-foreground">{day(p.paidAt)}, {methodName(p.paymentMethod)}{p.reference ? `, ${p.reference}` : ""}{p.notes ? `, ${p.notes}` : ""}</p></div><b>{rs(p.amount)}</b></div>
            ))}</div></div>}
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {data.suppliers.map((s) => (
              <div key={s.id} data-testid={`supplier-${s.id}`} className="flex flex-col rounded-2xl border bg-card p-4">
                <div className="flex items-center gap-3"><Pic of={{ name: s.category }} hint={s.name} className="h-14 w-14 text-3xl" /><div className="min-w-0 flex-1"><p className="font-semibold leading-tight">{s.name}</p><p className="text-xs text-muted-foreground">{s.contactPerson || s.category}</p></div>
                  <button onClick={() => setEdit(s)} aria-label={`Change ${s.name}`} className="grid h-10 w-10 place-items-center rounded-lg hover:bg-muted"><Pencil className="h-4 w-4" /></button></div>
                <div className="my-3 grid grid-cols-2 gap-2 text-center"><div className="rounded-xl bg-muted/50 p-2"><p className="text-[11px] text-muted-foreground">Bought</p><p className="text-sm font-bold">{rs(s.totalPurchased)}</p></div><div className="rounded-xl bg-muted/50 p-2"><p className="text-[11px] text-muted-foreground">You owe</p><p className={cn("text-sm font-bold", s.outstandingBalance > 0 ? "text-rose-700" : "text-emerald-700")}>{s.outstandingBalance > 0 ? rs(s.outstandingBalance) : "Nothing"}</p></div></div>
                <div className="mt-auto flex gap-2"><a href={`tel:${s.phone}`} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-semibold hover:border-primary"><Phone className="h-4 w-4" /> Call</a>{s.outstandingBalance > 0 && <Btn tone="main" className="flex-1" onClick={() => setPay({ supplier: s })}>Pay</Btn>}</div>
              </div>
            ))}
            {!data.suppliers.length && <div className="sm:col-span-2 xl:col-span-3"><Empty icon="🤝">No suppliers yet. Press Add supplier.</Empty></div>}
          </div>
        )}

      {pay && <PayBox {...pay} branchId={branchId} onClose={() => setPay(null)} />}
      {came && <CameBox order={came} stock={stock} onClose={() => setCame(null)} />}
      {edit && <SupplierBox supplier={edit === "new" ? undefined : edit} categories={data?.vendorCategories.map((c) => c.name) ?? []} onClose={() => setEdit(null)} />}
    </AdminLayout>
  );
}

/* ── Buy: supplier, items, then "comes later" or "already here" ───────────── */
function Buy({ data, stock, branchId, onAdd, onDone }: { data: PurchasingResponse; stock: InventoryResponse; branchId: number; onAdd: () => void; onDone: (t: Tab) => void }) {
  const { save, saving } = useSave();
  const [supplier, setSupplier] = useState<Supplier | null>(null);
  const [lines, setLines] = useState<Array<{ id: number; amount: string; price: string }>>([]);
  const [here, setHere] = useState<boolean | null>(null);
  const stores = stock.stores.filter((s) => !isCenter(s));
  const [storeId, setStoreId] = useState(stores.find((s) => s.storeType === "main")?.id ?? 0);
  const [f, setF] = useState({ expected: "", person: "", bill: "", paid: "", method: "cash" as Method });
  const needs = stock.toBuy.filter((p) => p.buy > 0);
  const needOf = (id: number) => needs.find((p) => p.inventoryItemId === id)?.buy ?? 0;

  const toggle = (id: number) => {
    const item = stock.items.find((i) => i.id === id);
    if (item) setLines((x) => x.some((l) => l.id === id) ? x.filter((l) => l.id !== id) : [...x, { id, amount: needOf(id) ? String(needOf(id)) : "", price: item.unitCost ? String(item.unitCost) : "" }]);
  };
  if (!supplier)
    return (
      <section>
        <h2 className="mb-1 text-lg font-semibold">1. Who do you buy from?</h2>
        {!!needs.length && <p className="mb-3 text-sm text-muted-foreground">{needs.length} {needs.length === 1 ? "item needs" : "items need"} buying. The number on a supplier shows how many of them they usually bring.</p>}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          {data.suppliers.filter((s) => s.isActive).map((s) => {
            const mine = stock.items.filter((i) => i.supplierId === s.id && needOf(i.id));
            return (
              <button key={s.id} data-testid={`buy-from-${s.id}`} onClick={() => { setSupplier(s); setLines(mine.map((i) => ({ id: i.id, amount: String(needOf(i.id)), price: i.unitCost ? String(i.unitCost) : "" }))); }} className="relative flex flex-col items-center gap-2 rounded-2xl border bg-card p-4 text-center hover:border-primary">
                {!!mine.length && <span className="absolute right-2 top-2 rounded-full bg-amber-400 px-2 py-0.5 text-xs font-bold text-amber-950">{mine.length} needed</span>}
                <Pic of={{ name: s.category }} hint={s.name} className="h-16 w-16 text-4xl" /><span className="text-sm font-semibold leading-tight">{s.name}</span>{s.outstandingBalance > 0 && <span className="text-xs text-rose-700">You owe {rs(s.outstandingBalance)}</span>}
              </button>
            );
          })}
          <button onClick={onAdd} className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed p-4 text-sm font-semibold text-primary hover:border-primary"><span className="grid h-16 w-16 place-items-center rounded-xl bg-primary/10"><Plus className="h-7 w-7" /></span>New supplier</button>
        </div>
      </section>
    );

  const rows = lines.flatMap((l) => { const item = stock.items.find((i) => i.id === l.id); return item ? [{ ...l, item, n: typed(l.amount) ?? 0, cost: typed(l.price) ?? 0 }] : []; });
  const total = rows.reduce((n, r) => n + Math.round(r.n * r.cost), 0);
  const paid = typed(f.paid) ?? 0;
  const ok = rows.length > 0 && rows.every((r) => r.n > 0) && here !== null && paid <= total;
  const items = [...stock.items].sort((a, b) => Number(needOf(b.id) > 0) - Number(needOf(a.id) > 0) || Number(b.supplierId === supplier.id) - Number(a.supplierId === supplier.id));
  const body = {
    supplierId: supplier.id, branchId, receivingStoreId: storeId, invoiceNumber: f.bill.trim() || null, collectorName: f.person.trim() || null,
    expectedDate: here ? null : f.expected || null, receivedNow: here, paidNow: here && paid > 0 ? { amount: paid, paymentMethod: f.method } : null,
    items: rows.map((r) => ({ inventoryItemId: r.id, quantity: r.n, unitCost: r.cost })),
  };
  return (
    <section className="grid gap-5 lg:grid-cols-[1fr_360px]">
      <div>
        <div className="mb-3 flex items-center gap-3"><Pic of={{ name: supplier.category }} hint={supplier.name} /><div className="flex-1"><h2 className="text-lg font-semibold leading-tight">2. What do you buy from {supplier.name}?</h2></div><Btn onClick={() => setSupplier(null)}>Change</Btn></div>
        <ItemPicker data={stock} items={items} chosen={lines.map((l) => l.id)} onPick={(i) => toggle(i.id)} note={(i) => needOf(i.id) ? <b className="text-amber-800">Need {qty(needOf(i.id), i.unit)}</b> : `${qty(i.currentStock, i.unit)} in store`} />
      </div>
      <div className="space-y-3 rounded-2xl border bg-card p-4 lg:sticky lg:top-4 lg:self-start">
        <h2 className="text-lg font-semibold">3. How much?</h2>
        {!rows.length && <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">Nothing yet. Tap an item.</p>}
        {rows.map((r) => (
          <ChosenLine key={r.id} item={r.item} onRemove={() => toggle(r.id)}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Amount label={r.item.name} unit={r.item.unit} value={r.amount} testId={`buy-amount-${r.id}`} onChange={(v) => setLines((x) => x.map((l) => l.id === r.id ? { ...l, amount: v } : l))} />
              <label className="flex items-center gap-1 text-xs text-muted-foreground">Rs <input inputMode="decimal" aria-label={`Price of 1 ${r.item.unit}`} data-testid={`buy-price-${r.id}`} value={r.price} onFocus={(e) => e.target.select()} onChange={(e) => /^\d*\.?\d{0,2}$/.test(e.target.value) && setLines((x) => x.map((l) => l.id === r.id ? { ...l, price: e.target.value } : l))} className="h-11 w-20 rounded-xl border bg-background px-2 text-center text-sm font-semibold text-foreground outline-none" /> for 1 {r.item.unit}</label>
            </div>
            <p className="mt-1 text-right text-sm font-semibold">{rs(r.n * r.cost)}</p>
          </ChosenLine>
        ))}
        <p className="flex justify-between border-t pt-3 text-base font-bold"><span>Total</span><span data-testid="buy-total">{rs(total)}</span></p>
        <div className="grid grid-cols-2 gap-2">
          {([[true, "📦", "It is here now"], [false, "🚚", "It comes later"]] as const).map(([v, e, l]) => <button key={l} onClick={() => setHere(v)} data-testid={v ? "buy-here" : "buy-later"} aria-pressed={here === v} className={cn("flex flex-col items-center gap-1 rounded-xl border p-3 text-sm font-semibold", here === v ? "border-primary bg-primary/10" : "hover:border-primary")}><span aria-hidden className="text-3xl">{e}</span>{l}</button>)}
        </div>
        {here !== null && <>
          {stores.length > 1 && <Field label="Put it in"><select className={input} value={storeId} onChange={(e) => setStoreId(Number(e.target.value))}>{stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>}
          <div className="grid grid-cols-2 gap-2">
            <Field label={here ? "Who took it?" : "Who collects it?"}><input className={input} value={f.person} onChange={(e) => setF({ ...f, person: e.target.value })} placeholder="Optional" /></Field>
            {here ? <Field label="Bill number"><input className={input} value={f.bill} onChange={(e) => setF({ ...f, bill: e.target.value })} placeholder="Optional" /></Field> : <Field label="Which day?"><input type="date" className={input} value={f.expected} onChange={(e) => setF({ ...f, expected: e.target.value })} /></Field>}
          </div>
          {here && <div className="space-y-2 rounded-xl bg-muted/40 p-3">
            <div className="flex items-end gap-2"><Field label="Paid now (Rs)"><input inputMode="decimal" data-testid="buy-paid" className={input} value={f.paid} onChange={(e) => setF({ ...f, paid: e.target.value })} placeholder="0" /></Field><Btn onClick={() => setF({ ...f, paid: String(total) })}>All</Btn></div>
            {paid > 0 && <Methods value={f.method} onChange={(method) => setF({ ...f, method })} />}
            <p className={cn("text-xs", paid > total ? "font-semibold text-rose-700" : "text-muted-foreground")}>{paid > total ? `That is more than ${rs(total)}.` : paid < total ? `${rs(total - paid)} will be owed to ${supplier.name}.` : "Nothing left to pay."}</p>
          </div>}
        </>}
        <Btn tone="main" className="w-full" data-testid="buy-save" disabled={!ok || saving} onClick={() => save(here ? "Added to stock" : "Order saved", () => erpApi.createPurchaseOrder(body), () => onDone(here ? "bought" : "coming"))}>
          {here === null ? "Choose: here now, or later" : here ? "Add to stock" : <><Truck className="h-4 w-4" /> Save the order</>}
        </Btn>
      </div>
    </section>
  );
}

function Methods({ value, onChange }: { value: Method; onChange: (m: Method) => void }) {
  return <div className="grid grid-cols-3 gap-2">{METHODS.map(([id, l, e]) => <button key={id} type="button" onClick={() => onChange(id)} aria-pressed={value === id} className={cn("min-h-11 rounded-xl border bg-card p-1 text-xs font-semibold", value === id && "border-primary bg-primary/10")}><span aria-hidden className="mr-1 text-base">{e}</span>{l}</button>)}</div>;
}

/* ── Goods came: check what really arrived ────────────────────────────────── */
function CameBox({ order, stock, onClose }: { order: Order; stock?: InventoryResponse; onClose: () => void }) {
  const { save, saving } = useSave();
  const [lines, setLines] = useState(order.items.map((l) => ({ amount: String(l.quantity), price: String(l.unitCost), expiry: l.expiryDate ?? "" })));
  const [bill, setBill] = useState(order.invoiceNumber ?? "");
  const [person, setPerson] = useState(order.collectorName ?? "");
  const set = (i: number, v: Partial<(typeof lines)[number]>) => setLines((x) => x.map((l, j) => (j === i ? { ...l, ...v } : l)));
  const total = lines.reduce((n, l) => n + Math.round((typed(l.amount) ?? 0) * (typed(l.price) ?? 0)), 0);
  return (
    <Box wide onClose={onClose} title={`Goods from ${order.supplierName}`} note="Check the amounts and prices. Only what really came is added to stock."
      footer={<><p className="mr-auto text-base font-bold">Total {rs(total)}</p><Btn tone="good" data-testid="came-save" disabled={saving || !lines.some((l) => (typed(l.amount) ?? 0) > 0)} onClick={() => save("Added to stock", () => erpApi.receivePurchaseOrder(order.id, { invoiceNumber: bill, receivedBy: person, lines: lines.map((l) => ({ quantity: typed(l.amount) ?? 0, unitCost: typed(l.price) ?? 0, expiryDate: l.expiry || null })) }), onClose)}><Check className="h-4 w-4" /> Add to stock</Btn></>}>
      <div className="space-y-2">
        {order.items.map((l, i) => {
          const item = stock?.items.find((x) => x.id === l.inventoryItemId), short = l.quantity - (typed(lines[i].amount) ?? 0);
          return (
            <div key={i} className="flex flex-wrap items-end gap-3 rounded-xl border p-3">
              <Pic of={item ?? { name: l.inventoryItemName }} hint={item?.category} />
              <div className="min-w-36 flex-1 self-center"><p className="text-sm font-semibold">{l.inventoryItemName}</p><p className="text-xs text-muted-foreground">Asked {qty(l.quantity, l.unit)}{short > 0 && <b className="text-amber-800"> — {num(short)} less</b>}</p></div>
              <div><p className="mb-1 text-xs text-muted-foreground">Came</p><Amount label={`${l.inventoryItemName} came`} unit={l.unit} value={lines[i].amount} testId={`came-amount-${i}`} onChange={(amount) => set(i, { amount })} /></div>
              <div className="w-24"><Field label="Rs each"><input inputMode="decimal" className={input} value={lines[i].price} data-testid={`came-price-${i}`} onChange={(e) => /^\d*\.?\d{0,2}$/.test(e.target.value) && set(i, { price: e.target.value })} /></Field></div>
              <div className="w-40"><Field label="Best before"><input type="date" className={input} value={lines[i].expiry} onChange={(e) => set(i, { expiry: e.target.value })} /></Field></div>
            </div>
          );
        })}
        <div className="grid grid-cols-2 gap-3 pt-2"><Field label="Who received it?"><input className={input} value={person} onChange={(e) => setPerson(e.target.value)} placeholder="Optional" /></Field><Field label="Bill number"><input className={input} value={bill} onChange={(e) => setBill(e.target.value)} placeholder="Optional" /></Field></div>
      </div>
    </Box>
  );
}

function PayBox({ supplier, order, branchId, onClose }: { supplier: Supplier; order?: Order; branchId: number | null; onClose: () => void }) {
  const { save, saving } = useSave();
  const due = order ? order.outstandingAmount : supplier.outstandingBalance;
  const [f, setF] = useState({ amount: String(due), method: "cash" as Method, reference: "" });
  const n = typed(f.amount) ?? 0;
  return (
    <Box onClose={onClose} title={`Pay ${supplier.name}`} note={`${rs(due)} to pay${order ? ` on ${order.poNumber}` : ""}.`}
      footer={<Btn tone="main" data-testid="pay-save" disabled={!(n > 0 && n <= due) || saving} onClick={() => save(`${rs(n)} paid`, () => erpApi.recordSupplierPayment({ supplierId: supplier.id, branchId, purchaseOrderId: order?.id ?? null, amount: n, paymentMethod: f.method, reference: f.reference.trim() || null }), onClose)}>Pay {rs(n)}</Btn>}>
      <div className="space-y-4">
        <Field label="Amount (Rs)"><input inputMode="decimal" className={cn(input, "text-lg font-bold")} data-testid="pay-amount" value={f.amount} onFocus={(e) => e.target.select()} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
        {n > due && <p className="text-sm font-semibold text-rose-700">That is more than you owe.</p>}
        <Methods value={f.method} onChange={(method) => setF({ ...f, method })} />
        <Field label="Receipt or transfer number"><input className={input} value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} placeholder="Optional" /></Field>
      </div>
    </Box>
  );
}

function SupplierBox({ supplier, categories, onClose }: { supplier?: Supplier; categories: string[]; onClose: () => void }) {
  const { save, saving } = useSave();
  const [f, setF] = useState({ name: supplier?.name ?? "", category: supplier?.category ?? "", contactPerson: supplier?.contactPerson ?? "", phone: supplier?.phone ?? "", address: supplier?.address ?? "", paymentTerms: supplier?.paymentTerms ?? "" });
  const box = (k: keyof typeof f, label: string, placeholder = "Optional") => <Field label={label}><input className={input} data-testid={`supplier-${k}`} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} placeholder={placeholder} /></Field>;
  return (
    <Box onClose={onClose} title={supplier ? `Change ${supplier.name}` : "Add a supplier"}
      footer={<>
        {supplier && <Btn tone="bad" className="mr-auto" disabled={saving} onClick={() => confirm(`Remove ${supplier.name}? Old orders and payments stay.`) && save("Supplier removed", () => erpApi.deleteSupplier(supplier.id), onClose)}><Trash2 className="h-4 w-4" /> Remove</Btn>}
        <Btn tone="main" data-testid="supplier-save" disabled={!f.name.trim() || f.phone.trim().length < 5 || !f.category || saving} onClick={() => save("Supplier saved", () => supplier ? erpApi.updateSupplier(supplier.id, f) : erpApi.createSupplier(f), onClose)}>Save</Btn>
      </>}>
      <div className="space-y-4">
        <div><p className="mb-1 text-sm font-medium">What do they bring?</p><div className="grid grid-cols-3 gap-2">{[...new Set([...categories, ...(supplier?.category ? [supplier.category] : [])])].map((c) => <button key={c} type="button" onClick={() => setF({ ...f, category: c })} className={cn("flex flex-col items-center gap-1 rounded-xl border p-2 text-center text-xs font-medium leading-tight", f.category === c ? "border-primary bg-primary/10" : "hover:border-primary")}><Pic of={{ name: c }} className="h-10 w-10 text-2xl" />{c}</button>)}</div></div>
        <div className="grid gap-3 sm:grid-cols-2">{box("name", "Shop or company name", "Needed")}{box("phone", "Phone", "Needed")}{box("contactPerson", "Person")}{box("paymentTerms", "When do you pay?", "Cash, or after 15 days")}</div>
        {box("address", "Address")}
      </div>
    </Box>
  );
}
