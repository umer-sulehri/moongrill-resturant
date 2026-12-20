import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListPromotions, getListPromotionsQueryKey, useCreatePromotion, useUpdatePromotion, useDeletePromotion,
  useListHeroSlides, getListHeroSlidesQueryKey, useCreateHeroSlide, useUpdateHeroSlide, useDeleteHeroSlide,
  useListTestimonials, getListTestimonialsQueryKey, useUpdateTestimonial,
  useGetHomepageContent, getGetHomepageContentQueryKey, useUpdateWebsiteSettings, useListBranches,
  type PromotionInput, type HeroSlideInput, type WebsiteSettingsUpdate,
} from "@workspace/api-client-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, Pencil, Trash2, Star } from "lucide-react";
import { AdminLayout, Panel } from "@/components/admin-layout";
import { img, pkr, errMsg } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

function useErr() {
  const { toast } = useToast();
  return (e: unknown) => toast({ title: "Not saved", description: errMsg(e), variant: "destructive" });
}

function Promotions() {
  const { data, isLoading } = useListPromotions();
  const { data: branches } = useListBranches();
  const qc = useQueryClient(); const err = useErr(); const { toast } = useToast();
  const c = useCreatePromotion(), u = useUpdatePromotion(), del = useDeletePromotion();
  const [d, setD] = useState<(PromotionInput & { id?: number }) | null>(null);
  const inv = () => qc.invalidateQueries({ queryKey: getListPromotionsQueryKey() });
  function save() {
    if (!d) return;
    if (!d.code || !d.title) return void toast({ title: "Type the code and the title", variant: "destructive" });
    const { id, code, ...rest } = d;
    const body = { ...rest, discountValue: Number(rest.discountValue), minOrderAmount: Number(rest.minOrderAmount ?? 0), maxDiscountAmount: rest.maxDiscountAmount ? Number(rest.maxDiscountAmount) : null, usageLimit: rest.usageLimit ? Number(rest.usageLimit) : null };
    const o = { onSuccess: () => { inv(); setD(null); toast({ title: "Coupon saved" }); }, onError: err };
    if (id) u.mutate({ id, data: body }, o); else c.mutate({ data: { code: code.toUpperCase(), ...body } }, o);
  }
  return (
    <Panel title="Coupons" action={<Button size="sm" onClick={() => setD({ code: "", title: "", discountType: "percentage", discountValue: 10, minOrderAmount: 0, isActive: true })} data-testid="button-new-promo"><Plus className="h-4 w-4 mr-1" />Coupon</Button>}>
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3 p-4">
        {isLoading && <Skeleton className="h-28" />}
        {data?.map((p) => (
          <div key={p.id} className={cn("rounded-lg border-2 border-dashed p-4", p.isActive ? "border-accent bg-accent/5" : "opacity-60")} data-testid={`card-promo-${p.id}`}>
            <div className="flex justify-between"><span className="font-mono font-bold text-lg">{p.code}</span><Switch aria-label={`Coupon ${p.code} on`} checked={p.isActive} onCheckedChange={(v) => u.mutate({ id: p.id, data: { isActive: v } }, { onSuccess: inv, onError: err })} /></div>
            <p className="font-medium">{p.title}</p>
            <p className="text-xs text-muted-foreground">{p.discountType === "percentage" ? `${p.discountValue}% off` : `${pkr(p.discountValue)} off`} · orders from {pkr(p.minOrderAmount)}{p.maxDiscountAmount ? ` · up to ${pkr(p.maxDiscountAmount)}` : ""}</p>
            <p className="text-xs text-muted-foreground">Used {p.usedCount}{p.usageLimit ? ` / ${p.usageLimit}` : ""} · {branches?.find((b) => b.id === p.branchId)?.name ?? "All branches"}</p>
            <div className="mt-2 flex gap-1"><Button size="sm" variant="ghost" aria-label={`Edit ${p.code}`} onClick={() => setD({ ...p })}><Pencil className="h-3.5 w-3.5" /></Button><Button size="sm" variant="ghost" aria-label="Delete" className="text-destructive" onClick={() => confirm(`Delete ${p.code}?`) && del.mutate({ id: p.id }, { onSuccess: inv, onError: err })}><Trash2 className="h-3.5 w-3.5" /></Button></div>
          </div>
        ))}
      </div>
      <Dialog open={!!d} onOpenChange={(v) => !v && setD(null)}>
        <DialogContent className="bg-card"><DialogTitle>{d?.id ? "Edit coupon" : "New coupon"}</DialogTitle>{d && <div className="grid grid-cols-2 gap-3">
          <div><Label>Code *</Label><Input value={d.code} disabled={!!d.id} onChange={(e) => setD({ ...d, code: e.target.value.toUpperCase() })} data-testid="input-promo-code" /></div>
          <div><Label htmlFor="promo-title">Title *</Label><Input id="promo-title" placeholder="e.g. Weekend offer" value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} /></div>
          <div className="col-span-2"><Label>Description</Label><Input value={d.description ?? ""} onChange={(e) => setD({ ...d, description: e.target.value })} /></div>
          <div><Label>Type</Label><select value={d.discountType} onChange={(e) => setD({ ...d, discountType: e.target.value as PromotionInput["discountType"] })} className="h-10 w-full rounded-md border bg-card px-2 text-sm"><option value="percentage">Percentage</option><option value="fixed">Fixed (Rs.)</option></select></div>
          <div><Label>{d.discountType === "percentage" ? "How much off (%)" : "How much off (Rs.)"}</Label><Input type="number" value={d.discountValue} onChange={(e) => setD({ ...d, discountValue: Number(e.target.value) })} /></div>
          <div><Label>Smallest order (Rs.)</Label><Input type="number" value={d.minOrderAmount ?? 0} onChange={(e) => setD({ ...d, minOrderAmount: Number(e.target.value) })} /></div>
          <div><Label>Biggest discount (Rs.)</Label><Input type="number" value={d.maxDiscountAmount ?? ""} onChange={(e) => setD({ ...d, maxDiscountAmount: e.target.value ? Number(e.target.value) : null })} /></div>
          <div><Label>How many times it can be used</Label><Input type="number" value={d.usageLimit ?? ""} onChange={(e) => setD({ ...d, usageLimit: e.target.value ? Number(e.target.value) : null })} /></div>
          <div><Label>Branch</Label><select value={d.branchId ?? ""} onChange={(e) => setD({ ...d, branchId: e.target.value ? Number(e.target.value) : null })} className="h-10 w-full rounded-md border bg-card px-2 text-sm"><option value="">All branches</option>{branches?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
          <Button className="col-span-2" disabled={c.isPending || u.isPending} onClick={save} data-testid="button-save-promo">Save</Button>
        </div>}</DialogContent>
      </Dialog>
    </Panel>
  );
}

