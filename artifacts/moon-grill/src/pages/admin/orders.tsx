import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  useListOrders, getListOrdersQueryKey, useGetOrder, getGetOrderQueryKey, useUpdateOrderStatus, useVerifyOrderPayment,
  getGetAdminDashboardQueryKey, useGetBranchMenu, getGetBranchMenuQueryKey, useCreateOrder,
  type CustomerMenuItem, type Order, type OrderStatusUpdateStatus, type OrderPaymentUpdatePaymentStatus,
} from "@workspace/api-client-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Search, Printer, ExternalLink, Check, X, RotateCcw, ArrowRight, Plus, Minus, ShoppingBag, Trash2 } from "lucide-react";
import { AdminLayout } from "@/components/admin-layout";
import { Pill } from "@/components/pill";
import { ItemCustomizer } from "@/components/item-customizer";
import { DeleteOrderDialog, DeletedOrdersDialog } from "@/components/delete-order";
import { useStaff } from "@/lib/staff";
import { useAdminScope } from "@/lib/store";
import { erpApi } from "@/lib/erp-api";
import { pkr, METHOD_LABEL, TYPE_LABEL, errMsg, label, uid, orderLabel, advancePaid, leftToPay, payLabel, ago, QUICK_EXTRA } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { Field } from "@/components/field";
import { cn } from "@/lib/utils";

const NEXT: Record<string, OrderStatusUpdateStatus | null> = { pending: "accepted", accepted: "preparing", preparing: "ready", ready: "completed", dispatched: "completed", completed: null, cancelled: null };
const sel = "block h-9 rounded-md border bg-card px-2 text-sm";

type Picked = { key: string; menuItemId: number; name: string; price: number; variantId: number | null; addonOptionIds: number[]; quantity: number; note: string };

