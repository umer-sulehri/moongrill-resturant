import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { useCreateOrder, useValidateCoupon, type OrderCreateInputOrderType, type OrderCreateInputPaymentMethod } from "@workspace/api-client-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Minus, Plus, Trash2, Truck, ShoppingBag, UtensilsCrossed, Upload, Check, Banknote, Landmark, QrCode, Store, Tag } from "lucide-react";
import { SiteLayout, PageHead, useCurrentBranch } from "@/components/site-layout";
import { useStore } from "@/lib/store";
import { useFileUpload } from "@/lib/upload";
import { img, pkr, uid, errMsg, orderCharges } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { DishImage } from "@/components/dish-image";
import { rememberOrder } from "@/lib/recent-orders";

export default function Checkout() {
  const { cart, setQty, removeLine, subtotal, clearCart, branchId } = useStore();
  const { branch } = useCurrentBranch();
  const [, nav] = useLocation();
  const { toast } = useToast();
  const createOrder = useCreateOrder();
  const validate = useValidateCoupon();
  const { upload, uploading } = useFileUpload();
  const idemKey = useRef(uid());

  const [orderType, setOrderType] = useState<OrderCreateInputOrderType>("delivery");
  const [payment, setPayment] = useState<OrderCreateInputPaymentMethod | "">("");
  const [zone, setZone] = useState("");
  const [address, setAddress] = useState("");
  const [table, setTable] = useState("");
  const [pickupTime, setPickupTime] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [coupon, setCoupon] = useState("");
  const [discount, setDiscount] = useState<{ code: string; amount: number; msg: string } | null>(null);
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [receiptName, setReceiptName] = useState("");
  const [txRef, setTxRef] = useState("");
  const [err, setErr] = useState("");

  const pc = branch?.paymentConfig;
  const zoneObj = branch?.deliveryZones.find((z) => z.name === zone);
  const deliveryFee = orderType === "delivery" ? zoneObj?.fee ?? 0 : 0;
  const disc = discount?.amount ?? 0;
  const { tax, service } = orderCharges(branch, orderType, subtotal - disc);
  const total = subtotal - disc + tax + service + deliveryFee;

  const types = [
    { v: "delivery" as const, l: "Delivery", i: Truck, on: branch?.deliveryEnabled, d: `${branch?.estimatedDeliveryMinutes ?? 45} min` },
    { v: "pickup" as const, l: "Takeaway", i: ShoppingBag, on: branch?.pickupEnabled, d: `Ready in ~${branch?.estimatedPrepMinutes ?? 25} min` },
    { v: "dine_in" as const, l: "Dine-in", i: UtensilsCrossed, on: branch?.dineInEnabled, d: "At your table" },
  ];
  const pays = [
    { v: "cod" as const, l: "Cash on Delivery", i: Banknote, on: pc?.codEnabled && orderType === "delivery" },
    { v: "cash_at_restaurant" as const, l: "Cash at Restaurant", i: Store, on: pc?.cashAtRestaurantEnabled && orderType !== "delivery" },
    { v: "bank_transfer" as const, l: "Bank Transfer", i: Landmark, on: pc?.bankTransferEnabled },
    { v: "qr_payment" as const, l: "QR Payment", i: QrCode, on: pc?.qrPaymentEnabled && !!pc.qrImageUrl },
  ].filter((p) => p.on);
  // Less to tap: pick the only sensible choice for the guest.
  const firstType = types.find((t) => t.on)?.v;
  const typeOn = types.some((t) => t.v === orderType && t.on);
  useEffect(() => { if (branch && !typeOn && firstType) setOrderType(firstType); }, [branch, typeOn, firstType]);
  const firstPay = pays[0]?.v ?? "";
  const payOn = pays.some((p) => p.v === payment);
  useEffect(() => { if (!payOn) setPayment(firstPay); }, [payOn, firstPay]);
  const needsReceipt = payment === "bank_transfer" || payment === "qr_payment";

  async function onFile(f: File | undefined) {
    if (!f) return;
    try {
      const p = await upload(f);
      setReceiptUrl(p);
      setReceiptName(f.name);
      toast({ title: "Receipt uploaded" });
    } catch (e) {
      toast({ title: "Upload failed", description: errMsg(e), variant: "destructive" });
    }
  }

  function applyCoupon() {
    if (!branchId || !coupon.trim()) return;
    validate.mutate({ data: { code: coupon.trim(), branchId, subtotal } }, {
      onSuccess: (r) => {
        if (r.valid) { setDiscount({ code: r.code ?? coupon.trim(), amount: r.discountAmount, msg: r.message }); toast({ title: "Coupon applied", description: r.message }); }
        else { setDiscount(null); toast({ title: "Coupon not valid", description: r.message, variant: "destructive" }); }
      },
      onError: (e) => toast({ title: "Coupon not checked", description: errMsg(e), variant: "destructive" }),
    });
  }

  function submit() {
    setErr("");
    if (!branch || !branchId) return setErr("Select a branch first.");
    if (!branch.acceptingOrders) return setErr("This branch is not accepting orders right now.");
    if (!name.trim() || phone.replace(/\D/g, "").length < 10) return setErr("Please add your name and a full phone number, like 0300 1234567.");
    if (orderType === "delivery") {
      if (!zone) return setErr("Choose your delivery area.");
      if (!address.trim()) return setErr("Add your delivery address.");
      if (zoneObj && subtotal < zoneObj.minOrder) return setErr(`Minimum order for ${zoneObj.name} is ${pkr(zoneObj.minOrder)}.`);
    }
    if (!payment) return setErr("Choose a payment method.");
    if (needsReceipt && !receiptUrl) return setErr("Please upload your payment receipt.");
    createOrder.mutate({
      data: {
        idempotencyKey: idemKey.current,
        branchId,
        channel: "website",
        orderType,
        paymentMethod: payment,
        customerName: name.trim(),
        customerPhone: phone.trim(),
        customerEmail: email.trim() || null,
        deliveryAddress: orderType === "delivery" ? address.trim() : null,
        deliveryZone: orderType === "delivery" ? zone : null,
        tableNumber: orderType === "dine_in" ? table.trim() || "Walk-in" : null,
        pickupTime: orderType === "pickup" ? pickupTime || null : null,
        customerNotes: notes.trim() || null,
        couponCode: discount?.code ?? null,
        receiptUrl: needsReceipt ? receiptUrl : null,
        transactionRef: needsReceipt ? txRef.trim() || null : null,
        items: cart.map((l) => ({ menuItemId: l.menuItemId, variantId: l.variantId, addonOptionIds: l.addonOptionIds, quantity: l.quantity, specialInstructions: l.specialInstructions || null })),
      },
    }, {
      onSuccess: (o) => { rememberOrder(o.orderNumber); clearCart(); idemKey.current = uid(); nav(`/orders/${o.orderNumber}?new=1`); },
      onError: (e) => setErr(errMsg(e)),
    });
  }

  if (!cart.length) {
    return (
      <SiteLayout>
        <PageHead eyebrow="Checkout" title="Your order is empty" sub="Add a dish from the menu first." />
        <div className="text-center mt-10"><Button className="rounded-full h-12 px-8" onClick={() => nav("/menu")} data-testid="button-go-menu">Open the menu</Button></div>
      </SiteLayout>
    );
  }

  const sectionCls = "rounded-2xl border bg-card p-6";
  const step = (n: number, t: string) => <h2 className="font-display text-2xl flex items-center gap-3 mb-5"><span className="h-8 w-8 rounded-full bg-primary/10 text-primary grid place-items-center text-sm font-sans font-semibold">{n}</span>{t}</h2>;

  return (
    <SiteLayout>
      <PageHead eyebrow={branch?.name ?? "Checkout"} title="Checkout" />
      <div className="mx-auto max-w-7xl px-4 py-10 grid lg:grid-cols-[1fr_400px] gap-8 items-start">
        <div className="space-y-6">
          <section className={sectionCls}>
            {step(1, "How would you like it?")}
            <div className="grid sm:grid-cols-3 gap-3">
              {types.map((t) => (
                <button key={t.v} disabled={!t.on} onClick={() => { setOrderType(t.v); }} data-testid={`button-type-${t.v}`}
                  className={cn("rounded-xl border p-4 text-left transition-all disabled:opacity-40", orderType === t.v ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:border-accent")}>
                  <t.i className="h-5 w-5 text-primary" /><p className="font-semibold mt-2">{t.l}</p><p className="text-xs text-muted-foreground">{t.on ? t.d : "Unavailable"}</p>
                </button>
              ))}
            </div>
            <div className="mt-5 grid sm:grid-cols-2 gap-4">
              {orderType === "delivery" && (
                <>
                  <div className="sm:col-span-2">
                    <Label>Delivery area</Label>
                    <div className="mt-2 grid sm:grid-cols-2 gap-2">
                      {branch?.deliveryZones.map((z) => (
                        <button key={z.name} onClick={() => setZone(z.name)} data-testid={`button-zone-${z.name}`} className={cn("rounded-lg border px-3 py-2.5 text-left text-sm", zone === z.name ? "border-primary bg-primary/5" : "hover:bg-secondary/50")}>
                          <div className="font-medium">{z.name}</div>
                          <div className="text-xs text-muted-foreground">Fee {pkr(z.fee)} · Smallest order {pkr(z.minOrder)} · ~{z.estimatedMinutes} min</div>
                        </button>
                      ))}
                      {!branch?.deliveryZones.length && <p className="text-sm text-muted-foreground">This branch does not deliver yet. Choose Takeaway.</p>}
                    </div>
                  </div>
                  <div className="sm:col-span-2"><Label htmlFor="input-address">Address</Label><Textarea id="input-address" className="mt-1.5" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="House, street, landmark" data-testid="input-address" /></div>
                </>
              )}
              {orderType === "pickup" && (
                <div><Label htmlFor="input-pickup-time">Pickup time (optional)</Label><Input id="input-pickup-time" type="time" className="mt-1.5" value={pickupTime} onChange={(e) => setPickupTime(e.target.value)} data-testid="input-pickup-time" /><p className="text-xs text-muted-foreground mt-1">Collect from {branch?.address}</p></div>
              )}
              {orderType === "dine_in" && (
                <div><Label htmlFor="input-table">Table number (optional)</Label><Input id="input-table" className="mt-1.5" value={table} onChange={(e) => setTable(e.target.value)} placeholder="Leave empty for walk-in" data-testid="input-table" /></div>
              )}
            </div>
          </section>

          <section className={sectionCls}>
            {step(2, "Your details")}
            <div className="grid sm:grid-cols-2 gap-4">
              <div><Label htmlFor="input-name">Full name</Label><Input id="input-name" className="mt-1.5" value={name} onChange={(e) => setName(e.target.value)} data-testid="input-name" /></div>
              <div><Label htmlFor="input-phone">Phone</Label><Input id="input-phone" className="mt-1.5" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="03xx xxxxxxx" data-testid="input-phone" /></div>
              <div className="sm:col-span-2"><Label htmlFor="input-email">Email (optional)</Label><Input id="input-email" type="email" className="mt-1.5" value={email} onChange={(e) => setEmail(e.target.value)} data-testid="input-email" /></div>
              <div className="sm:col-span-2"><Label htmlFor="input-notes">Notes for the kitchen (optional)</Label><Textarea id="input-notes" className="mt-1.5" value={notes} onChange={(e) => setNotes(e.target.value)} data-testid="input-notes" /></div>
            </div>
          </section>

          <section className={sectionCls}>
            {step(3, "Payment")}
            <div className="grid sm:grid-cols-2 gap-3">
              {pays.map((p) => (
                <button key={p.v} onClick={() => setPayment(p.v)} data-testid={`button-pay-${p.v}`} className={cn("flex items-center gap-3 rounded-xl border p-4 text-left transition-all", payment === p.v ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:border-accent")}>
                  <p.i className="h-5 w-5 text-primary" /><span className="font-medium">{p.l}</span>{payment === p.v && <Check className="ml-auto h-4 w-4 text-primary" />}
                </button>
              ))}
              {!pays.length && <p className="text-sm text-muted-foreground">No way to pay here yet. Please call the branch.</p>}
            </div>
            {payment === "bank_transfer" && pc && (
              <div className="mt-5 rounded-xl bg-secondary/60 p-5 text-sm grid sm:grid-cols-2 gap-3 rise">
                <div><p className="text-xs text-muted-foreground">Bank</p><p className="font-semibold">{pc.bankName}</p></div>
                <div><p className="text-xs text-muted-foreground">Account title</p><p className="font-semibold">{pc.bankAccountTitle}</p></div>
                <div><p className="text-xs text-muted-foreground">Account number</p><p className="font-mono font-semibold">{pc.bankAccountNumber}</p></div>
                <div><p className="text-xs text-muted-foreground">IBAN</p><p className="font-mono font-semibold break-all">{pc.bankIban}</p></div>
                <p className="sm:col-span-2 text-xs text-muted-foreground">Transfer exactly <b className="text-foreground">{pkr(total)}</b>, then upload the receipt below.</p>
              </div>
            )}
            {payment === "qr_payment" && pc && (
              <div className="mt-5 rounded-xl bg-secondary/60 p-5 flex flex-col sm:flex-row gap-5 items-center rise">
                <img src={img(pc.qrImageUrl)} alt="Payment QR code" className="h-48 w-48 rounded-lg border bg-white object-contain p-2" />
                <div className="text-sm"><p className="font-semibold">{pc.qrCodeLabel}</p><p className="font-mono text-xs mt-1 break-all">{pc.qrCodeValue}</p><p className="text-muted-foreground mt-2">{pc.qrInstructions}</p><p className="mt-2">Amount: <b>{pkr(total)}</b></p></div>
              </div>
            )}
            {needsReceipt && (
              <div className="mt-4 grid sm:grid-cols-2 gap-4">
                <label className={cn("flex items-center gap-3 rounded-xl border-2 border-dashed p-4 cursor-pointer transition-colors", receiptUrl ? "border-emerald-400 bg-emerald-50" : "hover:border-primary")}>
                  {receiptUrl ? <Check className="h-5 w-5 text-emerald-700" /> : <Upload className="h-5 w-5 text-primary" />}
                  <span className="text-sm truncate">{uploading ? "Uploading..." : receiptUrl ? receiptName : "Upload payment receipt"}</span>
                  <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} data-testid="input-receipt" />
                </label>
                <div><Label htmlFor="input-txref">Transfer number (optional)</Label><Input id="input-txref" className="mt-1.5" value={txRef} onChange={(e) => setTxRef(e.target.value)} data-testid="input-txref" /></div>
              </div>
            )}
          </section>
        </div>

        <aside className="lg:sticky lg:top-24 rounded-2xl border bg-card overflow-hidden">
          <div className="p-6 border-b bg-[hsl(38_55%_92%)]"><h2 className="font-display text-2xl">Order summary</h2><p className="text-xs text-muted-foreground">{branch?.name}</p></div>
          <div className="p-4 max-h-80 overflow-y-auto space-y-3">
            {cart.map((l) => (
              <div key={l.key} className="flex gap-3">
                <DishImage url={l.imageUrl} name={l.name} className="h-12 w-12 shrink-0 rounded-lg" />
                <div className="flex-1 min-w-0">
                  <div className="flex justify-between text-sm"><span className="font-medium truncate">{l.name}</span><span>{pkr(l.unitPrice * l.quantity)}</span></div>
                  <p className="text-xs text-muted-foreground truncate">{[l.variantName, ...l.addonLabels].filter(Boolean).join(" · ")}</p>
                  <div className="flex items-center gap-2 mt-1">
                    <button onClick={() => setQty(l.key, l.quantity - 1)} aria-label={`One less ${l.name}`} className="h-8 w-8 rounded-full border grid place-items-center" data-testid={`button-co-dec-${l.key}`}><Minus className="h-3 w-3" /></button>
                    <span className="text-sm tabular-nums">{l.quantity}</span>
                    <button onClick={() => setQty(l.key, l.quantity + 1)} aria-label={`One more ${l.name}`} className="h-8 w-8 rounded-full border grid place-items-center" data-testid={`button-co-inc-${l.key}`}><Plus className="h-3 w-3" /></button>
                    <button aria-label={`Remove ${l.name}`} onClick={() => removeLine(l.key)} className="ml-auto p-2 text-muted-foreground hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="p-4 border-t">
            <Label htmlFor="input-coupon" className="mb-1.5 block">Coupon code (optional)</Label>
            <div className="flex gap-2">
              <div className="relative flex-1"><Tag className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input value={coupon} onChange={(e) => setCoupon(e.target.value.toUpperCase())} id="input-coupon" placeholder="Type your code" className="pl-9" data-testid="input-coupon" /></div>
              <Button variant="outline" onClick={applyCoupon} disabled={validate.isPending} data-testid="button-apply-coupon">{validate.isPending ? "..." : "Apply"}</Button>
            </div>
            {discount && <p className="text-xs text-emerald-700 mt-2">{discount.code}: {discount.msg} <button className="underline ml-1" onClick={() => setDiscount(null)}>remove</button></p>}
          </div>
          <div className="p-6 border-t space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Subtotal</span><span>{pkr(subtotal)}</span></div>
            {disc > 0 && <div className="flex justify-between text-emerald-700"><span>Discount</span><span>- {pkr(disc)}</span></div>}
            {tax > 0 && <div className="flex justify-between"><span className="text-muted-foreground">Tax ({branch?.taxRatePercent ?? 0}%)</span><span>{pkr(tax)}</span></div>}
            {service > 0 && <div className="flex justify-between"><span className="text-muted-foreground">Service ({branch?.serviceChargePercent}%)</span><span>{pkr(service)}</span></div>}
            {orderType === "delivery" && <div className="flex justify-between"><span className="text-muted-foreground">Delivery</span><span>{pkr(deliveryFee)}</span></div>}
            <div className="flex justify-between text-xl font-display pt-3 border-t"><span>Total</span><span className="text-primary" data-testid="text-total">{pkr(total)}</span></div>
            <p className="text-[11px] text-muted-foreground">Final total confirmed by the restaurant.</p>
            {err && <p className="text-sm text-destructive rise" data-testid="text-checkout-error">{err}</p>}
            <Button onClick={submit} disabled={createOrder.isPending || uploading} className="w-full h-12 rounded-full text-base mt-2" data-testid="button-place-order">{createOrder.isPending ? "Placing order..." : `Place order · ${pkr(total)}`}</Button>
          </div>
        </aside>
      </div>
    </SiteLayout>
  );
}
