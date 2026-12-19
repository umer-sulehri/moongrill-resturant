import { useEffect, useState } from "react";
import { Link } from "wouter";
import {
  useGetHomepageContent,
  useGetBranchMenu,
  getGetBranchMenuQueryKey,
  useSubscribeNewsletter,
  type CustomerMenuItem,
} from "@workspace/api-client-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ArrowRight, Flame, Leaf, Award, Timer, Star, Quote, ChevronLeft, ChevronRight } from "lucide-react";
import { SiteLayout, useCurrentBranch } from "@/components/site-layout";
import { ItemCustomizer } from "@/components/item-customizer";
import { useStore } from "@/lib/store";
import { img, pkr, errMsg } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { DishImage } from "@/components/dish-image";

function Hero() {
  const { data, isLoading } = useGetHomepageContent();
  const slides = (data?.heroSlides ?? []).filter((s) => s.isActive).sort((a, b) => a.sortOrder - b.sortOrder);
  const [i, setI] = useState(0);
  useEffect(() => {
    if (slides.length < 2) return;
    const t = setInterval(() => setI((x) => (x + 1) % slides.length), 6500);
    return () => clearInterval(t);
  }, [slides.length]);
  if (isLoading) return <Skeleton className="h-[78dvh] rounded-none" />;
  const s = slides[i % Math.max(1, slides.length)];
  return (
    <section className="relative">
      <div className="mx-auto max-w-7xl px-4 pt-3 sm:pt-6 grid lg:grid-cols-[1fr_1.15fr] gap-5 lg:gap-8 items-center lg:min-h-[72dvh]">
        <div key={`t-${i}`} className="py-2 sm:py-6 lg:py-10 order-2 lg:order-1">
          <p className="rise text-[11px] sm:text-xs uppercase tracking-[0.3em] text-primary">{s?.eyebrow ?? "Moon Grill"}</p>
          <h1 className="rise font-display text-3xl sm:text-6xl lg:text-7xl leading-[0.98] mt-2 sm:mt-4" style={{ animationDelay: "90ms" }}>{s?.title ?? "Fire, patience, and a full moon."}</h1>
          <p className="rise mt-2.5 sm:mt-6 text-sm sm:text-lg text-muted-foreground max-w-md line-clamp-2 sm:line-clamp-none" style={{ animationDelay: "180ms" }}>{s?.subtitle ?? data?.settings.tagline}</p>
          <div className="rise mt-4 sm:mt-8 flex flex-wrap gap-2.5 sm:gap-3" style={{ animationDelay: "260ms" }}>
            <Link href={s?.ctaHref || "/menu"} data-testid="link-hero-cta" className="inline-flex h-10 sm:h-12 items-center gap-2 rounded-full bg-primary px-5 sm:px-7 text-sm sm:text-base text-primary-foreground hover:gap-3 transition-all">{s?.ctaLabel ?? "Order now"} <ArrowRight className="h-4 w-4" /></Link>
            <Link href="/reservations" className="inline-flex h-10 sm:h-12 items-center rounded-full border border-foreground/20 px-4 sm:px-7 text-sm sm:text-base hover:border-primary hover:text-primary transition-colors">Reserve a table</Link>
          </div>
          {slides.length > 1 && (
            <div className="mt-5 sm:mt-10 hidden sm:flex items-center gap-3">
              <button aria-label="Previous" data-testid="button-hero-prev" onClick={() => setI((x) => (x - 1 + slides.length) % slides.length)} className="h-9 w-9 rounded-full border grid place-items-center hover:border-primary"><ChevronLeft className="h-4 w-4" /></button>
              {slides.map((_, k) => <button key={k} aria-label={`Slide ${k + 1}`} onClick={() => setI(k)} className={cn("h-1 rounded-full transition-all", k === i ? "w-10 bg-primary" : "w-4 bg-foreground/20")} />)}
              <button aria-label="Next" data-testid="button-hero-next" onClick={() => setI((x) => (x + 1) % slides.length)} className="h-9 w-9 rounded-full border grid place-items-center hover:border-primary"><ChevronRight className="h-4 w-4" /></button>
            </div>
          )}
        </div>
        <div className="order-1 lg:order-2 relative h-48 sm:h-72 lg:h-[68dvh] rounded-2xl sm:rounded-[2rem] overflow-hidden shadow-xl shadow-[hsl(16_70%_45%/0.15)]">
          <img key={`i-${i}`} src={img(s?.imageUrl, "/images/brand-bbq-feast.jpg")} alt={s?.title ?? ""} className="kenburns absolute inset-0 h-full w-full object-cover" />
          <div className="absolute left-3 bottom-3 sm:left-5 sm:bottom-5 rounded-xl sm:rounded-2xl bg-card/90 backdrop-blur px-3 py-2 sm:px-4 sm:py-3 shadow-lg">
            <p className="text-[9px] sm:text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Over live coals</p>
            <p className="font-display text-base sm:text-xl leading-tight">Every order, cooked to call</p>
          </div>
        </div>
      </div>
    </section>
  );
}

