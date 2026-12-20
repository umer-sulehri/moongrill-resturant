import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { ChevronDown, ChevronUp, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useStore } from "@/lib/store";
import { pkr } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * The guest's order, in a small card that floats over the page. The page behind it keeps working,
 * and the card folds into a slim bar so it is never in the way.
 */
export function FloatingCart() {
  const { cart, cartOpen, setCartOpen, setQty, count, subtotal } = useStore();
  const [loc, nav] = useLocation();
  const list = useRef<HTMLUListElement>(null);
  const before = useRef(count);
  const [justAdded, setJustAdded] = useState(false);

  // Say "Added" for a moment, so a guest with the card folded sees that the tap worked.
  useEffect(() => {
    const grew = count > before.current;
    before.current = count;
    if (!grew) return;
    setJustAdded(true);
    const t = setTimeout(() => setJustAdded(false), 1600);
    return () => clearTimeout(t);
  }, [count]);

  // The dish just added is the last one, so bring it into view.
  useEffect(() => {
    if (cartOpen) list.current?.scrollTo(0, list.current.scrollHeight);
  }, [cartOpen, cart.length]);

  const place = "fixed z-40 inset-x-3 bottom-[4.5rem] sm:left-auto sm:right-5 sm:w-[360px] lg:bottom-5";

  if (!cartOpen) {
    if (!count || loc === "/checkout") return null;
    return (
      <button type="button" onClick={() => setCartOpen(true)} data-testid="cart-bar" aria-label={`Open your order, ${count} ${count === 1 ? "dish" : "dishes"}, ${pkr(subtotal)}`}
        className={cn(place, "flex h-14 items-center gap-3 rounded-2xl bg-primary px-4 text-primary-foreground shadow-xl transition-transform", justAdded && "scale-[1.03]")}>
        <span className="relative"><ShoppingBag className="h-5 w-5" /><span className="absolute -right-2.5 -top-2.5 grid h-5 min-w-5 place-items-center rounded-full bg-card px-1 text-[11px] font-bold text-primary">{count}</span></span>
        <span className="ml-1 flex-1 text-left font-semibold" aria-live="polite">{justAdded ? "Added" : "Your order"}</span>
        <span className="font-semibold tabular-nums">{pkr(subtotal)}</span>
        <ChevronUp className="h-5 w-5" />
      </button>
    );
  }

  return (
    <section aria-label="Your order" data-testid="cart-card" className={cn(place, "flex max-h-[42dvh] flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl lg:max-h-[70dvh]")}>
      <button type="button" onClick={() => setCartOpen(false)} data-testid="cart-fold" className="flex h-12 shrink-0 items-center gap-2 border-b px-4 text-left hover:bg-secondary/50">
        <ShoppingBag className="h-4 w-4 text-primary" />
        <span className="flex-1 font-semibold">Your order{count > 0 && ` (${count})`}</span>
        <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">Hide <ChevronDown className="h-4 w-4" /></span>
      </button>
      {!cart.length && <p className="px-4 py-8 text-center text-sm text-muted-foreground">Nothing here yet. Tap Add on any dish.</p>}
      <ul ref={list} className="min-h-0 flex-1 divide-y overflow-y-auto overscroll-contain px-4">
        {cart.map((l) => (
          <li key={l.key} className="flex items-center gap-3 py-2.5" data-testid={`cart-line-${l.key}`}>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium leading-snug">{l.name}</p>
              {(l.variantName || l.addonLabels.length > 0) && <p className="text-xs text-muted-foreground">{[l.variantName, ...l.addonLabels].filter(Boolean).join(", ")}</p>}
              {l.specialInstructions && <p className="text-xs italic text-muted-foreground">"{l.specialInstructions}"</p>}
              <p className="text-xs font-semibold tabular-nums text-primary">{pkr(l.unitPrice * l.quantity)}</p>
            </div>
            <Stepper name={l.name} quantity={l.quantity} onChange={(q) => setQty(l.key, q)} id={l.key} />
          </li>
        ))}
      </ul>
      {cart.length > 0 && (
        <div className="shrink-0 border-t p-3">
          <Button className="flex h-12 w-full justify-between rounded-xl px-4 text-base" data-testid="button-checkout" onClick={() => { setCartOpen(false); nav("/checkout"); }}>
            <span>Checkout</span><span className="tabular-nums" data-testid="text-cart-subtotal">{pkr(subtotal)}</span>
          </Button>
        </div>
      )}
    </section>
  );
}

/** Minus, number, plus. At 1 the minus becomes a bin, because it removes the dish. */
export function Stepper({ name, quantity, onChange, id }: { name: string; quantity: number; onChange: (q: number) => void; id: string | number }) {
  const Less = quantity === 1 ? Trash2 : Minus;
  return (
    <div className="flex shrink-0 items-center rounded-full border border-primary/40 bg-background">
      <button type="button" className="grid h-10 w-10 place-items-center rounded-full text-primary hover:bg-secondary" aria-label={quantity === 1 ? `Remove ${name}` : `One less ${name}`} data-testid={`button-dec-${id}`} onClick={() => onChange(quantity - 1)}><Less className="h-4 w-4" /></button>
      <span className="w-5 text-center text-sm font-semibold tabular-nums">{quantity}</span>
      <button type="button" className="grid h-10 w-10 place-items-center rounded-full text-primary hover:bg-secondary" aria-label={`One more ${name}`} data-testid={`button-inc-${id}`} onClick={() => onChange(quantity + 1)}><Plus className="h-4 w-4" /></button>
    </div>
  );
}