function HeroSlides() {
  const { data, isLoading } = useListHeroSlides();
  const qc = useQueryClient(); const err = useErr(); const { toast } = useToast();
  const c = useCreateHeroSlide(), u = useUpdateHeroSlide(), del = useDeleteHeroSlide();
  const [d, setD] = useState<(HeroSlideInput & { id?: number }) | null>(null);
  const inv = () => { qc.invalidateQueries({ queryKey: getListHeroSlidesQueryKey() }); qc.invalidateQueries({ queryKey: getGetHomepageContentQueryKey() }); };
  function save() {
    if (!d) return;
    const { id, ...body } = d;
    const o = { onSuccess: () => { inv(); setD(null); toast({ title: "Banner saved" }); }, onError: err };
    if (id) u.mutate({ id, data: { ...body, sortOrder: Number(body.sortOrder ?? 0) } }, o); else c.mutate({ data: { ...body, sortOrder: Number(body.sortOrder ?? 0) } }, o);
  }
  return (
    <Panel title="Home page banners" action={<Button size="sm" onClick={() => setD({ eyebrow: "", title: "", subtitle: "", ctaLabel: "Order now", ctaHref: "/menu", imageUrl: "/images/hero-karahi.jpg", sortOrder: (data?.length ?? 0) + 1, isActive: true })} data-testid="button-new-slide"><Plus className="h-4 w-4 mr-1" />Slide</Button>}>
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3 p-4">
        {isLoading && <Skeleton className="h-40" />}
        {data?.sort((a, b) => a.sortOrder - b.sortOrder).map((s) => (
          <div key={s.id} className="rounded-lg border overflow-hidden" data-testid={`card-slide-${s.id}`}>
            <img src={img(s.imageUrl)} alt="" className="h-28 w-full object-cover" />
            <div className="p-3"><p className="text-[10px] uppercase tracking-widest text-primary">{s.eyebrow}</p><p className="font-display text-lg leading-tight">{s.title}</p>
              <div className="flex items-center justify-between mt-2"><label className="flex items-center gap-2 text-xs"><Switch checked={s.isActive} onCheckedChange={(v) => u.mutate({ id: s.id, data: { isActive: v } }, { onSuccess: inv, onError: err })} />Active · #{s.sortOrder}</label>
                <div><Button size="icon" aria-label="Edit" variant="ghost" onClick={() => setD({ ...s })}><Pencil className="h-4 w-4" /></Button><Button size="icon" aria-label="Delete" variant="ghost" className="text-destructive" onClick={() => confirm("Delete slide?") && del.mutate({ id: s.id }, { onSuccess: inv, onError: err })}><Trash2 className="h-4 w-4" /></Button></div></div></div>
          </div>
        ))}
      </div>
      <Dialog open={!!d} onOpenChange={(v) => !v && setD(null)}>
        <DialogContent className="bg-card"><DialogTitle>{d?.id ? "Edit slide" : "New slide"}</DialogTitle>{d && <div className="grid grid-cols-2 gap-3">
          {([["eyebrow", "Small heading"], ["title", "Title"], ["ctaLabel", "Button text"], ["ctaHref", "Button link"]] as const).map(([k, l]) => <div key={k}><Label>{l}</Label><Input value={d[k]} onChange={(e) => setD({ ...d, [k]: e.target.value })} data-testid={`input-slide-${k}`} /></div>)}
          <div className="col-span-2"><Label>Subtitle</Label><Textarea value={d.subtitle} onChange={(e) => setD({ ...d, subtitle: e.target.value })} /></div>
          <div><Label>Picture</Label><Input value={d.imageUrl} onChange={(e) => setD({ ...d, imageUrl: e.target.value })} /></div>
          <div><Label>Place in the row</Label><Input type="number" value={d.sortOrder ?? 0} onChange={(e) => setD({ ...d, sortOrder: Number(e.target.value) })} /></div>
          <Button className="col-span-2" disabled={!d.title || c.isPending || u.isPending} onClick={save} data-testid="button-save-slide">{d.title ? "Save" : "Type a title"}</Button>
        </div>}</DialogContent>
      </Dialog>
    </Panel>
  );
}

