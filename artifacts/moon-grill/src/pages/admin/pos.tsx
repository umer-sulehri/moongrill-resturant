import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useGetBranchMenu, getGetBranchMenuQueryKey, useListTables, getListTablesQueryKey,
  useCreateOrder, getListOrdersQueryKey, useListOrders, useListReservations, getListReservationsQueryKey,
  type CustomerMenuItem, type OrderCreateInputOrderType, type OrderCreateInputPaymentMethod,
} from "@workspace/api-client-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Bike, CheckCircle2, Minus, Plus, Search, ShoppingBag, Trash2, UtensilsCrossed, X } from "lucide-react";
import { AdminLayout } from "@/components/admin-layout";
import { ItemCustomizer, type CustomizedLine } from "@/components/item-customizer";
import { useAdminScope } from "@/lib/store";
import { erpApi } from "@/lib/erp-api";
import { opsApi } from "@/lib/ops-api";
import { pkr, uid, errMsg, orderCharges, todayLocal, METHOD_LABEL, QUICK_EXTRA } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

type Line = CustomizedLine & { key: string };
type OrderType = OrderCreateInputOrderType;

const TYPES = [
  { id: "dine_in", label: "Dine-in", icon: UtensilsCrossed },
  { id: "pickup", label: "Takeaway", icon: ShoppingBag },
  { id: "delivery", label: "Delivery", icon: Bike },
] as const;
const NOTES = ["Less spicy", "Extra spicy", "No onions"];
const NO_TABLE = "-";

/** A dish the branch does not sell this way, e.g. dine-in only. */
const soldAs = (it: CustomerMenuItem, type: OrderType) =>
  ({ dine_in: it.dineInEnabled, pickup: it.pickupEnabled, delivery: it.deliveryEnabled })[type] !== false;

function Chip({ on, ...props }: { on: boolean } & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      {...props}
      className={cn("shrink-0 rounded-full border px-4 py-2 sm:px-3 sm:py-1.5 text-sm font-medium transition-colors", on ? "bg-primary text-primary-foreground border-primary" : "bg-card hover:border-primary")}
    />
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1 text-sm font-medium">
      <span>{label}</span>
      {children}
    </label>
  );
}

export default function POS() {
  const { scope } = useAdminScope();
  // Changing branch starts a clean order: tables and dishes are different there.
  return (
    <AdminLayout title="Take an order" requireBranch>
      {scope ? <TakeOrder key={scope} branchId={scope} /> : null}
    </AdminLayout>
  );
}

