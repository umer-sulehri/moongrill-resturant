import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useGetHomepageContent, useListBranches, type Branch } from "@workspace/api-client-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ShoppingBag, MapPin, Phone, Clock, Menu as MenuIcon, X, Minus, Plus, Trash2, Navigation, MessageCircle, ChevronDown, Home as HomeIcon, UtensilsCrossed, Search as TrackIcon, ArrowRight } from "lucide-react";
import { useStore } from "@/lib/store";
import { pkr } from "@/lib/format";
import { DishImage } from "@/components/dish-image";
import { Moon } from "@/components/pill";
import { cn } from "@/lib/utils";
import { IN_PHONE_APP } from "@/lib/staff";

export function useCurrentBranch(): { branch: Branch | undefined; branches: Branch[]; isLoading: boolean } {
  const { branchId } = useStore();
  const { data, isLoading } = useListBranches();
  const branches = data ?? [];
  const branch = branches.find((b) => b.id === branchId) ?? undefined;
  return { branch, branches, isLoading };
}

function dist(a: [number, number], b: [number, number]) {
  const dx = a[0] - b[0], dy = a[1] - b[1];
  return Math.sqrt(dx * dx + dy * dy);
}

export function BranchStatus({ b }: { b: Branch }) {
  return (
    <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
      <span className={cn("rounded-full px-2 py-0.5", b.isOpen ? "bg-emerald-100 text-emerald-900" : "bg-rose-100 text-rose-900")}>{b.isOpen ? "Open now" : "Closed"}</span>
      <span className={cn("rounded-full px-2 py-0.5", b.acceptingOrders ? "bg-amber-100 text-amber-900" : "bg-stone-200 text-stone-700")}>{b.acceptingOrders ? "Accepting orders" : "Not accepting orders"}</span>
    </div>
  );
}

