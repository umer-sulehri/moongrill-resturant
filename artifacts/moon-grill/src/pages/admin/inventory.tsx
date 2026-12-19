import { useState } from "react";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ClipboardCheck, Pencil, Plus, Send, Trash2, Undo2 } from "lucide-react";
import { AdminLayout, Panel } from "@/components/admin-layout";
import { CountBox, GiveBox, ItemBox, KeepInput, MoveBox, PartBox } from "@/components/stock/actions";
import { amountAt, Box, Btn, CategoryTiles, Empty, input, isCenter, num, Pic, PicTabs, qty, useInventory, useSave, useStockBranch } from "@/components/stock/parts";
import { erpApi, type BuyPlan, type InventoryItemRecord, type InventoryResponse, type LedgerRow, type RawCategory, type StoreRecord, type UsageRow } from "@/lib/erp-api";
import { rs, todayLocal } from "@/lib/format";
import { useStaff } from "@/lib/staff";
import { cn } from "@/lib/utils";

type Open =
  | { box: "give"; to?: StoreRecord; first?: InventoryItemRecord; lines?: Array<{ id: number; quantity: number }> }
  | { box: "count"; store: StoreRecord; only?: InventoryItemRecord }
  | { box: "move"; store: StoreRecord; item: InventoryItemRecord; kind: "wastage" | "stock_return" }
  | { box: "item"; item?: InventoryItemRecord }
  | { box: "look"; item: InventoryItemRecord }
  | { box: "part"; kind: "stores" | "categories"; part?: RawCategory | StoreRecord; storeType?: "store" | "kitchen_center" };
type Tab = "places" | "buy" | "ledger" | "setup";
interface Common { data: InventoryResponse; branchId: number; canChange: boolean; open: (o: Open) => void }

/** What a center can be given right now for one item it is short of, when the store cannot cover everyone. */
const giveShare = (p: BuyPlan, short: number) => (p.need ? Math.floor(((short * p.canGiveNow) / p.need) * 1000) / 1000 : 0);

export default function InventoryPage() {
  const { can } = useStaff();
  const { branchId, choice } = useStockBranch();
  const { data, isLoading, error } = useInventory(branchId);
  const [tab, setTab] = useState<Tab>("places");
  const [placeId, setPlaceId] = useState<number | null>(null);
  const [box, setBox] = useState<Open | null>(null);
  const [ledgerItem, setLedgerItem] = useState<number | null>(null);
  const canChange = can("inventory.manage");
  const { data: buying } = useQuery({ queryKey: ["erp", "purchasing", branchId], queryFn: () => erpApi.getPurchasing(branchId), enabled: can("purchasing.manage", "inventory.manage") && branchId !== null });
  const close = () => setBox(null);
  const place = data?.stores.find((s) => s.id === placeId) ?? data?.stores.find((s) => s.storeType === "main");

  return (
    <AdminLayout title="Stock" requiredPermission="inventory.view" actions={canChange && data && (
      <Btn tone="main" onClick={() => setBox({ box: "give" })} data-testid="give-open"><Send className="h-4 w-4" /> Give to a center</Btn>
    )}>
      {choice}
      <PicTabs<Tab> value={tab} onChange={setTab} tabs={[
        { id: "places", label: "Store and centers", icon: "🏬" },
        { id: "buy", label: "What to buy", icon: "🛒", count: data?.toBuy.filter((p) => p.buy > 0).length },
        { id: "ledger", label: "Ledger", icon: "📒" },
        ...(canChange ? [{ id: "setup" as const, label: "Set up", icon: "⚙️" }] : []),
      ]} />
      {isLoading || (!data && !error) ? <div className="p-10 text-center text-muted-foreground">Loading stock…</div>
        : !data || !place || !branchId ? <Empty icon="⚠️">{(error as Error)?.message ?? "Could not load the stock."}</Empty>
        : <Screen {...{ data, branchId, canChange, open: setBox, tab, place, setPlaceId, ledgerItem, setLedgerItem }} />}

      {data && branchId && box?.box === "give" && <GiveBox data={data} to={box.to} first={box.first} lines={box.lines} onClose={close} />}
      {data && box?.box === "count" && <CountBox data={data} store={box.store} only={box.only} onClose={close} />}
      {data && box?.box === "move" && <MoveBox data={data} store={box.store} item={box.item} kind={box.kind} onClose={close} />}
      {data && branchId && box?.box === "item" && <ItemBox data={data} branchId={branchId} item={box.item} suppliers={buying?.suppliers ?? []} onClose={close} />}
      {branchId && box?.box === "part" && <PartBox kind={box.kind} part={box.part} branchId={branchId} storeType={box.storeType} onClose={close} />}
      {data && box?.box === "look" && <LookBox data={data} item={box.item} canChange={canChange} open={setBox} onClose={close} onLedger={() => { setLedgerItem(box.item.id); setTab("ledger"); close(); }} />}
    </AdminLayout>
  );
}

