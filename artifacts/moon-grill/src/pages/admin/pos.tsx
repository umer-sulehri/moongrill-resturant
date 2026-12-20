import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useGetBranchMenu, getGetBranchMenuQueryKey, useListTables, getListTablesQueryKey,
  useCreateOrder, getListOrdersQueryKey, useListOrders, useListReservations, getListReservationsQueryKey,
  type CustomerMenuItem, type Order, type OrderCreateInputOrderType, type OrderCreateInputPaymentMethod,
} from "@workspace/api-client-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Bike, CheckCircle2, Minus, Plus, Search, ShoppingBag, Trash2, UtensilsCrossed, X } from "lucide-react";
import { AdminLayout } from "@/components/admin-layout";
import { DishImage } from "@/components/dish-image";
import { OrderActions, OrderSoFar, RiderSelect } from "@/components/open-order";
import { ItemCustomizer, type CustomizedLine } from "@/components/item-customizer";
import { useAdminScope } from "@/lib/store";
import { useStaff } from "@/lib/staff";
import { returningGuest } from "@/lib/guest";
import { erpApi } from "@/lib/erp-api";
import { opsApi } from "@/lib/ops-api";
import { pkr, uid, errMsg, orderCharges, orderLabel, leftToPay, PAY, ago, since, stageOf, isReady, isServed, todayLocal, METHOD_LABEL, QUICK_EXTRA, clock } from "@/lib/format";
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
/** After this many minutes a guest has waited too long. The kitchen screen turns red at the same time. */
const LATE_MINUTES = 25;
/** Each part of the menu keeps its own colour, so staff find it without reading. */
const COLOURS = ["bg-[#9c3a1a]", "bg-[#3f6b35]", "bg-[#1f5f7a]", "bg-[#7a2e4d]", "bg-[#8a5a12]", "bg-[#4b4a8a]", "bg-[#a0352c]", "bg-[#2b6a5c]", "bg-[#6b4a2f]", "bg-[#5c3a7a]"];

/** A dish the branch does not sell this way, e.g. dine-in only. */
const soldAs = (it: CustomerMenuItem, type: OrderType) =>
  ({ dine_in: it.dineInEnabled, pickup: it.pickupEnabled, delivery: it.deliveryEnabled })[type] !== false;

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block min-w-0 space-y-1 text-sm font-medium">
      <span>{label}</span>
      {children}
    </label>
  );
}

export default function POS() {
  const { scope } = useAdminScope();
  // Changing branch starts a clean order: tables and dishes are different there.
  return (
    <AdminLayout title="Take an order" requireBranch fullScreen>
      {scope ? <TakeOrder key={scope} branchId={scope} /> : null}
    </AdminLayout>
  );
}

