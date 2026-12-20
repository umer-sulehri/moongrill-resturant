import { useEffect, useMemo, useState } from "react";
import type { CustomerMenuItem } from "@workspace/api-client-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Check, Minus, Plus, Clock } from "lucide-react";
import { pkr } from "@/lib/format";
import { cn } from "@/lib/utils";
import { DishImage } from "@/components/dish-image";

export interface CustomizedLine {
  menuItemId: number;
  name: string;
  imageUrl?: string | null;
  variantId: number | null;
  variantName: string | null;
  addonOptionIds: number[];
  addonLabels: string[];
  unitPrice: number;
  quantity: number;
  specialInstructions: string;
}

export function ItemCustomizer({
  item,
  open,
  onOpenChange,
  onAdd,
  compact,
}: {
  item: CustomerMenuItem | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onAdd: (l: CustomizedLine) => void;
  compact?: boolean;
}) {
  const [variantId, setVariantId] = useState<number | null>(null);
  const [sel, setSel] = useState<Record<number, number[]>>({});
  const [qty, setQty] = useState(1);
  const [notes, setNotes] = useState("");
  const [tried, setTried] = useState(false);

  useEffect(() => {
    if (item) {
      const v = item.variants.filter((x) => x.isAvailable).sort((a, b) => a.sortOrder - b.sortOrder);
      setVariantId(v[0]?.id ?? null);
      setSel({});
      setQty(1);
      setNotes("");
      setTried(false);
    }
  }, [item]);

  const variant = item?.variants.find((v) => v.id === variantId) ?? null;
  const base = variant ? variant.price : item?.price ?? 0;
  const addonTotal = useMemo(() => {
    if (!item) return 0;
    let t = 0;
    for (const g of item.addonGroups) for (const oid of sel[g.id] ?? []) t += g.options.find((o) => o.id === oid)?.price ?? 0;
    return t;
  }, [item, sel]);
  const unit = base + addonTotal;

  const errors = useMemo(() => {
    const e: Record<number, string> = {};
    if (!item) return e;
    for (const g of item.addonGroups) {
      const n = (sel[g.id] ?? []).length;
      const min = g.isRequired ? Math.max(1, g.minSelect) : g.minSelect;
      if (n < min) e[g.id] = `Choose at least ${min}`;
      if (g.maxSelect > 0 && n > g.maxSelect) e[g.id] = `Choose up to ${g.maxSelect}`;
    }
    return e;
  }, [item, sel]);

  function toggle(gid: number, oid: number, max: number) {
    setSel((s) => {
      const cur = s[gid] ?? [];
      if (cur.includes(oid)) return { ...s, [gid]: cur.filter((x) => x !== oid) };
      if (max === 1) return { ...s, [gid]: [oid] };
      if (max > 0 && cur.length >= max) return s;
      return { ...s, [gid]: [...cur, oid] };
    });
  }

  function submit() {
    if (!item) return;
    setTried(true);
    if (Object.keys(errors).length) return;
    const labels: string[] = [];
    const ids: number[] = [];
    for (const g of item.addonGroups)
      for (const oid of sel[g.id] ?? []) {
        const o = g.options.find((x) => x.id === oid);
        if (o) {
          ids.push(oid);
          labels.push(o.name);
        }
      }
    onAdd({
      menuItemId: item.id,
      name: item.name,
      imageUrl: item.imageUrl,
      variantId,
      variantName: variant?.name ?? null,
      addonOptionIds: ids,
      addonLabels: labels,
      unitPrice: unit,
      quantity: qty,
      specialInstructions: notes.trim(),
    });
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl p-0 gap-0 overflow-hidden max-h-[92dvh] flex flex-col bg-card">
        {item && (
          <>
            <div className="overflow-y-auto">
              {!compact && (
                <div className="relative h-40 sm:h-56">
                  <DishImage url={item.imageUrl} name={item.name} hint={item.categoryName} className="h-full w-full" />
                  <div className="absolute inset-0 bg-gradient-to-t from-[hsl(22_28%_10%/0.75)] to-transparent" />
                  <div className="absolute bottom-4 left-6 right-6 text-[hsl(40_60%_98%)]">
                    <p className="text-xs uppercase tracking-[0.25em] opacity-80">{item.categoryName}</p>
                    <DialogTitle className="font-display text-3xl sm:text-4xl">{item.name}</DialogTitle>
                  </div>
                </div>
              )}
              <div className="p-6 space-y-6">
                {compact && <DialogTitle className="font-display text-2xl">{item.name}</DialogTitle>}
                <DialogDescription className="text-muted-foreground leading-relaxed">
                  {item.description || "Prepared fresh to order."}
                </DialogDescription>
                <div className="flex flex-wrap gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1"><Clock className="h-3 w-3" />{item.prepTimeMinutes} min</span>
                  {item.dietaryTags.map((t) => (
                    <span key={t} className="rounded-full border border-accent/50 px-2.5 py-1 text-[hsl(30_60%_30%)]">{t}</span>
                  ))}
                  {item.allergens.length > 0 && <span className="rounded-full bg-muted px-2.5 py-1">Contains: {item.allergens.join(", ")}</span>}
                </div>

                {item.variants.length > 0 && (
                  <section>
                    <h4 className="text-sm font-semibold mb-2">Choose a size <span className="text-primary text-xs font-normal ml-1">Required</span></h4>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {item.variants.filter((v) => v.isAvailable).map((v) => (
                        <button key={v.id} type="button" data-testid={`variant-${v.id}`} onClick={() => setVariantId(v.id)}
                          className={cn("rounded-xl border px-4 py-3 text-left transition-all", variantId === v.id ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:border-accent")}>
                          <div className="font-medium">{v.name}</div>
                          <div className="text-sm text-muted-foreground">{pkr(v.price)}</div>
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {item.addonGroups.map((g) => (
                  <section key={g.id}>
                    <div className="flex items-baseline justify-between mb-2">
                      <h4 className="text-sm font-semibold">{g.name}</h4>
                      <span className={cn("text-xs", tried && errors[g.id] ? "text-destructive font-medium" : "text-muted-foreground")}>
                        {tried && errors[g.id] ? errors[g.id] : g.isRequired ? `Required · pick ${g.minSelect || 1}${g.maxSelect > (g.minSelect || 1) ? `-${g.maxSelect}` : ""}` : `Optional${g.maxSelect ? ` · up to ${g.maxSelect}` : ""}`}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {g.options.filter((o) => o.isAvailable).map((o) => {
                        const on = (sel[g.id] ?? []).includes(o.id);
                        return (
                          <button key={o.id} type="button" data-testid={`addon-${o.id}`} onClick={() => toggle(g.id, o.id, g.maxSelect)}
                            className={cn("w-full flex items-center justify-between rounded-lg border px-4 py-2.5 text-sm transition-colors", on ? "border-primary bg-primary/5" : "hover:bg-secondary/60")}>
                            <span className="flex items-center gap-3">
                              <span className={cn("h-4 w-4 rounded grid place-items-center border", g.maxSelect === 1 && "rounded-full", on ? "bg-primary border-primary text-primary-foreground" : "border-input")}>
                                {on && <Check className="h-3 w-3" />}
                              </span>
                              {o.name}
                            </span>
                            <span className="text-muted-foreground">{o.price > 0 ? `+ ${pkr(o.price)}` : "Free"}</span>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                ))}

                <section>
                  <label htmlFor="cooking-note" className="block text-sm font-semibold mb-2">Cooking instructions (optional)</label>
                  <Textarea id="cooking-note" data-testid="input-instructions" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Less spicy, well done, no onions..." rows={2} />
                </section>
              </div>
            </div>
            <div className="border-t bg-secondary/40 p-4 flex items-center gap-3">
              <div className="flex items-center rounded-full border bg-card">
                <button type="button" data-testid="button-qty-minus" className="p-2.5" onClick={() => setQty((q) => Math.max(1, q - 1))}><Minus className="h-4 w-4" /></button>
                <span className="w-8 text-center font-semibold tabular-nums">{qty}</span>
                <button type="button" data-testid="button-qty-plus" className="p-2.5" onClick={() => setQty((q) => q + 1)}><Plus className="h-4 w-4" /></button>
              </div>
              <Button data-testid="button-add-to-cart" onClick={submit} className="flex-1 h-11 rounded-full text-base">
                Add to order · {pkr(unit * qty)}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