function BranchPicker() {
  const { branchId, setBranchId, branchPickerOpen, setBranchPickerOpen } = useStore();
  const { data: branches, isLoading } = useListBranches();
  const [nearest, setNearest] = useState<number | null>(null);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    if (!branchId && branches && branches.length) {
      setBranchId(branches[0].id);
    }
  }, [branchId, branches, setBranchId]);

  function locate() {
    if (!navigator.geolocation || !branches) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const me: [number, number] = [p.coords.latitude, p.coords.longitude];
        let best: Branch | null = null;
        for (const b of branches) if (b.latitude != null && b.longitude != null && (!best || dist(me, [b.latitude, b.longitude]) < dist(me, [best.latitude!, best.longitude!]))) best = b;
        setNearest(best?.id ?? null);
        setLocating(false);
      },
      () => setLocating(false),
    );
  }

  return (
    <Dialog open={branchPickerOpen} onOpenChange={(v) => (branchId ? setBranchPickerOpen(v) : null)}>
      <DialogContent className="max-w-3xl bg-card p-0 overflow-hidden">
        <div className="grid sm:grid-cols-[1fr_1.4fr]">
          <div className="relative hidden sm:block">
            <img src="/images/story-dining.jpg" alt="" className="absolute inset-0 h-full w-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-[hsl(22_28%_10%/0.7)] to-transparent" />
            <div className="absolute bottom-6 left-6 right-6 text-[hsl(40_60%_98%)]">
              <Moon className="h-8 w-8 text-accent mb-3" />
              <p className="font-display text-2xl leading-tight">{branches?.length === 1 ? "Welcome to our table." : "Same menu, close to you."}</p>
            </div>
          </div>
          <div className="p-6 sm:p-8">
            <p className="text-xs uppercase tracking-[0.3em] text-primary">Welcome</p>
            <DialogTitle className="font-display text-3xl mt-1">Choose your Moon Grill</DialogTitle>
            <DialogDescription className="text-muted-foreground mt-1 text-sm">Menu, prices and delivery zones are tailored to each branch. You can switch any time.</DialogDescription>
            <button type="button" data-testid="button-locate" onClick={locate} className="mt-4 inline-flex items-center gap-2 text-sm text-primary hover:underline">
              <Navigation className="h-4 w-4" /> {locating ? "Finding you..." : "Suggest the nearest branch"}
            </button>
            <div className="mt-4 space-y-3">
              {isLoading && [0, 1].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}
              {branches?.map((b, i) => (
                <button key={b.id} type="button" data-testid={`button-branch-${b.id}`} onClick={() => { setBranchId(b.id); setBranchPickerOpen(false); }}
                  style={{ animationDelay: `${i * 80}ms` }}
                  className={cn("rise w-full text-left rounded-2xl border p-4 transition-all hover:border-primary hover:shadow-md hover:-translate-y-0.5", branchId === b.id && "border-primary bg-primary/5")}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-display text-xl">{b.name}</div>
                    {nearest === b.id && <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider">Nearest</span>}
                  </div>
                  <div className="mt-1 text-sm text-muted-foreground flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" />{b.address}</div>
                  <div className="mt-1 text-sm text-muted-foreground flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" />{b.openingHours}</div>
                  <div className="mt-2"><BranchStatus b={b} /></div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function CartDrawer() {
  const { cart, cartOpen, setCartOpen, setQty, removeLine, subtotal } = useStore();
  const list = useRef<HTMLDivElement>(null);
  // The dish just added is the last one, so bring it into view.
  useEffect(() => {
    if (!cartOpen) return;
    const t = requestAnimationFrame(() => list.current?.scrollTo(0, list.current.scrollHeight));
    return () => cancelAnimationFrame(t);
  }, [cartOpen, cart.length]);
  const [, nav] = useLocation();
  return (
    <Sheet open={cartOpen} onOpenChange={setCartOpen}>
      <SheetContent className="bg-background w-full sm:max-w-md flex flex-col p-0">
        <div className="p-6 border-b">
          <SheetTitle className="font-display text-3xl">Your order</SheetTitle>
          <p className="text-sm text-muted-foreground">{cart.length ? `${cart.length} dish${cart.length > 1 ? "es" : ""} on the table` : "Nothing on the grill yet"}</p>
        </div>
        <div ref={list} className="flex-1 overflow-y-auto p-4 space-y-3">
          {cart.length === 0 && (
            <div className="text-center py-16">
              <Moon className="h-12 w-12 mx-auto text-accent" />
              <p className="font-display text-2xl mt-4">The coals are waiting</p>
              <p className="text-sm text-muted-foreground mt-1">Add a karahi, a steak, or something sweet.</p>
              <Button className="mt-6 rounded-full" onClick={() => { setCartOpen(false); nav("/menu"); }} data-testid="button-browse-menu">Browse the menu</Button>
            </div>
          )}
          {cart.map((l) => (
            <div key={l.key} className="flex gap-3 rounded-xl bg-card border p-3 rise" data-testid={`cart-line-${l.key}`}>
              <DishImage url={l.imageUrl} name={l.name} className="h-16 w-16 shrink-0 rounded-lg" />
              <div className="flex-1 min-w-0">
                <div className="flex justify-between gap-2">
                  <p className="font-medium leading-tight">{l.name}</p>
                  <button onClick={() => removeLine(l.key)} data-testid={`button-remove-${l.key}`} className="text-muted-foreground hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
                </div>
                <p className="text-xs text-muted-foreground">{[l.variantName, ...l.addonLabels].filter(Boolean).join(" · ")}</p>
                {l.specialInstructions && <p className="text-xs italic text-muted-foreground">"{l.specialInstructions}"</p>}
                <div className="mt-2 flex items-center justify-between">
                  <div className="flex items-center rounded-full border bg-background">
                    <button className="p-1.5" onClick={() => setQty(l.key, l.quantity - 1)} data-testid={`button-dec-${l.key}`}><Minus className="h-3 w-3" /></button>
                    <span className="w-6 text-center text-sm tabular-nums">{l.quantity}</span>
                    <button className="p-1.5" onClick={() => setQty(l.key, l.quantity + 1)} data-testid={`button-inc-${l.key}`}><Plus className="h-3 w-3" /></button>
                  </div>
                  <span className="font-semibold text-sm">{pkr(l.unitPrice * l.quantity)}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
        {cart.length > 0 && (
          <div className="border-t p-6 space-y-3 bg-card">
            <div className="flex justify-between text-lg"><span>Subtotal</span><span className="font-semibold" data-testid="text-cart-subtotal">{pkr(subtotal)}</span></div>
            <p className="text-xs text-muted-foreground">Taxes, service and delivery calculated at checkout.</p>
            <Button className="w-full h-12 rounded-full text-base" data-testid="button-checkout" onClick={() => { setCartOpen(false); nav("/checkout"); }}>Proceed to checkout</Button>
            <Button variant="outline" className="w-full h-12 rounded-full text-base" data-testid="button-add-more" onClick={() => setCartOpen(false)}>Add more dishes</Button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

const NAV = [
  { href: "/", label: "Home" },
  { href: "/menu", label: "Menu" },
  { href: "/reservations", label: "Reservations" },
  { href: "/track", label: "Track Order" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
];

export function SiteLayout({ children }: { children: ReactNode }) {
  const { count, setCartOpen, setBranchPickerOpen } = useStore();
  const { branch, branches } = useCurrentBranch();
  const { data: content } = useGetHomepageContent();
  const site = content?.settings;
  const brand = site?.restaurantName || "Moon Grill";
  const whatsapp = site?.whatsappNumber?.replace(/\D/g, "");
  const [loc] = useLocation();
  const [mobile, setMobile] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [bump, setBump] = useState(false);
  useEffect(() => {
    const f = () => setScrolled(window.scrollY > 20);
    window.addEventListener("scroll", f);
    return () => window.removeEventListener("scroll", f);
  }, []);
  useEffect(() => {
    if (!count) return;
    setBump(true);
    const t = setTimeout(() => setBump(false), 400);
    return () => clearTimeout(t);
  }, [count]);
  useEffect(() => { setMobile(false); window.scrollTo(0, 0); }, [loc]);

  useEffect(() => {
    const page = NAV.find((n) => n.href !== "/" && loc.startsWith(n.href))?.label ?? { "/checkout": "Checkout", "/app": "Get the app" }[loc] ?? (loc.startsWith("/orders") ? "Your order" : "");
    document.title = page ? `${page} | ${brand}` : `${brand} | Karahi, BBQ, Pizza & Steaks`;
  }, [loc, brand]);
  const shortBranchName = branch
    ? branch.name.replace(/^Moon Grill(\s+Family Restaurant)?\s*[—–-]\s*/i, "")
    : "Select branch";

  return (
    <div className="min-h-[100dvh] flex flex-col bg-background grain pb-16 lg:pb-0">
      <div className="hidden sm:block bg-[#331a0b] text-[#f5e7d3] text-xs font-medium">
        <div className="mx-auto max-w-7xl px-4 py-2 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {branch ? (
              <>
                <span className="hidden sm:flex items-center gap-1.5 truncate"><MapPin className="h-3.5 w-3.5 text-amber-400 shrink-0" />{branch.address}</span>
                <span className="text-white/25 hidden sm:inline">|</span>
                <span className="flex items-center gap-1.5 shrink-0"><Phone className="h-3.5 w-3.5 text-amber-400 shrink-0" />{branch.phone}</span>
                <span className="text-white/25 hidden md:inline">|</span>
                <span className="hidden md:flex items-center gap-1.5 shrink-0"><Clock className="h-3.5 w-3.5 text-amber-400 shrink-0" />{branch.openingHours}</span>
              </>
            ) : <span>{site?.tagline}</span>}
          </div>
          {branch && (
            <span className="shrink-0 inline-flex items-center gap-1.5 font-semibold">
              <span className={cn("h-2 w-2 rounded-full", branch.isOpen ? "bg-emerald-400" : "bg-rose-400")} />
              <span className={branch.isOpen ? "text-emerald-200" : "text-rose-200"}>
                {branch.isOpen ? (branch.acceptingOrders ? "Open · Taking Orders" : "Open · Orders Paused") : "Closed Now"}
              </span>
            </span>
          )}
        </div>
      </div>
      <header className={cn("sticky top-0 z-40 transition-all bg-[#fffdf9] border-b border-border/80", scrolled && "shadow-md")}>
        <div className="mx-auto max-w-7xl px-3 sm:px-4 h-16 sm:h-[72px] flex items-center justify-between gap-2 sm:gap-4">
          <Link href="/" className="flex items-center gap-2.5 shrink-0" data-testid="link-logo">
            <Moon className="h-10 sm:h-12 w-auto" />
            <span className="font-display text-2xl sm:text-[26px] font-bold tracking-tight leading-none text-foreground hidden md:inline">{brand}</span>
          </Link>

          {/* Mobile Center Branch Name Pill (between logo and cart/menu icons) */}
          <button
            onClick={() => setBranchPickerOpen(true)}
            data-testid="button-switch-branch-mobile"
            className="flex md:hidden items-center justify-center gap-1 rounded-full border border-primary/35 bg-card px-3 py-1.5 text-xs font-bold text-foreground shadow-sm max-w-[54vw] min-w-0"
          >
            <MapPin className="h-3.5 w-3.5 text-primary shrink-0" />
            <span className="truncate">{shortBranchName}</span>
            <ChevronDown className="h-3 w-3 text-muted-foreground shrink-0" />
          </button>

          {/* Bold, Clearly Visible Desktop Navigation */}
          <nav className="hidden lg:flex items-center gap-1.5 mx-auto">
            {NAV.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                data-testid={`link-nav-${n.label.toLowerCase().replace(" ", "-")}`}
                className={cn(
                  "relative px-3.5 py-2 text-[15px] font-bold tracking-tight transition-colors hover:text-primary",
                  loc === n.href
                    ? "text-primary after:absolute after:left-3.5 after:right-3.5 after:-bottom-0.5 after:h-[2.5px] after:rounded-full after:bg-primary"
                    : "text-foreground/90",
                )}
              >
                {n.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {/* Desktop Branch Picker */}
            <button
              onClick={() => setBranchPickerOpen(true)}
              data-testid="button-switch-branch"
              className="hidden md:flex items-center gap-1.5 rounded-full border border-border bg-white px-3.5 py-2 text-xs font-bold text-foreground hover:border-primary transition-colors max-w-[190px]"
            >
              <span className="truncate">{shortBranchName}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            </button>

            <span className="hidden md:block h-6 w-px bg-border" />

            <button
              onClick={() => setCartOpen(true)}
              aria-label="Your order" data-testid="button-cart"
              className={cn(
                "relative h-10 w-10 grid place-items-center rounded-full border border-border bg-white text-foreground hover:border-primary transition-transform",
                bump && "scale-110",
              )}
            >
              <ShoppingBag className="h-4 w-4" />
              {count > 0 && (
                <span
                  className="absolute -top-1 -right-1 h-5 min-w-5 px-1 rounded-full bg-primary text-primary-foreground text-[11px] font-bold grid place-items-center"
                  data-testid="text-cart-count"
                >
                  {count}
                </span>
              )}
            </button>

            <Link
              href="/menu"
              data-testid="link-order-online"
              className="hidden sm:inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground shadow-sm hover:opacity-95 transition-opacity"
            >
              Order Online <ArrowRight className="h-4 w-4" />
            </Link>

            <button className="lg:hidden p-1.5" onClick={() => setMobile((m) => !m)} aria-label="Menu" aria-expanded={mobile} data-testid="button-mobile-menu">
              {mobile ? <X className="h-5 w-5" /> : <MenuIcon className="h-5 w-5" />}
            </button>
          </div>
        </div>
        {mobile && (
          <div className="lg:hidden border-t bg-background px-4 py-4 space-y-1 rise">
            <button onClick={() => setBranchPickerOpen(true)} className="w-full text-left flex items-center gap-2 rounded-lg border px-3 py-2 text-sm mb-2"><MapPin className="h-4 w-4 text-primary" />{branch?.name ?? "Select branch"}</button>
            {NAV.map((n) => <Link key={n.href} href={n.href} className="block px-3 py-2 rounded-lg hover:bg-secondary">{n.label}</Link>)}
            {!IN_PHONE_APP && <Link href="/app" className="block px-3 py-2 rounded-lg hover:bg-secondary">Get the app</Link>}
          </div>
        )}
      </header>
      <main className="flex-1">{children}</main>
      <footer className="bg-[hsl(38_45%_90%)] border-t mt-24">
        <div className="mx-auto max-w-7xl px-4 py-14 grid gap-10 md:grid-cols-4">
          <div className="md:col-span-2">
            <div className="flex items-center gap-3"><Moon className="h-14 w-auto" /><span className="font-display text-3xl">{brand}</span></div>
            <p className="mt-3 max-w-md text-sm text-muted-foreground leading-relaxed">{site?.footerAbout}</p>
            <div className="mt-4 flex flex-wrap gap-4 text-sm font-medium text-primary">
              {whatsapp && <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 hover:underline"><MessageCircle className="h-4 w-4" />WhatsApp</a>}
              {site?.facebookUrl && <a href={site.facebookUrl} target="_blank" rel="noreferrer" className="hover:underline">Facebook</a>}
              {site?.instagramUrl && <a href={site.instagramUrl} target="_blank" rel="noreferrer" className="hover:underline">Instagram</a>}
            </div>
          </div>
          <div>
            <p className="text-xs uppercase tracking-[0.25em] text-primary mb-3">Visit</p>
            <ul className="space-y-2 text-sm">{NAV.map((n) => <li key={n.href}><Link href={n.href} className="hover:text-primary">{n.label}</Link></li>)}{!IN_PHONE_APP && <li><Link href="/app" className="hover:text-primary" data-testid="link-get-app">Get the app</Link></li>}</ul>
          </div>
          <div>
            <p className="text-xs uppercase tracking-[0.25em] text-primary mb-3">Your branch</p>
            {branch ? (
              <div className="text-sm space-y-1.5 text-muted-foreground">
                <p className="text-foreground font-medium">{branch.name}</p>
                <p>{branch.address}</p><p><a href={`tel:${branch.phone}`} className="hover:text-primary">{branch.phone}</a></p><p>{branch.email}</p><p>{branch.openingHours}</p>
              </div>
            ) : <p className="text-sm text-muted-foreground">Select a branch to see details.</p>}
          </div>
        </div>
        <div className="border-t"><div className="mx-auto max-w-7xl px-4 py-5 text-xs text-muted-foreground flex justify-between"><span>{site?.copyrightText}</span><Link href="/admin" data-testid="link-admin" className="shrink-0 hover:text-primary">Staff login</Link></div></div>
      </footer>
      {/* Mobile Sticky Bottom App Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-card/95 backdrop-blur border-t px-2 py-1.5 grid grid-cols-4 gap-1 shadow-[0_-4px_20px_rgba(0,0,0,0.06)]">
        <Link href="/" className={cn("flex flex-col items-center justify-center py-1 rounded-xl text-[11px] font-medium", loc === "/" ? "text-primary bg-primary/10" : "text-muted-foreground")}>
          <HomeIcon className="h-4 w-4 mb-0.5" />
          Home
        </Link>
        <Link href="/menu" className={cn("flex flex-col items-center justify-center py-1 rounded-xl text-[11px] font-medium", loc.startsWith("/menu") ? "text-primary bg-primary/10" : "text-muted-foreground")}>
          <UtensilsCrossed className="h-4 w-4 mb-0.5" />
          Menu
        </Link>
        <button onClick={() => setCartOpen(true)} className="relative flex flex-col items-center justify-center py-1 rounded-xl text-[11px] font-medium text-muted-foreground">
          <div className="relative">
            <ShoppingBag className="h-4 w-4 mb-0.5" />
            {count > 0 && <span className="absolute -top-1.5 -right-2.5 h-4 min-w-4 px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-bold grid place-items-center">{count}</span>}
          </div>
          Cart
        </button>
        <Link href="/track" className={cn("flex flex-col items-center justify-center py-1 rounded-xl text-[11px] font-medium", loc.startsWith("/track") ? "text-primary bg-primary/10" : "text-muted-foreground")}>
          <TrackIcon className="h-4 w-4 mb-0.5" />
          Track
        </Link>
      </nav>

      <BranchPicker />
      <CartDrawer />
    </div>
  );
}

export function PageHead({ eyebrow, title, sub }: { eyebrow: string; title: string; sub?: string }) {
  return (
    <section className="relative overflow-hidden border-b bg-[radial-gradient(ellipse_at_top,hsl(39_78%_88%),transparent_70%)]">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:py-16 text-center">
        <p className="rise text-[11px] sm:text-xs uppercase tracking-[0.3em] text-primary">{eyebrow}</p>
        <h1 className="rise font-display text-3xl sm:text-6xl mt-1.5 sm:mt-3" style={{ animationDelay: "80ms" }}>{title}</h1>
        {sub && <p className="rise mt-2 sm:mt-4 text-xs sm:text-base text-muted-foreground max-w-xl mx-auto line-clamp-2 sm:line-clamp-none" style={{ animationDelay: "160ms" }}>{sub}</p>}
        <div className="gold-rule w-28 sm:w-40 mx-auto mt-3 sm:mt-6" />
      </div>
    </section>
  );
}
