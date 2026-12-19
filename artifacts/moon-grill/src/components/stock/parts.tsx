import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useListBranches } from "@workspace/api-client-react";
import { Minus, Plus, Upload, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { erpApi, type InventoryItemRecord, type InventoryResponse, type StoreRecord } from "@/lib/erp-api";
import { img } from "@/lib/format";
import { useAdminScope } from "@/lib/store";
import { useFileUpload } from "@/lib/upload";
import { cn } from "@/lib/utils";

/* ── Pictures ─────────────────────────────────────────────────────────────── */
const GUESS: Array<[RegExp, string]> = [
  [/cheese|mozzarella|paneer/i, "🧀"], [/kunafa|kataifi|pistachio/i, "🥮"], [/butter|ghee|makhan/i, "🧈"], [/yogh?urt|dahi|cream/i, "🥣"],
  [/goat|bakri/i, "🐐"], [/buffalo|bhains/i, "🐃"], [/milk|doodh|dairy/i, "🥛"], [/egg|anda/i, "🥚"],
  [/mutton|lamb|bakra/i, "🍖"], [/chicken|poultry|murgh/i, "🍗"], [/beef|meat|gosht|qeema|mince/i, "🥩"], [/fish|machhli/i, "🐟"], [/prawn|shrimp/i, "🦐"],
  [/ketchup|sauce|mayo/i, "🥫"], [/tomato|tamatar/i, "🍅"], [/onion|pyaz/i, "🧅"], [/garlic|lehsan/i, "🧄"], [/ginger|adrak/i, "🫚"], [/potato|aloo|fries/i, "🥔"], [/carrot|gajar/i, "🥕"],
  [/cucumber|kheera/i, "🥒"], [/capsicum|bell pepper|shimla/i, "🫑"], [/masala|spice|chilli|mirch|pepper/i, "🌶️"], [/mushroom/i, "🍄"], [/salad|lettuce|cabbage/i, "🥬"], [/mint|coriander|dhania|podina/i, "🌿"],
  [/lemon|lime|nimbu/i, "🍋"], [/mango|aam/i, "🥭"], [/apple/i, "🍎"], [/banana/i, "🍌"], [/strawberry/i, "🍓"], [/fruit/i, "🍉"], [/vegetable|produce|sabzi/i, "🥦"],
  [/rice|chawal/i, "🍚"], [/bread|bun|naan/i, "🍞"], [/noodle|pasta|spaghetti/i, "🍝"], [/flour|atta|maida|grain|wheat/i, "🌾"], [/lentil|daal|chana|bean/i, "🫘"], [/salt|namak/i, "🧂"], [/sugar|cheeni/i, "🍬"], [/honey/i, "🍯"],
  [/tea|chai|patti/i, "🍵"], [/coffee/i, "☕"], [/juice/i, "🧃"], [/water|ice/i, "🧊"], [/drink|cola|pepsi|beverage|bar\b/i, "🥤"], [/oil|liquid|vinegar/i, "🫗"], [/chocolate/i, "🍫"],
  [/box|packag|packing|carton|bag|foil|disposable/i, "📦"], [/tissue|clean|soap/i, "🧻"], [/gas|coal|charcoal/i, "🔥"], [/cold|frozen|freezer/i, "❄️"], [/store/i, "🏪"],
];
const guess = (name: string) => GUESS.find(([re]) => re.test(name))?.[1];
export const PICTURES = [...new Set([...GUESS.map(([, e]) => e), "🏬", "🏪", "🍢", "🍔", "🥡", "🍛", "🫓", "🍹", "🍲", "🍕", "🍰", "🍦", "❄️", "🧺"])];

export type Pictured = { name: string; icon?: string | null; imageUrl?: string | null };
/** A photo if there is one, otherwise a clear picture of the thing. */
export function Pic({ of, hint = "", className }: { of: Pictured; hint?: string; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  if (of.imageUrl && broken !== of.imageUrl)
    return <img src={img(of.imageUrl)} alt="" loading="lazy" onError={() => setBroken(of.imageUrl!)} className={cn("h-12 w-12 shrink-0 rounded-xl object-cover", className)} />;
  return (
    <span aria-hidden className={cn("grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[linear-gradient(135deg,hsl(39_78%_92%),hsl(28_65%_86%))] text-2xl leading-none", className)}>
      {of.icon || guess(of.name) || guess(hint) || "🧺"}
    </span>
  );
}

export function PicturePicker({ value, name, onChange }: { value: { icon?: string | null; imageUrl?: string | null }; name: string; onChange: (v: { icon: string | null; imageUrl: string | null }) => void }) {
  const { upload, uploading } = useFileUpload();
  const { toast } = useToast();
  return (
    <div>
      <div className="flex items-center gap-3">
        <Pic of={{ name, ...value }} className="h-16 w-16 text-4xl" />
        <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm font-medium hover:border-primary">
          <Upload className="h-4 w-4" /> {uploading ? "Uploading…" : "Use my own photo"}
          <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            try { onChange({ icon: null, imageUrl: await upload(file) }); }
            catch (err) { toast({ title: "Photo not uploaded", description: (err as Error).message, variant: "destructive" }); }
          }} />
        </label>
      </div>
      <div className="mt-2 flex max-h-28 flex-wrap gap-1 overflow-y-auto rounded-lg border p-1.5">
        {PICTURES.map((e) => (
          <button key={e} type="button" onClick={() => onChange({ icon: e, imageUrl: null })} className={cn("grid h-9 w-9 place-items-center rounded-lg text-xl hover:bg-muted", value.icon === e && "bg-primary/15 ring-2 ring-primary")}>{e}</button>
        ))}
      </div>
    </div>
  );
}

