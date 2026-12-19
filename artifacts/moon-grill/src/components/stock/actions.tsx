import { useState } from "react";
import { Trash2 } from "lucide-react";
import { erpApi, type InventoryItemRecord, type InventoryResponse, type RawCategory, type StoreRecord } from "@/lib/erp-api";
import { cn } from "@/lib/utils";
import { Amount, amountAt, Box, Btn, ChosenLine, Field, input, isCenter, ItemPicker, num, Pic, PicturePicker, qty, typed, useSave } from "./parts";

/* ── Give stock to a center ───────────────────────────────────────────────── */
export function GiveBox({ data, to, first, lines: start, onClose }: { data: InventoryResponse; to?: StoreRecord; first?: InventoryItemRecord; lines?: Array<{ id: number; quantity: number }>; onClose: () => void }) {
  const { save, saving } = useSave();
  const stores = data.stores.filter((s) => !isCenter(s));
  const [from, setFrom] = useState(stores.find((s) => s.storeType === "main") ?? stores[0]);
  const [center, setCenter] = useState(to);
  const [lines, setLines] = useState<Array<{ id: number; amount: string }>>(start?.map((l) => ({ id: l.id, amount: String(l.quantity) })) ?? (first ? [{ id: first.id, amount: "" }] : []));
  const [reason, setReason] = useState("");
  if (!from) return null;

  const rows = lines.flatMap((l) => {
    const item = data.items.find((i) => i.id === l.id);
    return item ? [{ ...l, item, n: typed(l.amount) ?? 0, has: amountAt(data, from, item) }] : [];
  });
  const ok = center && rows.length > 0 && rows.every((r) => r.n > 0 && r.n <= r.has);

  if (!center)
    return (
      <Box title="Give to which center?" note="Tap the center that gets the stock." onClose={onClose} wide>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {data.stores.filter((s) => s.id !== from.id).map((s) => (
            <button key={s.id} onClick={() => setCenter(s)} data-testid={`give-to-${s.code}`} className="flex flex-col items-center gap-2 rounded-2xl border p-4 text-sm font-semibold hover:border-primary"><Pic of={s} className="h-16 w-16 text-4xl" />{s.name}</button>
          ))}
        </div>
      </Box>
    );
  return (
    <Box wide onClose={onClose}
      title={<span className="flex items-center gap-2"><Pic of={center} className="h-9 w-9 text-xl" /> Give to {center.name}</span>}
      note="Tap what goes out, then type how much."
      footer={<>
        {!to && <Btn onClick={() => setCenter(undefined)}>Change center</Btn>}
        <Btn tone="main" data-testid="give-save" disabled={!ok || saving} onClick={() => save(`Given to ${center.name}`, () => erpApi.giveStock({ fromStoreId: from.id, toStoreId: center.id, lines: rows.map((r) => ({ inventoryItemId: r.id, quantity: r.n })), reason: reason.trim() || undefined }), onClose)}>
          Give {rows.length || ""} {rows.length === 1 ? "item" : "items"} to {center.name}
        </Btn>
      </>}>
      <div className="grid gap-5 md:grid-cols-[1fr_300px]">
        <div>
          {stores.length > 1 && <div className="mb-3"><Field label="Take it from"><select className={input} value={from.id} onChange={(e) => setFrom(stores.find((s) => s.id === Number(e.target.value))!)}>{stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field></div>}
          <ItemPicker data={data} items={data.items.filter((i) => amountAt(data, from, i) > 0)} chosen={lines.map((l) => l.id)} note={(i) => `${qty(amountAt(data, from, i), i.unit)} in store`}
            onPick={(i) => setLines((x) => x.some((l) => l.id === i.id) ? x.filter((l) => l.id !== i.id) : [...x, { id: i.id, amount: "" }])} />
        </div>
        <div className="space-y-2">
          <p className="text-sm font-semibold">Going out</p>
          {!rows.length && <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">Nothing yet. Tap an item.</p>}
          {rows.map((r) => (
            <ChosenLine key={r.id} item={r.item} onRemove={() => setLines((x) => x.filter((l) => l.id !== r.id))}>
              <Amount label={r.item.name} unit={r.item.unit} value={r.amount} testId={`amount-${r.id}`} onChange={(v) => setLines((x) => x.map((l) => l.id === r.id ? { ...l, amount: v } : l))} />
              <p className={cn("mt-1 text-xs", r.n > r.has ? "font-semibold text-rose-700" : "text-muted-foreground")}>{r.n > r.has ? `The store has only ${qty(r.has, r.item.unit)}` : `${qty(r.has - r.n, r.item.unit)} stays in the store`}</p>
            </ChosenLine>
          ))}
          <input className={input} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Note (optional)" />
        </div>
      </div>
    </Box>
  );
}

/* ── Count what is left ───────────────────────────────────────────────────── */
export function CountBox({ data, store, only, onClose }: { data: InventoryResponse; store: StoreRecord; only?: InventoryItemRecord; onClose: () => void }) {
  const { save, saving } = useSave();
  const center = isCenter(store);
  const items = only ? [only] : data.items.filter((i) => !center && store.storeType === "main" ? true : data.storeBalances.some((b) => b.storeId === store.id && b.inventoryItemId === i.id));
  const [left, setLeft] = useState<Record<number, string>>({});
  const lines = items.flatMap((i) => { const n = typed(left[i.id] ?? ""); return n === null ? [] : [{ inventoryItemId: i.id, left: n }]; });
  return (
    <Box onClose={onClose} title={<span className="flex items-center gap-2"><Pic of={store} className="h-9 w-9 text-xl" /> Count {store.name}</span>}
      note={center ? "Type what is left now. What is gone is saved as used here. Record wasted food first." : "Type what is really there. Skip what you did not count."}
      footer={<Btn tone="main" data-testid="count-save" disabled={!lines.length || saving} onClick={() => save("Count saved", () => erpApi.countStock(store.id, lines), onClose)}>Save the count</Btn>}>
      <div className="space-y-2">
        {items.map((i) => {
          const had = amountAt(data, store, i), n = typed(left[i.id] ?? ""), diff = n === null ? 0 : n - had;
          return (
            <div key={i.id} className="flex flex-wrap items-center gap-3 rounded-xl border p-2.5">
              <Pic of={i} hint={i.category} className="h-10 w-10 text-xl" />
              <div className="min-w-28 flex-1"><p className="text-sm font-medium leading-tight">{i.name}</p><p className="text-xs text-muted-foreground">Should be {qty(had, i.unit)}</p></div>
              <div className="text-right">
                <Amount label={`${i.name} left`} unit={i.unit} value={left[i.id] ?? ""} placeholder="?" testId={`left-${i.id}`} onChange={(v) => setLeft({ ...left, [i.id]: v })} />
                {n !== null && <p className={cn("mt-0.5 text-xs font-semibold", diff > 0 ? "text-sky-800" : diff < 0 ? "text-amber-800" : "text-emerald-700")}>{diff === 0 ? "Correct" : diff < 0 ? `${qty(-diff, i.unit)} ${center ? "used" : "missing"}` : `${qty(diff, i.unit)} more than the record`}</p>}
              </div>
            </div>
          );
        })}
        {!items.length && <p className="p-6 text-center text-sm text-muted-foreground">Nothing to count here yet.</p>}
      </div>
    </Box>
  );
}

/* ── One small change: wasted, or sent back ───────────────────────────────── */
export function MoveBox({ data, store, item, kind, onClose }: { data: InventoryResponse; store: StoreRecord; item: InventoryItemRecord; kind: "wastage" | "stock_return"; onClose: () => void }) {
  const { save, saving } = useSave();
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const has = amountAt(data, store, item), n = typed(amount) ?? 0;
  const waste = kind === "wastage";
  return (
    <Box onClose={onClose} title={waste ? `Wasted at ${store.name}` : "Send back to the main store"} note={`${item.name}: ${qty(has, item.unit)} here now.`}
      footer={<Btn tone={waste ? "bad" : "main"} data-testid="move-save" disabled={!(n > 0 && n <= has) || saving} onClick={() => save(waste ? "Waste saved" : "Sent back to the store", () => erpApi.recordStockMovement({ inventoryItemId: item.id, storeId: store.storeType === "main" ? null : store.id, movementType: kind, quantity: n, reason: reason.trim() || (waste ? "Wasted" : `Sent back from ${store.name}`) }), onClose)}>{waste ? "Save as wasted" : "Send back"}</Btn>}>
      <div className="space-y-4">
        <div className="flex items-center gap-3"><Pic of={item} hint={item.category} className="h-16 w-16 text-4xl" /><Amount label="How much" unit={item.unit} value={amount} onChange={setAmount} testId="move-amount" /></div>
        {n > has && <p className="text-sm font-semibold text-rose-700">Only {qty(has, item.unit)} is here.</p>}
        {waste && <div className="flex flex-wrap gap-2">{["Spoiled", "Burnt", "Fell down", "Expired"].map((r) => <button key={r} type="button" onClick={() => setReason(r)} className={cn("min-h-10 rounded-full border px-4 text-sm", reason === r && "border-primary bg-primary/10 font-semibold")}>{r}</button>)}</div>}
        <input className={input} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why? (optional)" />
      </div>
    </Box>
  );
}

/* ── Add or change a raw material ─────────────────────────────────────────── */
const IDEAS: Array<[RegExp, Array<[string, string]>]> = [
  [/milk|dairy/i, [["Milk (Goat)", "litre"], ["Milk (Buffalo)", "litre"], ["Yogurt", "kg"], ["Cream", "litre"], ["Butter", "kg"], ["Cheese", "kg"]]],
  [/beef|meat/i, [["Beef", "kg"], ["Beef mince", "kg"], ["Mutton", "kg"]]],
  [/poultry|chicken/i, [["Chicken whole", "kg"], ["Chicken boneless", "kg"], ["Eggs", "piece"]]],
  [/vegetable|produce/i, [["Onion", "kg"], ["Tomato", "kg"], ["Potato", "kg"], ["Garlic", "kg"], ["Ginger", "kg"], ["Capsicum", "kg"], ["Lemon", "kg"]]],
  [/spice|dry/i, [["Salt", "kg"], ["Red chilli", "kg"], ["Karahi masala", "kg"], ["Sugar", "kg"], ["Tea", "kg"]]],
  [/grain|flour|rice/i, [["Flour (Atta)", "kg"], ["Fine flour (Maida)", "kg"], ["Rice", "kg"], ["Pasta", "kg"]]],
  [/liquid|oil/i, [["Cooking oil", "litre"], ["Vinegar", "litre"], ["Soya sauce", "litre"], ["Ketchup", "kg"]]],
  [/beverage|drink/i, [["Cold drink bottle", "piece"], ["Mineral water", "piece"], ["Mango juice", "litre"]]],
  [/pack/i, [["Takeaway box", "piece"], ["Shopping bag", "piece"], ["Foil", "pack"], ["Tissue", "pack"]]],
];
const UNITS: Array<[string, string]> = [["kg", "kg"], ["g", "gram"], ["litre", "litre"], ["ml", "ml"], ["piece", "piece"], ["pack", "pack"]];

export function ItemBox({ data, branchId, item, suppliers, onClose }: { data: InventoryResponse; branchId: number; item?: InventoryItemRecord; suppliers: Array<{ id: number; name: string }>; onClose: () => void }) {
  const { save, saving } = useSave();
  const [f, setF] = useState({
    category: item?.category ?? "", name: item?.name ?? "", unit: item?.unit ?? "kg", icon: item?.icon ?? null, imageUrl: item?.imageUrl ?? null,
    stock: "", min: item ? String(item.minStock) : "", buy: item ? String(item.reorderQty) : "", cost: item ? String(item.unitCost) : "",
    supplierId: item?.supplierId ? String(item.supplierId) : "", expiry: item?.expiryDate ?? "",
  });
  const set = (v: Partial<typeof f>) => setF({ ...f, ...v });
  const ideas = item ? [] : (IDEAS.find(([re]) => re.test(f.category))?.[1] ?? []).filter(([n]) => !data.items.some((i) => i.name.toLowerCase() === n.toLowerCase()));
  const body = {
    branchId: item ? item.branchId : branchId, name: f.name, category: f.category, unit: f.unit, icon: f.icon, imageUrl: f.imageUrl,
    minStock: typed(f.min) ?? 0, reorderQty: typed(f.buy) ?? 0, unitCost: typed(f.cost) ?? 0,
    supplierId: f.supplierId ? Number(f.supplierId) : null, expiryDate: f.expiry || null, ...(item ? {} : { currentStock: typed(f.stock) ?? 0 }),
  };
  return (
    <Box onClose={onClose} title={item ? `Change ${item.name}` : "Add a raw material"} note={item ? undefined : "First the category, then the item."}
      footer={<>
        {item && <Btn tone="bad" className="mr-auto" disabled={saving} onClick={() => confirm(`Remove ${item.name} from the list?`) && save("Removed", () => erpApi.deleteInventoryItem(item.id), onClose)}><Trash2 className="h-4 w-4" /> Remove</Btn>}
        <Btn tone="main" data-testid="item-save" disabled={!f.name.trim() || !f.category || saving} onClick={() => save(item ? "Saved" : `${f.name} added`, () => item ? erpApi.updateInventoryItem(item.id, body) : erpApi.createInventoryItem(body), onClose)}>Save</Btn>
      </>}>
      <div className="space-y-4">
        <div>
          <p className="mb-1 text-sm font-medium">1. Category</p>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {data.rawCategories.map((c) => <button key={c.id} type="button" data-testid={`item-cat-${c.name}`} onClick={() => set({ category: c.name })} className={cn("flex flex-col items-center gap-1 rounded-xl border p-2 text-center text-xs font-medium leading-tight", f.category === c.name ? "border-primary bg-primary/10" : "hover:border-primary")}><Pic of={c} className="h-10 w-10 text-2xl" />{c.name}</button>)}
          </div>
        </div>
        {f.category && <>
          <Field label="2. Item name"><input className={input} data-testid="item-name" value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder={ideas[0]?.[0] ?? "Name"} /></Field>
          {!!ideas.length && <div className="flex flex-wrap gap-2">{ideas.map(([n, u]) => <button key={n} type="button" onClick={() => set({ name: n, unit: u, icon: null, imageUrl: null })} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-sm hover:border-primary"><Pic of={{ name: n }} hint={f.category} className="h-7 w-7 text-base" />{n}</button>)}</div>}
          <div><p className="mb-1 text-sm font-medium">3. Counted in</p><div className="flex flex-wrap gap-2">{UNITS.map(([id, label]) => <button key={id} type="button" disabled={!!item && item.unit !== id} onClick={() => set({ unit: id })} className={cn("min-h-10 rounded-full border px-4 text-sm disabled:opacity-40", f.unit === id && "border-primary bg-primary/10 font-semibold")}>{label}</button>)}</div></div>
          <div className="grid grid-cols-2 gap-3">
            {!item && <Field label="In the store now"><input inputMode="decimal" className={input} data-testid="item-stock" value={f.stock} onChange={(e) => set({ stock: e.target.value })} placeholder="0" /></Field>}
            <Field label={`Price of 1 ${f.unit} (Rs)`}><input inputMode="decimal" className={input} data-testid="item-cost" value={f.cost} onChange={(e) => set({ cost: e.target.value })} placeholder="0" /></Field>
            <Field label="Warn me when the store has"><input inputMode="decimal" className={input} value={f.min} onChange={(e) => set({ min: e.target.value })} placeholder="0" /></Field>
            <Field label="Then buy this much"><input inputMode="decimal" className={input} value={f.buy} onChange={(e) => set({ buy: e.target.value })} placeholder="0" /></Field>
            <Field label="Usual supplier"><select className={input} value={f.supplierId} onChange={(e) => set({ supplierId: e.target.value })}><option value="">Not chosen</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
            <Field label="Best before"><input type="date" className={input} value={f.expiry} onChange={(e) => set({ expiry: e.target.value })} /></Field>
          </div>
          <div><p className="mb-1 text-sm font-medium">Picture</p><PicturePicker name={f.name || f.category} value={f} onChange={set} /></div>
        </>}
      </div>
    </Box>
  );
}

/* ── Add or change a category, store or center ────────────────────────────── */
export function PartBox({ kind, part, branchId, storeType, onClose }: { kind: "stores" | "categories"; part?: RawCategory | StoreRecord; branchId: number; storeType?: "store" | "kitchen_center"; onClose: () => void }) {
  const { save, saving } = useSave();
  const [f, setF] = useState({ name: part?.name ?? "", icon: part?.icon ?? null, imageUrl: part?.imageUrl ?? null });
  const what = kind === "categories" ? "category" : storeType === "store" || (part && "storeType" in part && part.storeType !== "kitchen_center") ? "store" : "center";
  const removable = part && !("storeType" in part && part.storeType === "main");
  return (
    <Box onClose={onClose} title={part ? `Change ${part.name}` : `Add a ${what}`}
      footer={<>
        {removable && <Btn tone="bad" className="mr-auto" disabled={saving} onClick={() => confirm(`Remove ${part.name}?`) && save("Removed", () => kind === "categories" ? erpApi.deleteCategory(part.id) : erpApi.saveStockPart("stores", part.id, { isActive: false }), onClose)}><Trash2 className="h-4 w-4" /> Remove</Btn>}
        <Btn tone="main" data-testid="part-save" disabled={!f.name.trim() || saving} onClick={() => save("Saved", () => erpApi.saveStockPart(kind, part?.id ?? null, part ? f : kind === "stores" ? { ...f, branchId, storeType } : f), onClose)}>Save</Btn>
      </>}>
      <div className="space-y-4">
        <Field label="Name"><input className={input} data-testid="part-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <PicturePicker name={f.name} value={f} onChange={(v) => setF({ ...f, ...v })} />
      </div>
    </Box>
  );
}

/** How much a center should always have. Saved when the person leaves the box. */
export function KeepInput({ store, item, keep }: { store: StoreRecord; item: InventoryItemRecord; keep: number }) {
  const { save } = useSave();
  const [v, setV] = useState<string | null>(null);
  const done = () => {
    const n = typed(v ?? "") ?? 0;
    if (v !== null && n !== keep) save(`${store.name} should keep ${qty(n, item.unit)}`, () => erpApi.setKeep(store.id, item.id, n), () => setV(null));
    else setV(null);
  };
  return <input inputMode="decimal" aria-label={`${item.name}: always keep`} data-testid={`keep-${item.id}`} value={v ?? (keep ? num(keep).replace(/,/g, "") : "")} placeholder="Set" onFocus={(e) => e.target.select()} onChange={(e) => /^\d*\.?\d{0,3}$/.test(e.target.value) && setV(e.target.value)} onBlur={done} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} className="h-10 w-20 rounded-lg border bg-background px-2 text-center text-sm font-semibold outline-none focus:border-primary" />;
}