function TakeOrder({ branchId }: { branchId: number }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  // ?table=...&guest=...&phone=...&mode=takeaway when coming from Tables and bookings
  const params = useMemo(() => new URLSearchParams(window.location.search), []);

  const p = { branchId };
  const { data, isLoading } = useGetBranchMenu(p, { query: { queryKey: getGetBranchMenuQueryKey(p) } });
  const { data: tables = [] } = useListTables(p, { query: { queryKey: getListTablesQueryKey(p), refetchInterval: 20000 } });
  const { data: orders = [] } = useListOrders(p, { query: { queryKey: getListOrdersQueryKey(p), refetchInterval: 20000 } });
  const rp = { branchId, date: todayLocal() };
  const { data: bookings = [] } = useListReservations(rp, { query: { queryKey: getListReservationsQueryKey(rp), refetchInterval: 20000 } });
  const { data: subcategories = [] } = useQuery({ queryKey: ["menu", "subcategories"], queryFn: () => opsApi.listSubcategories() });

  const [type, setType] = useState<OrderType>(params.get("mode") === "takeaway" ? "pickup" : "dine_in");
  const [table, setTable] = useState(params.get("table") ?? "");
  const [separate, setSeparate] = useState(false);
  const [addToId, setAddToId] = useState(0);
  const [pack, setPack] = useState(false);
  const [name, setName] = useState(params.get("guest") ?? "");
  const [phone, setPhone] = useState(params.get("phone") ?? "");
  const [askGuest, setAskGuest] = useState(Boolean(params.get("guest")));
  const [addr, setAddr] = useState("");
  const [zone, setZone] = useState("");
  const [payChoice, setPayChoice] = useState<OrderCreateInputPaymentMethod | null>(null);

  const [tab, setTab] = useState<number | "popular" | "extras" | null>(null);
  const [subcat, setSubcat] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const [customizing, setCustomizing] = useState<CustomerMenuItem | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [lastOrder, setLastOrder] = useState<{ id: number; text: string } | null>(null);

  // The same order pressed twice is saved once; a changed order is a new one.
  const idem = useRef(uid());
  useEffect(() => { idem.current = uid(); }, [lines, type, table]);

  // ── Tables ────────────────────────────────────────────────────────────────
  const openOrders = useMemo(() => orders.filter((o) => !["completed", "cancelled"].includes(o.status)), [orders]);
  const orderAt = (tableName: string) => openOrders.find((o) => o.orderType === "dine_in" && o.tableNumber === tableName);
  const booked = useMemo(() => {
    const map = new Map<string, string>();
    const now = new Date().getHours() * 60 + new Date().getMinutes();
    for (const r of bookings) {
      // A table is only held from 2 hours before the booking until 2 hours after it.
      const [h, m] = r.timeSlot.split(":").map(Number);
      if (["pending", "confirmed"].includes(r.status) && r.tableName && !(Math.abs(h * 60 + m - now) >= 120))
        map.set(r.tableName, `${r.customerName}, ${r.timeSlot}`);
    }
    for (const t of tables) if (t.status === "reserved" && !map.has(t.name)) map.set(t.name, "a guest");
    return map;
  }, [bookings, tables]);

  const tableRow = tables.find((t) => t.name === table && !booked.has(t.name));
  const tableChosen = table === NO_TABLE || Boolean(tableRow);

  // ── New order, or more dishes for an open one ─────────────────────────────
  const tableOrder = type === "dine_in" && tableRow ? orderAt(tableRow.name) : undefined;
  const otherOpen = openOrders.filter(
    (o) => o.orderType === type && o.status !== "dispatched" && (type !== "dine_in" || (table === NO_TABLE && !tables.some((t) => t.name === o.tableNumber))),
  );
  const addTo = otherOpen.find((o) => o.id === addToId) ?? (separate ? undefined : tableOrder);

  // ── Menu ──────────────────────────────────────────────────────────────────
  const items = useMemo(() => data?.items ?? [], [data]);
  const popular = useMemo(() => items.filter((i) => i.isPopular || i.isFeatured), [items]);
  const extras = useMemo(() => items.filter((i) => QUICK_EXTRA.test(i.name)), [items]);
  const categories = (data?.categories ?? []).filter((c) => items.some((i) => i.categoryId === c.id));
  const current = tab ?? (popular.length ? "popular" : categories[0]?.id);
  const search = q.trim().toLowerCase();
  const subs = search ? [] : subcategories.filter((s) => s.categoryId === current && items.some((i) => i.subcategoryId === s.id));
  const visible = search
    ? items.filter((i) => search.split(/\s+/).every((w) => `${i.name} ${i.categoryName}`.toLowerCase().includes(w)))
    : current === "popular" ? popular
    : current === "extras" ? extras
    : items.filter((i) => i.categoryId === current && (subcat === null || i.subcategoryId === subcat));
  const openTab = (t: typeof tab) => { setTab(t); setSubcat(null); setQ(""); };

  // ── The order ─────────────────────────────────────────────────────────────
  const sizesOf = (it: CustomerMenuItem) => it.variants.filter((v) => v.isAvailable).sort((a, b) => a.sortOrder - b.sortOrder);
  function tap(it: CustomerMenuItem, variantId?: number) {
    const sizes = sizesOf(it);
    if (it.addonGroups.length || (sizes.length > 1 && !variantId)) return setCustomizing(it);
    const v = sizes.find((x) => x.id === variantId) ?? sizes[0];
    addLine({
      menuItemId: it.id, name: it.name, imageUrl: it.imageUrl, variantId: v?.id ?? null, variantName: v?.name ?? null,
      addonOptionIds: [], addonLabels: [], unitPrice: v?.price ?? it.price, quantity: 1, specialInstructions: "",
    });
  }
  function addLine(l: CustomizedLine) {
    setLines((ls) => {
      const same = ls.find((x) => x.menuItemId === l.menuItemId && x.variantId === l.variantId && x.addonOptionIds.join() === l.addonOptionIds.join() && x.specialInstructions === l.specialInstructions);
      return same ? ls.map((x) => (x === same ? { ...x, quantity: x.quantity + l.quantity } : x)) : [...ls, { ...l, key: uid() }];
    });
  }
  const change = (key: string, part: Partial<Line>) => setLines((ls) => ls.map((x) => (x.key === key ? { ...x, ...part } : x)).filter((x) => x.quantity > 0));

  const count = lines.reduce((n, l) => n + l.quantity, 0);
  const subtotal = lines.reduce((n, l) => n + l.unitPrice * l.quantity, 0);
  const area = data?.branch.deliveryZones.find((z) => z.name === zone);
  const charges = orderCharges(data?.branch, type, subtotal);
  const fee = type === "delivery" ? (area?.fee ?? 0) : 0;
  const total = addTo ? subtotal : charges.total + fee;

  const cfg = data?.branch.paymentConfig;
  const pays: OrderCreateInputPaymentMethod[] = [
    type === "delivery" ? "cod" : "cash_at_restaurant",
    ...(cfg?.bankTransferEnabled ? (["bank_transfer"] as const) : []),
    ...(cfg?.qrPaymentEnabled ? (["qr_payment"] as const) : []),
  ];
  // A dine-in guest pays with the bill, so nobody is asked here.
  const pay = type !== "dine_in" && payChoice && pays.includes(payChoice) ? payChoice : pays[0];

  const wrongType = lines.find((l) => { const it = items.find((i) => i.id === l.menuItemId); return it && !soldAs(it, type); });
  // The one thing still missing. The main button says it, and takes you there.
  const missing: [text: string, where: string] | null =
    !lines.length ? ["Tap a dish to add it", "pos-menu"]
    : wrongType ? [`Remove ${wrongType.name}: not sold for ${TYPES.find((t) => t.id === type)!.label.toLowerCase()}`, "pos-ticket"]
    : addTo ? null
    : type === "dine_in" && !tableChosen ? ["Choose a table", "pos-where"]
    : type !== "delivery" ? null
    : phone.trim().length < 5 ? ["Write the phone number", "pos-where"]
    : !addr.trim() ? ["Write the address", "pos-where"]
    : !area ? ["Choose the delivery area", "pos-where"]
    : null;
  // The "See order" bar is only needed while the order itself is out of sight.
  const ticket = useRef<HTMLElement>(null);
  const [ticketSeen, setTicketSeen] = useState(false);
  useEffect(() => {
    const seen = new IntersectionObserver(([e]) => setTicketSeen(e.isIntersecting), { rootMargin: "0px 0px -120px 0px" });
    if (ticket.current) seen.observe(ticket.current);
    return () => seen.disconnect();
  }, []);
  const goTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

  function finished(id: number, text: string, detail: string) {
    toast({ title: text, description: detail });
    setLastOrder({ id, text });
    // Nothing of this guest may stay for the next one.
    setLines([]); setTable(""); setSeparate(false); setAddToId(0); setPack(false); setNoteFor(null);
    setName(""); setPhone(""); setAskGuest(false); setAddr(""); setZone(""); setPayChoice(null); setQ(""); setTab(null); setSubcat(null);
    if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
    for (const queryKey of [getListOrdersQueryKey(), getListTablesQueryKey()]) qc.invalidateQueries({ queryKey });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const create = useCreateOrder();
  const append = useMutation({ mutationFn: ({ id, body }: { id: number; body: Parameters<typeof erpApi.addOrderItems>[1] }) => erpApi.addOrderItems(id, body) });
  const sending = create.isPending || append.isPending;

  function send() {
    if (missing) return goTo(missing[1]);
    const failed = (e: unknown) => {
      toast({ title: "Not sent", description: errMsg(e), variant: "destructive" });
      for (const queryKey of [getListOrdersQueryKey(), getListTablesQueryKey(), getGetBranchMenuQueryKey(p)]) qc.invalidateQueries({ queryKey });
    };
    const dishes = lines.map((l) => ({
      menuItemId: l.menuItemId, variantId: l.variantId, addonOptionIds: l.addonOptionIds, quantity: l.quantity, specialInstructions: l.specialInstructions.trim() || null,
    }));
    if (addTo) {
      const asTakeAway = pack || type === "pickup";
      append.mutate(
        { id: addTo.id, body: { asTakeAway, items: dishes.map((d) => ({ ...d, isTakeAway: asTakeAway })) } },
        { onSuccess: () => finished(addTo.id, `Added to order ${addTo.orderNumber}`, `${count} more · ${pkr(subtotal)}`), onError: failed },
      );
      return;
    }
    create.mutate(
      {
        data: {
          idempotencyKey: idem.current, branchId, channel: "pos", orderType: type, paymentMethod: pay,
          customerName: name.trim() || "Walk-in Guest",
          customerPhone: phone.trim().length >= 5 ? phone.trim() : "00000",
          tableNumber: type === "dine_in" ? (tableRow?.name ?? "Walk-in") : type === "pickup" && tableRow ? `${tableRow.name} (Take Away)` : null,
          deliveryAddress: type === "delivery" ? addr.trim() : null,
          deliveryZone: type === "delivery" ? zone : null,
          items: dishes,
        },
      },
      { onSuccess: (o) => finished(o.id, `Order ${o.orderNumber} sent to kitchen`, pkr(o.grandTotal)), onError: failed },
    );
  }

  const place = addTo
    ? `Adding to ${addTo.tableNumber ?? addTo.customerName}`
    : type === "dine_in" ? (tableRow ? `Table ${tableRow.name}` : table === NO_TABLE ? "Dine-in, no table" : "Dine-in")
    : type === "pickup" ? "Takeaway" : "Delivery";

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0 space-y-4">
        {/* 1. Who is it for */}
        <section id="pos-where" className="scroll-mt-20 rounded-xl border bg-card p-4 space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {TYPES.map(({ id, label, icon: Icon }) => (
              <button
                key={id} type="button" data-testid={`pos-type-${id}`} aria-pressed={type === id}
                onClick={() => { setType(id); setAddToId(0); }}
                className={cn("flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center justify-center gap-1.5 xl:gap-2 rounded-xl border-2 py-3 text-sm xl:text-base font-semibold transition-colors", type === id ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary")}
              >
                <Icon className="h-5 w-5" /> {label}
              </button>
            ))}
          </div>

          {type === "dine_in" && !tableChosen && (
            <div className="space-y-2">
              <p className="text-sm font-semibold">Which table?</p>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(100px,1fr))] gap-2">
                {tables.map((t) => {
                  const guest = booked.get(t.name);
                  const busy = Boolean(orderAt(t.name)) || t.status === "occupied";
                  const shut = t.status === "unavailable";
                  return (
                    <button
                      key={t.id} type="button" data-testid={`pos-table-${t.id}`} disabled={shut}
                      onClick={() => guest
                        ? toast({ title: `${t.name} is booked for ${guest}`, description: "If they have arrived, seat them in Tables and bookings first.", variant: "destructive" })
                        : (setTable(t.name), setSeparate(false))}
                      className={cn("rounded-xl border-2 px-3 py-2.5 text-left transition-colors disabled:opacity-40",
                        guest ? "border-rose-200 bg-rose-50 text-rose-900" : busy ? "border-amber-300 bg-amber-50 text-amber-950 hover:border-amber-500" : "border-emerald-300 bg-emerald-50 text-emerald-950 hover:border-emerald-600")}
                    >
                      <span className="block text-base font-bold">{t.name}</span>
                      <span className="block text-xs">{guest ? "Booked" : shut ? "Closed" : busy ? "Busy" : t.status === "cleaning" ? "Cleaning" : `Free, ${t.capacity} seats`}</span>
                    </button>
                  );
                })}
                <button type="button" data-testid="pos-no-table" onClick={() => setTable(NO_TABLE)} className="rounded-xl border-2 border-dashed px-3 py-2.5 text-left hover:border-primary">
                  <span className="block text-base font-bold">No table</span>
                  <span className="block text-xs text-muted-foreground">Walk-in guest</span>
                </button>
              </div>
            </div>
          )}

          {type === "dine_in" && tableChosen && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <p className="text-lg font-bold">{tableRow ? `Table ${tableRow.name}` : "No table"}</p>
              <Button variant="outline" size="sm" data-testid="pos-change-table" onClick={() => { setTable(""); setAddToId(0); }}>Change table</Button>
            </div>
          )}

          {tableOrder && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" data-testid="pos-busy-note">
              <p>{separate ? "This will be a new order with its own bill." : <>This table has an open order ({tableOrder.orderNumber}, {pkr(tableOrder.grandTotal)}). New dishes are added to it.</>}</p>
              <button type="button" className="mt-1 font-semibold underline" onClick={() => setSeparate(!separate)}>
                {separate ? "Add to the open order instead" : "Make a separate bill instead"}
              </button>
            </div>
          )}

          {otherOpen.length > 0 && (
            <Field label="New order, or add to an open one?">
              <select value={addToId} onChange={(e) => setAddToId(Number(e.target.value))} data-testid="select-pos-append-order" className="h-11 w-full rounded-lg border bg-background px-3 text-sm">
                <option value={0}>New order</option>
                {otherOpen.map((o) => <option key={o.id} value={o.id}>Add to {o.orderNumber}, {o.customerName}</option>)}
              </select>
            </Field>
          )}

          {!addTo && type === "delivery" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Phone"><Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0300 1234567" className="h-11" data-testid="pos-phone" /></Field>
              <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Guest name" className="h-11" data-testid="pos-name" /></Field>
              <Field label="Address"><Input value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="House, street, landmark" className="h-11" data-testid="pos-address" /></Field>
              <Field label="Area">
                <select value={zone} onChange={(e) => setZone(e.target.value)} data-testid="pos-zone" className="h-11 w-full rounded-lg border bg-background px-3 text-sm">
                  <option value="">Choose the area</option>
                  {data?.branch.deliveryZones.map((z) => <option key={z.name} value={z.name}>{z.name} ({pkr(z.fee)})</option>)}
                </select>
              </Field>
            </div>
          )}

          {!addTo && type !== "delivery" && (type === "pickup" || tableChosen) && (askGuest ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Guest name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Optional" className="h-11" data-testid="pos-name" /></Field>
              <Field label="Phone"><Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Optional" className="h-11" data-testid="pos-phone" /></Field>
              {type === "pickup" && (
                <Field label="Sitting at a table?">
                  <select value={tableRow?.name ?? ""} onChange={(e) => setTable(e.target.value)} className="h-11 w-full rounded-lg border bg-background px-3 text-sm">
                    <option value="">No</option>
                    {tables.filter((t) => !booked.has(t.name)).map((t) => <option key={t.id} value={t.name}>Table {t.name}</option>)}
                  </select>
                </Field>
              )}
            </div>
          ) : (
            <button type="button" data-testid="pos-add-guest" onClick={() => setAskGuest(true)} className="text-sm font-medium text-primary hover:underline">
              + Add guest name or phone (optional){type === "pickup" && tableRow ? `. Takeaway for table ${tableRow.name}` : ""}
            </button>
          ))}
        </section>

        {/* 2. Dishes */}
        <section id="pos-menu" className="scroll-mt-20 space-y-3">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a dish, like karahi or pepsi" className="h-12 bg-card pl-11 pr-12 text-base" data-testid="input-pos-search" />
            {q && <button type="button" aria-label="Clear search" onClick={() => setQ("")} className="absolute right-1 top-1 grid h-10 w-10 place-items-center text-muted-foreground"><X className="h-5 w-5" /></button>}
          </div>
          <div className="flex gap-2 overflow-x-auto no-scrollbar sm:flex-wrap sm:gap-1.5">
            {popular.length > 0 && <Chip on={!search && current === "popular"} onClick={() => openTab("popular")} data-testid="pos-cat-popular">Popular</Chip>}
            {extras.length > 0 && <Chip on={!search && current === "extras"} onClick={() => openTab("extras")} data-testid="pos-cat-extras">Naan, salad, drinks</Chip>}
            {categories.map((c) => <Chip key={c.id} on={!search && current === c.id} onClick={() => openTab(c.id)} data-testid={`pos-cat-${c.id}`}>{c.name}</Chip>)}
          </div>
          {subs.length > 1 && (
            <div className="flex flex-wrap gap-x-4 gap-y-1 px-1 text-sm">
              {[{ id: null, name: "All" }, ...subs].map((s) => (
                <button key={s.id ?? 0} type="button" onClick={() => setSubcat(s.id)} className={cn("border-b-2 py-1.5", subcat === s.id ? "border-primary font-semibold text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>{s.name}</button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-3 2xl:grid-cols-4">
            {isLoading && Array.from({ length: 9 }).map((_, k) => <Skeleton key={k} className="h-24 rounded-xl" />)}
            {!isLoading && !visible.length && <p className="col-span-full py-10 text-center text-sm text-muted-foreground">No dish found. Try a shorter word.</p>}
            {visible.map((it) => {
              const sizes = sizesOf(it);
              const inOrder = lines.reduce((n, l) => n + (l.menuItemId === it.id ? l.quantity : 0), 0);
              const off = !it.isAvailable ? "Sold out" : !soldAs(it, type) ? "Not sold this way" : null;
              const box = cn("relative flex flex-col justify-between gap-2 rounded-xl border-2 bg-card p-3 text-left", inOrder ? "border-primary" : "border-border", off && "opacity-50");
              const title = (
                <span className="flex items-start justify-between gap-2">
                  <span className="text-sm font-semibold leading-snug sm:text-[15px]">{it.name}</span>
                  {inOrder > 0 && <span className="grid h-6 min-w-6 shrink-0 place-items-center rounded-full bg-primary px-1.5 text-xs font-bold text-primary-foreground">{inOrder}</span>}
                </span>
              );
              // Sizes are on the card, so one tap is enough. Dishes with extra choices open a small window.
              if (!off && sizes.length > 1 && !it.addonGroups.length)
                return (
                  <div key={it.id} className={box} data-testid={`pos-item-${it.id}`}>
                    {title}
                    <span className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                      {sizes.map((v) => (
                        <button key={v.id} type="button" data-testid={`pos-size-${v.id}`} onClick={() => tap(it, v.id)} className="flex min-h-11 items-center justify-between gap-x-2 sm:flex-col sm:items-start sm:justify-center lg:flex-row lg:items-center lg:justify-between xl:flex-col xl:items-start xl:justify-center rounded-lg bg-secondary px-2.5 py-1 text-left text-sm leading-tight hover:bg-primary hover:text-primary-foreground active:scale-[0.98] transition">
                          <span>{v.name}</span><span className="whitespace-nowrap font-semibold tabular-nums">{pkr(v.price)}</span>
                        </button>
                      ))}
                    </span>
                  </div>
                );
              return (
                <button key={it.id} type="button" disabled={Boolean(off)} data-testid={`pos-item-${it.id}`} onClick={() => tap(it)} className={cn(box, "min-h-24 transition hover:border-primary active:scale-[0.98] disabled:cursor-not-allowed disabled:hover:border-border")}>
                  {title}
                  <span className="flex items-center justify-between gap-2 text-sm">
                    <span className="font-semibold tabular-nums text-primary">{sizes.length > 1 ? "From " : ""}{pkr(sizes[0]?.price ?? it.price)}</span>
                    <span className="text-xs text-muted-foreground">{off ?? (it.addonGroups.length ? "Choose" : "")}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* 3. Check and send */}
      <aside ref={ticket} id="pos-ticket" className="scroll-mt-20 flex flex-col self-start rounded-xl border bg-card lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)]">
        <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
          <h2 className="font-semibold" data-testid="pos-place">{place}</h2>
          {lines.length > 0 && <button type="button" onClick={() => confirm("Remove all dishes from this order?") && setLines([])} className="text-sm text-muted-foreground hover:text-destructive">Clear</button>}
        </div>

        <div className="min-h-32 flex-1 divide-y overflow-y-auto">
          {!lines.length && (
            <div className="space-y-3 p-6 text-center text-sm text-muted-foreground">
              {lastOrder && (
                <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-emerald-950" data-testid="pos-last-order">
                  <CheckCircle2 className="mx-auto mb-1 h-6 w-6 text-emerald-700" />
                  <p className="font-semibold">{lastOrder.text}</p>
                  <Link href={`/admin/orders?id=${lastOrder.id}`} className="font-medium underline">Open this order</Link>
                </div>
              )}
              <p>{lastOrder ? "Ready for the next guest." : "Tap dishes to add them here."}</p>
            </div>
          )}
          {lines.map((l) => (
            <div key={l.key} className="space-y-2 px-4 py-3" data-testid="pos-line">
              <div className="flex justify-between gap-3">
                <div className="min-w-0 text-sm">
                  <p className="font-semibold leading-snug">{l.name}</p>
                  {(l.variantName || l.addonLabels.length > 0) && <p className="text-muted-foreground">{[l.variantName, ...l.addonLabels].filter(Boolean).join(", ")}</p>}
                  {l.specialInstructions && noteFor !== l.key && <p className="text-primary">{l.specialInstructions}</p>}
                </div>
                <span className="shrink-0 text-sm font-semibold tabular-nums">{pkr(l.unitPrice * l.quantity)}</span>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex items-center rounded-lg border">
                  <button type="button" aria-label={l.quantity === 1 ? `Remove ${l.name}` : `One less ${l.name}`} onClick={() => change(l.key, { quantity: l.quantity - 1 })} className="grid h-10 w-10 place-items-center">{l.quantity === 1 ? <Trash2 className="h-4 w-4 text-destructive" /> : <Minus className="h-4 w-4" />}</button>
                  <span className="w-7 text-center font-bold tabular-nums">{l.quantity}</span>
                  <button type="button" aria-label={`One more ${l.name}`} onClick={() => change(l.key, { quantity: l.quantity + 1 })} className="grid h-10 w-10 place-items-center"><Plus className="h-4 w-4" /></button>
                </div>
                <button type="button" onClick={() => setNoteFor(noteFor === l.key ? null : l.key)} className="py-2 text-sm font-medium text-primary hover:underline">{noteFor === l.key ? "Done" : l.specialInstructions ? "Change note" : "Add note"}</button>
              </div>
              {noteFor === l.key && (
                <div className="space-y-2">
                  <Input autoFocus value={l.specialInstructions} onChange={(e) => change(l.key, { specialInstructions: e.target.value })} onKeyDown={(e) => e.key === "Enter" && setNoteFor(null)} placeholder="Note for the kitchen" data-testid="pos-note" />
                  <div className="flex flex-wrap gap-1.5">
                    {NOTES.map((n) => <button key={n} type="button" onClick={() => { change(l.key, { specialInstructions: [l.specialInstructions.trim(), n].filter(Boolean).join(", ") }); setNoteFor(null); }} className="rounded-full border px-3 py-1.5 text-xs hover:border-primary">{n}</button>)}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="space-y-3 border-t p-4">
          {lines.length > 0 && addTo?.orderType === "dine_in" && (
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={pack} onChange={(e) => setPack(e.target.checked)} /> Pack these dishes to take away</label>
          )}
          {lines.length > 0 && !addTo && type !== "dine_in" && pays.length > 1 && (
            <div className="space-y-1.5">
              <p className="text-sm font-medium">{type === "pickup" ? "How is the guest paying?" : "How will the guest pay?"}</p>
              <div className="flex flex-wrap gap-2">
                {pays.map((m) => <button key={m} type="button" data-testid={`pos-pay-${m}`} aria-pressed={pay === m} onClick={() => setPayChoice(m)} className={cn("flex-1 rounded-lg border-2 px-2 py-2 text-sm font-medium", pay === m ? "border-primary bg-primary/5 text-primary" : "border-border")}>{m === "cash_at_restaurant" ? "Cash" : METHOD_LABEL[m]}</button>)}
              </div>
            </div>
          )}
          {lines.length > 0 && !addTo && (charges.tax > 0 || charges.service > 0 || fee > 0) && (
            <div className="space-y-0.5 text-sm text-muted-foreground">
              {([["Dishes", subtotal], ["Tax", charges.tax], ["Service", charges.service], ["Delivery", fee]] as const).map(([k, v]) => v > 0 && <div key={k} className="flex justify-between"><span>{k}</span><span className="tabular-nums">{pkr(v)}</span></div>)}
            </div>
          )}
          <div className="flex items-baseline justify-between font-bold"><span>{addTo ? "To add" : "Total"}</span><span className="text-xl tabular-nums" data-testid="pos-total">{pkr(total)}</span></div>
          {lines.length > 0 && !addTo && type === "dine_in" && <p className="text-xs text-muted-foreground">The guest pays later, with the bill.</p>}
          {lines.length > 0 && !addTo && type === "pickup" && <p className="text-xs text-muted-foreground">{pay === "cash_at_restaurant" ? "Take the cash now. The order is saved as paid." : "Confirm the payment in Orders when it arrives."}</p>}
          <Button className="h-auto min-h-14 w-full whitespace-normal text-base font-bold" variant={missing ? "outline" : "default"} disabled={sending} onClick={send} data-testid="button-pos-submit">
            {sending ? "Sending..." : missing ? missing[0] : addTo ? "Add to order" : "Send to kitchen"}
          </Button>
        </div>
      </aside>

      {/* Phones and small tablets: the order is below the dishes, so keep it one tap away. */}
      {lines.length > 0 && !ticketSeen && (
        <button type="button" data-testid="pos-see-order" onClick={() => goTo("pos-ticket")} className="fixed inset-x-3 bottom-3 z-20 flex items-center justify-between rounded-xl bg-primary px-5 py-4 font-bold text-primary-foreground shadow-lg lg:hidden">
          <span>{count} {count === 1 ? "dish" : "dishes"}</span><span>See order · {pkr(total)}</span>
        </button>
      )}
      <ItemCustomizer compact item={customizing} open={!!customizing} onOpenChange={(v) => !v && setCustomizing(null)} onAdd={addLine} />
    </div>
  );
}