function useBranchMenu() {
  const { branchId } = useStore();
  const p = { branchId: branchId ?? 0 };
  return useGetBranchMenu(p, { query: { enabled: !!branchId, queryKey: getGetBranchMenuQueryKey(p) } });
}

function Categories() {
  const { data, isLoading } = useBranchMenu();
  const cats = (data?.categories ?? []).filter((c) => c.isPublished).sort((a, b) => a.sortOrder - b.sortOrder);
  return (
    <section className="mx-auto max-w-7xl px-4 mt-8 sm:mt-16 lg:mt-20">
      <div className="flex items-end justify-between gap-4 mb-4 sm:mb-6">
        <div><p className="text-[11px] sm:text-xs uppercase tracking-[0.28em] text-primary">Explore Menu</p><h2 className="font-display text-2xl sm:text-4xl lg:text-5xl mt-1">Browse by category</h2></div>
        <Link href="/menu" className="inline-flex items-center gap-1 text-xs sm:text-sm font-medium text-primary hover:gap-2 transition-all">Full menu <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" /></Link>
      </div>
      <div className="flex gap-3 sm:gap-4 overflow-x-auto no-scrollbar pb-2 snap-x">
        {isLoading && [0, 1, 2, 3, 4].map((k) => <Skeleton key={k} className="h-32 sm:h-52 w-32 sm:w-48 shrink-0 rounded-2xl" />)}
        {cats.map((c, k) => {
           return (
            <Link key={c.id} href={`/menu?cat=${c.id}`} data-testid={`link-category-${c.id}`} style={{ animationDelay: `${k * 60}ms` }}
              className="rise group snap-start shrink-0 w-32 sm:w-48">
              <div className="h-28 sm:h-48 rounded-2xl overflow-hidden relative bg-secondary">
                <DishImage url={c.imageUrl} name={c.name} className="h-full w-full transition-transform duration-700 group-hover:scale-110" />
                <div className="absolute inset-0 bg-gradient-to-t from-[hsl(22_28%_10%/0.7)] via-transparent" />
                <p className="absolute bottom-2.5 left-3 right-3 font-display text-base sm:text-xl leading-tight text-[hsl(40_60%_98%)]">{c.name}</p>
              </div>
              <p className="mt-1.5 text-[11px] sm:text-xs text-muted-foreground">{data?.items.filter((it) => it.categoryId === c.id).length ?? 0} dishes</p>
            </Link>
          );
        })}
        {!isLoading && cats.length === 0 && <p className="text-sm text-muted-foreground">Select a branch to explore its menu.</p>}
      </div>
    </section>
  );
}

function Story() {
  const { data } = useGetHomepageContent();
  const { branches } = useCurrentBranch();
  const s = data?.settings;
  return (
    <section className="mx-auto max-w-7xl px-4 mt-28 grid lg:grid-cols-2 gap-12 items-center">
      <div className="relative">
        <img src={img(s?.storyImageUrl, "/images/story-dining.jpg")} alt="Dining room" className="rounded-[2rem] w-full h-[460px] object-cover" />
        <div className="absolute -bottom-6 -right-2 sm:-right-6 bg-primary text-primary-foreground rounded-2xl px-6 py-5 shadow-xl">
          <p className="font-display text-4xl">{branches.length || ""}</p><p className="text-xs uppercase tracking-widest opacity-80">{branches.length === 1 ? "branch" : "branches, one recipe book"}</p>
        </div>
      </div>
      <div>
        <p className="text-xs uppercase tracking-[0.3em] text-primary">{s?.storySubtitle ?? "Our story"}</p>
        <h2 className="font-display text-4xl sm:text-5xl mt-3 leading-tight">{s?.storyTitle ?? "Born beside the coals"}</h2>
        <div className="gold-rule w-24 my-6" />
        <p className="text-muted-foreground leading-relaxed whitespace-pre-line">{s?.storyBody}</p>
        <Link href="/about" className="mt-8 inline-flex items-center gap-2 text-primary hover:gap-3 transition-all">Read our heritage <ArrowRight className="h-4 w-4" /></Link>
      </div>
    </section>
  );
}

