import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useListCategories, getListCategoriesQueryKey, useCreateCategory, useUpdateCategory, useDeleteCategory,
  useListMenuItems, getListMenuItemsQueryKey, useCreateMenuItem, useUpdateMenuItem, useDeleteMenuItem,
  useListAddonGroups, getListAddonGroupsQueryKey, useCreateAddonGroup, useUpdateAddonGroup, useDeleteAddonGroup,
  useListBranches, getGetBranchMenuQueryKey,
  type MenuCategory, type AdminMenuItem, type AddonGroup, type MenuItemInput, type AddonGroupInput, type BranchItemSetting,
} from "@workspace/api-client-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, Pencil, Trash2, ArrowUp, ArrowDown, Upload, X } from "lucide-react";
import { AdminLayout, Panel } from "@/components/admin-layout";
import { useFileUpload } from "@/lib/upload";
import { opsApi } from "@/lib/ops-api";
import { pkr, slugify, errMsg } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { Field } from "@/components/field";
import { DishImage } from "@/components/dish-image";

const STATIONS = ["Grill", "Karahi & Desi", "Main Kitchen", "Fast Food", "Drinks & Desserts"];

const DEFAULT_CATEGORY_IMAGES = [
  { label: "Karahi & Desi", url: "/images/dish-mutton-karahi.jpg" },
  { label: "BBQ & Grill", url: "/images/dish-bbq-platter.jpg" },
  { label: "Steaks", url: "/images/dish-steak.jpg" },
  { label: "Burgers & Fast Food", url: "/images/dish-burger.jpg" },
  { label: "Desserts & Kunafa", url: "/images/dish-kunafa.jpg" },
];

function useInvalidate() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: getListCategoriesQueryKey() });
    qc.invalidateQueries({ queryKey: getListMenuItemsQueryKey() });
    qc.invalidateQueries({ queryKey: getListAddonGroupsQueryKey() });
    qc.invalidateQueries({ queryKey: getGetBranchMenuQueryKey() });
  };
}

function ImageField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { upload, uploading } = useFileUpload();
  const { toast } = useToast();
  return (
    <div className="flex gap-3 items-start">
      <DishImage url={value} name="" className="h-16 w-16 shrink-0 rounded-lg border" />
      <div className="flex-1 space-y-2">
        <Field label="Picture address (fills in when you upload)"><Input value={value} onChange={(e) => onChange(e.target.value)} placeholder="/images/dish.jpg or upload" /></Field>
        <label className="inline-flex items-center gap-1.5 text-xs text-primary cursor-pointer"><Upload className="h-3.5 w-3.5" />{uploading ? "Uploading..." : "Upload image"}
          <input type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { onChange(await upload(f)); } catch (er) { toast({ title: "Upload failed", description: errMsg(er), variant: "destructive" }); } }} />
        </label>
      </div>
    </div>
  );
}

