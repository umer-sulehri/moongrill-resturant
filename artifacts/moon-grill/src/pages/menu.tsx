import { useEffect, useMemo, useRef, useState } from "react";
import { useGetBranchMenu, getGetBranchMenuQueryKey, type CustomerMenuItem, type GetBranchMenuServiceType } from "@workspace/api-client-react";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Search, Plus, AlertCircle, X } from "lucide-react";
import { SiteLayout, PageHead, useCurrentBranch, BranchStatus } from "@/components/site-layout";
import { DishImage } from "@/components/dish-image";
import { ItemCustomizer } from "@/components/item-customizer";
import { useStore } from "@/lib/store";
import { pkr } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const SERVICES: { v: GetBranchMenuServiceType | ""; l: string }[] = [
  { v: "", l: "Everything" },
  { v: "delivery", l: "Delivery" },
  { v: "pickup", l: "Takeaway" },
  { v: "dine_in", l: "Dine-in" },
];

function DishCard({ it, onAdd }: { it: CustomerMenuItem; onAdd: (it: CustomerMenuItem) => void }) {
  return (
    <article data-testid={`card-item-${it.id}`} className={cn("group flex gap-3 rounded-2xl border bg-card p-3 transition-shadow hover:shadow-lg hover:shadow-[hsl(16_70%_45%/0.08)]", !it.isAvailable && "opacity-60")}>
      <DishImage url={it.imageUrl} name={it.name} hint={it.categoryName} className="h-24 w-24 shrink-0 rounded-xl" />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-2">
          <h4 className="font-display text-xl leading-tight">{it.name}</h4>
          {it.isFeatured && <span className="mt-0.5 shrink-0 rounded-full bg-accent/60 px-2 py-0.5 text-[10px] font-semibold">Special</span>}
        </div>
        {it.description && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{it.description}</p>}
        <div className="mt-auto flex items-end justify-between gap-2 pt-2">
          {it.variants.length ? (
            <ul className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
              {it.variants.map((v) => (
                <li key={v.id} className="whitespace-nowrap"><span className="text-muted-foreground">{v.name}</span> <b className="text-primary">{pkr(v.price)}</b></li>
              ))}
            </ul>
          ) : (
            <span className="font-semibold text-primary" data-testid={`text-price-${it.id}`}>{pkr(it.price)}</span>
          )}
          {it.isAvailable ? (
            <button onClick={() => onAdd(it)} aria-label={`Add ${it.name}`} data-testid={`button-add-${it.id}`} className="inline-flex h-10 shrink-0 items-center gap-1 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90">
              <Plus className="h-4 w-4" /> Add
            </button>
          ) : (
            <span className="shrink-0 rounded-full bg-muted px-3 py-1.5 text-xs font-semibold">Sold out</span>
          )}
        </div>
      </div>
    </article>
  );
}

