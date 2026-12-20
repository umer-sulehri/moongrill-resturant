import { useState } from "react";
import { Link } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Receipt as ReceiptIcon, X } from "lucide-react";
import { getListOrdersQueryKey, getListTablesQueryKey, useUpdateOrderStatus, type Branch, type Order } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ReceiptDialog, billReceipt, orderReceipt, type ReceiptData } from "@/components/receipt";
import { erpApi } from "@/lib/erp-api";
import { opsApi } from "@/lib/ops-api";
import { useStaff } from "@/lib/staff";
import { cn } from "@/lib/utils";
import { Field } from "@/components/field";
import { PAY, advancePaid, ago, errMsg, leftToPay, orderLabel, payLabel, pkr, isReady, isServed, stageOf } from "@/lib/format";

const CHARGES = ["Packing", "Service", "Decoration"];
type Warn = (title: string, text: string) => void;

function useOrderChange(warn: Warn) {
  const qc = useQueryClient();
  const refresh = () => Promise.all([getListOrdersQueryKey(), getListTablesQueryKey(), ["erp", "billing"], ["delivery"]].map((queryKey) => qc.invalidateQueries({ queryKey })));
  const run = useMutation({
    mutationFn: async (work: () => Promise<unknown>) => { await work(); await refresh(); },
    onError: (e) => { warn("Not saved", errMsg(e)); refresh(); },
  });
  return { run, refresh };
}

/** The riders of this branch. Says who is free and who already has an order. */
export function RiderSelect({ branchId, value, onChange, disabled, className }: {
  branchId: number; value: number | null; onChange: (id: number | null) => void; disabled?: boolean; className?: string;
}) {
  const { data, isLoading } = useQuery({ queryKey: ["delivery", branchId], queryFn: () => opsApi.getDeliveryDashboard(branchId), refetchInterval: 15000 });
  const riders = (data?.riders ?? []).filter((r) => r.id === value || (r.isActive && r.status !== "off_duty"));
  const doing = (id: number) => {
    const his = ((data?.orders ?? []) as unknown as Order[]).filter((o) => o.deliveryRiderId === id && !["completed", "cancelled"].includes(o.status));
    const out = his.filter((o) => o.status === "dispatched");
    if (out.length) return `out with ${out.map(orderLabel).join(", ")}`;
    return his.length ? `has ${his.map(orderLabel).join(", ")}` : "free";
  };
  if (data && !riders.length)
    return <Link href="/admin/delivery" className={cn("flex h-11 items-center text-sm font-medium text-primary underline", className)} data-testid="pos-no-riders">No riders on duty. Add one</Link>;
  return (
    <select aria-label="Rider" value={value ?? ""} disabled={disabled || isLoading} onChange={(e) => onChange(Number(e.target.value) || null)} data-testid="pos-rider" className={cn("h-11 w-full rounded-lg border bg-background px-3 text-sm", className)}>
      <option value="">Choose a rider</option>
      {riders.map((r) => <option key={r.id} value={r.id}>{r.name}, {doing(r.id)}</option>)}
    </select>
  );
}

