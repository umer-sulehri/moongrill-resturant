import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useGetBranchMenu, getGetBranchMenuQueryKey, useListTables, getListTablesQueryKey,
  useCreateOrder, getListOrdersQueryKey, useListOrders, useListReservations, getListReservationsQueryKey,
  type CustomerMenuItem, type OrderCreateInputOrderType, type OrderCreateInputPaymentMethod,
} from "@workspace/api-client-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Minus, Plus, Trash2, Search, Lock, AlertTriangle, ChevronLeft, Sparkles, UtensilsCrossed, ShoppingBag, CheckCircle2 } from "lucide-react";
import { AdminLayout } from "@/components/admin-layout";
import { ItemCustomizer, type CustomizedLine } from "@/components/item-customizer";
import { useAdminScope } from "@/lib/store";
import { erpApi } from "@/lib/erp-api";
import { opsApi } from "@/lib/ops-api";
import { pkr, uid, errMsg, METHOD_LABEL, QUICK_EXTRA } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { DishImage } from "@/components/dish-image";

type Line = CustomizedLine & { key: string };

export default function POS() {
  const { scope } = useAdminScope();
  const branchId = scope ?? 0;
  const qc = useQueryClient();
  const { toast } = useToast();

  // Read optional ?table=...&guest=...&phone=... when arriving from Floors, Tables & Bookings
  const initialParams = useMemo(() => new URLSearchParams(window.location.search), []);

  const p = { branchId };
  const { data, isLoading } = useGetBranchMenu(p, { query: { enabled: !!scope, queryKey: getGetBranchMenuQueryKey(p) } });
  const tp = { branchId };
  const { data: tables = [] } = useListTables(tp, { query: { enabled: !!scope, queryKey: getListTablesQueryKey(tp) } });
  const op = { branchId };
  const { data: openOrders = [] } = useListOrders(op, { query: { enabled: !!scope, queryKey: getListOrdersQueryKey(op) } });
  const today = new Date().toLocaleDateString("sv-SE");
  const rp = { branchId, date: today };
  const { data: todayReservations = [] } = useListReservations(rp, {
    query: { enabled: !!scope, queryKey: getListReservationsQueryKey(rp), refetchInterval: 20000 },
  });

  const activeOrders = useMemo(() => openOrders.filter((o) => !["completed", "cancelled"].includes(o.status)), [openOrders]);

  // Identify booked / reserved tables so staff can see them clearly and CANNOT add items to them
  const bookedTableInfo = useMemo(() => {
    const map = new Map<string, { guest: string; timeSlot: string }>();
    for (const r of todayReservations) {
      // A table is only held from 2 hours before the booking until 2 hours after it.
      const [h, m] = r.timeSlot.split(":").map(Number);
      const gap = Math.abs(h * 60 + m - (new Date().getHours() * 60 + new Date().getMinutes()));
      if ((r.status === "pending" || r.status === "confirmed") && r.tableName && !(gap >= 120)) {
        map.set(r.tableName, { guest: r.customerName, timeSlot: r.timeSlot });
      }
    }
    for (const t of tables) {
      if (t.status === "reserved" && !map.has(t.name)) {
        map.set(t.name, { guest: "Reserved Guest", timeSlot: "Today" });
      }
    }
    return map;
  }, [todayReservations, tables]);

  const create = useCreateOrder();
  const idem = useRef(uid());

  // Category-first flow: null = show Category Cards first!
  const [cat, setCat] = useState<number | null>(null);
  const [subcat, setSubcat] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<CustomerMenuItem | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [type, setType] = useState<OrderCreateInputOrderType>(() =>
    initialParams.get("mode") === "takeaway" ? "pickup" : "dine_in",
  );
  const [table, setTable] = useState(() => initialParams.get("table") ?? "");
  const [appendOrderId, setAppendOrderId] = useState<string>("");
  const [packAsTakeAway, setPackAsTakeAway] = useState(() => initialParams.get("mode") === "takeaway");
  const [name, setName] = useState(() => initialParams.get("guest") || "Walk-in Guest");
  const [phone, setPhone] = useState(() => initialParams.get("phone") || "");
  const [addr, setAddr] = useState("");
  const [zone, setZone] = useState("");
  const [pay, setPay] = useState<OrderCreateInputPaymentMethod>("cash_at_restaurant");

  const { data: subcategories = [] } = useQuery({
    queryKey: ["menu", "subcategories"],
    queryFn: () => opsApi.listSubcategories(),
  });
  const activeSubcategories = useMemo(
    () => (cat !== null ? subcategories.filter((s) => s.categoryId === cat) : []),
    [subcategories, cat],
  );

  const selectedBookedInfo = !appendOrderId && type === "dine_in" && table ? bookedTableInfo.get(table) ?? null : null;
  const isBlockedByBookedTable = Boolean(selectedBookedInfo);

  // Quick Extras & Cold Drinks pulled from the live branch menu (Drinks, Beverages, Cold Drinks, Raita, Salad, Naan, Sides)
  const quickExtras = useMemo(() => {
    const all = data?.items ?? [];
    return all.filter((i) => i.isAvailable && QUICK_EXTRA.test(i.name)).slice(0, 10);
  }, [data]);

  const categoriesWithCount = useMemo(() => {
    const all = data?.items ?? [];
    return (data?.categories ?? []).map((c) => ({
      ...c,
      count: all.filter((i) => i.categoryId === c.id && i.isAvailable).length,
    }));
  }, [data]);

  const activeCategory = categoriesWithCount.find((c) => c.id === cat) ?? null;

  const visibleItems = useMemo(() => {
    const all = data?.items ?? [];
    if (q.trim()) {
      return all.filter((i) => i.name.toLowerCase().includes(q.trim().toLowerCase()));
    }
    if (cat === null) return [];
    return all.filter((i) => {
      if (i.categoryId !== cat) return false;
      if (subcat !== null && (i as CustomerMenuItem & { subcategoryId?: number | null }).subcategoryId !== subcat) return false;
      return true;
    });
  }, [data, cat, subcat, q]);

  const sub = lines.reduce((a, l) => a + l.unitPrice * l.quantity, 0);

  const appendMut = useMutation({
    mutationFn: (orderId: number) =>
      erpApi.addOrderItems(orderId, {
        asTakeAway: packAsTakeAway || type === "pickup",
        items: lines.map((l) => ({
          menuItemId: l.menuItemId,
          variantId: l.variantId,
          addonOptionIds: l.addonOptionIds,
          quantity: l.quantity,
          specialInstructions: l.specialInstructions || null,
          isTakeAway: packAsTakeAway || type === "pickup",
        })),
      }),
    onSuccess: () => {
      toast({
        title: packAsTakeAway || type === "pickup" ? "Take Away parcel added to existing order" : "New items added to existing order",
      });
      setLines([]);
      setAppendOrderId("");
      setPackAsTakeAway(false);
      qc.invalidateQueries({ queryKey: getListOrdersQueryKey() });
    },
    onError: (e: Error) => toast({ title: "Could not add items", description: e.message, variant: "destructive" }),
  });

  function guardBooked(): boolean {
    if (isBlockedByBookedTable) {
      toast({
        title: `Table ${table} is Booked`,
        description: `Reserved for ${selectedBookedInfo?.guest} (${selectedBookedInfo?.timeSlot}). Cannot add items to a booked table.`,
        variant: "destructive",
      });
      return true;
    }
    return false;
  }

  function quickAdd(it: CustomerMenuItem) {
    if (guardBooked()) return;
    if (it.variants.length > 1 || it.addonGroups.length > 0) return setOpen(it);
    const v = it.variants[0];
    addLine({
      menuItemId: it.id,
      name: it.name,
      imageUrl: it.imageUrl,
      variantId: v?.id ?? null,
      variantName: v?.name ?? null,
      addonOptionIds: [],
      addonLabels: [],
      unitPrice: v?.price ?? it.price,
      quantity: 1,
      specialInstructions: "",
    });
  }

  function addLine(l: CustomizedLine) {
    if (guardBooked()) return;
    setLines((ls) => {
      const f = ls.find(
        (x) =>
          x.menuItemId === l.menuItemId &&
          x.variantId === l.variantId &&
          x.addonOptionIds.join() === l.addonOptionIds.join() &&
          x.specialInstructions === l.specialInstructions,
      );
      if (f) return ls.map((x) => (x === f ? { ...x, quantity: x.quantity + l.quantity } : x));
      return [...ls, { ...l, key: uid() }];
    });
  }

  function submit() {
    if (!lines.length || guardBooked()) return;
    if (appendOrderId) {
      appendMut.mutate(Number(appendOrderId));
      return;
    }
    const tableTag =
      type === "dine_in"
        ? table || "Walk-in"
        : type === "pickup" && table
          ? `${table} (Take Away)`
          : null;
    create.mutate(
      {
        data: {
          idempotencyKey: idem.current,
          branchId,
          channel: "pos",
          orderType: type,
          paymentMethod: pay,
          customerName: name.trim() || "Walk-in Guest",
          customerPhone: phone.trim().length >= 5 ? phone.trim() : "00000",
          tableNumber: tableTag,
          deliveryAddress: type === "delivery" ? addr : null,
          deliveryZone: type === "delivery" ? zone || null : null,
          items: lines.map((l) => ({
            menuItemId: l.menuItemId,
            variantId: l.variantId,
            addonOptionIds: l.addonOptionIds,
            quantity: l.quantity,
            specialInstructions: l.specialInstructions || null,
          })),
        },
      },
      {
        onSuccess: (o) => {
          toast({ title: `Order ${o.orderNumber} sent to kitchen`, description: pkr(o.grandTotal) });
          setLines([]);
          setTable("");
          idem.current = uid();
          qc.invalidateQueries({ queryKey: getListOrdersQueryKey() });
        },
        onError: (e) => toast({ title: "Could not create order", description: errMsg(e), variant: "destructive" }),
      },
    );
  }

  const pc = data?.branch.paymentConfig;
  const pays: OrderCreateInputPaymentMethod[] = [
    ...(type === "delivery" ? (["cod"] as const) : (["cash_at_restaurant"] as const)),
    ...(pc?.bankTransferEnabled ? (["bank_transfer"] as const) : []),
    ...(pc?.qrPaymentEnabled ? (["qr_payment"] as const) : []),
  ];
  if (!pays.includes(pay)) setPay(pays[0]);

  return (
    <AdminLayout title="Take an order" requireBranch>
      <div className="grid xl:grid-cols-[1fr_400px] gap-5 h-full">
        {/* LEFT: Clean Category-First Menu & Quick Extras */}
        <div className="min-w-0 space-y-4">
          {/* Booked Table Alert Banner (Blocks Adding Items) */}
          {isBlockedByBookedTable && (
            <div className="rounded-xl border-2 border-rose-300 bg-rose-50 p-4 flex items-start gap-3 text-rose-900" data-testid="banner-booked-table">
              <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="text-xs">
                <p className="font-bold text-sm">Table {table} is Booked — Adding Items Disabled</p>
                <p className="mt-0.5 text-rose-800">
                  This table is reserved for <strong>{selectedBookedInfo?.guest}</strong> ({selectedBookedInfo?.timeSlot}). Select an available table, or seat the guest in <strong>Floors, Tables &amp; Bookings</strong> first.
                </p>
              </div>
            </div>
          )}

          {/* Step-by-step POS Progress Strip */}
          <div className="grid grid-cols-4 gap-2 bg-card border rounded-xl p-2 text-[11px]">
            {[
              { n: 1, label: "Table or takeaway", done: type !== "dine_in" || Boolean(table) || Boolean(appendOrderId) },
              { n: 2, label: "Category", done: cat !== null || Boolean(q.trim()) },
              { n: 3, label: "Dishes", done: lines.length > 0 },
              { n: 4, label: "Send", done: false },
            ].map((s) => (
              <div
                key={s.n}
                className={cn(
                  "flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium border",
                  s.done ? "bg-emerald-50 border-emerald-200 text-emerald-800" : "bg-secondary/40 border-transparent text-muted-foreground",
                )}
              >
                {s.done ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <span className="h-4 w-4 rounded-full bg-primary/15 text-primary text-[10px] font-bold flex items-center justify-center shrink-0">
                    {s.n}
                  </span>
                )}
                <span className="truncate">{s.label}</span>
              </div>
            ))}
          </div>

          {type === "pickup" && table && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-amber-950">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-4 w-4 text-amber-700 shrink-0" />
                <span>
                  <strong>Separate Takeaway Order</strong> for <strong>Table {table}</strong> — creates its own pickup order &amp; receipt without merging into the dine-in bill.
                </span>
              </div>
              <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => { setType("dine_in"); setPackAsTakeAway(false); }}>
                Switch to Dine-In
              </Button>
            </div>
          )}

          {/* Top Bar: Step Indicator + Search */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-card border rounded-xl p-3">
            <div className="flex items-center gap-2">
              {cat !== null && !q.trim() && (
                <Button size="sm" variant="outline" onClick={() => { setCat(null); setSubcat(null); }} className="h-8 text-xs">
                  <ChevronLeft className="h-3.5 w-3.5 mr-1" /> All Categories
                </Button>
              )}
              <div>
                <p className="text-xs font-bold text-primary uppercase tracking-wider">
                  {q.trim() ? "Search Results" : cat === null ? "Pick a category" : activeCategory?.name}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {q.trim()
                    ? `Showing matches for "${q}"`
                    : cat === null
                      ? "Then tap the dishes"
                      : "Tap a dish to add it"}
                </p>
              </div>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search any dish or drink..."
                className="pl-8 h-9 bg-background text-xs"
                data-testid="input-pos-search"
              />
            </div>
          </div>

          {/* STEP 1: Clean Category Cards Grid */}
          {cat === null && !q.trim() && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {isLoading && Array.from({ length: 8 }).map((_, k) => <Skeleton key={k} className="h-32 rounded-xl" />)}
              {categoriesWithCount.map((c) => (
                <button
                  key={c.id}
                  onClick={() => { setCat(c.id); setSubcat(null); }}
                  data-testid={`pos-cat-${c.id}`}
                  className="group rounded-xl border bg-card overflow-hidden text-left hover:border-primary hover:shadow-md transition-all"
                >
                  <div className="relative h-24 w-full bg-muted overflow-hidden">
                    <DishImage url={c.imageUrl} name={c.name} className="h-full w-full group-hover:scale-105 transition-transform duration-300" />
                    <span className="absolute bottom-2 right-2 rounded-full bg-black/70 text-white px-2 py-0.5 text-[10px] font-semibold">
                      {c.count} items
                    </span>
                  </div>
                  <div className="p-3">
                    <p className="font-bold text-sm leading-snug text-foreground group-hover:text-primary">{c.name}</p>
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* STEP 2: Dishes inside the selected Category (or Search results) */}
          {(cat !== null || q.trim().length > 0) && (
            <div className="space-y-3">
              {/* Quick Category Switcher Pills */}
              {!q.trim() && (
                <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
                  {categoriesWithCount.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => { setCat(c.id); setSubcat(null); }}
                      className={cn(
                        "shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold border transition-colors",
                        cat === c.id ? "bg-primary text-primary-foreground border-primary" : "bg-card hover:bg-muted",
                      )}
                    >
                      {c.name} ({c.count})
                    </button>
                  ))}
                </div>
              )}

              {/* Subcategory Pills */}
              {activeSubcategories.length > 0 && !q.trim() && (
                <div className="flex flex-wrap items-center gap-1.5 bg-card border rounded-xl p-2">
                  <span className="text-[11px] font-semibold text-muted-foreground px-2">Show:</span>
                  <button
                    onClick={() => setSubcat(null)}
                    className={cn(
                      "rounded-lg px-2.5 py-1 text-xs font-medium border",
                      subcat === null ? "bg-foreground text-background border-foreground" : "bg-background hover:bg-secondary",
                    )}
                  >
                    All
                  </button>
                  {activeSubcategories.map((sc) => (
                    <button
                      key={sc.id}
                      onClick={() => setSubcat(sc.id)}
                      className={cn(
                        "rounded-lg px-2.5 py-1 text-xs font-medium border",
                        subcat === sc.id ? "bg-foreground text-background border-foreground" : "bg-background hover:bg-secondary",
                      )}
                    >
                      {sc.name}
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {visibleItems.length === 0 ? (
                  <p className="col-span-full py-10 text-center text-sm text-muted-foreground">No dishes found.</p>
                ) : (
                  visibleItems.map((it) => {
                    const hasExtras = it.variants.length > 1 || it.addonGroups.length > 0;
                    return (
                      <button
                        key={it.id}
                        disabled={!it.isAvailable || isBlockedByBookedTable}
                        onClick={() => quickAdd(it)}
                        data-testid={`pos-item-${it.id}`}
                        className="rounded-xl border bg-card overflow-hidden text-left active:scale-[0.98] transition-all hover:border-primary hover:shadow-sm disabled:opacity-45 disabled:cursor-not-allowed flex flex-col"
                      >
                        <div className="relative h-24 w-full bg-muted">
                          <DishImage url={it.imageUrl} name={it.name} hint={it.categoryName} className="h-full w-full" />
                          {hasExtras && (
                            <span className="absolute top-1.5 right-1.5 rounded-full bg-white/95 text-primary border border-primary/30 px-2 py-0.5 text-[10px] font-bold">
                              Choose size
                            </span>
                          )}
                        </div>
                        <div className="p-2.5 flex-1 flex flex-col justify-between">
                          <p className="text-sm font-semibold leading-tight line-clamp-2">{it.name}</p>
                          <div className="mt-2 flex items-center justify-between">
                            <span className="text-xs text-primary font-bold font-mono">
                              {pkr(it.variants[0]?.price ?? it.price)}{it.variants.length > 1 ? "+" : ""}
                            </span>
                            <span className="h-6 w-6 rounded-full bg-primary/10 text-primary grid place-items-center">
                              <Plus className="h-3.5 w-3.5" />
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* Quick Extra Add-Ons & Cold Drinks Bar (1-Tap Add) */}
          {quickExtras.length > 0 && (
            <div className="rounded-xl border bg-card p-3.5">
              <div className="flex items-center gap-1.5 mb-2.5">
                <Sparkles className="h-4 w-4 text-primary" />
                <p className="text-xs font-bold uppercase tracking-wider text-foreground">Drinks and extras</p>
                <span className="text-[11px] text-muted-foreground ml-1">one tap to add</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {quickExtras.map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    disabled={isBlockedByBookedTable}
                    onClick={() => quickAdd(ex)}
                    className="inline-flex items-center gap-1.5 rounded-full border bg-background px-3 py-1.5 text-xs font-medium hover:border-primary hover:bg-primary/5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Plus className="h-3 w-3 text-primary" />
                    <span>{ex.name}</span>
                    <span className="font-mono text-primary font-semibold">{pkr(ex.variants[0]?.price ?? ex.price)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT: Clean Order Ticket Sidebar */}
        <aside className="rounded-xl border bg-card flex flex-col xl:sticky xl:top-20 xl:max-h-[calc(100dvh-6rem)]">
          <div className="p-3 border-b grid grid-cols-3 gap-1.5">
            {(["dine_in", "pickup", "delivery"] as const).map((t) => (
              <button
                key={t}
                onClick={() => setType(t)}
                data-testid={`pos-type-${t}`}
                className={cn("rounded-lg py-2 text-xs font-bold transition-colors", type === t ? "bg-primary text-primary-foreground" : "bg-secondary hover:bg-secondary/80")}
              >
                {t === "dine_in" ? "Dine-in" : t === "pickup" ? "Takeaway" : "Delivery"}
              </button>
            ))}
          </div>

          <div className="p-3 border-b space-y-2.5">
            {activeOrders.length > 0 && (
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-muted-foreground block">
                  New order, or add to one that is open
                </label>
                <select
                  value={appendOrderId}
                  onChange={(e) => setAppendOrderId(e.target.value)}
                  className="h-8 w-full rounded-md border bg-background px-2 text-xs font-medium"
                  data-testid="select-pos-append-order"
                >
                  <option value="">+ Create New Order</option>
                  {activeOrders.map((ao) => (
                    <option key={ao.id} value={ao.id}>
                      Add to {ao.orderNumber} ({ao.tableNumber ? `Table ${ao.tableNumber}` : ao.customerName})
                    </option>
                  ))}
                </select>
                {appendOrderId && (
                  <label className="flex items-center gap-2 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={packAsTakeAway}
                      onChange={(e) => setPackAsTakeAway(e.target.checked)}
                    />
                    Pack these added items as Take Away Parcel
                  </label>
                )}
              </div>
            )}

            {!appendOrderId && (type === "dine_in" || type === "pickup") && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-muted-foreground">
                    {type === "pickup" ? "Table (optional)" : "Table"}
                  </label>
                  <span className="text-[10px] text-rose-700 font-semibold">Red = Booked</span>
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                  <button
                    onClick={() => setTable("")}
                    className={cn("rounded-md border px-2.5 py-1 text-xs font-medium", !table && "bg-foreground text-background")}
                  >
                    {type === "pickup" ? "No Table" : "Walk-in"}
                  </button>
                  {tables.map((t) => {
                    const booked = bookedTableInfo.get(t.name);
                    return (
                      <button
                        key={t.id}
                        onClick={() => setTable(t.name)}
                        data-testid={`pos-table-${t.id}`}
                        title={booked ? `Booked for ${booked.guest} at ${booked.timeSlot}` : `${t.section} · ${t.capacity} seats`}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition-colors",
                          table === t.name
                            ? booked
                              ? "bg-rose-600 text-white border-rose-700"
                              : "bg-foreground text-background"
                            : booked
                              ? "bg-rose-50 border-rose-300 text-rose-800"
                              : t.status === "available"
                                ? "border-emerald-400 bg-emerald-50/40"
                                : "border-amber-300 bg-amber-50/40",
                        )}
                      >
                        {booked && <Lock className="h-3 w-3 shrink-0" />}
                        <span>{t.name}</span>
                        {booked && <span className="text-[9px] font-bold uppercase">Booked</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {!appendOrderId && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-semibold text-muted-foreground block mb-0.5">Guest Name</label>
                  <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Walk-in Guest" className="h-8 text-xs" data-testid="pos-name" />
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-muted-foreground block mb-0.5">Phone (Optional)</label>
                  <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Optional" className="h-8 text-xs" data-testid="pos-phone" />
                </div>
              </div>
            )}

            {!appendOrderId && type === "delivery" && (
              <>
                <Input value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="Delivery Address" className="h-8 text-xs" />
                <select value={zone} onChange={(e) => setZone(e.target.value)} className="h-8 w-full rounded-md border bg-card px-2 text-xs">
                  <option value="">Select Delivery Zone</option>
                  {data?.branch.deliveryZones.map((z) => (
                    <option key={z.name} value={z.name}>{z.name} ({pkr(z.fee)})</option>
                  ))}
                </select>
              </>
            )}
          </div>

          <div className="flex-1 overflow-y-auto divide-y min-h-[120px]">
            {!lines.length && (
              <div className="p-8 text-center text-sm text-muted-foreground space-y-1">
                <UtensilsCrossed className="h-6 w-6 mx-auto opacity-40" />
                <p>{isBlockedByBookedTable ? `Table ${table} is booked. Choose an available table.` : "Select a category and tap dishes to build the order."}</p>
              </div>
            )}
            {lines.map((l) => (
              <div key={l.key} className="p-3 text-sm">
                <div className="flex justify-between gap-2">
                  <span className="font-semibold">{l.name}{l.variantName ? ` · ${l.variantName}` : ""}</span>
                  <span className="tabular-nums font-mono font-semibold">{pkr(l.unitPrice * l.quantity)}</span>
                </div>
                {(l.addonLabels.length > 0 || l.specialInstructions) && (
                  <p className="text-xs text-primary mt-0.5">{[...l.addonLabels, l.specialInstructions].filter(Boolean).join(" · ")}</p>
                )}
                <div className="flex items-center gap-2 mt-1.5">
                  <button onClick={() => setLines((ls) => ls.map((x) => x.key === l.key ? { ...x, quantity: Math.max(1, x.quantity - 1) } : x))} className="h-6 w-6 rounded border grid place-items-center"><Minus className="h-3 w-3" /></button>
                  <span className="tabular-nums w-5 text-center font-mono text-xs font-bold">{l.quantity}</span>
                  <button onClick={() => setLines((ls) => ls.map((x) => x.key === l.key ? { ...x, quantity: x.quantity + 1 } : x))} className="h-6 w-6 rounded border grid place-items-center"><Plus className="h-3 w-3" /></button>
                  <button onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} className="ml-auto text-muted-foreground hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              </div>
            ))}
          </div>

          <div className="p-3 border-t space-y-2">
            {!appendOrderId && (
              <div className="grid grid-cols-2 gap-1">
                {pays.map((m) => (
                  <button
                    key={m}
                    onClick={() => setPay(m)}
                    data-testid={`pos-pay-${m}`}
                    className={cn("rounded-md border py-1.5 text-[11px] font-semibold", pay === m && "bg-foreground text-background")}
                  >
                    {METHOD_LABEL[m]}
                  </button>
                ))}
              </div>
            )}
            <div className="flex justify-between text-lg font-bold pt-1">
              <span>Subtotal</span>
              <span className="tabular-nums font-mono text-primary">{pkr(sub)}</span>
            </div>
            <p className="text-[11px] text-muted-foreground -mt-1">Tax, service and delivery are added when you send it.</p>
            <Button
              className="w-full h-11 text-sm font-bold"
              disabled={!lines.length || isBlockedByBookedTable || create.isPending || appendMut.isPending}
              onClick={submit}
              data-testid="button-pos-submit"
            >
              {isBlockedByBookedTable
                ? `Table ${table} is Booked (Blocked)`
                : create.isPending || appendMut.isPending
                  ? "Sending..."
                  : appendOrderId
                    ? packAsTakeAway
                      ? "Add Take Away Parcel to Order"
                      : "Add Items to Existing Order"
                    : "Send to kitchen"}
            </Button>
          </div>
        </aside>
      </div>
      <ItemCustomizer compact item={open} open={!!open} onOpenChange={(v) => !v && setOpen(null)} onAdd={addLine} />
    </AdminLayout>
  );
}