/* ── Numbers ──────────────────────────────────────────────────────────────── */
export const num = (n: number) => (Math.round(n * 1000) / 1000).toLocaleString("en-US", { maximumFractionDigits: 3 });
export const qty = (n: number, unit: string) => `${num(n)} ${unit}${unit === "piece" || unit === "pack" ? (n === 1 ? "" : "s") : ""}`;
/** A typed amount, or null when it is empty or not a number. */
export const typed = (v: string) => (v.trim() === "" || !Number.isFinite(Number(v)) || Number(v) < 0 ? null : Number(v));

export function Amount({ value, onChange, unit, label, testId, placeholder = "0" }: { value: string; onChange: (v: string) => void; unit?: string; label: string; testId?: string; placeholder?: string }) {
  const n = typed(value) ?? 0;
  const btn = "grid h-11 w-11 shrink-0 place-items-center hover:bg-muted";
  return (
    <div className="inline-flex items-center rounded-xl border bg-background">
      <button type="button" aria-label={`Less ${label}`} onClick={() => onChange(String(Math.max(0, Math.round((n - 1) * 1000) / 1000)))} className={btn}><Minus className="h-4 w-4" /></button>
      <input inputMode="decimal" aria-label={label} data-testid={testId} value={value} placeholder={placeholder} onFocus={(e) => e.target.select()} onChange={(e) => /^\d*\.?\d{0,3}$/.test(e.target.value) && onChange(e.target.value)} className="h-11 w-16 bg-transparent text-center text-base font-semibold outline-none" />
      {unit && <span className="pr-1 text-xs text-muted-foreground">{unit}</span>}
      <button type="button" aria-label={`More ${label}`} onClick={() => onChange(String(Math.round((n + 1) * 1000) / 1000))} className={btn}><Plus className="h-4 w-4" /></button>
    </div>
  );
}

/* ── Building blocks ──────────────────────────────────────────────────────── */
export function Box({ title, note, onClose, children, footer, wide }: { title: ReactNode; note?: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={cn("flex max-h-[92dvh] flex-col gap-0 bg-card p-0", wide ? "max-w-4xl" : "max-w-lg")}>
        <div className="border-b px-5 py-4 pr-12">
          <DialogTitle className="text-lg">{title}</DialogTitle>
          <DialogDescription className={note ? "mt-0.5 text-sm" : "sr-only"}>{note ?? "Fill this in and save."}</DialogDescription>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t px-5 py-3">{footer}</div>}
      </DialogContent>
    </Dialog>
  );
}