function Special() {
  const { data } = useGetHomepageContent();
  const s = data?.settings;
  if (!s) return null;
  return (
    <section className="mt-28 bg-[hsl(38_55%_90%)]">
      <div className="mx-auto max-w-7xl px-4 py-20 grid lg:grid-cols-[1.1fr_1fr] gap-12 items-center">
        <div className="order-2 lg:order-1">
          <p className="text-xs uppercase tracking-[0.3em] text-primary">{s.specialDishSubtitle}</p>
          <h2 className="font-display text-5xl sm:text-6xl mt-3">{s.specialDishTitle}</h2>
          <p className="mt-5 text-muted-foreground leading-relaxed max-w-lg">{s.specialDishDescription}</p>
          <div className="mt-6 flex items-baseline gap-3">
            {s.specialDishPrice != null && <span className="font-display text-4xl text-primary">{pkr(s.specialDishPrice)}</span>}
            {s.specialDishOriginalPrice != null && <span className="text-muted-foreground line-through">{pkr(s.specialDishOriginalPrice)}</span>}
          </div>
          <Link href="/menu" className="mt-8 inline-flex h-12 items-center gap-2 rounded-full bg-foreground text-background px-7 hover:bg-primary transition-colors" data-testid="link-special-order">Order the special <ArrowRight className="h-4 w-4" /></Link>
        </div>
        <div className="order-1 lg:order-2 relative">
          <div className="absolute inset-6 rounded-full bg-accent/30 blur-3xl" />
          <img src={img(s.specialDishImageUrl, "/images/dish-mutton-karahi.jpg")} alt={s.specialDishTitle} className="relative aspect-square w-full max-w-md mx-auto rounded-full object-cover shadow-2xl ring-8 ring-card" />
        </div>
      </div>
    </section>
  );
}

function MenuPreview() {
  const { data, isLoading } = useBranchMenu();
  const { branch } = useCurrentBranch();
  const { addLine, branchId, setCartOpen } = useStore();
  const { toast } = useToast();
  const [open, setOpen] = useState<CustomerMenuItem | null>(null);
  const items = (data?.items ?? []).filter((i) => i.isAvailable).sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured) || Number(!!b.imageUrl) - Number(!!a.imageUrl) || Number(b.isPopular) - Number(a.isPopular)).slice(0, 8);
  return (
    <section className="mx-auto max-w-7xl px-4 mt-10 sm:mt-20">
      <div className="flex items-end justify-between gap-4 mb-5 sm:mb-8">
        <div>
          <p className="text-[11px] sm:text-xs uppercase tracking-[0.28em] text-primary">Order Now · {branch?.name ?? "Moon Grill"}</p>
          <h2 className="font-display text-2xl sm:text-4xl lg:text-5xl mt-1">House specials</h2>
        </div>
        <Link href="/menu" className="inline-flex items-center gap-1 text-xs sm:text-sm font-medium text-primary hover:gap-2 transition-all">See all <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" /></Link>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-x-10 sm:gap-y-2">
        {isLoading && [0, 1, 2, 3].map((k) => <Skeleton key={k} className="h-20 rounded-xl" />)}
        {items.map((it) => (
          <button key={it.id} onClick={() => setOpen(it)} data-testid={`button-preview-${it.id}`} className="group w-full min-w-0 flex items-center gap-3.5 text-left p-2.5 sm:p-0 sm:py-4 rounded-xl sm:rounded-none border sm:border-0 sm:border-b sm:border-dashed bg-card sm:bg-transparent">
            <DishImage url={it.imageUrl} name={it.name} hint={it.categoryName} className="h-16 w-16 rounded-xl sm:rounded-full ring-2 ring-accent/40 group-hover:ring-primary transition shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-display text-lg sm:text-xl truncate group-hover:text-primary transition-colors">{it.name}</span>
                <span className="hidden sm:inline flex-1 border-b border-dotted border-foreground/25 translate-y-[-4px]" />
                <span className="font-semibold text-sm sm:text-base text-primary whitespace-nowrap">{it.variants.length > 1 && <span className="text-xs font-normal text-muted-foreground">from </span>}{pkr(it.variants.length ? Math.min(...it.variants.map((v) => v.price)) : it.price)}</span>
              </div>
              <p className="text-xs sm:text-sm text-muted-foreground line-clamp-1 mt-0.5">{it.description}</p>
            </div>
          </button>
        ))}
      </div>
      <div className="text-center mt-6 sm:mt-10"><Link href="/menu" className="inline-flex h-10 sm:h-11 items-center gap-2 rounded-full bg-primary sm:bg-transparent text-primary-foreground sm:text-primary border border-primary px-6 text-sm font-medium sm:hover:bg-primary sm:hover:text-primary-foreground transition-colors">See the full menu <ArrowRight className="h-4 w-4" /></Link></div>
      <ItemCustomizer item={open} open={!!open} onOpenChange={(v) => !v && setOpen(null)} onAdd={(l) => {
        if (!branchId) return;
        addLine({ ...l, branchId });
        toast({ title: "Added to your order", description: `${l.quantity} x ${l.name}` });
        setCartOpen(true);
      }} />
    </section>
  );
}