export default function MenuPage() {
  const { branchId, addLine, setBranchPickerOpen } = useStore();
  const { branch } = useCurrentBranch();
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [svc, setSvc] = useState<GetBranchMenuServiceType | "">("");
  const [active, setActive] = useState<number | null>(null);
  const [open, setOpen] = useState<CustomerMenuItem | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const jumped = useRef(false);

  const params = { branchId: branchId ?? 0, ...(svc ? { serviceType: svc } : {}) };
  const { data, isLoading, isError, refetch } = useGetBranchMenu(params, { query: { enabled: !!branchId, queryKey: getGetBranchMenuQueryKey(params) } });

  const groups = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    const subName = new Map((data?.subcategories ?? []).map((s) => [s.id, s.name]));
    const items = (data?.items ?? []).filter((i) => {
      const text = `${i.name} ${i.categoryName} ${subName.get(i.subcategoryId ?? 0) ?? ""} ${i.description ?? ""}`.toLowerCase();
      return words.every((w) => text.includes(w));
    });
    return (data?.categories ?? []).map((c) => {
      const mine = items.filter((i) => i.categoryId === c.id);
      const sections = (data?.subcategories ?? [])
        .filter((s) => s.categoryId === c.id)
        .map((s) => ({ id: s.id, name: s.name, items: mine.filter((i) => i.subcategoryId === s.id) }));
      const listed = new Set(sections.flatMap((s) => s.items.map((i) => i.id)));
      const rest = mine.filter((i) => !listed.has(i.id));
      if (rest.length) sections.push({ id: 0, name: "More", items: rest });
      return { c, count: mine.length, sections: sections.filter((s) => s.items.length) };
    }).filter((g) => g.count);
  }, [data, search]);

  const jump = (id: number) => document.getElementById(`cat-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });

  // Links such as /menu?cat=3 open at that part of the menu.
  useEffect(() => {
    if (!data || jumped.current) return;
    jumped.current = true;
    const id = Number(new URLSearchParams(window.location.search).get("cat"));
    if (id) setTimeout(() => document.getElementById(`cat-${id}`)?.scrollIntoView({ block: "start" }), 50);
  }, [data]);

  // Highlights the category you are looking at.
  useEffect(() => {
    const f = () => {
      let cur: number | null = null;
      for (const g of groups) if ((document.getElementById(`cat-${g.c.id}`)?.getBoundingClientRect().top ?? Infinity) < 260) cur = g.c.id;
      setActive(cur ?? groups[0]?.c.id ?? null);
    };
    f();
    window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, [groups]);
  useEffect(() => {
    const chip = bar.current?.querySelector<HTMLElement>(`[data-cat="${active}"]`);
    if (chip && bar.current) bar.current.scrollTo({ left: chip.offsetLeft - bar.current.clientWidth / 2 + chip.clientWidth / 2, behavior: "smooth" });
  }, [active]);

  function add(it: CustomerMenuItem) {
    // Dishes with nothing to choose go straight into the order.
    if (it.variants.length || it.addonGroups.length) return setOpen(it);
    if (!branchId) return;
    addLine({ branchId, menuItemId: it.id, name: it.name, imageUrl: it.imageUrl, variantId: null, variantName: null, addonOptionIds: [], addonLabels: [], unitPrice: it.price, quantity: 1, specialInstructions: "" });
    toast({ title: "Added to your order", description: it.name });
  }

  return (
    <SiteLayout>
      <PageHead eyebrow={branch?.name ?? "Moon Grill"} title="The Menu" sub="Pick a category, tap Add, then open your order to check out." />
      {branch && <div className="flex justify-center py-3"><BranchStatus b={branch} /></div>}
      <div className="sticky top-16 sm:top-[72px] z-30 bg-background/95 backdrop-blur border-b">
        <div className="mx-auto max-w-7xl px-3 sm:px-4 pt-2.5 flex flex-col md:flex-row gap-2 md:items-center md:justify-between">
          <div className="relative md:w-80">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search any dish" aria-label="Search any dish" className="h-10 pl-9 pr-9 rounded-full bg-card" data-testid="input-menu-search" />
            {search && <button onClick={() => setSearch("")} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2"><X className="h-4 w-4" /></button>}
          </div>
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
            {SERVICES.map((s) => (
              <button key={s.l} onClick={() => setSvc(s.v)} data-testid={`filter-service-${s.v || "all"}`} className={cn("shrink-0 rounded-full px-3 py-1.5 text-xs border transition-colors", svc === s.v ? "bg-foreground text-background border-foreground" : "hover:border-primary")}>{s.l}</button>
            ))}
          </div>
        </div>
        <div ref={bar} className="relative mx-auto max-w-7xl px-3 sm:px-4 py-2.5 flex gap-2 overflow-x-auto no-scrollbar">
          {groups.map(({ c }) => (
            <button key={c.id} data-cat={c.id} onClick={() => jump(c.id)} data-testid={`tab-category-${c.id}`} className={cn("shrink-0 rounded-full px-4 py-1.5 text-sm font-medium transition-colors", active === c.id ? "bg-primary text-primary-foreground" : "bg-secondary hover:bg-secondary/70")}>{c.name}</button>
          ))}
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-3 sm:px-4 py-6 sm:py-10">
        {!branchId && (
          <div className="text-center py-14"><p className="font-display text-2xl sm:text-3xl">Pick a branch to see its menu</p><Button className="mt-4 rounded-full" onClick={() => setBranchPickerOpen(true)}>Choose branch</Button></div>
        )}
        {branch && !branch.acceptingOrders && (
          <div className="mb-5 flex items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"><AlertCircle className="h-4 w-4 shrink-0" />{branch.statusMessage || "This branch is not taking online orders right now. You can still look at the menu."}</div>
        )}
        {isLoading && <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">{Array.from({ length: 9 }).map((_, k) => <Skeleton key={k} className="h-32 rounded-2xl" />)}</div>}
        {isError && <div className="text-center py-16"><p className="font-display text-2xl">The menu did not load</p><Button variant="outline" className="mt-4 rounded-full" onClick={() => refetch()}>Try again</Button></div>}
        {data && groups.length === 0 && <div className="text-center py-16"><p className="font-display text-2xl sm:text-3xl">No dish found</p><p className="text-muted-foreground mt-2 text-sm">Try a shorter word, or choose "Everything".</p></div>}
        {groups.map(({ c, count, sections }) => (
          <section key={c.id} id={`cat-${c.id}`} className="scroll-mt-44 mb-12 sm:mb-16">
            <div className="relative mb-5 h-28 sm:h-40 overflow-hidden rounded-2xl">
              <DishImage url={c.imageUrl} name={c.name} className="absolute inset-0 h-full w-full" />
              <div className="absolute inset-0 bg-gradient-to-r from-[hsl(22_28%_10%/0.85)] to-[hsl(22_28%_10%/0.15)]" />
              <div className="absolute bottom-4 left-5 text-[hsl(40_60%_98%)]">
                <h2 className="font-display text-3xl sm:text-5xl leading-none">{c.name}</h2>
                <p className="mt-1.5 text-xs sm:text-sm opacity-80">{count} {count === 1 ? "dish" : "dishes"}</p>
              </div>
            </div>
            {sections.map((s) => (
              <div key={s.id} className="mb-7">
                {(sections.length > 1 || s.name !== c.name) && (
                  <div className="mb-3 flex items-center gap-3"><h3 className="font-display text-2xl text-primary">{s.name}</h3><span className="flex-1 gold-rule" /></div>
                )}
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">{s.items.map((it) => <DishCard key={it.id} it={it} onAdd={add} />)}</div>
              </div>
            ))}
          </section>
        ))}
      </div>
      <ItemCustomizer item={open} open={!!open} onOpenChange={(v) => !v && setOpen(null)} onAdd={(l) => {
        if (!branchId) return;
        addLine({ ...l, branchId });
        toast({ title: "Added to your order", description: `${l.quantity} x ${l.name}${l.variantName ? ` (${l.variantName})` : ""}` });
      }} />
    </SiteLayout>
  );
}