/** What was already ordered: guest, dishes and charges. */
export function OrderSoFar({ order: o, warn }: { order: Order; warn: Warn }) {
  const { can } = useStaff();
  const { run } = useOrderChange(warn);
  const known = o.customerName !== "Walk-in Guest";
  const [guest, setGuest] = useState<{ name: string; phone: string } | null>(null);
  const phone = o.customerPhone === "00000" ? "" : o.customerPhone;
  return (
    <div data-testid="pos-so-far">
      <div className="space-y-2 bg-secondary/40 px-4 py-2.5 text-sm">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium">{stageOf(o)}</span>
          <span className={o.paymentStatus === "verified" ? "font-semibold text-emerald-700" : "font-semibold text-amber-800"}>{o.paymentStatus === "verified" ? "Paid" : advancePaid(o) ? `${pkr(advancePaid(o))} paid` : "Not paid"}</span>
        </div>
        <p className="text-muted-foreground" data-testid="pos-ordered-at">Ordered {ago(o.createdAt).toLowerCase()}, at {new Date(o.createdAt).toLocaleTimeString([], { timeStyle: "short" })}</p>
        {guest ? (
          <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); run.mutate(() => erpApi.setOrderGuest(o.id, guest), { onSuccess: () => setGuest(null) }); }}>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Guest name"><Input autoFocus aria-label="Guest name" placeholder="Name" value={guest.name} onChange={(e) => setGuest({ ...guest, name: e.target.value })} className="h-10" data-testid="pos-edit-name" /></Field>
              <Field label="Phone"><Input aria-label="Phone" type="tel" placeholder="Phone" value={guest.phone} onChange={(e) => setGuest({ ...guest, phone: e.target.value })} className="h-10" data-testid="pos-edit-phone" /></Field>
            </div>
            <div className="flex gap-2"><Button size="sm" disabled={run.isPending}>Save</Button><Button size="sm" type="button" variant="ghost" onClick={() => setGuest(null)}>Cancel</Button></div>
          </form>
        ) : (
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              {(known || phone) && <p className="truncate">{[known && o.customerName, phone].filter(Boolean).join(", ")}</p>}
              {o.deliveryAddress && <p className="text-muted-foreground">{[o.deliveryAddress, o.deliveryZone].filter(Boolean).join(", ")}</p>}
            </div>
            <button type="button" data-testid="pos-edit-guest" onClick={() => setGuest({ name: known ? o.customerName : "", phone })} className="shrink-0 font-medium text-primary hover:underline">{known || phone ? "Change" : "+ Name or phone"}</button>
          </div>
        )}
      </div>
      <p className="px-4 pt-2.5 text-sm font-semibold">Already ordered</p>
      <ul className="space-y-1.5 px-4 py-2 text-sm">
        {o.items.map((i) => {
          const note = (i.specialInstructions ?? "").replace("[ADDED ITEM]", "").replace("[TAKE AWAY PARCEL]", "Pack to take away.").trim();
          return (
            <li key={i.id} className="flex justify-between gap-3">
              <span><b className="tabular-nums">{i.quantity} x</b> {i.itemName}{i.variantName ? `, ${i.variantName}` : ""}{note && <span className="block text-xs text-muted-foreground">{note}</span>}</span>
              <span className="shrink-0 tabular-nums">{pkr(i.lineTotal)}</span>
            </li>
          );
        })}
      </ul>
      <ul className="space-y-1 border-t border-dashed px-4 py-2 text-sm text-muted-foreground">
        {([["Discount", -o.discountAmount], ["Tax", o.taxAmount], ["Service", o.serviceChargeAmount], ["Delivery", o.deliveryFee]] as const).map(([k, v]) => v !== 0 && <li key={k} className="flex justify-between"><span>{k}</span><span className="tabular-nums">{pkr(v)}</span></li>)}
        {(o.extraCharges ?? []).map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-2 text-foreground" data-testid="pos-charge">
            <span>{c.name}</span>
            <span className="flex items-center gap-1 tabular-nums">{pkr(c.amount)}
              {o.paymentStatus !== "verified" && <button type="button" aria-label={`Remove ${c.name}`} disabled={run.isPending} onClick={() => run.mutate(() => erpApi.removeOrderCharge(o.id, c.id))} className="grid h-8 w-8 place-items-center text-muted-foreground hover:text-destructive"><X className="h-4 w-4" /></button>}
            </span>
          </li>
        ))}
        {(o.payments ?? []).map((p) => (
          <li key={`p${p.id}`} className="flex items-center justify-between gap-2 text-emerald-800" data-testid="pos-advance-line">
            <span>Advance, {payLabel(p.method)}</span>
            <span className="flex items-center gap-1 tabular-nums">-{pkr(p.amount)}
              {o.paymentStatus !== "verified" && can("orders.verify_payment") && <button type="button" aria-label={`Remove advance ${pkr(p.amount)}`} disabled={run.isPending} onClick={() => confirm(`Remove this advance of ${pkr(p.amount)}? Do this only if it was a mistake or you gave the money back.`) && run.mutate(() => erpApi.removeOrderPayment(o.id, p.id))} className="grid h-8 w-8 place-items-center text-muted-foreground hover:text-destructive"><X className="h-4 w-4" /></button>}
            </span>
          </li>
        ))}
      </ul>
      {o.paymentStatus !== "verified" && o.paymentVerificationNote && <p className="mx-4 mb-3 rounded-lg bg-amber-50 p-2 text-sm text-amber-950">{o.paymentVerificationNote}</p>}
    </div>
  );
}

