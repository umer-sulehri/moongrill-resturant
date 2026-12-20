import { useState } from "react";
import { useLocation, useParams } from "wouter";
import { useTrackOrder, getTrackOrderQueryKey, type Order } from "@workspace/api-client-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Check, Search, Clock, ChefHat, Package, Truck, CircleCheck, Receipt } from "lucide-react";
import { SiteLayout, PageHead } from "@/components/site-layout";
import { Pill } from "@/components/pill";
import { pkr, METHOD_LABEL, TYPE_LABEL, advancePaid, leftToPay, niceTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Field } from "@/components/field";
import { recentOrders } from "@/lib/recent-orders";

function OrderItems({ o }: { o: Order }) {
  return (
    <div className="divide-y">
      {o.items.map((it) => (
        <div key={it.id} className="py-3 flex justify-between gap-4">
          <div><p className="font-medium">{it.quantity} x {it.itemName}{it.variantName ? ` (${it.variantName})` : ""}</p>
            {it.addons.length > 0 && <p className="text-xs text-muted-foreground">{it.addons.map((a) => a.optionName).join(", ")}</p>}
            {it.specialInstructions && <p className="text-xs italic text-muted-foreground">"{it.specialInstructions}"</p>}</div>
          <span className="whitespace-nowrap text-sm">{pkr(it.lineTotal)}</span>
        </div>
      ))}
    </div>
  );
}

function OrderTotals({ o }: { o: Order }) {
  return (
    <>
      <div className="flex justify-between"><span className="text-muted-foreground">Subtotal</span><span>{pkr(o.subtotal)}</span></div>
      {o.discountAmount > 0 && <div className="flex justify-between text-emerald-700"><span>Discount</span><span>- {pkr(o.discountAmount)}</span></div>}
      {o.taxAmount > 0 && <div className="flex justify-between"><span className="text-muted-foreground">Tax</span><span>{pkr(o.taxAmount)}</span></div>}
      {o.serviceChargeAmount > 0 && <div className="flex justify-between"><span className="text-muted-foreground">Service</span><span>{pkr(o.serviceChargeAmount)}</span></div>}
      {o.extraCharges?.map((c) => <div key={c.id} className="flex justify-between"><span>{c.name}</span><span>{pkr(c.amount)}</span></div>)}
      {o.deliveryFee > 0 && <div className="flex justify-between"><span className="text-muted-foreground">Delivery</span><span>{pkr(o.deliveryFee)}</span></div>}
      <div className="flex justify-between font-display text-xl pt-2 border-t"><span>Total</span><span className="text-primary">{pkr(o.grandTotal)}</span></div>
      {advancePaid(o) > 0 && <div className="flex justify-between text-emerald-700"><span>Advance paid</span><span>{pkr(advancePaid(o))}</span></div>}
      {advancePaid(o) > 0 && o.paymentStatus !== "verified" && <div className="flex justify-between font-medium"><span>Left to pay</span><span>{pkr(leftToPay(o))}</span></div>}
    </>
  );
}