/* ---------------- Categories ---------------- */
function Categories() {
  const { data, isLoading } = useListCategories();
  const inv = useInvalidate();
  const { toast } = useToast();
  const create = useCreateCategory(), update = useUpdateCategory(), del = useDeleteCategory();
  const [edit, setEdit] = useState<Partial<MenuCategory> | null>(null);
  const cats = [...(data ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
  const opts = { onSuccess: () => { inv(); setEdit(null); toast({ title: "Saved" }); }, onError: (e: unknown) => toast({ title: "Not saved", description: errMsg(e), variant: "destructive" }) };

  function move(i: number, d: number) {
    const a = cats[i], b = cats[i + d];
    if (!a || !b) return;
    update.mutate({ id: a.id, data: { sortOrder: b.sortOrder } }, { onSuccess: () => update.mutate({ id: b.id, data: { sortOrder: a.sortOrder === b.sortOrder ? a.sortOrder + d * -1 : a.sortOrder } }, { onSuccess: inv }) });
  }
  function save() {
    if (!edit?.name) return;
    const body = { name: edit.name, slug: edit.slug || slugify(edit.name), description: edit.description ?? null, imageUrl: edit.imageUrl || null, sortOrder: Number(edit.sortOrder ?? cats.length + 1), isPublished: edit.isPublished ?? true };
    if (edit.id) update.mutate({ id: edit.id, data: body }, opts); else create.mutate({ data: body }, opts);
  }
  return (
    <Panel title={`Categories (${cats.length})`} action={<Button size="sm" onClick={() => setEdit({ isPublished: true })} data-testid="button-new-category"><Plus className="h-4 w-4 mr-1" />New category</Button>}>
      <div className="divide-y">
        {isLoading && <Skeleton className="h-40 m-4" />}
        {cats.map((c, i) => (
          <div key={c.id} className="flex items-center gap-3 px-5 py-2.5" data-testid={`row-category-${c.id}`}>
            <div className="flex flex-col"><button onClick={() => move(i, -1)} disabled={i === 0} className="disabled:opacity-20"><ArrowUp className="h-3.5 w-3.5" /></button><button onClick={() => move(i, 1)} disabled={i === cats.length - 1} className="disabled:opacity-20"><ArrowDown className="h-3.5 w-3.5" /></button></div>
            <DishImage url={c.imageUrl} name={c.name} className="h-9 w-9 shrink-0 rounded" />
            <div className="flex-1"><p className="font-medium">{c.name}</p><p className="text-xs text-muted-foreground">/{c.slug} · order {c.sortOrder}</p></div>
            <Switch aria-label={`Show ${c.name} on the website`} checked={c.isPublished} onCheckedChange={(v) => update.mutate({ id: c.id, data: { isPublished: v } }, { onSuccess: inv, onError: (e) => toast({ title: "Not saved", description: errMsg(e), variant: "destructive" }) })} data-testid={`switch-cat-publish-${c.id}`} />
            <Button size="icon" aria-label="Edit" variant="ghost" onClick={() => setEdit(c)}><Pencil className="h-4 w-4" /></Button>
            <Button size="icon" aria-label="Delete" variant="ghost" className="text-destructive" onClick={() => confirm(`Delete ${c.name}?`) && del.mutate({ id: c.id }, { onSuccess: inv, onError: (e) => toast({ title: "Not saved", description: errMsg(e), variant: "destructive" }) })}><Trash2 className="h-4 w-4" /></Button>
          </div>
        ))}
      </div>
      <Dialog open={!!edit} onOpenChange={(v) => !v && setEdit(null)}>
        <DialogContent className="bg-card max-w-lg max-h-[90dvh] overflow-y-auto">
          <DialogTitle>{edit?.id ? "Edit category" : "New category"}</DialogTitle>
          {edit && <div className="space-y-3">
            <div><Label className="mb-1 block">Name *</Label><Input value={edit.name ?? ""} onChange={(e) => setEdit({ ...edit, name: e.target.value, slug: edit.id ? edit.slug : slugify(e.target.value) })} placeholder="e.g. Desi & Karahi" data-testid="input-cat-name" /></div>
            <div><Label className="mb-1 block">Web address (fills in by itself)</Label><Input value={edit.slug ?? ""} onChange={(e) => setEdit({ ...edit, slug: e.target.value })} placeholder="desi-karahi" /></div>
            <div><Label className="mb-1 block">Short description</Label><Textarea value={edit.description ?? ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} placeholder="Describe dishes in this category..." /></div>
            <div>
              <Label className="mb-1.5 block">Choose a picture</Label>
              <div className="grid grid-cols-5 gap-2 mb-3">
                {DEFAULT_CATEGORY_IMAGES.map((preset) => {
                  const active = edit.imageUrl === preset.url;
                  return (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() => setEdit({ ...edit, imageUrl: preset.url })}
                      className={cn(
                        "rounded-lg overflow-hidden border-2 text-left transition-all",
                        active ? "border-primary ring-2 ring-primary/30" : "border-border hover:border-primary/60",
                      )}
                    >
                      <img src={preset.url} alt={preset.label} className="h-12 w-full object-cover" />
                      <span className="block text-[9px] font-medium px-1 py-0.5 truncate bg-background">{preset.label}</span>
                    </button>
                  );
                })}
              </div>
              <Label className="mb-1 block">Or upload your own picture</Label>
              <ImageField value={edit.imageUrl ?? ""} onChange={(v) => setEdit({ ...edit, imageUrl: v })} />
            </div>
            <div className="flex items-center gap-4"><div><Label className="mb-1 block">Place in the list</Label><Input type="number" value={edit.sortOrder ?? ""} onChange={(e) => setEdit({ ...edit, sortOrder: Number(e.target.value) })} className="w-24" /></div>
              <label className="flex items-center gap-2 mt-5 text-sm"><Switch checked={edit.isPublished ?? true} onCheckedChange={(v) => setEdit({ ...edit, isPublished: v })} />Show on the website</label></div>
            <Button className="w-full" onClick={save} disabled={create.isPending || update.isPending} data-testid="button-save-category">Save</Button>
          </div>}
        </DialogContent>
      </Dialog>
    </Panel>
  );
}

/* ---------------- Products ---------------- */
type Draft = Omit<MenuItemInput, "variants"> & { id?: number; variants: { name: string; price: number; isAvailable?: boolean; sortOrder?: number }[] };

function Products() {
  const [cat, setCat] = useState<number | undefined>();
  const [q, setQ] = useState("");
  const params = { ...(cat ? { categoryId: cat } : {}), ...(q ? { search: q } : {}) };
  const { data, isLoading } = useListMenuItems(params, { query: { queryKey: getListMenuItemsQueryKey(params) } });
  const { data: cats } = useListCategories();
  const { data: groups } = useListAddonGroups();
  const { data: branches } = useListBranches();
  const inv = useInvalidate();
  const { toast } = useToast();
  const create = useCreateMenuItem(), update = useUpdateMenuItem(), del = useDeleteMenuItem();
  const [d, setD] = useState<Draft | null>(null);

  function openNew() {
    setD({ categoryId: cats?.[0]?.id ?? 0, name: "", slug: "", basePrice: 0, description: "", imageUrl: "", isPublished: true, isFeatured: false, isPopular: false, isNew: false, prepTimeMinutes: 15, kitchenStation: STATIONS[0], dietaryTags: [], allergens: [], variants: [], addonGroupIds: [], branchSettings: [] });
  }
  function openEdit(m: AdminMenuItem) {
    setD({ ...m, variants: m.variants.map((v) => ({ name: v.name, price: v.price, isAvailable: v.isAvailable, sortOrder: v.sortOrder })) });
  }
  function bs(branchId: number): BranchItemSetting {
    return d?.branchSettings?.find((s) => s.branchId === branchId) ?? { branchId, isAvailable: true, priceOverride: null, dineInEnabled: true, pickupEnabled: true, deliveryEnabled: true };
  }
  function setBs(branchId: number, patch: Partial<BranchItemSetting>) {
    if (!d) return;
    const cur = bs(branchId);
    setD({ ...d, branchSettings: [...(d.branchSettings ?? []).filter((s) => s.branchId !== branchId), { ...cur, ...patch }] });
  }
  function save() {
    if (!d || !d.name || !d.categoryId) { toast({ title: "Type the name and choose a category", variant: "destructive" }); return; }
    const { id, ...rest } = d;
    const body: MenuItemInput = { ...rest, slug: rest.slug || slugify(rest.name), basePrice: Number(rest.basePrice), compareAtPrice: rest.compareAtPrice ? Number(rest.compareAtPrice) : null, imageUrl: rest.imageUrl || null, variants: rest.variants.map((v, i) => ({ ...v, price: Number(v.price), sortOrder: i })) };
    const opts = { onSuccess: () => { inv(); setD(null); toast({ title: "Dish saved" }); }, onError: (e: unknown) => toast({ title: "Not saved", description: errMsg(e), variant: "destructive" }) };
    if (id) update.mutate({ id, data: body }, opts); else create.mutate({ data: body }, opts);
  }
  const catName = (id: number) => cats?.find((c) => c.id === id)?.name ?? "";

  return (
    <Panel title="Dishes" action={<Button size="sm" onClick={openNew} data-testid="button-new-product"><Plus className="h-4 w-4 mr-1" />New dish</Button>}>
      <div className="p-3 flex flex-wrap gap-2 border-b">
        <Field label="Find a dish"><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type its name" className="h-9 w-56" /></Field>
        <Field label="Category"><select value={cat ?? ""} onChange={(e) => setCat(e.target.value ? Number(e.target.value) : undefined)} className="block h-9 rounded-md border bg-card px-2 text-sm"><option value="">All categories</option>{cats?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-xs text-muted-foreground bg-secondary/40"><tr className="text-left"><th className="px-4 py-2 font-medium">Dish</th><th className="font-medium">Category</th><th className="font-medium">Price</th><th className="font-medium">Labels</th><th className="font-medium">On website</th><th /></tr></thead>
          <tbody className="divide-y">
            {isLoading && <tr><td colSpan={6}><Skeleton className="h-32 m-3" /></td></tr>}
            {data?.map((m) => (
              <tr key={m.id} data-testid={`row-product-${m.id}`}>
                <td className="px-4 py-2"><div className="flex items-center gap-3"><DishImage url={m.imageUrl} name={m.name} className="h-10 w-10 shrink-0 rounded" /><div><p className="font-medium">{m.name}</p><p className="text-[11px] text-muted-foreground">{m.kitchenStation} · {m.variants.length} variants · {m.addonGroupIds.length} add-on groups</p></div></div></td>
                <td className="text-xs">{catName(m.categoryId)}</td>
                <td className="tabular-nums">{m.variants.length ? m.variants.map((v) => `${v.name} ${pkr(v.price)}`).join(" / ") : pkr(m.basePrice)}</td>
                <td><div className="flex gap-1">{m.isFeatured && <span className="text-[10px] rounded bg-accent/40 px-1.5">House special</span>}{m.isPopular && <span className="text-[10px] rounded bg-secondary px-1.5">Popular</span>}{m.isNew && <span className="text-[10px] rounded bg-primary/15 text-primary px-1.5">New</span>}</div></td>
                <td><Switch aria-label={`Show ${m.name} on the website`} checked={m.isPublished} onCheckedChange={(v) => update.mutate({ id: m.id, data: { isPublished: v } }, { onSuccess: inv, onError: (e) => toast({ title: "Not saved", description: errMsg(e), variant: "destructive" }) })} /></td>
                <td className="pr-3 whitespace-nowrap"><Button size="icon" aria-label="Edit" variant="ghost" onClick={() => openEdit(m)} data-testid={`button-edit-product-${m.id}`}><Pencil className="h-4 w-4" /></Button><Button size="icon" aria-label="Delete" variant="ghost" className="text-destructive" onClick={() => confirm(`Delete ${m.name}?`) && del.mutate({ id: m.id }, { onSuccess: inv })}><Trash2 className="h-4 w-4" /></Button></td>
              </tr>
            ))}
            {data?.length === 0 && <tr><td colSpan={6} className="p-10 text-center text-muted-foreground">No dishes found.</td></tr>}
          </tbody>
        </table>
      </div>
      <Dialog open={!!d} onOpenChange={(v) => !v && setD(null)}>
        <DialogContent className="bg-card max-w-3xl max-h-[92dvh] overflow-y-auto">
          <DialogTitle>{d?.id ? "Edit dish" : "New dish"}</DialogTitle>
          {d && <div className="space-y-5">
            <div className="grid sm:grid-cols-2 gap-3">
              <div><Label>Name</Label><Input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value, slug: d.id ? d.slug : slugify(e.target.value) })} data-testid="input-product-name" /></div>
              <div><Label>Category</Label><select value={d.categoryId} onChange={(e) => setD({ ...d, categoryId: Number(e.target.value) })} className="h-10 w-full rounded-md border bg-card px-2 text-sm">{cats?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
              <div><Label>Price (Rs.)</Label><Input type="number" value={d.basePrice} onChange={(e) => setD({ ...d, basePrice: Number(e.target.value) })} data-testid="input-product-price" /></div>
              <div><Label>Old price, shown crossed out</Label><Input type="number" value={d.compareAtPrice ?? ""} onChange={(e) => setD({ ...d, compareAtPrice: e.target.value ? Number(e.target.value) : null })} /></div>
              <div><Label>Kitchen station</Label><select value={d.kitchenStation} onChange={(e) => setD({ ...d, kitchenStation: e.target.value })} className="h-10 w-full rounded-md border bg-card px-2 text-sm">{STATIONS.map((s) => <option key={s}>{s}</option>)}</select></div>
              <div><Label>Cooking time (minutes)</Label><Input type="number" value={d.prepTimeMinutes ?? 15} onChange={(e) => setD({ ...d, prepTimeMinutes: Number(e.target.value) })} /></div>
              <div className="sm:col-span-2"><Label>Description</Label><Textarea value={d.description ?? ""} onChange={(e) => setD({ ...d, description: e.target.value })} /></div>
              <div className="sm:col-span-2"><Label>Image</Label><ImageField value={d.imageUrl ?? ""} onChange={(v) => setD({ ...d, imageUrl: v })} /></div>
              <div><Label>Labels, e.g. Spicy (put a comma between)</Label><Input value={(d.dietaryTags ?? []).join(", ")} onChange={(e) => setD({ ...d, dietaryTags: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} /></div>
              <div><Label>Contains, e.g. Nuts (put a comma between)</Label><Input value={(d.allergens ?? []).join(", ")} onChange={(e) => setD({ ...d, allergens: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} /></div>
            </div>
            <div className="flex flex-wrap gap-5 text-sm">
              {(["isPublished", "isFeatured", "isPopular", "isNew"] as const).map((k) => <label key={k} className="flex items-center gap-2"><Switch checked={!!d[k]} onCheckedChange={(v) => setD({ ...d, [k]: v })} />{{ isPublished: "Show on website", isFeatured: "House special", isPopular: "Popular", isNew: "New" }[k]}</label>)}
            </div>
            <div>
              <div className="flex items-center justify-between"><Label>Sizes (e.g. Full / Half)</Label><Button size="sm" variant="outline" onClick={() => setD({ ...d, variants: [...d.variants, { name: "", price: 0, isAvailable: true }] })} data-testid="button-add-variant"><Plus className="h-3.5 w-3.5 mr-1" />Size</Button></div>
              <div className="mt-2 space-y-2">{d.variants.map((v, i) => (
                <div key={i} className="flex gap-2 items-end">
                  <Field label="Size name" className="flex-1"><Input value={v.name} placeholder="Full" onChange={(e) => setD({ ...d, variants: d.variants.map((x, j) => j === i ? { ...x, name: e.target.value } : x) })} /></Field>
                  <Field label="Price (Rs.)"><Input type="number" value={v.price} className="w-32" onChange={(e) => setD({ ...d, variants: d.variants.map((x, j) => j === i ? { ...x, price: Number(e.target.value) } : x) })} /></Field>
                  <Field label="On sale"><span className="flex h-9 items-center"><Switch checked={v.isAvailable ?? true} onCheckedChange={(c) => setD({ ...d, variants: d.variants.map((x, j) => j === i ? { ...x, isAvailable: c } : x) })} /></span></Field>
                  <Button size="icon" aria-label="Remove" variant="ghost" onClick={() => setD({ ...d, variants: d.variants.filter((_, j) => j !== i) })}><X className="h-4 w-4" /></Button>
                </div>
              ))}</div>
            </div>
            <div><Label>Extras and choices</Label>
              <div className="mt-2 flex flex-wrap gap-2">{groups?.map((g) => {
                const on = (d.addonGroupIds ?? []).includes(g.id);
                return <button key={g.id} type="button" onClick={() => setD({ ...d, addonGroupIds: on ? d.addonGroupIds!.filter((x) => x !== g.id) : [...(d.addonGroupIds ?? []), g.id] })} className={cn("rounded-full border px-3 py-1 text-xs", on ? "bg-primary text-primary-foreground border-primary" : "hover:border-primary")}>{g.name}</button>;
              })}</div>
            </div>
            <div><Label>Where it is sold, and a different price</Label>
              <div className="mt-2 rounded-lg border divide-y">{branches?.map((b) => {
                const s = bs(b.id);
                return (
                  <div key={b.id} className="p-3 flex flex-wrap items-center gap-4 text-xs">
                    <span className="font-medium text-sm w-full sm:w-auto sm:flex-1">{b.name}</span>
                    <label className="flex items-center gap-1.5"><Switch checked={s.isAvailable} onCheckedChange={(v) => setBs(b.id, { isAvailable: v })} />Available</label>
                    <label className="flex items-center gap-1.5"><Switch checked={s.dineInEnabled} onCheckedChange={(v) => setBs(b.id, { dineInEnabled: v })} />Dine</label>
                    <label className="flex items-center gap-1.5"><Switch checked={s.pickupEnabled} onCheckedChange={(v) => setBs(b.id, { pickupEnabled: v })} />Pickup</label>
                    <label className="flex items-center gap-1.5"><Switch checked={s.deliveryEnabled} onCheckedChange={(v) => setBs(b.id, { deliveryEnabled: v })} />Delivery</label>
                    <Field label="Other price here (Rs.)"><Input type="number" placeholder="Same price" value={s.priceOverride ?? ""} onChange={(e) => setBs(b.id, { priceOverride: e.target.value ? Number(e.target.value) : null })} className="h-8 w-32 text-xs" /></Field>
                  </div>
                );
              })}</div>
            </div>
            <Button className="w-full" onClick={save} disabled={create.isPending || update.isPending} data-testid="button-save-product">Save</Button>
          </div>}
        </DialogContent>
      </Dialog>
    </Panel>
  );
}

/* ---------------- Extras and choices ---------------- */
type GDraft = AddonGroupInput & { id?: number };
function AddonGroups() {
  const { data, isLoading } = useListAddonGroups();
  const inv = useInvalidate();
  const { toast } = useToast();
  const create = useCreateAddonGroup(), update = useUpdateAddonGroup(), del = useDeleteAddonGroup();
  const [g, setG] = useState<GDraft | null>(null);
  function openEdit(x: AddonGroup) { setG({ id: x.id, name: x.name, description: x.description, isRequired: x.isRequired, minSelect: x.minSelect, maxSelect: x.maxSelect, options: x.options.map((o) => ({ name: o.name, price: o.price, isAvailable: o.isAvailable, sortOrder: o.sortOrder })) }); }
  function save() {
    if (!g?.name) return;
    const { id, ...body } = g;
    const data = { ...body, minSelect: Number(body.minSelect), maxSelect: Number(body.maxSelect), options: body.options.map((o, i) => ({ ...o, price: Number(o.price), sortOrder: i })) };
    const opts = { onSuccess: () => { inv(); setG(null); toast({ title: "Saved" }); }, onError: (e: unknown) => toast({ title: "Not saved", description: errMsg(e), variant: "destructive" }) };
    if (id) update.mutate({ id, data }, opts); else create.mutate({ data }, opts);
  }
  return (
    <Panel title="Extras and choices" action={<Button size="sm" onClick={() => setG({ name: "", isRequired: false, minSelect: 0, maxSelect: 1, options: [] })} data-testid="button-new-addon"><Plus className="h-4 w-4 mr-1" />Group</Button>}>
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3 p-4">
        {isLoading && <Skeleton className="h-32" />}
        {data?.map((x) => (
          <div key={x.id} className="rounded-lg border p-4" data-testid={`card-addon-${x.id}`}>
            <div className="flex items-start justify-between"><div><p className="font-semibold">{x.name}</p><p className="text-xs text-muted-foreground">{x.isRequired ? "Required" : "Optional"} · min {x.minSelect} · max {x.maxSelect}</p></div>
              <div><Button size="icon" aria-label="Edit" variant="ghost" onClick={() => openEdit(x)}><Pencil className="h-4 w-4" /></Button><Button size="icon" aria-label="Delete" variant="ghost" className="text-destructive" onClick={() => confirm(`Delete ${x.name}?`) && del.mutate({ id: x.id }, { onSuccess: inv })}><Trash2 className="h-4 w-4" /></Button></div></div>
            <div className="mt-2 flex flex-wrap gap-1">{x.options.map((o) => <span key={o.id} className="text-[11px] rounded bg-secondary px-1.5 py-0.5">{o.name}{o.price ? ` +${o.price}` : ""}</span>)}</div>
          </div>
        ))}
      </div>
      <Dialog open={!!g} onOpenChange={(v) => !v && setG(null)}>
        <DialogContent className="bg-card max-h-[90dvh] overflow-y-auto">
          <DialogTitle>{g?.id ? "Edit add-on group" : "New add-on group"}</DialogTitle>
          {g && <div className="space-y-3">
            <div><Label>Name</Label><Input value={g.name} onChange={(e) => setG({ ...g, name: e.target.value })} data-testid="input-addon-name" /></div>
            <div><Label>Description</Label><Input value={g.description ?? ""} onChange={(e) => setG({ ...g, description: e.target.value })} /></div>
            <div className="flex gap-3 items-end">
              <label className="flex items-center gap-2 text-sm pb-2"><Switch checked={g.isRequired} onCheckedChange={(v) => setG({ ...g, isRequired: v })} />Required</label>
              <div><Label>Choose at least</Label><Input type="number" value={g.minSelect} onChange={(e) => setG({ ...g, minSelect: Number(e.target.value) })} className="w-20" /></div>
              <div><Label>Choose at most</Label><Input type="number" value={g.maxSelect} onChange={(e) => setG({ ...g, maxSelect: Number(e.target.value) })} className="w-20" /></div>
            </div>
            <div className="flex justify-between items-center"><Label>Options</Label><Button size="sm" variant="outline" onClick={() => setG({ ...g, options: [...g.options, { name: "", price: 0, isAvailable: true }] })}><Plus className="h-3.5 w-3.5 mr-1" />Option</Button></div>
            {g.options.map((o, i) => (
              <div key={i} className="flex gap-2 items-end">
                <Field label="Option name" className="flex-1"><Input value={o.name} placeholder="Extra cheese" onChange={(e) => setG({ ...g, options: g.options.map((x, j) => j === i ? { ...x, name: e.target.value } : x) })} /></Field>
                <Field label="Extra price (Rs.)"><Input type="number" value={o.price} className="w-28" onChange={(e) => setG({ ...g, options: g.options.map((x, j) => j === i ? { ...x, price: Number(e.target.value) } : x) })} /></Field>
                <Field label="On sale"><span className="flex h-9 items-center"><Switch checked={o.isAvailable ?? true} onCheckedChange={(c) => setG({ ...g, options: g.options.map((x, j) => j === i ? { ...x, isAvailable: c } : x) })} /></span></Field>
                <Button size="icon" aria-label="Remove" variant="ghost" onClick={() => setG({ ...g, options: g.options.filter((_, j) => j !== i) })}><X className="h-4 w-4" /></Button>
              </div>
            ))}
            <Button className="w-full" onClick={save} disabled={create.isPending || update.isPending} data-testid="button-save-addon">Save</Button>
          </div>}
        </DialogContent>
      </Dialog>
    </Panel>
  );
}

/* ---------------- Subcategories ---------------- */
function Subcategories() {
  const { data: cats = [] } = useListCategories();
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data: subs = [], isLoading } = useQuery({
    queryKey: ["menu", "subcategories"],
    queryFn: () => opsApi.listSubcategories(),
  });
  const [catId, setCatId] = useState<number>(0);
  const [name, setName] = useState("");
  const createSub = useMutation({
    mutationFn: () => opsApi.createSubcategory({ categoryId: catId || cats[0]?.id || 1, name }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["menu", "subcategories"] });
      setName("");
      toast({ title: "Subcategory added" });
    },
    onError: (e: unknown) => toast({ title: "Not saved", description: errMsg(e), variant: "destructive" }),
  });
  const delSub = useMutation({
    mutationFn: (id: number) => opsApi.deleteSubcategory(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["menu", "subcategories"] }),
  });
  const catMap = new Map(cats.map((c) => [c.id, c.name]));

  return (
    <Panel title={`Subcategories (${subs.length})`}>
      <div className="p-4 border-b flex flex-wrap gap-2 items-end">
        <Field label="Category"><select
          value={catId || cats[0]?.id || ""}
          onChange={(e) => setCatId(Number(e.target.value))}
          className="block h-9 rounded-md border bg-background px-3 text-sm"
        >
          {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select></Field>
        <Field label="New subcategory name" className="w-full max-w-xs"><Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Chicken Karahi"
          className="h-9"
        /></Field>
        <Button size="sm" onClick={() => name.trim() && createSub.mutate()} disabled={createSub.isPending || !name.trim()}>
          <Plus className="h-4 w-4 mr-1" /> Add Subcategory
        </Button>
      </div>
      <div className="divide-y">
        {isLoading && <Skeleton className="h-32 m-4" />}
        {subs.length === 0 && !isLoading && (
          <p className="p-6 text-sm text-muted-foreground text-center">No subcategories yet. Add Pizza, Burgers, Karahi, Biryani, etc.</p>
        )}
        {subs.map((s) => (
          <div key={s.id} className="flex items-center justify-between px-5 py-2.5 text-sm">
            <div>
              <p className="font-medium">{s.name}</p>
              <p className="text-xs text-muted-foreground">Category: {catMap.get(s.categoryId) ?? `#${s.categoryId}`}</p>
            </div>
            <Button size="icon" variant="ghost" className="text-destructive" onClick={() => delSub.mutate(s.id)}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
      </div>
    </Panel>
  );
}

export default function MenuCMS() {
  return (
    <AdminLayout title="Menu">
      <Tabs defaultValue="products">
        <TabsList className="mb-4 bg-card border flex-wrap h-auto">
          <TabsTrigger value="products">Dishes</TabsTrigger>
          <TabsTrigger value="categories">Categories</TabsTrigger>
          <TabsTrigger value="subcategories">Subcategories</TabsTrigger>
          <TabsTrigger value="addons">Extras and choices</TabsTrigger>
        </TabsList>
        <TabsContent value="products"><Products /></TabsContent>
        <TabsContent value="categories"><Categories /></TabsContent>
        <TabsContent value="subcategories"><Subcategories /></TabsContent>
        <TabsContent value="addons"><AddonGroups /></TabsContent>
      </Tabs>
    </AdminLayout>
  );
}