function Testimonials() {
  const { data, isLoading } = useListTestimonials();
  const qc = useQueryClient(); const err = useErr();
  const u = useUpdateTestimonial();
  const inv = () => { qc.invalidateQueries({ queryKey: getListTestimonialsQueryKey() }); qc.invalidateQueries({ queryKey: getGetHomepageContentQueryKey() }); };
  const sorted = [...(data ?? [])].sort((a, b) => Number(a.isPublished) - Number(b.isPublished));
  return (
    <Panel title={`Reviews · ${data?.filter((t) => !t.isPublished).length ?? 0} awaiting approval`}>
      <div className="divide-y">
        {isLoading && <Skeleton className="h-32 m-4" />}
        {sorted.map((t) => (
          <div key={t.id} className="p-4 flex gap-4 items-start" data-testid={`row-testimonial-${t.id}`}>
            <div className="flex-1"><div className="flex gap-0.5">{Array.from({ length: 5 }).map((_, s) => <Star key={s} className={cn("h-3.5 w-3.5", s < t.rating ? "fill-accent text-accent" : "opacity-20")} />)}</div>
              <p className="mt-1">{t.reviewText}</p><p className="text-xs text-muted-foreground mt-1">{t.customerName}{t.roleOrBranch ? ` · ${t.roleOrBranch}` : ""}</p></div>
            {t.isPublished ? <Button size="sm" variant="outline" onClick={() => u.mutate({ id: t.id, data: { isPublished: false } }, { onSuccess: inv, onError: err })}>Hide</Button>
              : <Button size="sm" onClick={() => u.mutate({ id: t.id, data: { isPublished: true } }, { onSuccess: inv, onError: err })} data-testid={`button-approve-${t.id}`}>Show on website</Button>}
          </div>
        ))}
        {data?.length === 0 && <p className="p-10 text-center text-muted-foreground">No reviews yet.</p>}
      </div>
    </Panel>
  );
}