function Testimonials() {
  const { data } = useGetHomepageContent();
  const t = (data?.testimonials ?? []).filter((x) => x.isPublished);
  if (!t.length) return null;
  return (
    <section className="mx-auto max-w-7xl px-4 mt-28">
      <p className="text-xs uppercase tracking-[0.3em] text-primary text-center">Overheard at the table</p>
      <h2 className="font-display text-4xl sm:text-5xl mt-2 text-center">Guests, in their words</h2>
      <div className="mt-10 columns-1 md:columns-2 lg:columns-3 gap-5 [&>*]:mb-5">
        {t.map((x, k) => (
          <figure key={x.id} className={cn("break-inside-avoid rounded-2xl border p-6", k % 3 === 1 ? "bg-primary text-primary-foreground border-primary" : "bg-card")}>
            <Quote className="h-6 w-6 opacity-50" />
            <blockquote className="mt-3 leading-relaxed">{x.reviewText}</blockquote>
            <div className="mt-4 flex">{Array.from({ length: 5 }).map((_, s) => <Star key={s} className={cn("h-4 w-4", s < x.rating ? "fill-accent text-accent" : "opacity-30")} />)}</div>
            <figcaption className="mt-2 text-sm font-semibold">{x.customerName}<span className="font-normal opacity-70"> · {x.roleOrBranch}</span></figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

const STRENGTHS = [
  { icon: Flame, t: "Real charcoal", d: "Every tikka and seekh is turned by hand over lump charcoal — never gas." },
  { icon: Leaf, t: "Market-fresh", d: "Mutton and chicken bought each morning from farms around Narowal." },
  { icon: Award, t: "Two kitchens, one standard", d: "Zafarwal and Jassar cook from the same spice blends and recipes." },
  { icon: Timer, t: "On time, hot", d: "Live tracking from the pass to your door, with honest prep estimates." },
];

function Strengths() {
  return (
    <section className="mx-auto max-w-7xl px-4 mt-28 grid md:grid-cols-[1fr_2fr] gap-10">
      <div>
        <p className="text-xs uppercase tracking-[0.3em] text-primary">Why guests return</p>
        <h2 className="font-display text-4xl sm:text-5xl mt-2">What the fire teaches us</h2>
      </div>
      <div className="grid sm:grid-cols-2 gap-px bg-border rounded-2xl overflow-hidden border">
        {STRENGTHS.map((s) => (
          <div key={s.t} className="bg-card p-7 group hover:bg-secondary/50 transition-colors">
            <s.icon className="h-7 w-7 text-primary group-hover:scale-110 transition-transform" />
            <h3 className="font-display text-2xl mt-4">{s.t}</h3>
            <p className="text-sm text-muted-foreground mt-2">{s.d}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function Events() {
  const { data } = useGetHomepageContent();
  const ev = data?.events ?? [];
  if (!ev.length) return null;
  return (
    <section className="mx-auto max-w-7xl px-4 mt-28">
      <p className="text-xs uppercase tracking-[0.3em] text-primary">Events & news</p>
      <h2 className="font-display text-4xl sm:text-5xl mt-2">Happening at Moon Grill</h2>
      <div className="mt-10 grid md:grid-cols-[1.4fr_1fr] gap-6">
        {ev.slice(0, 3).map((e, k) => (
          <article key={e.id} className={cn("group rounded-2xl overflow-hidden border bg-card", k === 0 && "md:row-span-2")}>
            <div className={cn("overflow-hidden", k === 0 ? "h-80" : "h-40")}><img src={img(e.imageUrl)} alt="" className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-700" /></div>
            <div className="p-6">
              <p className="text-xs uppercase tracking-widest text-primary">{e.categoryLabel} · {e.eventDate}</p>
              <h3 className="font-display text-2xl mt-2">{e.title}</h3>
              <p className="text-sm text-muted-foreground mt-2">{e.description}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function Newsletter() {
  const [email, setEmail] = useState("");
  const sub = useSubscribeNewsletter();
  const { toast } = useToast();
  return (
    <section className="mx-auto max-w-7xl px-4 mt-28">
      <div className="rounded-[2rem] bg-primary text-primary-foreground p-10 sm:p-14 grid md:grid-cols-2 gap-8 items-center relative overflow-hidden">
        <div className="absolute -right-20 -top-20 h-72 w-72 rounded-full bg-accent/30 blur-2xl" />
        <div className="relative"><h2 className="font-display text-4xl sm:text-5xl">First to know when the grill gets new tricks.</h2><p className="mt-3 opacity-80">Seasonal specials, Friday platters, and branch openings. No spam.</p></div>
        <form className="relative flex gap-2" onSubmit={(e) => {
          e.preventDefault();
          sub.mutate({ data: { email } }, {
            onSuccess: (r) => { toast({ title: r.subscribed ? "You're on the list" : "Noted", description: r.message }); setEmail(""); },
            onError: (er) => toast({ title: "Could not subscribe", description: errMsg(er), variant: "destructive" }),
          });
        }}>
          <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@email.com" data-testid="input-newsletter" className="h-12 rounded-full bg-card text-foreground border-0" />
          <Button type="submit" disabled={sub.isPending} data-testid="button-subscribe" className="h-12 rounded-full bg-foreground text-background hover:bg-foreground/90 px-6">{sub.isPending ? "..." : "Subscribe"}</Button>
        </form>
      </div>
    </section>
  );
}

function BrandShowcase() {
  const cards = [
    {
      img: "/images/brand-bbq-feast.jpg",
      eyebrow: "Charcoal & Copper",
      title: "Signature Family Feasts",
      desc: "Mutton karahi, seekh kababs, chicken tikka, and fresh tandoori naan served steaming from our live charcoal grill.",
      href: "/menu",
      cta: "Explore BBQ & Karahi",
    },
    {
      img: "/images/brand-takeaway-box.jpg",
      eyebrow: "Branded Delivery & Takeaway",
      title: "Packed Hot, Delivered Fresh",
      desc: "Sealed Moon Grill thermal packaging keeps every platter, karahi, and naan crisp from Zafarwal and Jassar to your table.",
      href: "/menu",
      cta: "Order Takeaway",
    },
    {
      img: "/images/brand-family-dining.jpg",
      eyebrow: "Family Hospitality",
      title: "Dine-In With Warmth",
      desc: "Sizzling prime steaks, golden pistachio Turkish kunafa, and welcoming family seating across both branches.",
      href: "/reservations",
      cta: "Reserve a Table",
    },
  ];
  return (
    <section className="mx-auto max-w-7xl px-4 mt-14 sm:mt-24">
      <div className="flex items-end justify-between gap-4 mb-5 sm:mb-8">
        <div>
          <p className="text-[11px] sm:text-xs uppercase tracking-[0.28em] text-primary">Moon Grill Family Restaurant</p>
          <h2 className="font-display text-2xl sm:text-4xl lg:text-5xl mt-1">Crafted for the table & takeaway</h2>
        </div>
        <Link href="/menu" className="hidden sm:inline-flex items-center gap-1 text-sm text-primary hover:gap-2 transition-all">
          Order online <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
      <div className="flex md:grid md:grid-cols-3 gap-4 sm:gap-6 overflow-x-auto no-scrollbar snap-x pb-2">
        {cards.map((c) => (
          <article key={c.title} className="group snap-start shrink-0 w-[82vw] sm:w-[320px] md:w-auto rounded-2xl overflow-hidden border bg-card flex flex-col">
            <div className="h-48 sm:h-64 overflow-hidden bg-secondary">
              <img src={c.img} alt={c.title} className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-700" />
            </div>
            <div className="p-4 sm:p-6 flex-1 flex flex-col">
              <p className="text-[10px] sm:text-[11px] uppercase tracking-[0.25em] text-primary font-medium">{c.eyebrow}</p>
              <h3 className="font-display text-xl sm:text-2xl mt-1.5">{c.title}</h3>
              <p className="text-xs sm:text-sm text-muted-foreground mt-1.5 flex-1">{c.desc}</p>
              <Link href={c.href} className="mt-3 sm:mt-4 inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-primary hover:gap-2.5 transition-all">
                {c.cta} <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export default function Home() {
  return (
    <SiteLayout>
      <Hero />
      <Categories />
      <MenuPreview />
      <BrandShowcase />
      <Story />
      <Special />
      <Strengths />
      <Testimonials />
      <Events />
      <Newsletter />
    </SiteLayout>
  );
}