export default function Track() {
  const params = useParams<{ orderNumber?: string }>();
  const [, nav] = useLocation();
  const [q, setQ] = useState(params.orderNumber ?? "");
  const num = params.orderNumber ?? "";
  const [placed] = useState(() => (new URLSearchParams(window.location.search).get("new") === "1" ? num : ""));
  const isNew = !!num && placed === num;
  const [showOrder, setShowOrder] = useState(true);
  /** Closing also tidies the address, so a refresh does not open it again. */
  const closeOrder = () => { setShowOrder(false); window.history.replaceState(null, "", window.location.pathname); };
  const { data: o, isLoading, isError, refetch } = useTrackOrder(num, { query: { enabled: !!num, queryKey: getTrackOrderQueryKey(num), refetchInterval: 15000 } });

  const steps = [
    { k: "pending", l: "Received", i: Receipt },
    { k: "accepted", l: "Accepted", i: Check },
    { k: "preparing", l: "Cooking", i: ChefHat },
    { k: "ready", l: "Ready", i: Package },
    ...(o?.orderType === "delivery" ? [{ k: "dispatched", l: "On the way", i: Truck }] : []),
    { k: "completed", l: "Enjoy", i: CircleCheck },
  ];
  const idx = o ? steps.findIndex((s) => s.k === o.status) : -1;

  return (
    <SiteLayout>
      {isNew && o ? (
        <section className="border-b bg-[radial-gradient(ellipse_at_top,hsl(39_78%_86%),transparent_70%)] text-center py-16 px-4">
          <div className="mx-auto h-20 w-20 rounded-full bg-primary text-primary-foreground grid place-items-center rise"><Check className="h-10 w-10" /></div>
          <p className="rise text-xs uppercase tracking-[0.35em] text-primary mt-6" style={{ animationDelay: "100ms" }}>Order placed</p>
          <h1 className="rise font-display text-5xl sm:text-6xl mt-2" style={{ animationDelay: "180ms" }}>Shukriya, {o.customerName.split(" ")[0]}.</h1>
          <p className="rise mt-3 text-muted-foreground" style={{ animationDelay: "260ms" }}>Your order <b className="text-foreground font-mono" data-testid="text-order-number">{o.orderNumber}</b> is with {o.branchName}.</p>
        </section>
      ) : (
        <PageHead eyebrow="Live tracking" title="Track your order" sub="Type the order number you got after ordering." />
      )}
      {isNew && o && (
        <Dialog open={showOrder} onOpenChange={(v) => !v && closeOrder()}>
          <DialogContent className="flex max-h-[90dvh] w-[calc(100%-2rem)] max-w-md flex-col gap-0 rounded-2xl bg-card p-0" data-testid="order-popup">
            <div className="border-b p-5 text-center">
              <CircleCheck className="mx-auto h-9 w-9 text-emerald-600" />
              <DialogTitle className="mt-1 font-display text-3xl">Your order is placed</DialogTitle>
              <DialogDescription className="text-sm text-muted-foreground"><b className="font-mono text-foreground">{o.orderNumber}</b> · {TYPE_LABEL[o.orderType]}</DialogDescription>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-2"><OrderItems o={o} /></div>
            <div className="space-y-1.5 border-t p-5 text-sm">
              <OrderTotals o={o} />
              <p className="text-muted-foreground">Payment: {METHOD_LABEL[o.paymentMethod]}</p>
              <Button className="!mt-4 h-12 w-full rounded-full text-base" onClick={closeOrder} data-testid="button-follow-order">Follow my order</Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
      <div className="mx-auto max-w-4xl px-4 py-10">
        <form className="flex items-end gap-2 max-w-md mx-auto mb-10" onSubmit={(e) => { e.preventDefault(); if (q.trim()) nav(`/orders/${q.trim()}`); }}>
          <Field label="Order number" className="flex-1 text-sm"><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. MG-2612-AB23CD" className="h-11 rounded-full bg-card" data-testid="input-track" /></Field>
          <Button type="submit" className="h-11 rounded-full px-5" data-testid="button-track"><Search className="h-4 w-4 mr-1" />Track</Button>
        </form>
        {!num && recentOrders().length > 0 && (
          <div className="mx-auto max-w-md text-center">
            <p className="text-sm text-muted-foreground">Your recent orders on this phone or computer</p>
            <div className="mt-3 space-y-2">{recentOrders().map((n) => <button key={n} onClick={() => { setQ(n); nav(`/orders/${n}`); }} className="block w-full rounded-xl border bg-card px-4 py-3 font-mono font-semibold hover:border-primary">{n}</button>)}</div>
          </div>
        )}
        {isLoading && <Skeleton className="h-96 rounded-2xl" />}
        {isError && <div className="text-center py-10"><p className="font-display text-2xl">We could not find that order</p><p className="text-muted-foreground mt-1">Check the number and try again.</p><Button variant="outline" className="mt-4 rounded-full" onClick={() => refetch()}>Retry</Button></div>}
        {o && (
          <div className="space-y-6 rise">
            <div className="rounded-2xl border bg-card p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="text-xs uppercase tracking-widest text-muted-foreground">Order</p><p className="font-mono text-2xl font-semibold">{o.orderNumber}</p><p className="text-sm text-muted-foreground">{o.branchName} · {TYPE_LABEL[o.orderType]} · {niceTime(o.createdAt)}</p></div>
                <div className="flex flex-col items-end gap-1.5"><Pill value={o.status} /><Pill value={o.paymentStatus} /></div>
              </div>
              {o.status === "cancelled" ? (
                <p className="mt-6 rounded-xl bg-rose-50 border border-rose-200 p-4 text-rose-900">This order was cancelled. Please call the branch if you have questions.</p>
              ) : (
                <div className="mt-8 flex items-start">
                  {steps.map((s, k) => (
                    <div key={s.k} className="flex-1 flex flex-col items-center relative">
                      {k > 0 && <div className={cn("absolute top-5 right-1/2 w-full h-0.5 -z-0", k <= idx ? "bg-primary" : "bg-border")} />}
                      <div className={cn("relative z-10 h-10 w-10 rounded-full grid place-items-center border-2 transition-all duration-500", k < idx ? "bg-primary border-primary text-primary-foreground" : k === idx ? "bg-card border-primary text-primary scale-110 shadow-lg shadow-[hsl(16_70%_45%/0.25)]" : "bg-card border-border text-muted-foreground")}>
                        <s.i className="h-4 w-4" />
                      </div>
                      <p className={cn("mt-2 text-[11px] sm:text-xs text-center", k <= idx ? "text-foreground font-semibold" : "text-muted-foreground")}>{s.l}</p>
                    </div>
                  ))}
                </div>
              )}
              {o.estimatedMinutes ? <p className="mt-6 text-sm text-center text-muted-foreground flex items-center justify-center gap-1.5"><Clock className="h-4 w-4" />Estimated {o.estimatedMinutes} minutes · updates every 15 seconds</p> : null}
            </div>
            <div className="grid md:grid-cols-[1.4fr_1fr] gap-6">
              <div className="rounded-2xl border bg-card p-6">
                <h3 className="font-display text-2xl mb-4">Items</h3>
                <OrderItems o={o} />
              </div>
              <div className="rounded-2xl border bg-card p-6 text-sm space-y-2">
                <h3 className="font-display text-2xl mb-2">Totals</h3>
                <OrderTotals o={o} />
                <div className="pt-3 border-t mt-3"><p className="text-muted-foreground">Payment</p><p className="font-medium">{METHOD_LABEL[o.paymentMethod]}</p>{o.paymentVerificationNote && <p className="text-xs text-muted-foreground mt-1">{o.paymentVerificationNote}</p>}</div>
                {o.deliveryAddress && <div className="pt-2"><p className="text-muted-foreground">Deliver to</p><p>{o.deliveryAddress}{o.deliveryZone ? ` (${o.deliveryZone})` : ""}</p></div>}
                {o.tableNumber && <div className="pt-2"><p className="text-muted-foreground">Table</p><p>{o.tableNumber}</p></div>}
              </div>
            </div>
          </div>
        )}
      </div>
    </SiteLayout>
  );
}