function AddItemsModal({
  order,
  initialMode,
  onClose,
  onUpdated,
}: {
  order: Order;
  initialMode: "dine_in" | "takeaway_same_bill" | "takeaway_separate";
  onClose: () => void;
  onUpdated: (fresh?: Order) => void;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const mp = { branchId: order.branchId };
  const { data: menu, isLoading } = useGetBranchMenu(mp, { query: { queryKey: getGetBranchMenuQueryKey(mp) } });
  const createOrder = useCreateOrder();

  const [mode, setMode] = useState<"dine_in" | "takeaway_same_bill" | "takeaway_separate">(initialMode);
  const [selectedCat, setSelectedCat] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Picked[]>([]);
  const [choosing, setChoosing] = useState<CustomerMenuItem | null>(null);

  const addMut = useMutation({
    mutationFn: () =>
      erpApi.addOrderItems(order.id, {
        asTakeAway: mode === "takeaway_same_bill",
        items: selected.map((s) => ({
          menuItemId: s.menuItemId,
          variantId: s.variantId,
          addonOptionIds: s.addonOptionIds,
          quantity: s.quantity,
          specialInstructions: s.note || null,
          isTakeAway: mode === "takeaway_same_bill",
        })),
      }),
    onSuccess: (fresh) => {
      toast({
        title: mode === "takeaway_same_bill" ? "Take Away parcel added to table bill" : "New items added to order",
        description: `Order ${order.orderNumber} updated & sent to kitchen.`,
      });
      onUpdated(fresh as Order);
      onClose();
    },
    onError: (e: Error) => toast({ title: "Could not add items", description: e.message, variant: "destructive" }),
  });

  const handleConfirm = () => {
    if (selected.length === 0) return;
    if (mode === "takeaway_separate") {
      createOrder.mutate(
        {
          data: {
            idempotencyKey: uid(),
            branchId: order.branchId,
            channel: "pos",
            orderType: "pickup",
            paymentMethod: order.paymentMethod,
            customerName: order.customerName,
            customerPhone: order.customerPhone || "00000",
            tableNumber: order.tableNumber ? `${order.tableNumber} (Take Away)` : `Ref ${order.orderNumber}`,
            customerNotes: `Attached Take Away parcel for Table ${order.tableNumber ?? "N/A"} (Order ${order.orderNumber})`,
            items: selected.map((s) => ({
              menuItemId: s.menuItemId,
              variantId: s.variantId,
              addonOptionIds: s.addonOptionIds,
              quantity: s.quantity,
              specialInstructions: s.note ? `[TAKE AWAY PARCEL] ${s.note}` : "[TAKE AWAY PARCEL]",
            })),
          },
        },
        {
          onSuccess: (created) => {
            qc.invalidateQueries({ queryKey: getListOrdersQueryKey() });
            qc.invalidateQueries({ queryKey: getGetAdminDashboardQueryKey() });
            toast({
              title: `Attached Take Away ${created.orderNumber} created`,
              description: `Linked to Table ${order.tableNumber ?? order.orderNumber} · ${pkr(created.grandTotal)}`,
            });
            onUpdated();
            onClose();
          },
          onError: (e) => toast({ title: "Takeaway not added", description: errMsg(e), variant: "destructive" }),
        },
      );
    } else {
      addMut.mutate();
    }
  };

  const filteredMenu = (menu?.items ?? []).filter(
    (it) =>
      it.isAvailable &&
      (search.trim()
        ? it.name.toLowerCase().includes(search.trim().toLowerCase())
        : selectedCat !== null && it.categoryId === selectedCat),
  );
  const quickDrinkExtras = (menu?.items ?? [])
    .filter((it) => it.isAvailable && QUICK_EXTRA.test(it.name))
    .slice(0, 6);
  const pick = (line: Omit<Picked, "key">) =>
    setSelected((prev) => {
      const key = [line.menuItemId, line.variantId, line.addonOptionIds.join("-"), line.note].join("/");
      return prev.some((x) => x.key === key)
        ? prev.map((x) => (x.key === key ? { ...x, quantity: x.quantity + line.quantity } : x))
        : [...prev, { ...line, key }];
    });
  // Dishes with sizes or choices open the chooser, so the right size and price go on the bill.
  const toggleItem = (it: CustomerMenuItem) => {
    if (it.variants.length > 1 || it.addonGroups.length > 0) return setChoosing(it);
    const v = it.variants[0];
    pick({ menuItemId: it.id, name: it.name, price: v?.price ?? it.price, variantId: v?.id ?? null, addonOptionIds: [], quantity: 1, note: "" });
  };
  const addedTotal = selected.reduce((s, x) => s + x.price * x.quantity, 0);

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="bg-card max-w-2xl max-h-[90dvh] flex flex-col">
        <DialogTitle>
          Add dishes to {order.orderNumber}
          {order.tableNumber ? ` (Table ${order.tableNumber})` : ""}
        </DialogTitle>

        {/* Mode Selector */}
        <div className="grid sm:grid-cols-3 gap-2 pt-1">
          <button
            type="button"
            onClick={() => setMode("dine_in")}
            className={cn("rounded-lg border p-2.5 text-left text-xs transition-colors", mode === "dine_in" ? "bg-primary text-primary-foreground border-primary" : "bg-background hover:bg-muted")}
          >
            <p className="font-bold">Add to this table</p>
            <p className={cn("text-[11px] mt-0.5", mode === "dine_in" ? "text-primary-foreground/85" : "text-muted-foreground")}>
              Appends directly to this order &amp; bill
            </p>
          </button>
          <button
            type="button"
            onClick={() => setMode("takeaway_same_bill")}
            className={cn("rounded-lg border p-2.5 text-left text-xs transition-colors", mode === "takeaway_same_bill" ? "bg-amber-600 text-white border-amber-600" : "bg-background hover:bg-muted")}
          >
            <p className="font-bold">Takeaway on the same bill</p>
            <p className={cn("text-[11px] mt-0.5", mode === "takeaway_same_bill" ? "text-amber-50" : "text-muted-foreground")}>
              Pack as parcel on this table&apos;s bill
            </p>
          </button>
          <button
            type="button"
            onClick={() => setMode("takeaway_separate")}
            className={cn("rounded-lg border p-2.5 text-left text-xs transition-colors", mode === "takeaway_separate" ? "bg-amber-600 text-white border-amber-600" : "bg-background hover:bg-muted")}
          >
            <p className="font-bold">Takeaway for this table</p>
            <p className={cn("text-[11px] mt-0.5", mode === "takeaway_separate" ? "text-amber-50" : "text-muted-foreground")}>
              Separate Take Away ticket linked to Table {order.tableNumber ?? "order"}
            </p>
          </button>
        </div>

        {/* Search & Menu Picker */}
        <label htmlFor="order-add-search" className="mt-2 block text-xs font-medium">Find a dish to add</label>
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input id="order-add-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Type its name" className="pl-8 bg-background" />
        </div>

        <div className="grid sm:grid-cols-2 gap-3 flex-1 overflow-y-auto min-h-[240px] py-1">
          <div className="border rounded-xl p-2.5 overflow-y-auto max-h-72 space-y-2 bg-background">
            {isLoading && <Skeleton className="h-32" />}
            {!search.trim() && selectedCat === null ? (
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold text-primary uppercase tracking-wider px-1">Choose a part of the menu</p>
                {(menu?.categories ?? []).map((c) => {
                  const count = (menu?.items ?? []).filter((i) => i.categoryId === c.id && i.isAvailable).length;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedCat(c.id)}
                      className="w-full flex items-center justify-between rounded-lg border bg-card px-3 py-2.5 text-left text-xs font-semibold hover:border-primary transition-colors"
                    >
                      <span>{c.name}</span>
                      <span className="text-[11px] text-muted-foreground font-normal">{count} items →</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-1.5">
                {!search.trim() && (
                  <button
                    type="button"
                    onClick={() => setSelectedCat(null)}
                    className="text-xs font-semibold text-primary hover:underline px-1 pb-1 block"
                  >
                    ← All categories
                  </button>
                )}
                {filteredMenu.map((it) => (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => toggleItem(it)}
                    className="w-full flex items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2 text-left text-xs hover:border-primary transition-colors"
                  >
                    <span className="font-medium truncate">{it.name}</span>
                    <span className="font-mono font-semibold text-primary shrink-0">{it.variants.length > 1 ? "from " : ""}{pkr(it.variants.length ? Math.min(...it.variants.map((v) => v.price)) : it.price)} +</span>
                  </button>
                ))}
              </div>
            )}
            {quickDrinkExtras.length > 0 && (
              <div className="pt-2 border-t">
                <p className="text-[10px] font-bold uppercase text-muted-foreground mb-1.5">Drinks and extras</p>
                <div className="flex flex-wrap gap-1.5">
                  {quickDrinkExtras.map((ex) => (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => toggleItem(ex)}
                      className="rounded-full border bg-card px-2.5 py-1 text-[11px] font-medium hover:border-primary"
                    >
                      + {ex.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="border rounded-xl p-3 overflow-y-auto max-h-64 bg-muted/20 flex flex-col">
            <p className="text-xs font-semibold mb-2">
              Items to Add ({selected.reduce((s, x) => s + x.quantity, 0)})
            </p>
            {selected.length === 0 ? (
              <p className="text-xs text-muted-foreground my-auto text-center">Tap a dish to add it.</p>
            ) : (
              <div className="space-y-2 flex-1">
                {selected.map((s) => (
                  <div key={s.key} className="rounded-lg border bg-card p-2 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium truncate">{s.name}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setSelected((prev) =>
                              prev
                                .map((x) => (x.key === s.key ? { ...x, quantity: x.quantity - 1 } : x))
                                .filter((x) => x.quantity > 0),
                            )
                          }
                          className="h-6 w-6 rounded border grid place-items-center"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-5 text-center font-mono font-semibold">{s.quantity}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setSelected((prev) =>
                              prev.map((x) => (x.key === s.key ? { ...x, quantity: x.quantity + 1 } : x)),
                            )
                          }
                          className="h-6 w-6 rounded border grid place-items-center"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                    <Field label="Note for the kitchen"><Input
                      value={s.note}
                      onChange={(e) =>
                        setSelected((prev) =>
                          prev.map((x) => (x.key === s.key ? { ...x, note: e.target.value } : x)),
                        )
                      }
                      placeholder="e.g. less spicy, extra raita"
                      className="h-7 text-[11px]"
                    /></Field>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="pt-3 border-t flex items-center justify-between gap-3">
          <div className="text-xs">
            <span className="text-muted-foreground">Added: </span>
            <strong className="font-mono text-base text-primary">{pkr(addedTotal)}</strong>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
            <Button
              size="sm"
              disabled={selected.length === 0 || addMut.isPending || createOrder.isPending}
              onClick={handleConfirm}
              data-testid="button-confirm-add-items"
            >
              {mode === "takeaway_separate"
                ? "Attach Take Away Order"
                : mode === "takeaway_same_bill"
                  ? "Add Take Away to Bill"
                  : "Add Items to Order"}
            </Button>
          </div>
        </div>
      </DialogContent>
      <ItemCustomizer compact item={choosing} open={!!choosing} onOpenChange={(v) => !v && setChoosing(null)} onAdd={(l) => pick({
        menuItemId: l.menuItemId, name: [l.name, l.variantName, ...l.addonLabels].filter(Boolean).join(" · "), price: l.unitPrice,
        variantId: l.variantId ?? null, addonOptionIds: l.addonOptionIds, quantity: l.quantity, note: l.specialInstructions ?? "",
      })} />
    </Dialog>
  );
}

function OrderDetail({ id, onClose }: { id: number; onClose: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data: o, isLoading } = useGetOrder(id, { query: { enabled: !!id, queryKey: getGetOrderQueryKey(id), refetchInterval: 15000 } });
  const upd = useUpdateOrderStatus();
  const pay = useVerifyOrderPayment();
  const [notes, setNotes] = useState("");
  const [staff, setStaff] = useState("");
  const [payNote, setPayNote] = useState("");
  const [init, setInit] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  const { can } = useStaff();
  const [addModalMode, setAddModalMode] = useState<"dine_in" | "takeaway_same_bill" | "takeaway_separate" | null>(null);

  useEffect(() => {
    if (o && init !== o.id) { setInit(o.id); setNotes(o.internalNotes ?? ""); setStaff(o.assignedStaff ?? ""); setPayNote(o.paymentVerificationNote ?? ""); }
  }, [o, init]);

  const refresh = (fresh?: Order) => {
    if (fresh) qc.setQueryData(getGetOrderQueryKey(id), fresh);
    else qc.invalidateQueries({ queryKey: getGetOrderQueryKey(id) });
    qc.invalidateQueries({ queryKey: getListOrdersQueryKey() });
    qc.invalidateQueries({ queryKey: getGetAdminDashboardQueryKey() });
  };
  const setStatus = (status?: OrderStatusUpdateStatus) => upd.mutate({ id, data: { ...(status ? { status } : {}), internalNotes: notes || null, assignedStaff: staff || null } }, {
    onSuccess: (r) => { refresh(r); toast({ title: status ? `Order ${label(status)}` : "Order saved" }); },
    onError: (e) => toast({ title: "Not saved", description: errMsg(e), variant: "destructive" }),
  });
  const setPay = (paymentStatus: OrderPaymentUpdatePaymentStatus) => pay.mutate({ id, data: { paymentStatus, paymentVerificationNote: payNote || null } }, {
    onSuccess: (r) => { refresh(r); toast({ title: `Payment ${label(paymentStatus)}` }); },
    onError: (e) => toast({ title: "Not saved", description: errMsg(e), variant: "destructive" }),
  });

  return (
    <>
      <Sheet open onOpenChange={(v) => !v && onClose()}>
        <SheetContent className="w-full sm:max-w-xl overflow-y-auto bg-background p-0 print:max-w-none print:static">
          {isLoading || !o ? <div className="p-6 space-y-3"><Skeleton className="h-10" /><Skeleton className="h-60" /></div> : (
            <div>
              <div className="p-6 border-b bg-card">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <SheetTitle className="text-xl">{orderLabel(o)} <span className="font-mono text-sm font-normal text-muted-foreground">{o.orderNumber}</span></SheetTitle>
                    <p className="text-xs text-muted-foreground">
                      {o.branchName} · {TYPE_LABEL[o.orderType]}
                      {o.tableNumber ? ` · Table ${o.tableNumber}` : ""} · {o.channel.toUpperCase()} · {new Date(o.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1"><Pill value={o.status} /><Pill value={o.paymentStatus} /></div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2 no-print">
                  {o.status === "pending" && <Button size="sm" onClick={() => setStatus("accepted")} data-testid="button-accept"><Check className="h-4 w-4 mr-1" />Accept</Button>}
                  {o.status === "pending" && <Button size="sm" variant="destructive" onClick={() => setStatus("cancelled")} data-testid="button-reject"><X className="h-4 w-4 mr-1" />Reject</Button>}
                  {o.status !== "pending" && NEXT[o.status] && <Button size="sm" onClick={() => setStatus(NEXT[o.status]!)} data-testid="button-advance">Mark {label(NEXT[o.status]!)} <ArrowRight className="h-4 w-4 ml-1" /></Button>}
                  {o.orderType === "delivery" && o.status === "ready" && <Button size="sm" variant="outline" onClick={() => setStatus("dispatched")} data-testid="button-dispatch">Send</Button>}
                  {!["cancelled", "completed"].includes(o.status) && (
                    <>
                      <Button size="sm" variant="outline" className="border-primary text-primary hover:bg-primary/10" onClick={() => setAddModalMode("dine_in")} data-testid="button-add-order-items">
                        <Plus className="h-4 w-4 mr-1" /> Add Items
                      </Button>
                      <Button size="sm" variant="outline" className="border-amber-500 text-amber-800 hover:bg-amber-50" onClick={() => setAddModalMode("takeaway_same_bill")} data-testid="button-attach-takeaway">
                        <ShoppingBag className="h-4 w-4 mr-1" /> Add takeaway
                      </Button>
                    </>
                  )}
                  {!["completed", "cancelled", "pending"].includes(o.status) && <Button size="sm" variant="outline" className="text-destructive" onClick={() => setStatus("cancelled")}>Cancel</Button>}
                  <Button size="sm" variant="outline" onClick={() => window.print()} data-testid="button-print"><Printer className="h-4 w-4 mr-1" />Print</Button>
                  {can("orders.delete") && <Button size="sm" variant="outline" className="border-destructive/40 text-destructive hover:bg-destructive/10" onClick={() => setDeleting(true)} data-testid="button-delete-order"><Trash2 className="h-4 w-4 mr-1" />Delete order</Button>}
                </div>
              </div>
              <div className="p-6 space-y-5">
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div><p className="text-xs text-muted-foreground">Customer</p><p className="font-medium">{o.customerName}</p><p>{o.customerPhone}</p>{o.customerEmail && <p className="text-xs">{o.customerEmail}</p>}</div>
                  <div>{o.deliveryAddress && <><p className="text-xs text-muted-foreground">Delivery</p><p>{o.deliveryAddress}</p><p className="text-xs">{o.deliveryZone}</p></>}
                    {o.tableNumber && <><p className="text-xs text-muted-foreground">Table</p><p className="font-semibold text-primary">{o.tableNumber}</p></>}
                    {o.pickupTime && <><p className="text-xs text-muted-foreground">Pickup</p><p>{o.pickupTime}</p></>}</div>
                </div>
                {o.customerNotes && <p className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-sm">Note: {o.customerNotes}</p>}
                <div className="rounded-xl border bg-card divide-y">
                  {o.items.map((it) => {
                    const isTakeAwayItem = it.specialInstructions?.includes("[TAKE AWAY PARCEL]");
                    return (
                      <div key={it.id} className="p-3 flex justify-between gap-3 text-sm">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-medium">{it.quantity} x {it.itemName}{it.variantName ? ` · ${it.variantName}` : ""}</p>
                            {isTakeAwayItem && (
                              <span className="rounded-full bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 text-[10px] font-bold">
                                TAKE AWAY PARCEL
                              </span>
                            )}
                          </div>
                          {it.addons.map((a) => <p key={a.addonOptionId} className="text-xs text-muted-foreground">+ {a.groupName}: {a.optionName} {a.price ? `(${pkr(a.price)})` : ""}</p>)}
                          {it.specialInstructions && <p className="text-xs italic text-primary">"{it.specialInstructions}"</p>}
                          <p className="text-[10px] uppercase tracking-wider text-muted-foreground mt-0.5">{it.kitchenStation}</p>
                        </div>
                        <span className="tabular-nums">{pkr(it.lineTotal)}</span>
                      </div>
                    );
                  })}
                  <div className="p-3 text-sm space-y-1">
                    <div className="flex justify-between"><span>Subtotal</span><span>{pkr(o.subtotal)}</span></div>
                    {o.discountAmount > 0 && <div className="flex justify-between text-emerald-700"><span>Discount {o.couponCode}</span><span>- {pkr(o.discountAmount)}</span></div>}
                    <div className="flex justify-between"><span>Tax</span><span>{pkr(o.taxAmount)}</span></div>
                    {o.serviceChargeAmount > 0 && <div className="flex justify-between"><span>Service</span><span>{pkr(o.serviceChargeAmount)}</span></div>}
                    {o.extraCharges?.map((c) => <div key={c.id} className="flex justify-between"><span>{c.name}</span><span>{pkr(c.amount)}</span></div>)}
                    {o.deliveryFee > 0 && <div className="flex justify-between"><span>Delivery</span><span>{pkr(o.deliveryFee)}</span></div>}
                    <div className="flex justify-between font-semibold text-base pt-1 border-t"><span>Total</span><span>{pkr(o.grandTotal)}</span></div>
                    {o.payments?.map((p) => <div key={p.id} className="flex justify-between text-emerald-800"><span>Advance, {payLabel(p.method)}</span><span>- {pkr(p.amount)}</span></div>)}
                    {advancePaid(o) > 0 && o.paymentStatus !== "verified" && o.status !== "cancelled" && <div className="flex justify-between font-semibold text-amber-800"><span>Left to pay</span><span>{pkr(leftToPay(o))}</span></div>}
                    {advancePaid(o) > 0 && o.status === "cancelled" && <p className="rounded-lg bg-amber-50 p-2 text-amber-950" data-testid="text-give-back">This order was cancelled after an advance. Give {pkr(advancePaid(o))} back to the guest.</p>}
                  </div>
                </div>
                <div className="rounded-xl border bg-card p-4 space-y-3 no-print">
                  <div className="flex justify-between"><p className="font-semibold text-sm">Payment · {METHOD_LABEL[o.paymentMethod]}</p>{o.transactionRef && <span className="font-mono text-xs">Ref {o.transactionRef}</span>}</div>
                  {o.receiptUrl ? (
                    <a href={"/api/storage" + o.receiptUrl} target="_blank" rel="noreferrer" className="block group relative">
                      <img src={"/api/storage" + o.receiptUrl} alt="Receipt" className="max-h-72 w-full object-contain rounded-lg border bg-muted" data-testid="img-receipt" />
                      <span className="absolute top-2 right-2 rounded bg-card/90 px-2 py-1 text-xs flex items-center gap-1"><ExternalLink className="h-3 w-3" />Open</span>
                    </a>
                  ) : <p className="text-xs text-muted-foreground">No receipt uploaded.</p>}
                  <Field label="Note about the payment (optional)"><Textarea placeholder="e.g. half paid in cash" value={payNote} onChange={(e) => setPayNote(e.target.value)} rows={2} data-testid="input-pay-note" /></Field>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" className="bg-emerald-700 hover:bg-emerald-800" onClick={() => setPay("verified")} disabled={pay.isPending} data-testid="button-verify-pay"><Check className="h-4 w-4 mr-1" />{["bank_transfer", "qr_payment"].includes(o.paymentMethod) ? "Payment received" : "Mark as paid"}</Button>
                    <Button size="sm" variant="outline" onClick={() => setPay("pending_verification")} disabled={pay.isPending}>Check later</Button>
                    <Button size="sm" variant="outline" className="text-destructive" onClick={() => setPay("rejected")} disabled={pay.isPending} data-testid="button-reject-pay"><X className="h-4 w-4 mr-1" />Reject</Button>
                    <Button size="sm" variant="outline" onClick={() => setPay("refunded")} disabled={pay.isPending} data-testid="button-refund"><RotateCcw className="h-4 w-4 mr-1" />Refund</Button>
                  </div>
                </div>
                <div className="rounded-xl border bg-card p-4 space-y-3 no-print">
                  <p className="font-semibold text-sm">For staff only</p>
                  <Field label="Who is handling it?"><Input placeholder="e.g. Ali" value={staff} onChange={(e) => setStaff(e.target.value)} data-testid="input-staff" /></Field>
                  <Field label="Note for staff"><Textarea placeholder="Guests do not see this" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} data-testid="input-internal-notes" /></Field>
                  <Button size="sm" variant="outline" onClick={() => setStatus()} disabled={upd.isPending} data-testid="button-save-internal">Save notes</Button>
                </div>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
      {o && deleting && <DeleteOrderDialog order={o} onClose={() => setDeleting(false)} onDeleted={onClose} />}
      {o && addModalMode && (
        <AddItemsModal
          order={o}
          initialMode={addModalMode}
          onClose={() => setAddModalMode(null)}
          onUpdated={(fresh) => refresh(fresh)}
        />
      )}
    </>
  );
}

export default function AdminOrders() {
  const { scope } = useAdminScope();
  const { can } = useStaff();
  const [showDeleted, setShowDeleted] = useState(false);
  const [status, setStatus] = useState("");
  const [paymentStatus, setPaymentStatus] = useState("");
  const [orderType, setOrderType] = useState("");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<number | null>(() => {
    const v = new URLSearchParams(window.location.search).get("id");
    return v ? Number(v) : null;
  });
  const params = { ...(scope ? { branchId: scope } : {}), ...(status ? { status } : {}), ...(paymentStatus ? { paymentStatus } : {}), ...(orderType ? { orderType } : {}), ...(search ? { search } : {}) };
  const { data, isLoading, isError, refetch } = useListOrders(params, { query: { queryKey: getListOrdersQueryKey(params), refetchInterval: 15000 } });

  return (
    <AdminLayout title="Orders" actions={<span className="text-xs text-muted-foreground flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />Live</span>}>
      <div className="flex flex-wrap items-end gap-2 mb-4">
        <Field label="Find an order"><span className="relative block"><Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Order number, name, phone" className="pl-8 h-9 w-60 bg-card" data-testid="input-order-search" /></span></Field>
        <Field label="Status"><select className={sel} value={status} onChange={(e) => setStatus(e.target.value)} data-testid="filter-status"><option value="">All statuses</option>{["pending", "accepted", "preparing", "ready", "dispatched", "completed", "cancelled"].map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></Field>
        <Field label="Payment"><select className={sel} value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value)} data-testid="filter-payment"><option value="">All payments</option>{["unpaid", "receipt_submitted", "pending_verification", "verified", "rejected", "refunded"].map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></Field>
        <Field label="Type"><select className={sel} value={orderType} onChange={(e) => setOrderType(e.target.value)} data-testid="filter-type"><option value="">All types</option>{["delivery", "pickup", "dine_in"].map((s) => <option key={s} value={s}>{TYPE_LABEL[s]}</option>)}</select></Field>
        {can("orders.delete") && <Button size="sm" variant="outline" className="h-9 sm:ml-auto" onClick={() => setShowDeleted(true)} data-testid="button-deleted-orders"><Trash2 className="h-4 w-4 mr-1" />Deleted orders</Button>}
      </div>
      <div className="rounded-xl border bg-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-secondary/50 text-xs text-muted-foreground"><tr className="text-left"><th className="px-4 py-2.5 font-medium">Order</th><th className="font-medium">Customer</th><th className="font-medium">Branch</th><th className="font-medium">Type and table</th><th className="font-medium">Status</th><th className="font-medium">Payment</th><th className="font-medium text-right pr-4">Total</th></tr></thead>
          <tbody className="divide-y">
            {isLoading && Array.from({ length: 6 }).map((_, k) => <tr key={k}><td colSpan={7} className="p-2"><Skeleton className="h-8" /></td></tr>)}
            {isError && <tr><td colSpan={7} className="p-8 text-center">Orders did not load. <Button size="sm" variant="outline" onClick={() => refetch()}>Try again</Button></td></tr>}
            {data?.length === 0 && <tr><td colSpan={7} className="p-12 text-center text-muted-foreground">No orders found.</td></tr>}
            {data?.map((o) => (
              <tr key={o.id} onClick={() => setOpenId(o.id)} className="cursor-pointer hover:bg-secondary/40 transition-colors" data-testid={`row-order-${o.id}`}>
                <td className="px-4 py-2.5"><p className="font-semibold">{orderLabel(o)}</p>{o.dailyNumber || o.tableNumber ? <p className="font-mono text-[11px] text-muted-foreground">{o.orderNumber}</p> : null}<p className="text-[11px] text-muted-foreground">{["completed", "cancelled"].includes(o.status) ? "" : `${ago(o.createdAt)} · `}{new Date(o.createdAt).toLocaleString([], { dateStyle: "short", timeStyle: "short" })} · {o.channel}</p></td>
                <td><p>{o.customerName}</p><p className="text-[11px] text-muted-foreground">{o.customerPhone}</p></td>
                <td className="text-xs">{o.branchName}</td>
                <td className="text-xs">
                  <p>{TYPE_LABEL[o.orderType]}</p>
                  {o.tableNumber && <span className="inline-block mt-0.5 rounded bg-primary/10 text-primary px-1.5 py-0.5 text-[10px] font-semibold">Table {o.tableNumber}</span>}
                </td>
                <td><Pill value={o.status} /></td>
                <td><Pill value={o.paymentStatus} /><p className="text-[10px] text-muted-foreground mt-0.5">{METHOD_LABEL[o.paymentMethod]}</p></td>
                <td className="text-right pr-4 tabular-nums font-medium">{pkr(o.grandTotal)}{advancePaid(o) > 0 && o.paymentStatus !== "verified" && <p className="text-[11px] font-normal text-emerald-800">{pkr(advancePaid(o))} advance</p>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {showDeleted && <DeletedOrdersDialog branchId={scope} onClose={() => setShowDeleted(false)} />}
      {openId && <OrderDetail id={openId} onClose={() => setOpenId(null)} />}
    </AdminLayout>
  );
}