/** Receipt, extra charges, payment and finishing, for an order that is open. */
export function OrderActions({ order: o, branch, warn, adding, onFinished }: {
  order: Order; branch?: Branch; warn: Warn; adding: boolean; onFinished: (text: string) => void;
}) {
  const { can } = useStaff();
  const { run, refresh } = useOrderChange(warn);
  const status = useUpdateOrderStatus();
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [form, setForm] = useState<"charge" | "pay" | "advance" | null>(null);
  const [what, setWhat] = useState("");
  const [amount, setAmount] = useState("");
  const [advance, setAdvance] = useState("");

  const paid = o.paymentStatus === "verified";
  const riderCash = o.orderType === "delivery" && o.paymentMethod === "cod";
  const before = advancePaid(o);
  const left = leftToPay(o);
  const canAdvance = o.orderType === "delivery" && !paid;
  const advanceOk = Number.isInteger(Number(advance)) && Number(advance) > 0 && Number(advance) <= left;
  const takeAdvance = (method: string) =>
    run.mutate(() => erpApi.addOrderPayment(o.id, { amount: Number(advance), method, left }), { onSuccess: () => { setAdvance(""); setForm(null); } });
  const busy = run.isPending || status.isPending;

  const takeMoney = (method: string) =>
    run.mutate(async () => {
      // The amount on this screen is sent too, so a dish added by someone else is never missed.
      const bill = await erpApi.createBill({ orderId: o.id, paymentMethod: method, amountPaid: left });
      setForm(null);
      setReceipt(billReceipt(bill));
    });
  const move = (next: "accepted" | "completed", done?: string) =>
    status.mutate({ id: o.id, data: { status: next } }, {
      onSuccess: () => { refresh(); if (done) onFinished(done); },
      onError: (e) => warn("Not saved", errMsg(e)),
    });
  const deliver = (body: Record<string, unknown>, done?: string) =>
    run.mutate(() => opsApi.updateDeliveryOrder(o.id, body), { onSuccess: () => { if (done) onFinished(done); } });
  const riderLeaves = () => {
    if (!isReady(o) && !confirm("The kitchen has not marked this order ready. Send it with the rider anyway?")) return;
    deliver({ deliveryStatus: "out_for_delivery" });
  };
  const serve = () => run.mutate(() => opsApi.bumpOrderItems(o.id, "served"));
  const finish = () => {
    if (!isReady(o) && !confirm("The kitchen has not marked this order ready. Finish it anyway?")) return;
    move("completed", `${orderLabel(o)} is finished`);
  };

  return (
    <div className="space-y-2" data-testid="pos-order-actions">
      <div className={cn("grid gap-2", canAdvance ? "grid-cols-3" : "grid-cols-2")}>
        <Button type="button" variant="outline" className="h-10 px-1" onClick={() => setReceipt(orderReceipt(o, branch))} data-testid="pos-receipt">{!canAdvance && <ReceiptIcon className="mr-1.5 h-4 w-4" />} Receipt</Button>
        <Button type="button" variant="outline" className="h-10 px-1" aria-expanded={form === "charge"} onClick={() => setForm(form === "charge" ? null : "charge")} data-testid="pos-add-charge">{canAdvance ? "Charge" : <><Plus className="mr-1.5 h-4 w-4" /> Add charge</>}</Button>
        {canAdvance && <Button type="button" variant="outline" className="h-10 px-1" aria-expanded={form === "advance"} onClick={() => setForm(form === "advance" ? null : "advance")} data-testid="pos-advance">Advance</Button>}
      </div>

      {form === "charge" && (
        <form className="space-y-2 rounded-lg border p-2" onSubmit={(e) => { e.preventDefault(); run.mutate(() => erpApi.addOrderCharge(o.id, { name: what, amount: Number(amount) }), { onSuccess: () => { setWhat(""); setAmount(""); setForm(null); } }); }}>
          <div className="flex flex-wrap gap-1.5">{CHARGES.map((c) => <button key={c} type="button" onClick={() => setWhat(c)} className="rounded-full border px-3 py-1.5 text-xs hover:border-primary">{c}</button>)}</div>
          <div className="grid grid-cols-[1fr_88px_auto] items-end gap-2">
            <Field label="What is it for?"><Input aria-label="What is it for?" placeholder="e.g. Packing" value={what} onChange={(e) => setWhat(e.target.value)} className="h-10" data-testid="pos-charge-name" /></Field>
            <Field label="Amount (Rs.)"><Input aria-label="Amount in rupees" type="number" inputMode="numeric" min={1} placeholder="Rs." value={amount} onChange={(e) => setAmount(e.target.value)} className="h-10" data-testid="pos-charge-amount" /></Field>
            <Button className="h-10" disabled={busy || !what.trim() || !(Number(amount) > 0)} data-testid="pos-charge-save">Add</Button>
          </div>
        </form>
      )}

      {form === "advance" && (
        <div className="space-y-2 rounded-lg border p-2">
          <div className="grid grid-cols-[1fr_auto] items-end gap-2">
            <Field label="Advance (Rs.)"><Input autoFocus aria-label="Advance in rupees" type="number" inputMode="numeric" min={1} max={left} placeholder="e.g. 500" value={advance} onChange={(e) => setAdvance(e.target.value)} className="h-10" data-testid="pos-advance-amount" /></Field>
            <Button type="button" variant="outline" className="h-10 px-2" onClick={() => setAdvance(String(left))} data-testid="pos-advance-all">All {pkr(left)}</Button>
          </div>
          <p className={cn("text-sm", Number(advance) > left && "text-destructive")}>{Number(advance) > left ? `Only ${pkr(left)} is left to pay.` : advanceOk ? "Received by:" : "Write the amount, then tap how it was paid."}</p>
          <div className="grid grid-cols-4 gap-1.5">{PAY.map(([id, l]) => <Button key={id} type="button" className="h-10 px-1" disabled={busy || !advanceOk} onClick={() => takeAdvance(id)} data-testid={`pos-advance-${id}`}>{l}</Button>)}</div>
        </div>
      )}

      {!adding && form !== "advance" && (
        <>
          {o.orderType === "delivery" && o.status !== "pending" && can("orders.manage") && (
            <div className="flex items-center gap-3 text-sm">
              <span className="shrink-0 font-medium">Rider</span>
              {o.status === "dispatched"
                ? <span data-testid="pos-rider-name">{o.deliveryRiderName}</span>
                : <RiderSelect branchId={o.branchId} value={o.deliveryRiderId ?? null} disabled={busy} onChange={(id) => deliver({ deliveryRiderId: id })} className="h-10 min-w-0 flex-1" />}
            </div>
          )}
          <div className="flex items-baseline justify-between font-bold"><span>Total</span><span className="text-xl tabular-nums" data-testid="pos-order-total">{pkr(o.grandTotal)}</span></div>
          {!paid && before > 0 && <div className="flex items-baseline justify-between text-sm font-bold text-amber-800"><span>Left to pay</span><span className="text-base tabular-nums" data-testid="pos-left">{pkr(left)}</span></div>}
          {o.orderType === "dine_in" && o.status === "ready" && !isServed(o) && form !== "pay" && can("orders.manage") && (
            <Button type="button" className="h-11 w-full bg-emerald-700 text-base font-bold hover:bg-emerald-800" disabled={busy} onClick={serve} data-testid="pos-serve">Food is on the table</Button>
          )}
          {form === "pay" ? (
            <div className="space-y-2">
              <p className="text-sm font-medium">You received {pkr(left)} by:</p>
              <div className="grid grid-cols-4 gap-1.5">{PAY.map(([id, l]) => <Button key={id} type="button" className="h-12 px-1" disabled={busy} onClick={() => takeMoney(id)} data-testid={`pos-paid-${id}`}>{l}</Button>)}</div>
              <button type="button" onClick={() => setForm(null)} className="w-full py-1 text-sm text-muted-foreground">Not yet</button>
            </div>
          ) : o.status === "pending" ? (
            can("orders.manage") && <Button className="h-12 w-full text-base font-bold" disabled={busy} onClick={() => move("accepted")} data-testid="pos-accept">Accept and send to kitchen</Button>
          ) : !paid && !riderCash ? (
            <Button className="h-12 w-full text-base font-bold" disabled={busy} onClick={() => setForm("pay")} data-testid="pos-take-payment">Take payment</Button>
          ) : o.orderType === "delivery" ? can("orders.manage") && (
            <>
              {!paid && <p className="text-sm text-muted-foreground">The rider collects {pkr(left)}.</p>}
              {o.status === "dispatched" ? (
                <>
                  <Button className="h-12 w-full text-base font-bold" disabled={busy} onClick={() => deliver({ deliveryStatus: "delivered", codCollected: riderCash }, `${orderLabel(o)} is delivered`)} data-testid="pos-delivered">Delivered</Button>
                  <Link href="/admin/delivery" className="block text-center text-sm text-muted-foreground underline">Could not deliver it?</Link>
                </>
              ) : (
                <Button className="h-12 w-full text-base font-bold" disabled={busy || !o.deliveryRiderId} onClick={riderLeaves} data-testid="pos-rider-left">{o.deliveryRiderId ? "Rider left with the food" : "Choose a rider first"}</Button>
              )}
            </>
          ) : can("orders.manage") && (
            <Button className="h-12 w-full text-base font-bold" disabled={busy} onClick={finish} data-testid="pos-finish">{o.orderType === "pickup" ? "Guest collected it" : "Guest left, finish"}</Button>
          )}
        </>
      )}
      {receipt && <ReceiptDialog data={receipt} onClose={() => setReceipt(null)} />}
    </div>
  );
}