function Screen(p: Common & { tab: Tab; place: StoreRecord; setPlaceId: (id: number) => void; ledgerItem: number | null; setLedgerItem: (id: number | null) => void }) {
  const { data, tab, place } = p;
  if (tab === "buy") return <ToBuy {...p} />;
  if (tab === "ledger") return <Ledger {...p} item={p.ledgerItem} setItem={p.setLedgerItem} />;
  if (tab === "setup") return <Setup {...p} />;
  const short = (s: StoreRecord) => s.storeType === "main"
    ? data.items.filter((i) => i.isLowStock).length
    : data.storeBalances.filter((b) => b.storeId === s.id && b.keepQuantity > b.quantity).length;
  return (
    <>
      <div className="mb-5 grid grid-cols-4 gap-2 sm:grid-cols-5 xl:grid-cols-9">
        {data.stores.map((s) => {
          const n = data.items.filter((i) => amountAt(data, s, i) > 0).length, low = short(s);
          return (
            <button key={s.id} onClick={() => { p.setPlaceId(s.id); if (innerWidth < 640) setTimeout(() => document.getElementById("stock-place")?.scrollIntoView({ behavior: "smooth" }), 50); }} data-testid={`place-${s.code}`} aria-pressed={s.id === place.id} className={cn("relative flex flex-col items-center gap-1 rounded-2xl border p-2.5 text-center", s.id === place.id ? "border-primary bg-primary/10 ring-1 ring-primary" : "bg-card hover:border-primary")}>
              {low > 0 && <span className="absolute right-1.5 top-1.5 rounded-full bg-amber-400 px-1.5 text-[11px] font-bold text-amber-950" title={`${low} running low`}>{low} low</span>}
              <Pic of={s} className="h-11 w-11 text-2xl sm:h-14 sm:w-14 sm:text-3xl" /><span className="text-xs font-semibold leading-tight sm:text-sm">{s.name}</span><span className="text-[11px] text-muted-foreground">{n ? `${n} ${n === 1 ? "item" : "items"}` : "Empty"}</span>
            </button>
          );
        })}
      </div>
      <div id="stock-place" className="scroll-mt-20" />
      {isCenter(place) ? <Center key={place.id} {...p} store={place} /> : <Store key={place.id} {...p} store={place} />}
    </>
  );
}