function Settings() {
  const { data, isLoading } = useGetHomepageContent();
  const qc = useQueryClient(); const err = useErr(); const { toast } = useToast();
  const u = useUpdateWebsiteSettings();
  const [s, setS] = useState<WebsiteSettingsUpdate | null>(null);
  useEffect(() => { if (data && !s) { const { id: _id, ...rest } = data.settings; void _id; setS(rest); } }, [data, s]);
  if (isLoading || !s) return <Skeleton className="h-96" />;
  const text = (k: keyof WebsiteSettingsUpdate, l: string, area?: boolean) => (
    <div key={k} className={area ? "md:col-span-2" : ""}><Label>{l}</Label>{area ? <Textarea rows={4} value={(s[k] as string) ?? ""} onChange={(e) => setS({ ...s, [k]: e.target.value })} /> : <Input value={(s[k] as string) ?? ""} onChange={(e) => setS({ ...s, [k]: e.target.value })} data-testid={`input-setting-${k}`} />}</div>
  );
  return (
    <Panel title="Website story and contact" action={<Button size="sm" disabled={u.isPending} onClick={() => u.mutate({ data: { ...s, specialDishPrice: s.specialDishPrice != null ? Number(s.specialDishPrice) : null, specialDishOriginalPrice: s.specialDishOriginalPrice != null ? Number(s.specialDishOriginalPrice) : null } }, { onSuccess: () => { qc.invalidateQueries({ queryKey: getGetHomepageContentQueryKey() }); toast({ title: "Website updated" }); }, onError: err })} data-testid="button-save-settings">{u.isPending ? "Saving..." : "Save changes"}</Button>}>
      <div className="p-5 grid md:grid-cols-2 gap-4">
        {text("restaurantName", "Restaurant name")}{text("tagline", "Tagline")}
        {text("storyTitle", "Story title")}{text("storySubtitle", "Story subtitle")}{text("storyBody", "Story body", true)}{text("storyImageUrl", "Story image URL")}
        {text("specialDishTitle", "Special dish title")}{text("specialDishSubtitle", "Special dish subtitle")}{text("specialDishDescription", "Special dish description", true)}{text("specialDishImageUrl", "Special dish image URL")}
        <div><Label>Special price</Label><Input type="number" value={s.specialDishPrice ?? ""} onChange={(e) => setS({ ...s, specialDishPrice: e.target.value ? Number(e.target.value) : null })} /></div>
        <div><Label>Original price</Label><Input type="number" value={s.specialDishOriginalPrice ?? ""} onChange={(e) => setS({ ...s, specialDishOriginalPrice: e.target.value ? Number(e.target.value) : null })} /></div>
        {text("instagramUrl", "Instagram URL")}{text("facebookUrl", "Facebook URL")}{text("whatsappNumber", "WhatsApp number")}{text("copyrightText", "Copyright")}{text("footerAbout", "Footer about", true)}
      </div>
    </Panel>
  );
}

export default function CMS() {
  return (
    <AdminLayout title="Website">
      <Tabs defaultValue="promos">
        <TabsList className="mb-4 bg-card border flex-wrap h-auto"><TabsTrigger value="promos">Coupons</TabsTrigger><TabsTrigger value="slides">Banners</TabsTrigger><TabsTrigger value="reviews">Reviews</TabsTrigger><TabsTrigger value="settings">Story and contact</TabsTrigger></TabsList>
        <TabsContent value="promos"><Promotions /></TabsContent>
        <TabsContent value="slides"><HeroSlides /></TabsContent>
        <TabsContent value="reviews"><Testimonials /></TabsContent>
        <TabsContent value="settings"><Settings /></TabsContent>
      </Tabs>
    </AdminLayout>
  );
}