export function Btn({ tone = "plain", className, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "main" | "plain" | "bad" | "good" }) {
  return (
    <button type="button" {...p} className={cn("inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold disabled:opacity-50",
      tone === "main" ? "bg-primary text-primary-foreground hover:opacity-90" : tone === "good" ? "bg-emerald-700 text-white hover:bg-emerald-800" : tone === "bad" ? "border border-rose-300 text-rose-700 hover:bg-rose-50" : "border bg-card hover:border-primary", className)} />
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="block text-sm"><span className="mb-1 block font-medium">{label}</span>{children}{hint && <span className="mt-1 block text-xs text-muted-foreground">{hint}</span>}</label>;
}
export const input = "h-11 w-full rounded-xl border bg-background px-3 text-sm outline-none focus:border-primary";

/** Big picture buttons to move between the parts of a page. */
export function PicTabs<T extends string>({ tabs, value, onChange }: { tabs: Array<{ id: T; label: string; icon: string; count?: number }>; value: T; onChange: (v: T) => void }) {
  return (
    <div role="tablist" className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(0,1fr))] sm:grid-flow-col">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} data-testid={`tab-${t.id}`} onClick={() => onChange(t.id)} className={cn("flex min-h-14 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-semibold", value === t.id ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-primary")}>
          <span aria-hidden className="text-2xl">{t.icon}</span>{t.label}
          {!!t.count && <span className="rounded-full bg-amber-400 px-2 py-0.5 text-xs font-bold text-amber-950">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Empty({ icon, children }: { icon: string; children: ReactNode }) {
  return <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground"><div aria-hidden className="mb-2 text-4xl">{icon}</div>{children}</div>;
}

export function CategoryTiles({ data, items, value, onChange }: { data: InventoryResponse; items: InventoryItemRecord[]; value: string; onChange: (v: string) => void }) {
  const cats = data.rawCategories.map((c) => ({ ...c, n: items.filter((i) => i.category === c.name).length })).filter((c) => c.n > 0);
  return (
    <div className="flex gap-2 overflow-x-auto pb-2">
      {[{ name: "", icon: "🧺", imageUrl: null, n: items.length }, ...cats].map((c) => (
        <button key={c.name} onClick={() => onChange(c.name)} data-testid={`cat-${c.name || "all"}`} aria-pressed={value === c.name} className={cn("flex w-24 shrink-0 flex-col items-center gap-1 rounded-xl border p-2 text-center", value === c.name ? "border-primary bg-primary/10" : "bg-card hover:border-primary")}>
          <Pic of={c} /><span className="text-xs font-medium leading-tight">{c.name || "All"}</span><span className="text-[11px] text-muted-foreground">{c.n} {c.n === 1 ? "item" : "items"}</span>
        </button>
      ))}
    </div>
  );
}

/** Tap a picture to add it. Used for giving stock and for buying. */
export function ItemPicker({ data, items, chosen, note, onPick }: { data: InventoryResponse; items: InventoryItemRecord[]; chosen: number[]; note: (i: InventoryItemRecord) => ReactNode; onPick: (i: InventoryItemRecord) => void }) {
  const [cat, setCat] = useState("");
  const [find, setFind] = useState("");
  const list = items.filter((i) => (!cat || i.category === cat) && i.name.toLowerCase().includes(find.trim().toLowerCase()));
  return (
    <div>
      <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search an item" className={cn(input, "mb-2")} data-testid="pick-search" />
      <CategoryTiles data={data} items={items} value={cat} onChange={setCat} />
      <div className="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {list.map((i) => (
          <button key={i.id} onClick={() => onPick(i)} data-testid={`pick-${i.id}`} aria-pressed={chosen.includes(i.id)} className={cn("flex items-center gap-2 rounded-xl border p-2 text-left", chosen.includes(i.id) ? "border-primary bg-primary/10" : "bg-card hover:border-primary")}>
            <Pic of={i} hint={i.category} className="h-10 w-10 text-xl" />
            <span className="min-w-0"><span className="line-clamp-2 text-xs font-medium leading-tight">{i.name}</span><span className="block text-[11px] text-muted-foreground">{note(i)}</span></span>
          </button>
        ))}
        {!list.length && <p className="col-span-full p-4 text-center text-sm text-muted-foreground">No item found.</p>}
      </div>
    </div>
  );
}

export function ChosenLine({ item, onRemove, children }: { item: InventoryItemRecord; onRemove: () => void; children: ReactNode }) {
  return (
    <div className="rounded-xl border p-2.5">
      <div className="mb-2 flex items-center gap-2">
        <Pic of={item} hint={item.category} className="h-8 w-8 text-lg" />
        <span className="min-w-0 flex-1 text-sm font-medium leading-tight">{item.name}</span>
        <button type="button" onClick={onRemove} aria-label={`Remove ${item.name}`} className="grid h-9 w-9 place-items-center rounded-lg hover:bg-muted"><X className="h-4 w-4" /></button>
      </div>
      {children}
    </div>
  );
}

/* ── Data ─────────────────────────────────────────────────────────────────── */
/** Stock always belongs to one branch. With "All branches" on top, the first one is shown until another is picked. */
export function useStockBranch() {
  const { scope } = useAdminScope();
  const { data: branches = [] } = useListBranches();
  const [picked, setPicked] = useState<number | null>(null);
  const branchId = scope ?? picked ?? branches[0]?.id ?? null;
  const choice = scope === null && branches.length > 1 && (
    <div className="mb-3 flex flex-wrap gap-2">
      {branches.map((b) => <button key={b.id} onClick={() => setPicked(b.id)} aria-pressed={b.id === branchId} className={cn("min-h-10 rounded-full border px-4 text-xs font-semibold", b.id === branchId ? "border-primary bg-primary/10 text-primary" : "bg-card")}>{b.name}</button>)}
    </div>
  );
  return { branchId, choice };
}

export const useInventory = (branchId: number | null) =>
  useQuery({ queryKey: ["erp", "inventory", branchId], queryFn: () => erpApi.getInventory(branchId), enabled: branchId !== null });

/** Saves something, shows the result, and refreshes every stock number on the screen. */
export function useSave() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const m = useMutation({
    mutationFn: ({ run }: { run: () => Promise<unknown>; done: string; then?: () => void }) => run(),
    onSuccess: (_r, v) => { toast({ title: v.done }); v.then?.(); },
    onError: (e: Error) => toast({ title: "Not saved", description: e.message, variant: "destructive" }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["erp"] }),
  });
  return { save: (done: string, run: () => Promise<unknown>, then?: () => void) => !m.isPending && m.mutate({ run, done, then }), saving: m.isPending };
}

export const isCenter = (s: StoreRecord) => s.storeType === "kitchen_center";
/** How much of an item is in one place. */
export const amountAt = (data: InventoryResponse, store: StoreRecord, item: InventoryItemRecord) =>
  store.storeType === "main" ? item.currentStock : (data.storeBalances.find((b) => b.storeId === store.id && b.inventoryItemId === item.id)?.quantity ?? 0);