/* ── The store: everything, by category ───────────────────────────────────── */
function Store({ data, store, canChange, open }: Common & { store: StoreRecord }) {
  const [cat, setCat] = useState("");
  const main = store.storeType === "main";
  const items = main ? data.items : data.items.filter((i) => data.storeBalances.some((b) => b.storeId === store.id && b.inventoryItemId === i.id));
  const value = items.reduce((n, i) => n + amountAt(data, store, i) * i.unitCost, 0);
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="mr-auto"><h2 className="text-lg font-semibold">{store.name}</h2><p className="text-sm text-muted-foreground">{items.length} items, worth {rs(value)}</p></div>
        {canChange && <><Btn onClick={() => open({ box: "count", store })} data-testid="count-open"><ClipboardCheck className="h-4 w-4" /> Count stock</Btn>{main && <Btn onClick={() => open({ box: "item" })} data-testid="item-add"><Plus className="h-4 w-4" /> Add raw material</Btn>}</>}
      </div>
      {!!items.length && <CategoryTiles data={data} items={items} value={cat} onChange={setCat} />}
      <div className="mt-2 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {items.filter((i) => !cat || i.category === cat).map((i) => {
          const has = amountAt(data, store, i);
          const places = data.storeBalances.filter((b) => b.inventoryItemId === i.id && b.storeId !== store.id && b.quantity > 0);
          return (
            <button key={i.id} data-testid={`item-${i.id}`} onClick={() => open({ box: "look", item: i })} className="rounded-2xl border bg-card p-3 text-left hover:border-primary">
              <div className="flex items-center gap-3">
                <Pic of={i} hint={i.category} className="h-14 w-14 text-3xl" />
                <div className="min-w-0 flex-1"><p className="text-sm font-semibold leading-tight">{i.name}</p><p className="text-xs text-muted-foreground">{i.category}</p></div>
                <p className={cn("shrink-0 text-right text-xl font-bold", has === 0 ? "text-rose-700" : main && i.isLowStock && "text-amber-700")}>{num(has)}<span className="block text-xs font-medium text-muted-foreground">{i.unit}</span></p>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5 text-xs empty:hidden">
                {has === 0 ? <Tag tone="bad">None left</Tag> : main && i.isLowStock && <Tag tone="warn">Running low</Tag>}
                {has > 0 && i.expiryStatus !== "ok" && <Tag tone="bad">{i.expiryStatus === "expired" ? "Past its date" : `Use by ${new Date(`${i.expiryDate}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`}</Tag>}
                {places.map((b) => { const s = data.stores.find((x) => x.id === b.storeId); return s && <span key={b.id} title={s.name} className="rounded-full bg-muted px-2 py-0.5"><span aria-hidden>{s.icon}</span> {s.name} {num(b.quantity)}</span>; })}
              </div>
            </button>
          );
        })}
      </div>
      {!items.length && <Empty icon="📦">{main ? "No raw materials yet. Press Add raw material." : "This store is empty. Choose it when goods arrive, or give stock to it."}</Empty>}
    </section>
  );
}
const Tag = ({ tone, children }: { tone: "bad" | "warn" | "good"; children: React.ReactNode }) => <span className={cn("rounded-full px-2 py-0.5 font-semibold", tone === "bad" ? "bg-rose-100 text-rose-800" : tone === "warn" ? "bg-amber-100 text-amber-900" : "bg-emerald-100 text-emerald-800")}>{children}</span>;

/* ── One center: what it got, used, wasted, has and needs ─────────────────── */
const daysAgo = (n: number) => { const d = new Date(`${todayLocal()}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
function Center({ data, store, branchId, canChange, open }: Common & { store: StoreRecord }) {
  const [days, setDays] = useState(0);
  const { data: usage } = useQuery({ queryKey: ["erp", "usage", branchId, days], queryFn: () => erpApi.getUsage(branchId, daysAgo(days), todayLocal()) });
  const used = (usage?.rows ?? []).filter((r) => r.storeId === store.id);
  const rows = data.items.flatMap((item) => {
    const bal = data.storeBalances.find((b) => b.storeId === store.id && b.inventoryItemId === item.id);
    const u = used.find((r) => r.inventoryItemId === item.id);
    if (!u && !(bal && (bal.quantity > 0 || bal.keepQuantity > 0))) return [];
    const plan = data.toBuy.find((p) => p.inventoryItemId === item.id);
    const c = plan?.centers.find((x) => x.storeId === store.id);
    return [{ item, has: bal?.quantity ?? 0, keep: bal?.keepQuantity ?? 0, u, short: c?.short ?? 0, buy: c?.buy ?? 0, give: plan && c ? giveShare(plan, c.short) : 0 }];
  });
  const sum = (f: (r: UsageRow) => number) => used.reduce((n, r) => n + f(r), 0);
  const fill = rows.filter((r) => r.give > 0).map((r) => ({ id: r.item.id, quantity: r.give }));
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Pic of={store} className="h-12 w-12 text-3xl" />
        <h2 className="mr-auto text-lg font-semibold">{store.name}</h2>
        <div className="flex overflow-hidden rounded-xl border bg-card">{[[0, "Today"], [6, "7 days"], [29, "30 days"]].map(([d, l]) => <button key={d} onClick={() => setDays(Number(d))} aria-pressed={days === d} className={cn("min-h-11 px-4 text-sm font-semibold", days === d && "bg-foreground text-background")}>{l}</button>)}</div>
      </div>
      <div className="mb-3 grid grid-cols-3 gap-2 text-center">
        {[["Stock here now", rs(rows.reduce((n, r) => n + r.has * r.item.unitCost, 0)), ""], ["Used", rs(sum((r) => r.usedCost)), "text-primary"], ["Wasted", rs(sum((r) => r.wastedCost)), "text-rose-700"]].map(([l, v, c]) => <div key={l} className="rounded-xl border bg-card p-3"><p className="text-xs text-muted-foreground">{l}</p><p className={cn("text-lg font-bold", c)}>{v}</p></div>)}
      </div>
      {canChange && (
        <div className="mb-4 flex flex-wrap gap-2">
          <Btn tone="main" onClick={() => open({ box: "give", to: store })} data-testid="center-give"><Send className="h-4 w-4" /> Give stock to {store.name}</Btn>
          <Btn onClick={() => open({ box: "count", store })} data-testid="center-count"><ClipboardCheck className="h-4 w-4" /> Count what is left</Btn>
          {!!fill.length && <Btn tone="good" onClick={() => open({ box: "give", to: store, lines: fill })} data-testid="center-fill">Fill up ({fill.length})</Btn>}
        </div>
      )}
      <div className="space-y-2">
        {rows.map(({ item, has, keep, u, short, buy }) => (
          <div key={item.id} data-testid={`row-${item.id}`} className="rounded-2xl border bg-card p-3 lg:flex lg:items-center lg:gap-4">
            <div className="flex items-center gap-3 lg:w-64"><Pic of={item} hint={item.category} /><div className="min-w-0"><p className="text-sm font-semibold leading-tight">{item.name}</p><p className="text-xs text-muted-foreground">in {item.unit}</p></div></div>
            <div className="mt-3 grid flex-1 grid-cols-3 gap-2 text-center sm:grid-cols-6 lg:mt-0">
              <Stat l="Got" v={u?.got} /><Stat l="Used" v={u?.used} c="text-primary" /><Stat l="Wasted" v={u?.wasted} c="text-rose-700" />
              <Stat l="Left now" v={has} always c={short > 0 ? "text-amber-700" : "text-emerald-700"} />
              <div><p className="text-[11px] text-muted-foreground">Always keep</p>{canChange ? <KeepInput store={store} item={item} keep={keep} /> : <p className="text-base font-bold">{keep ? num(keep) : "–"}</p>}</div>
              <Stat l="To buy" v={buy} c="text-amber-800" />
            </div>
            {canChange && <div className="mt-2 flex gap-2 lg:mt-0">
              <Btn className="flex-1 px-3" disabled={!has} aria-label={`${item.name} wasted`} onClick={() => open({ box: "move", store, item, kind: "wastage" })}><Trash2 className="h-4 w-4" /> Wasted</Btn>
              <Btn className="flex-1 px-3" disabled={!has} aria-label={`Send ${item.name} back`} onClick={() => open({ box: "move", store, item, kind: "stock_return" })}><Undo2 className="h-4 w-4" /> Back</Btn>
            </div>}
          </div>
        ))}
        {!rows.length && <Empty icon={store.icon ?? "📦"}>{store.name} has no stock yet. Press Give stock to {store.name}.</Empty>}
      </div>
      {!!rows.length && <p className="mt-3 text-xs text-muted-foreground">Type in “Always keep” how much {store.name} should have each day. The system then shows what to give and what to buy.</p>}
    </section>
  );
}
const Stat = ({ l, v, c, always }: { l: string; v?: number; c?: string; always?: boolean }) => <div><p className="text-[11px] text-muted-foreground">{l}</p><p className={cn("text-base font-bold", v ? c : always ? "text-rose-700" : "font-normal text-muted-foreground")}>{v || always ? num(v ?? 0) : "–"}</p></div>;

/* ── One item: where it is ────────────────────────────────────────────────── */
function LookBox({ data, item: old, canChange, open, onClose, onLedger }: { data: InventoryResponse; item: InventoryItemRecord; canChange: boolean; open: (o: Open) => void; onClose: () => void; onLedger: () => void }) {
  const item = data.items.find((i) => i.id === old.id) ?? old;
  const main = data.stores.find((s) => s.storeType === "main")!;
  const places = data.stores.map((s) => ({ s, n: amountAt(data, s, item) })).filter((p) => p.n > 0 || p.s.storeType === "main");
  return (
    <Box onClose={onClose} title={item.name} note={`${item.category}. ${rs(item.unitCost)} for 1 ${item.unit}.${item.supplierName ? ` From ${item.supplierName}.` : ""}`}>
      <div className="mb-4 flex items-center gap-4"><Pic of={item} hint={item.category} className="h-20 w-20 text-5xl" /><div><p className="text-xs text-muted-foreground">Altogether</p><p className="text-3xl font-bold">{qty(places.reduce((n, p) => n + p.n, 0), item.unit)}</p></div></div>
      <div className="divide-y rounded-xl border">{places.map(({ s, n }) => <div key={s.id} className="flex items-center gap-3 p-2.5"><Pic of={s} className="h-9 w-9 text-xl" /><span className="flex-1 text-sm font-medium">{s.name}</span><span className="font-bold">{qty(n, item.unit)}</span></div>)}</div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        {canChange && <>
          <Btn tone="main" className="col-span-2" disabled={!item.currentStock} onClick={() => open({ box: "give", first: item })} data-testid="look-give"><Send className="h-4 w-4" /> Give to a center</Btn>
          <Btn onClick={() => open({ box: "count", store: main, only: item })}><ClipboardCheck className="h-4 w-4" /> Count</Btn>
          <Btn disabled={!item.currentStock} onClick={() => open({ box: "move", store: main, item, kind: "wastage" })}><Trash2 className="h-4 w-4" /> Wasted</Btn>
          <Btn onClick={() => open({ box: "item", item })}><Pencil className="h-4 w-4" /> Change</Btn>
        </>}
        <Btn onClick={onLedger} data-testid="look-ledger">📒 Ledger</Btn>
      </div>
    </Box>
  );
}

/* ── What to buy ──────────────────────────────────────────────────────────── */
function ToBuy({ data, canChange, open }: Common) {
  const { can } = useStaff();
  const [, go] = useLocation();
  const [by, setBy] = useState<"center" | "item">("center");
  const plans = data.toBuy.flatMap((p) => { const item = data.items.find((i) => i.id === p.inventoryItemId); return item ? [{ ...p, item }] : []; });
  const buy = plans.filter((p) => p.buy > 0);
  const main = data.stores.find((s) => s.storeType === "main");
  const centers = data.stores.filter(isCenter).map((s) => ({ s, lines: plans.flatMap((p) => { const c = p.centers.find((x) => x.storeId === s.id); return c ? [{ p, c }] : []; }) })).filter((c) => c.lines.length);
  const forStore = plans.filter((p) => p.forStore > 0);
  if (!plans.length) return <Empty icon="✅">Nothing to buy. The store and the centers have enough.<br />To see a list for a center, open it and fill in “Always keep”.</Empty>;
  return (
    <section>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm">{buy.length ? <><b>{buy.length} {buy.length === 1 ? "item" : "items"}</b> to buy, about <b>{rs(buy.reduce((n, p) => n + p.buy * p.item.unitCost, 0))}</b></> : "The store has enough to fill the centers."}</p>
        <div className="flex overflow-hidden rounded-xl border bg-card">{([["center", "For each center"], ["item", "Full list"]] as const).map(([id, l]) => <button key={id} data-testid={`by-${id}`} onClick={() => setBy(id)} aria-pressed={by === id} className={cn("min-h-11 px-4 text-sm font-semibold", by === id && "bg-foreground text-background")}>{l}</button>)}</div>
        {can("purchasing.manage") && !!buy.length && <Btn tone="main" onClick={() => go("/admin/purchasing")}>Buy these <ArrowRight className="h-4 w-4" /></Btn>}
      </div>
      {by === "item" ? (
        <div className="space-y-2">{buy.map((p) => (
          <div key={p.item.id} data-testid={`buy-${p.item.id}`} className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-3">
            <Pic of={p.item} hint={p.item.category} />
            <div className="min-w-40 flex-1"><p className="text-sm font-semibold">{p.item.name}</p>
              <div className="mt-1 flex flex-wrap gap-1.5 text-xs">
                {p.centers.filter((c) => c.buy > 0).map((c) => { const s = data.stores.find((x) => x.id === c.storeId); return <span key={c.storeId} className="rounded-full bg-muted px-2 py-0.5">{s?.icon} {s?.name} {num(c.buy)}</span>; })}
                {p.forStore > 0 && <span className="rounded-full bg-muted px-2 py-0.5">🏬 {main?.name} {num(p.forStore)}</span>}
                {p.onOrder > 0 && <span className="rounded-full bg-sky-100 px-2 py-0.5 text-sky-900">🚚 {num(p.onOrder)} already ordered</span>}
              </div></div>
            <p className="text-right"><span className="text-xl font-bold">{qty(p.buy, p.item.unit)}</span><span className="block text-xs text-muted-foreground">about {rs(p.buy * p.item.unitCost)}</span></p>
          </div>
        ))}{!buy.length && <Empty icon="✅">Nothing to buy now.</Empty>}</div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {centers.map(({ s, lines }) => {
            const give = lines.map(({ p, c }) => ({ id: p.item.id, quantity: giveShare(p, c.short) })).filter((l) => l.quantity > 0);
            return (
              <Panel key={s.id} title={`${s.icon ?? ""} ${s.name}`} action={canChange && !!give.length && <button onClick={() => open({ box: "give", to: s, lines: give })} className="min-h-9 rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white">Give what the store has</button>}>
                <div className="divide-y" data-testid={`need-${s.code}`}>{lines.map(({ p, c }) => (
                  <div key={p.item.id} className="flex items-center gap-3 p-3"><Pic of={p.item} hint={p.item.category} className="h-10 w-10 text-xl" />
                    <div className="min-w-0 flex-1"><p className="text-sm font-medium leading-tight">{p.item.name}</p><p className="text-xs text-muted-foreground">Has {num(c.have)}, should have {num(c.keep)}</p></div>
                    <div className="text-right">{c.buy > 0 ? <p className="font-bold text-amber-800">Buy {qty(c.buy, p.item.unit)}</p> : <p className="text-sm font-semibold text-emerald-700">{p.canGiveNow >= p.need ? "The store has it" : "On the way"}</p>}</div>
                  </div>
                ))}</div>
              </Panel>
            );
          })}
          {!!forStore.length && <Panel title={`${main?.icon ?? "🏬"} ${main?.name ?? "Store"} (running low)`}><div className="divide-y">{forStore.map((p) => (
            <div key={p.item.id} className="flex items-center gap-3 p-3"><Pic of={p.item} hint={p.item.category} className="h-10 w-10 text-xl" /><div className="min-w-0 flex-1"><p className="text-sm font-medium leading-tight">{p.item.name}</p><p className="text-xs text-muted-foreground">Has {num(p.item.currentStock)}, warning at {num(p.item.minStock)}</p></div><p className="font-bold text-amber-800">Buy {qty(p.forStore, p.item.unit)}</p></div>
          ))}</div></Panel>}
        </div>
      )}
    </section>
  );
}

/* ── Ledger ───────────────────────────────────────────────────────────────── */
function say(m: LedgerRow, center?: string): { icon: string; text: string } {
  switch (m.movementType) {
    case "purchase_receipt": return { icon: "🚚", text: m.reason ?? "Bought" };
    case "stock_out": return { icon: "📤", text: `Given to ${m.toStoreName ?? "a center"}` };
    case "stock_in": return { icon: "📥", text: `Got from ${m.fromStoreName ?? "the store"}` };
    case "stock_return": return m.quantity < 0 ? { icon: "↩️", text: `Sent back to ${m.toStoreName ?? "the store"}` } : { icon: "↩️", text: `Came back from ${m.fromStoreName ?? "a center"}` };
    case "sale_consumption": return { icon: "🍽️", text: `Cooked${center ? ` in ${center}` : ""}: ${(m.reason ?? "").replace(/^Auto-deducted for /, "")}` };
    case "sale_return": return { icon: "↩️", text: "Order cancelled before cooking" };
    case "center_use": return { icon: "🍳", text: `Used. ${m.reason ?? ""}` };
    case "wastage": case "damage": return { icon: "🗑️", text: `Wasted: ${m.reason ?? ""}` };
    default: return { icon: "📋", text: m.reason ?? "Corrected" };
  }
}
function Ledger({ data, branchId, item, setItem }: Common & { item: number | null; setItem: (id: number | null) => void }) {
  const [place, setPlace] = useState("");
  const { data: rows, isLoading, error } = useQuery({ queryKey: ["erp", "ledger", branchId, item, place], queryFn: () => erpApi.getLedger(branchId, item, place) });
  const name = (id: number | null) => (id === null ? data.stores.find((s) => s.storeType === "main") : data.stores.find((s) => s.id === id));
  return (
    <section>
      <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:max-w-2xl">
        <select className={input} value={place} onChange={(e) => setPlace(e.target.value)} aria-label="Place" data-testid="ledger-place"><option value="">Store and all centers</option>{data.stores.map((s) => <option key={s.id} value={s.storeType === "main" ? "main" : s.id}>{s.name}</option>)}</select>
        <select className={input} value={item ?? ""} onChange={(e) => setItem(Number(e.target.value) || null)} aria-label="Raw material" data-testid="ledger-item"><option value="">Every raw material</option>{data.items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select>
      </div>
      {isLoading ? <p className="p-8 text-center text-muted-foreground">Loading…</p> : error ? <Empty icon="⚠️">{(error as Error).message}</Empty> : !rows?.length ? <Empty icon="📒">Nothing recorded yet.</Empty> : (
        <div className="divide-y rounded-2xl border bg-card" data-testid="ledger">
          <div className="hidden px-4 py-2 text-xs font-semibold text-muted-foreground sm:flex"><span className="flex-1">What happened</span><span className="w-28 text-right">In or out</span><span className="w-28 text-right">Left after</span></div>
          {rows.map((m) => {
            const it = data.items.find((i) => i.id === m.inventoryItemId), at = name(m.storeId), what = say(m, m.centerId ? name(m.centerId)?.name : undefined);
            return (
              <div key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3" data-testid="ledger-row">
                <Pic of={it ?? { name: "?" }} hint={it?.category} className="h-10 w-10 text-xl" />
                <div className="min-w-40 flex-1"><p className="text-sm font-medium leading-tight">{it?.name ?? "Removed item"} <span className="font-normal text-muted-foreground">at {at?.name ?? "a closed place"}</span></p><p className="text-sm">{what.icon} {what.text}</p>
                  <p className="text-xs text-muted-foreground">{new Date(m.createdAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Karachi" })}{m.actor && m.actor !== "Auto-Recipe Engine" ? `, ${m.actor}` : ""}{m.reference && /^(PO|MG)-/.test(m.reference) ? `, ${m.reference}` : ""}</p></div>
                <p className={cn("w-24 text-right font-bold sm:w-28", m.quantity > 0 ? "text-emerald-700" : m.quantity < 0 ? "text-rose-700" : "text-muted-foreground")}>{m.quantity > 0 ? "+" : ""}{num(m.quantity)} {m.unit}</p>
                <p className="w-24 text-right text-sm font-semibold sm:w-28">{num(m.balance)} {m.unit}</p>
              </div>
            );
          })}
        </div>
      )}
      {rows && rows.length >= 200 && <p className="mt-2 text-xs text-muted-foreground">Showing the newest 200. Choose an item or a place to see older ones.</p>}
    </section>
  );
}

/* ── Set up ───────────────────────────────────────────────────────────────── */
function Setup({ data, open }: Common) {
  const { save } = useSave();
  const centers = data.stores.filter(isCenter);
  const tile = "flex flex-col items-center gap-1.5 rounded-2xl border p-3 text-center text-sm font-medium leading-tight hover:border-primary";
  const add = (label: string, o: Open, id: string) => <button className={cn(tile, "border-dashed text-primary")} data-testid={id} onClick={() => open(o)}><span className="grid h-12 w-12 place-items-center rounded-xl bg-primary/10"><Plus className="h-6 w-6" /></span>{label}</button>;
  const grid = "grid grid-cols-3 gap-2 p-4 sm:grid-cols-4 lg:grid-cols-6";
  return (
    <div className="space-y-5">
      <Panel title="Raw material categories"><div className={grid}>{data.rawCategories.map((c) => <button key={c.id} className={tile} onClick={() => open({ box: "part", kind: "categories", part: c })}><Pic of={c} />{c.name}</button>)}{add("Add category", { box: "part", kind: "categories" }, "add-category")}</div></Panel>
      <Panel title="Stores and centers"><div className={grid}>{data.stores.map((s) => <button key={s.id} className={tile} onClick={() => open({ box: "part", kind: "stores", part: s })}><Pic of={s} />{s.name}</button>)}{add("Add store", { box: "part", kind: "stores", storeType: "store" }, "add-store")}{add("Add center", { box: "part", kind: "stores", storeType: "kitchen_center" }, "add-center")}</div></Panel>
      <Panel title="Which center cooks each part of the menu">
        <p className="px-4 pt-3 text-sm text-muted-foreground">When a dish with a recipe is sold, its ingredients come out of this center's stock.</p>
        <div className="grid gap-2 p-4 sm:grid-cols-2">{data.menuCategories.map((m) => (
          <label key={m.id} className="flex items-center gap-3 rounded-xl border p-2.5 text-sm"><span className="flex-1 font-medium">{m.name}</span>
            <select value={m.centerCode ?? ""} data-testid={`dish-center-${m.id}`} onChange={(e) => save("Saved", () => erpApi.setDishCenter(m.id, e.target.value || null))} className="h-10 w-40 rounded-lg border bg-background px-2"><option value="">Main store</option>{centers.map((c) => <option key={c.id} value={c.code ?? ""}>{c.icon} {c.name}</option>)}</select></label>
        ))}</div>
      </Panel>
    </div>
  );
}