function TakeOrder({ branchId }: { branchId: number }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { can } = useStaff();
  // Waiting times keep counting while nobody touches the screen.
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 20000); return () => clearInterval(t); }, []);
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
  const [hall, setHall] = useState<string | null>(null);
  const [separate, setSeparate] = useState(false);
  const [openId, setOpenId] = useState(0);
  const [pack, setPack] = useState(false);
  const [name, setName] = useState(params.get("guest") ?? "");
  const [phone, setPhone] = useState(params.get("phone") ?? "");
  const [addr, setAddr] = useState("");
  const [zone, setZone] = useState("");
  const [rider, setRider] = useState<number | null>(null);
  const [payChoice, setPayChoice] = useState<OrderCreateInputPaymentMethod | "later" | "advance" | null>(null);
  const [advance, setAdvance] = useState({ amount: "", method: "" });

  const [tab, setTab] = useState<number | "popular" | "extras" | null>(null);
  const [subcat, setSubcat] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const [customizing, setCustomizing] = useState<CustomerMenuItem | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [lastOrder, setLastOrder] = useState<{ id: number; type: OrderType; table: string; text: string } | null>(null);

  // Pop-ups would cover the tables, so on a big screen problems are shown in the order panel.
  const [problem, setProblem] = useState<{ title: string; text: string } | null>(null);
  const isPhone = () => !window.matchMedia("(min-width: 768px)").matches;
  const warn = (title: string, text: string) => isPhone() ? toast({ title, description: text, variant: "destructive" }) : setProblem({ title, text });
  useEffect(() => setProblem(null), [lines, type, table, openId]);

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
        map.set(r.tableName, `${r.customerName}, ${clock(r.timeSlot)}`);
    }
    for (const t of tables) if (t.status === "reserved" && !map.has(t.name)) map.set(t.name, "a guest");
    return map;
  }, [bookings, tables]);

  const halls = [...new Set(tables.map((t) => t.section))];
  const shownTables = tables.filter((t) => !hall || t.section === hall);
  const tableRow = tables.find((t) => t.name === table && !booked.has(t.name));
  const tableChosen = table === NO_TABLE || Boolean(tableRow);

  // ── New order, or more dishes for an open one ─────────────────────────────
  const tableOrders = type === "dine_in" && tableRow ? openOrders.filter((o) => o.orderType === "dine_in" && o.tableNumber === tableRow.name).sort((a, b) => a.id - b.id) : [];
  // Pickups, deliveries and guests without a table, oldest first. Each has its own number.
  const listOf = (t: OrderType) => openOrders.filter((o) => o.orderType === t && (t !== "dine_in" || !tables.some((x) => x.name === o.tableNumber))).sort((a, b) => a.id - b.id);
  const listed = listOf(type);
  const addTo = [...listed, ...tableOrders].find((o) => o.id === openId) ?? (separate ? undefined : tableOrders.at(-1));
  const pick = (t: OrderType, where: string, id: number) => { setType(t); setTable(where); setOpenId(id); setSeparate(false); };

  // ── Menu ──────────────────────────────────────────────────────────────────
  const items = useMemo(() => data?.items ?? [], [data]);
  const popular = useMemo(() => items.filter((i) => i.isPopular), [items]);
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
  const sections = [
    { id: "popular" as const, name: "Popular", imageUrl: popular.find((i) => i.imageUrl)?.imageUrl },
    ...(extras.length ? [{ id: "extras" as const, name: "Naan, salad, drinks", imageUrl: null }] : []),
    ...categories.map((c) => ({ id: c.id, name: c.name, imageUrl: c.imageUrl })),
  ];
  const dishes = useRef<HTMLDivElement>(null);
  useEffect(() => { if (dishes.current) dishes.current.scrollTop = 0; }, [current, subcat, search]);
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
  // A dine-in guest pays with the bill. A takeaway guest pays when collecting, unless staff take the money now.
  const pay = type !== "dine_in" && payChoice && payChoice !== "later" && payChoice !== "advance" && pays.includes(payChoice) ? payChoice : pays[0];
  // Part of the money now, the rest to the rider.
  const inAdvance = type === "delivery" && payChoice === "advance" && !addTo;
  const advanceAmount = Number(advance.amount);
  const payLater = type === "pickup" && (payChoice === null || payChoice === "later");

  const wrongType = lines.find((l) => { const it = items.find((i) => i.id === l.menuItemId); return it && !soldAs(it, type); });
  // The one thing still missing. The main button says it, and takes you there.
  const missing: [text: string, where: string] | null =
    !lines.length ? ["Tap a dish to add it", "pos-menu"]
    : wrongType ? [`Remove ${wrongType.name}: not sold for ${TYPES.find((t) => t.id === type)!.label.toLowerCase()}`, "pos-ticket"]
    : addTo?.status === "dispatched" ? ["The rider already left with this order", "pos-where"]
    : addTo ? null
    : type === "dine_in" && !tableChosen ? ["Choose a table", "pos-where"]
    : type !== "delivery" ? null
    : phone.trim().length < 5 ? ["Write the phone number", "pos-where"]
    : !addr.trim() ? ["Write the address", "pos-where"]
    : !area ? ["Choose the delivery area", "pos-where"]
    : !inAdvance ? null
    : !(Number.isInteger(advanceAmount) && advanceAmount > 0) ? ["Write the advance amount", "pos-ticket"]
    : advanceAmount > total ? [`The advance is more than ${pkr(total)}`, "pos-ticket"]
    : !advance.method ? ["How was the advance paid?", "pos-ticket"]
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

  function finished(id: number, where: string, text: string, detail: string) {
    if (isPhone()) toast({ title: text, description: detail });
    setLastOrder({ id, type, table: where, text: [text, detail].filter(Boolean).join(". ") });
    setProblem(null);
    // Nothing of this guest may stay for the next one.
    setLines([]); setTable(""); setSeparate(false); setOpenId(0); setPack(false); setNoteFor(null);
    setName(""); setPhone(""); setAddr(""); setZone(""); setRider(null); setPayChoice(null); setAdvance({ amount: "", method: "" }); setQ(""); setTab(null); setSubcat(null);
    if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
    for (const queryKey of [getListOrdersQueryKey(), getListTablesQueryKey(), ["delivery"]]) qc.invalidateQueries({ queryKey });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const create = useCreateOrder();
  const append = useMutation({ mutationFn: ({ id, body }: { id: number; body: Parameters<typeof erpApi.addOrderItems>[1] }) => erpApi.addOrderItems(id, body) });
  const sending = create.isPending || append.isPending;

  function send() {
    if (missing) return goTo(missing[1]);
    const failed = (e: unknown) => {
      warn("Not sent", errMsg(e));
      for (const queryKey of [getListOrdersQueryKey(), getListTablesQueryKey(), getGetBranchMenuQueryKey(p), ["delivery"]]) qc.invalidateQueries({ queryKey });
    };
    const wanted = lines.map((l) => ({
      menuItemId: l.menuItemId, variantId: l.variantId, addonOptionIds: l.addonOptionIds, quantity: l.quantity, specialInstructions: l.specialInstructions.trim() || null,
    }));
    if (addTo) {
      const asTakeAway = pack || type === "pickup";
      append.mutate(
        { id: addTo.id, body: { asTakeAway, items: wanted.map((d) => ({ ...d, isTakeAway: asTakeAway })) } },
        { onSuccess: () => finished(addTo.id, tableRow?.name ?? NO_TABLE, `Added to ${orderLabel(addTo)}`, `${count} more · ${pkr(subtotal)}`), onError: failed },
      );
      return;
    }
    create.mutate(
      {
        data: {
          idempotencyKey: idem.current, branchId, channel: "pos", orderType: type, paymentMethod: pay, payLater,
          customerName: name.trim() || "Walk-in Guest",
          customerPhone: phone.trim().length >= 5 ? phone.trim() : "00000",
          tableNumber: type === "dine_in" ? (tableRow?.name ?? "Walk-in") : type === "pickup" && tableRow ? `${tableRow.name} (Take Away)` : null,
          deliveryAddress: type === "delivery" ? addr.trim() : null,
          deliveryZone: type === "delivery" ? zone : null,
          deliveryRiderId: type === "delivery" ? rider : null,
          ...(inAdvance ? { advance: { amount: advanceAmount, method: advance.method as "cash" } } : {}),
          items: wanted,
        },
      },
      { onSuccess: (o) => finished(o.id, tableRow?.name ?? NO_TABLE, `${orderLabel(o)} sent to kitchen`, pkr(o.grandTotal)), onError: failed },
    );
  }

  const place = addTo
    ? orderLabel(addTo)
    : type === "dine_in" ? (tableRow ? `Table ${tableRow.name}` : table === NO_TABLE ? "Dine-in, no table" : "Dine-in")
    : type === "pickup" ? "New takeaway" : "New delivery";

  // ── What needs attention now, at the top of the page ──────────────────────
  const [topBar, setTopBar] = useState<HTMLElement | null>(null);
  useEffect(() => setTopBar(document.getElementById("page-actions")), []);
  const guest = returningGuest(addTo ? addTo.customerPhone : phone, orders, addTo?.id);
  const waiting = (o: Order) => ["pending", "accepted", "preparing"].includes(o.status) && !isReady(o);
  const isLate = (o: Order) => waiting(o) && Date.now() - new Date(o.createdAt).getTime() >= LATE_MINUTES * 60000;
  const toServe = (o: Order) => isReady(o) && !isServed(o);
  const openOrder = (o: Order) => pick(o.orderType, o.orderType !== "dine_in" ? "" : tables.some((t) => t.name === o.tableNumber) ? o.tableNumber! : NO_TABLE, o.id);
  const oldestFirst = [...openOrders].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const fresh = oldestFirst.filter((o) => o.status === "pending");
  const ready = oldestFirst.filter(toServe);
  const late = oldestFirst.filter((o) => o.status !== "pending" && isLate(o));
  const cooking = oldestFirst.filter(waiting);
  const unpaid = oldestFirst.filter((o) => o.paymentStatus !== "verified" && !(o.orderType === "delivery" && o.paymentMethod === "cod"));
  // One card for each order somebody must act on now. It says what to do.
  const jobs = [
    ...ready.map((o) => ({ o, what: o.orderType === "dine_in" ? "Ready to serve" : o.orderType === "pickup" ? "Ready to collect" : o.deliveryRiderName ? `Ready for ${o.deliveryRiderName}` : "Ready, choose a rider", tone: "border-emerald-500 bg-emerald-100 text-emerald-950" })),
    ...fresh.map((o) => ({ o, what: "New order, accept it", tone: "border-sky-400 bg-sky-100 text-sky-950" })),
    ...late.map((o) => ({ o, what: "Late, ask the kitchen", tone: "border-red-400 bg-red-100 text-red-950" })),
  ];
  const serve = useMutation({
    mutationFn: (id: number) => opsApi.bumpOrderItems(id, "served"),
    onError: (e) => warn("Not saved", errMsg(e)),
    onSettled: () => qc.invalidateQueries({ queryKey: getListOrdersQueryKey() }),
  });
  const alertBar = (
    <>
      <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto no-scrollbar" data-testid="pos-jobs">
        {guest && (
          <div className="max-w-48 shrink-0 rounded-lg border border-purple-300 bg-purple-100 px-3 py-1 text-purple-950" data-testid="pos-top-guest">
            <p className="text-[11px]">Returning guest</p>
            <p className="truncate text-sm font-semibold">{guest.name}, visit {guest.visits + 1}</p>
          </div>
        )}
        {jobs.map(({ o, what, tone }) => (
          <div key={o.id} className={cn("flex shrink-0 overflow-hidden rounded-lg border", tone, addTo?.id === o.id && "ring-2 ring-primary ring-inset")} data-testid={`pos-job-${o.id}`}>
            <button type="button" onClick={() => openOrder(o)} className="px-3 py-1 text-left hover:brightness-95">
              <span className="block max-w-44 truncate text-[11px]">{what}</span>
              <span className="block max-w-44 truncate text-sm font-semibold">{orderLabel(o)}<span className="font-normal">, {since(o.createdAt)}</span></span>
            </button>
            {o.orderType === "dine_in" && toServe(o) && o.status === "ready" && can("orders.manage") && (
              <button type="button" disabled={serve.isPending} onClick={() => serve.mutate(o.id)} aria-label={`${orderLabel(o)} is served`} data-testid={`pos-served-${o.id}`} className="flex items-center gap-1 bg-emerald-700 px-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"><CheckCircle2 className="h-4 w-4" /> Served</button>
            )}
          </div>
        ))}
        {!jobs.length && (
          <p className="self-center text-sm text-muted-foreground" data-testid="pos-calm">{cooking.length ? `${cooking.length} cooking, none late. Ready food will show here.` : "No open orders in the kitchen. Ready food will show here."}</p>
        )}
      </div>
      {unpaid.length > 0 && (
        <button type="button" onClick={() => openOrder(unpaid[(unpaid.findIndex((x) => x.id === addTo?.id) + 1) % unpaid.length])} data-testid="pos-alert-unpaid" className="shrink-0 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1 text-left text-amber-950 hover:brightness-95">
          <span className="block text-[11px]">{unpaid.length} not paid</span>
          <span className="block text-sm font-semibold tabular-nums">{pkr(unpaid.reduce((n, o) => n + leftToPay(o), 0))}</span>
        </button>
      )}
    </>
  );

  return (
    <div className="flex flex-col gap-3 md:grid md:h-full md:min-h-[500px] md:grid-cols-[270px_minmax(0,1fr)] md:grid-rows-[minmax(0,1fr)_auto_auto] lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[360px_minmax(0,1fr)]">
      {topBar && createPortal(<div className="hidden min-w-0 flex-1 gap-2 md:flex" data-testid="pos-alerts">{alertBar}</div>, topBar)}
      <div className="flex gap-2 md:hidden">{alertBar}</div>

      {/* Halls and tables, always at the bottom of the screen (at the top on a phone) */}
      <section id="pos-where" className="order-1 scroll-mt-20 space-y-2 rounded-xl border bg-card p-2.5 md:order-none md:col-span-2 md:row-start-3">
        <div className="flex flex-wrap gap-2">
          {TYPES.map(({ id, label, icon: Icon }) => {
            const open = id === "dine_in" ? 0 : listOf(id).length;
            return (<button
              key={id} type="button" data-testid={`pos-type-${id}`} aria-pressed={type === id}
              onClick={() => type !== id && pick(id, "", 0)}
              className={cn("flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-semibold transition-colors", type === id ? "bg-primary text-primary-foreground" : "bg-secondary hover:bg-secondary/70")}
            >
              <Icon className="hidden h-4 w-4 sm:block" /> {label}
              {open > 0 && <span className={cn("grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-xs font-bold", type === id ? "bg-white text-primary" : "bg-primary text-primary-foreground")} data-testid={`pos-count-${id}`}>{open}</span>}
            </button>);
          })}
          {type === "dine_in" && halls.length > 1 && (
            <div className="flex w-full gap-1 overflow-x-auto no-scrollbar rounded-lg border p-1 md:w-auto md:max-w-[60%]">
              {[null, ...halls].map((h) => (
                <button key={h ?? ""} type="button" aria-pressed={hall === h} onClick={() => setHall(h)} className={cn("min-h-9 shrink-0 rounded-md px-3 text-sm font-medium", hall === h ? "bg-foreground text-background" : "hover:bg-secondary")}>{h ?? "All halls"}</button>
              ))}
            </div>
          )}
        </div>

        {type === "dine_in" ? (
          <div className="grid max-h-44 grid-cols-[repeat(auto-fill,minmax(60px,1fr))] gap-1.5 overflow-y-auto p-0.5 md:max-h-[7.25rem] short:md:max-h-[6.25rem]">
            <button type="button" data-testid="pos-no-table" aria-pressed={table === NO_TABLE && !addTo} onClick={() => pick("dine_in", NO_TABLE, 0)} className={cn("min-h-[52px] short:min-h-11 rounded-lg border border-dashed px-1 text-sm font-semibold", table === NO_TABLE && !addTo ? "border-primary bg-primary text-primary-foreground" : "hover:border-primary")}>No table</button>
            {listed.map((o) => (
              <button key={o.id} type="button" data-testid={`pos-open-${o.id}`} aria-pressed={addTo?.id === o.id} onClick={() => pick("dine_in", NO_TABLE, o.id)} className={cn("min-h-[52px] short:min-h-11 rounded-lg border px-1 text-center leading-tight", addTo?.id === o.id ? "border-primary bg-primary text-primary-foreground" : "border-yellow-400 bg-yellow-200 text-yellow-950")}>
                <span className="block truncate text-xs font-bold">{orderLabel(o)}</span>
                <span className={cn("block text-[11px]", isLate(o) && addTo?.id !== o.id && "font-bold text-red-700")}>{since(o.createdAt)}</span>
              </button>
            ))}
            {shownTables.map((t) => {
              const guest = booked.get(t.name);
              const open = orderAt(t.name);
              const busy = Boolean(open) || t.status === "occupied";
              const shut = t.status === "unavailable";
              const on = tableRow?.id === t.id;
              return (
                <button
                  key={t.id} type="button" data-testid={`pos-table-${t.id}`} disabled={shut} aria-pressed={on}
                  onClick={() => guest
                    ? warn(`${t.name} is booked for ${guest}`, "If they have arrived, seat them in Tables and bookings first.")
                    : pick("dine_in", t.name, 0)}
                  className={cn("min-h-[52px] short:min-h-11 rounded-lg border px-1 text-center leading-tight transition-colors disabled:opacity-40",
                    on ? "border-primary bg-primary text-primary-foreground" : guest ? "border-purple-300 bg-purple-200 text-purple-950" : open && toServe(open) ? "border-emerald-500 bg-emerald-200 text-emerald-950 hover:border-emerald-700" : busy ? "border-yellow-400 bg-yellow-200 text-yellow-950 hover:border-yellow-600" : "bg-background hover:border-primary")}
                >
                  <span className="block truncate text-base font-bold">{t.name}</span>
                  <span className={cn("block text-[11px]", open && isLate(open) && !on && "font-bold text-red-700")}>{guest ? "Booked" : shut ? "Closed" : open ? (toServe(open) ? "Ready" : since(open.createdAt)) : busy ? "Busy" : t.status === "cleaning" ? "Cleaning" : "Free"}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <>
          <div className={cn("grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-1.5 overflow-y-auto p-0.5", addTo ? "max-h-44 md:max-h-[8.5rem]" : "max-h-32 md:max-h-[4.25rem]")} data-testid="pos-waiting">
            <button type="button" data-testid="pos-new" aria-pressed={!addTo} onClick={() => pick(type, "", 0)} className={cn("min-h-[60px] rounded-lg border border-dashed px-2 text-sm font-semibold", !addTo ? "border-primary bg-primary text-primary-foreground" : "hover:border-primary")}>+ New {type === "pickup" ? "takeaway" : "delivery"}</button>
            {listed.map((o) => (
              <button key={o.id} type="button" data-testid={`pos-open-${o.id}`} aria-pressed={addTo?.id === o.id} onClick={() => pick(type, "", o.id)}
                className={cn("min-h-[60px] min-w-0 rounded-lg border px-2 py-1 text-left leading-tight", addTo?.id === o.id ? "border-primary bg-primary text-primary-foreground" : isReady(o) ? "border-emerald-400 bg-emerald-100 text-emerald-950" : o.status === "dispatched" ? "border-sky-300 bg-sky-100 text-sky-950" : "border-yellow-400 bg-yellow-100 text-yellow-950")}>
                <span className="flex items-baseline justify-between gap-1"><b>{orderLabel(o)}</b><span className={cn("shrink-0 text-[11px]", isLate(o) && addTo?.id !== o.id && "font-bold text-red-700")}>{ago(o.createdAt)}</span></span>
                <span className="block truncate text-xs">{[o.customerName !== "Walk-in Guest" && o.customerName, o.deliveryAddress].filter(Boolean).join(", ") || "No name"}</span>
                <span className="block truncate text-[11px]">{type === "delivery" ? o.deliveryRiderName ?? "No rider" : o.paymentStatus === "verified" ? "Paid" : "Not paid"}, {stageOf(o).toLowerCase()}</span>
              </button>
            ))}
          </div>
          {!addTo && <div className={cn("grid gap-2 p-0.5 sm:grid-cols-2", type === "delivery" ? "md:grid-cols-5" : "md:grid-cols-4")}>
            <Field label={type === "delivery" ? "Phone" : "Phone (optional)"}><Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0300 1234567" className="h-11" data-testid="pos-phone" /></Field>
            <Field label="Name (optional)"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Guest name" className="h-11" data-testid="pos-name" /></Field>
            {type === "delivery" ? (
              <>
                <Field label="Address"><Input value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="House, street, landmark" className="h-11" data-testid="pos-address" /></Field>
                <Field label="Area">
                  <select value={zone} onChange={(e) => setZone(e.target.value)} data-testid="pos-zone" className="h-11 w-full rounded-lg border bg-background px-3 text-sm">
                    <option value="">Choose the area</option>
                    {data?.branch.deliveryZones.map((z) => <option key={z.name} value={z.name}>{z.name} ({pkr(z.fee)})</option>)}
                  </select>
                </Field>
                <Field label="Rider (optional)"><RiderSelect branchId={branchId} value={rider} onChange={setRider} /></Field>
              </>
            ) : (
              <Field label="Sitting at a table?">
                <select value={tableRow?.name ?? ""} onChange={(e) => setTable(e.target.value)} data-testid="pos-pickup-table" className="h-11 w-full rounded-lg border bg-background px-3 text-sm">
                  <option value="">No</option>
                  {tables.filter((t) => !booked.has(t.name)).map((t) => <option key={t.id} value={t.name}>Table {t.name}</option>)}
                </select>
              </Field>
            )}
          </div>}
          </>
        )}
      </section>

      {/* The menu: every part always in sight */}
      <nav aria-label="Menu" className="order-2 -mx-3 grid auto-cols-[132px] grid-flow-col grid-rows-2 gap-1.5 overflow-x-auto no-scrollbar px-3 md:order-none md:col-start-2 md:row-start-2 md:mx-0 md:grid-flow-row md:grid-rows-none md:grid-cols-7 md:px-0">
        {sections.map((c, i) => {
          const on = !search && current === c.id;
          return (
            <button key={c.id} type="button" data-testid={`pos-cat-${c.id}`} aria-pressed={on} onClick={() => openTab(c.id)}
              className={cn("relative h-14 short:h-12 overflow-hidden rounded-lg px-1 text-center text-xs font-bold leading-tight text-white transition lg:text-[13px]", COLOURS[i % COLOURS.length], on ? "outline-[3px] -outline-offset-[3px] outline-amber-300" : "hover:brightness-110")}>
              {c.imageUrl && <DishImage url={c.imageUrl} name={c.name} className="absolute inset-0 h-full w-full opacity-40" />}
              <span className="relative line-clamp-3 [text-shadow:0_1px_2px_rgb(0_0_0/0.8)]">{c.name}</span>
            </button>
          );
        })}
      </nav>

      {/* Dishes of the chosen part */}
      <section id="pos-menu" className="order-3 flex min-h-0 scroll-mt-20 flex-col overflow-hidden rounded-xl border bg-card md:order-none md:col-start-2 md:row-start-1">
        <div className="flex items-center justify-between gap-3 bg-primary px-3 py-1.5 text-primary-foreground">
          <h2 className="truncate text-base font-bold">{search ? "Search" : sections.find((c) => c.id === current)?.name}</h2>
          <div className="flex shrink-0 flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-2">
          <label htmlFor="pos-search" className="text-xs font-medium sm:text-sm">Find a dish</label>
          <div className="relative w-52 text-foreground sm:w-64">
            <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input id="pos-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type its name" className="h-10 bg-card pl-8 pr-10" data-testid="input-pos-search" />
            {q && <button type="button" aria-label="Clear search" onClick={() => setQ("")} className="absolute right-0 top-0 grid h-10 w-10 place-items-center text-muted-foreground"><X className="h-4 w-4" /></button>}
          </div>
          </div>
        </div>
        {subs.length > 1 && (
          <div className="flex gap-x-4 overflow-x-auto no-scrollbar border-b px-3 text-sm">
            {[{ id: null, name: "All" }, ...subs].map((s) => (
              <button key={s.id ?? 0} type="button" onClick={() => setSubcat(s.id)} className={cn("shrink-0 border-b-2 py-2", subcat === s.id ? "border-primary font-semibold text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>{s.name}</button>
            ))}
          </div>
        )}
        <div className="grid flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2 overflow-y-auto p-2" ref={dishes} data-testid="pos-dishes">
          {isLoading && Array.from({ length: 10 }).map((_, k) => <Skeleton key={k} className="h-36 rounded-lg" />)}
          {!isLoading && !visible.length && <p className="col-span-full py-10 text-center text-sm text-muted-foreground">{!search && current === "popular" ? "No dish is marked Popular yet. On the Menu page, open a dish and turn on Popular." : "No dish found. Try a shorter word."}</p>}
          {visible.map((it) => {
            const sizes = sizesOf(it);
            const inOrder = lines.reduce((n, l) => n + (l.menuItemId === it.id ? l.quantity : 0), 0);
            const off = !it.isAvailable ? "Sold out" : !soldAs(it, type) ? "Not sold this way" : null;
            const box = cn("flex flex-col overflow-hidden rounded-lg border-2 bg-background text-left", inOrder ? "border-primary" : "border-border", off && "opacity-50");
            const top = (
              <>
                <span className="relative block">
                  <DishImage url={it.imageUrl} name={it.name} hint={it.categoryName} className="h-20 w-full short:h-16" />
                  {inOrder > 0 && <span className="absolute right-1.5 top-1.5 grid h-7 min-w-7 place-items-center rounded-full bg-primary px-1.5 text-sm font-bold text-primary-foreground">{inOrder}</span>}
                </span>
                <span className="block px-2 pt-1.5 text-sm font-semibold leading-tight">{it.name}</span>
              </>
            );
            // Sizes are on the card, so one tap is enough. Dishes with extra choices open a small window.
            if (!off && sizes.length > 1 && !it.addonGroups.length)
              return (
                <div key={it.id} className={box} data-testid={`pos-item-${it.id}`}>
                  {top}
                  <span className="mt-auto grid grid-cols-2 gap-1 p-1.5">
                    {sizes.map((v) => (
                      <button key={v.id} type="button" data-testid={`pos-size-${v.id}`} onClick={() => tap(it, v.id)} className="min-h-11 rounded-md bg-secondary px-1.5 py-1 text-left text-[13px] leading-tight transition hover:bg-primary hover:text-primary-foreground active:scale-[0.98]">
                        <span className="block">{v.name}</span><span className="block whitespace-nowrap font-semibold tabular-nums">{pkr(v.price)}</span>
                      </button>
                    ))}
                  </span>
                </div>
              );
            return (
              <button key={it.id} type="button" disabled={Boolean(off)} data-testid={`pos-item-${it.id}`} onClick={() => tap(it)} className={cn(box, "transition hover:border-primary active:scale-[0.98] disabled:cursor-not-allowed disabled:hover:border-border")}>
                {top}
                <span className="mt-auto flex w-full flex-wrap items-center justify-between gap-x-2 px-2 py-1.5 text-sm">
                  <span className="whitespace-nowrap font-semibold tabular-nums text-primary">{sizes.length > 1 ? "From " : ""}{pkr(sizes[0]?.price ?? it.price)}</span>
                  <span className="text-xs text-muted-foreground">{off ?? (it.addonGroups.length ? "Choose" : "")}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* The order, always on the left */}
      <aside ref={ticket} id="pos-ticket" className="order-4 flex min-h-0 scroll-mt-20 flex-col rounded-xl border bg-card overflow-hidden md:order-none md:col-start-1 md:row-span-2 md:row-start-1">
        <div className="flex items-center justify-between gap-2 border-b px-4 py-3 short:py-2">
          <h2 className="font-semibold" data-testid="pos-place">{place}</h2>
          {lines.length > 0 && <button type="button" onClick={() => confirm("Remove all dishes from this order?") && setLines([])} className="text-sm text-muted-foreground hover:text-destructive">Clear</button>}
        </div>

        {problem && (
          <div role="alert" className="flex items-start gap-2 border-b border-red-300 bg-red-50 px-4 py-2 text-sm text-red-900" data-testid="pos-problem">
            <div className="flex-1"><p className="font-semibold">{problem.title}</p><p>{problem.text}</p></div>
            <button type="button" aria-label="Close message" onClick={() => setProblem(null)} className="-mr-2 grid h-9 w-9 place-items-center"><X className="h-4 w-4" /></button>
          </div>
        )}
        {tableOrders.length > 0 && (
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar border-b px-3 py-2" data-testid="pos-bills">
            {tableOrders.map((o, i) => <button key={o.id} type="button" aria-pressed={addTo?.id === o.id} onClick={() => pick("dine_in", table, o.id)} className={cn("shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium", addTo?.id === o.id && "border-primary bg-primary text-primary-foreground")}>{tableOrders.length > 1 ? `Bill ${i + 1}` : "This bill"}</button>)}
            <button type="button" aria-pressed={separate} onClick={() => { setSeparate(true); setOpenId(0); }} className={cn("shrink-0 rounded-full border border-dashed px-3 py-1.5 text-sm font-medium", separate && !addTo && "border-primary bg-primary text-primary-foreground")}>+ Separate bill</button>
          </div>
        )}

        <div className="min-h-0 flex-1 divide-y overflow-y-auto">
          {guest && (
            <div className="space-y-1.5 bg-purple-50 px-4 py-2.5 text-sm text-purple-950" data-testid="pos-guest-card">
              <p className="font-semibold">{guest.name} has ordered {guest.visits === 1 ? "once" : `${guest.visits} times`} before, last {ago(guest.last.createdAt).toLowerCase()}</p>
              {!addTo && ((!name && guest.name !== "Guest") || (type === "delivery" && !addr && guest.lastDelivery)) && (
                <button type="button" data-testid="pos-fill-guest" className="font-semibold underline" onClick={() => {
                  if (!name && guest.name !== "Guest") setName(guest.name);
                  if (type === "delivery" && !addr && guest.lastDelivery) { setAddr(guest.lastDelivery.deliveryAddress ?? ""); setZone(guest.lastDelivery.deliveryZone ?? ""); }
                }}>{type === "delivery" && guest.lastDelivery ? "Use the same name and address" : "Use this name"}</button>
              )}
            </div>
          )}
          {!lines.length && !addTo && (
            <div className="space-y-3 p-6 text-center text-sm text-muted-foreground">
              {lastOrder && (
                <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-emerald-950" data-testid="pos-last-order">
                  <CheckCircle2 className="mx-auto mb-1 h-6 w-6 text-emerald-700" />
                  <p className="font-semibold">{lastOrder.text}</p>
                  {lastOrder.id > 0 && <button type="button" data-testid="pos-reopen" onClick={() => pick(lastOrder.type, lastOrder.type === "dine_in" ? lastOrder.table : "", lastOrder.id)} className="p-1 font-medium underline">Open it: receipt, payment</button>}
                </div>
              )}
              <p>{lastOrder ? "Ready for the next guest." : "Tap dishes to add them here."}</p>
            </div>
          )}
          {addTo && lines.length > 0 && <p className="bg-primary/10 px-4 py-2 text-sm font-semibold text-primary">New dishes to add</p>}
          {lines.map((l) => (
            <div key={l.key} className="space-y-1.5 px-4 py-2.5" data-testid="pos-line">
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
                  <Field label="Note for the kitchen"><Input autoFocus value={l.specialInstructions} onChange={(e) => change(l.key, { specialInstructions: e.target.value })} onKeyDown={(e) => e.key === "Enter" && setNoteFor(null)} placeholder="e.g. less spicy" data-testid="pos-note" /></Field>
                  <div className="flex flex-wrap gap-1.5">
                    {NOTES.map((n) => <button key={n} type="button" onClick={() => { change(l.key, { specialInstructions: [l.specialInstructions.trim(), n].filter(Boolean).join(", ") }); setNoteFor(null); }} className="rounded-full border px-3 py-1.5 text-xs hover:border-primary">{n}</button>)}
                  </div>
                </div>
              )}
            </div>
          ))}
          {(lines.length > 0 || (!addTo && type === "dine_in" && tableChosen)) && (
            <div className="space-y-2 px-4 py-3">
          {!addTo && type === "dine_in" && (
            <div className="grid grid-cols-2 gap-2">
              <Field label="Guest name (optional)"><Input value={name} onChange={(e) => setName(e.target.value)} aria-label="Guest name (optional)" placeholder="e.g. Ahmed" className="h-10" data-testid="pos-name" /></Field>
              <Field label="Phone (optional)"><Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} aria-label="Phone (optional)" placeholder="0300 1234567" className="h-10" data-testid="pos-phone" /></Field>
            </div>
          )}
          {lines.length > 0 && addTo?.orderType === "dine_in" && (
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={pack} onChange={(e) => setPack(e.target.checked)} /> Pack these dishes to take away</label>
          )}
          {lines.length > 0 && !addTo && (charges.tax > 0 || charges.service > 0 || fee > 0) && (
            <div className="space-y-0.5 text-sm text-muted-foreground">
              {([["Dishes", subtotal], ["Tax", charges.tax], ["Service", charges.service], ["Delivery", fee]] as const).map(([k, v]) => v > 0 && <div key={k} className="flex justify-between"><span>{k}</span><span className="tabular-nums">{pkr(v)}</span></div>)}
            </div>
          )}
          {lines.length > 0 && !addTo && type === "dine_in" && <p className="text-xs text-muted-foreground">The guest pays later, with the bill.</p>}
          {lines.length > 0 && !addTo && type === "pickup" && <p className="text-xs text-muted-foreground">{payLater ? "The guest pays when they collect the food." : pay === "cash_at_restaurant" ? "Take the cash now. The order is saved as paid." : "Open the order and press Take payment when the money arrives."}</p>}
            </div>
          )}
          {addTo && <OrderSoFar key={addTo.id} order={addTo} warn={warn} />}
        </div>

        {/* On a short screen the payment choices scroll, so the main button never goes out of sight. */}
          {lines.length > 0 && !addTo && type !== "dine_in" && (
            <div className="min-h-0 space-y-1.5 overflow-y-auto border-t px-3 pt-2">
              <p className="text-sm font-medium">{type === "pickup" ? "When does the guest pay?" : "How will the guest pay?"}</p>
              <div className="flex flex-wrap gap-1.5">
                {type === "pickup" && <button type="button" data-testid="pos-pay-later" aria-pressed={payLater} onClick={() => setPayChoice("later")} className={cn("w-full rounded-lg border-2 px-2 py-2 text-sm font-medium", payLater ? "border-primary bg-primary/5 text-primary" : "border-border")}>Later, when collecting</button>}
                {pays.map((m) => <button key={m} type="button" data-testid={`pos-pay-${m}`} aria-pressed={pay === m && !payLater && !inAdvance} onClick={() => setPayChoice(m)} className={cn("flex-1 rounded-lg border-2 px-2 py-2 text-sm font-medium", pay === m && !payLater && !inAdvance ? "border-primary bg-primary/5 text-primary" : "border-border")}>{m === "cash_at_restaurant" ? "Cash now" : METHOD_LABEL[m]}</button>)}
                {type === "delivery" && <button type="button" data-testid="pos-pay-advance" aria-pressed={inAdvance} onClick={() => setPayChoice("advance")} className={cn("flex-1 rounded-lg border-2 px-2 py-2 text-sm font-medium", inAdvance ? "border-primary bg-primary/5 text-primary" : "border-border")}>Advance payment</button>}
              </div>
              {inAdvance && (
                <div className="space-y-1.5" data-testid="pos-advance-form">
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Advance (Rs.)"><Input type="number" inputMode="numeric" min={1} aria-label="Advance in rupees" placeholder="e.g. 500" value={advance.amount} onChange={(e) => setAdvance({ ...advance, amount: e.target.value })} className="h-10" data-testid="pos-new-advance" /></Field>
                    <Field label="Paid by"><select aria-label="How was the advance paid?" value={advance.method} onChange={(e) => setAdvance({ ...advance, method: e.target.value })} data-testid="pos-new-advance-method" className="h-10 w-full rounded-lg border bg-background px-2 text-sm">
                      <option value="">Choose</option>
                      {PAY.map(([id, l]) => <option key={id} value={id}>{l}</option>)}
                    </select></Field>
                  </div>
                  {advanceAmount > 0 && advanceAmount <= total && <p className="text-sm">{advanceAmount === total ? "Everything is paid. The rider collects nothing." : <>The rider collects <b className="tabular-nums">{pkr(total - advanceAmount)}</b>.</>}</p>}
                </div>
              )}
            </div>
          )}
        <div className={cn("shrink-0 space-y-2 p-3", !(lines.length > 0 && !addTo && type !== "dine_in") && "border-t")}>
          {addTo && <OrderActions key={addTo.id} order={addTo} branch={data?.branch} warn={warn} adding={lines.length > 0} onFinished={(text) => finished(0, "", text, "")} />}
          {(!addTo || lines.length > 0) && (
            <>
          <div className="flex items-baseline justify-between font-bold"><span>{addTo ? "To add" : "Total"}</span><span className="text-xl tabular-nums" data-testid="pos-total">{pkr(total)}</span></div>
          <Button className="h-auto min-h-14 short:min-h-12 w-full whitespace-normal text-base font-bold" variant={missing ? "outline" : "default"} disabled={sending} onClick={send} data-testid="button-pos-submit">
            {sending ? "Sending..." : missing ? missing[0] : addTo ? "Add to order" : "Send to kitchen"}
          </Button>
            </>
          )}
        </div>
      </aside>

      {/* Phones and small tablets: the order is below the dishes, so keep it one tap away. */}
      {(lines.length > 0 || addTo) && !ticketSeen && (
        <button type="button" data-testid="pos-see-order" onClick={() => goTo("pos-ticket")} className="fixed inset-x-3 bottom-3 z-20 flex items-center justify-between rounded-xl bg-primary px-5 py-4 font-bold text-primary-foreground shadow-lg md:hidden">
          <span>{lines.length ? `${count} ${count === 1 ? "dish" : "dishes"}` : place}</span><span>See order · {pkr(lines.length ? total : addTo?.grandTotal ?? 0)}</span>
        </button>
      )}
      <ItemCustomizer compact item={customizing} open={!!customizing} onOpenChange={(v) => !v && setCustomizing(null)} onAdd={addLine} />
    </div>
  );
}
