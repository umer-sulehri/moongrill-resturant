import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useListBranches, getListBranchesQueryKey, useCreateBranch, useUpdateBranch, type Branch, type BranchInput, type BranchPaymentConfig } from "@workspace/api-client-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, Pencil, X, MapPin, Phone } from "lucide-react";
import { AdminLayout } from "@/components/admin-layout";
import { img, pkr, slugify, errMsg, fullAddress } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { useStaff } from "@/lib/staff";
import { Field } from "@/components/field";
import { useFileUpload } from "@/lib/upload";

type Draft = BranchInput & { id?: number };
const emptyPay: BranchPaymentConfig = { codEnabled: true, cashAtRestaurantEnabled: true, bankTransferEnabled: false, qrPaymentEnabled: false };

export default function Branches() {
  const { data, isLoading } = useListBranches();
  const { isSuperAdmin, user } = useStaff();
  const { upload, uploading } = useFileUpload();
  const qc = useQueryClient();
  const { toast } = useToast();
  const create = useCreateBranch(), update = useUpdateBranch();
  const [d, setD] = useState<Draft | null>(null);
  const inv = () => qc.invalidateQueries({ queryKey: getListBranchesQueryKey() });
  const quick = (b: Branch, patch: Partial<Branch>) => update.mutate({ id: b.id, data: patch }, { onSuccess: () => { inv(); toast({ title: `${b.name} updated` }); }, onError: (e) => toast({ title: "Not saved", description: errMsg(e), variant: "destructive" }) });

  function save() {
    if (!d?.name) return;
    const { id, ...body } = d;
    const opts = { onSuccess: () => { inv(); setD(null); toast({ title: "Branch saved" }); }, onError: (e: unknown) => toast({ title: "Not saved", description: errMsg(e), variant: "destructive" }) };
    if (id) { const { slug: _s, ...upd } = body; void _s; update.mutate({ id, data: upd }, opts); } else create.mutate({ data: { ...body, slug: body.slug || slugify(body.name) } }, opts);
  }
  const pc = d?.paymentConfig ?? emptyPay;
  const setPc = (p: Partial<BranchPaymentConfig>) => d && setD({ ...d, paymentConfig: { ...pc, ...p } });

  return (
    <AdminLayout title="Branches" actions={isSuperAdmin && <Button size="sm" onClick={() => setD({ name: "", slug: "", city: "", address: "", phone: "", email: "", openingHours: "12:00 PM - 12:00 AM", isOpen: true, acceptingOrders: true, dineInEnabled: true, pickupEnabled: true, deliveryEnabled: true, estimatedPrepMinutes: 25, estimatedDeliveryMinutes: 45, taxRatePercent: 0, serviceChargePercent: 0, deliveryZones: [], paymentConfig: emptyPay })} data-testid="button-new-branch"><Plus className="h-4 w-4 mr-1" />Branch</Button>}>
      <div className="grid lg:grid-cols-2 gap-4">
        {isLoading && [0, 1].map((k) => <Skeleton key={k} className="h-72 rounded-xl" />)}
        {data?.filter((b) => isSuperAdmin || b.id === user?.branchId).map((b) => (
          <div key={b.id} className="rounded-xl border bg-card overflow-hidden" data-testid={`card-branch-${b.id}`}>
            <div className="p-5 border-b flex justify-between gap-3">
              <div><h3 className="font-display text-2xl">{b.name}</h3><p className="text-xs text-muted-foreground flex items-center gap-1 mt-1"><MapPin className="h-3 w-3" />{fullAddress(b)}</p><p className="text-xs text-muted-foreground flex items-center gap-1"><Phone className="h-3 w-3" />{b.phone} · {b.openingHours}</p></div>
              <Button size="sm" variant="outline" onClick={() => setD({ ...b, tagline: b.tagline ?? null })} data-testid={`button-edit-branch-${b.id}`}><Pencil className="h-4 w-4 mr-1" />Edit</Button>
            </div>
            <div className="p-5 grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
              {([["isOpen", "Open"], ["acceptingOrders", "Accepting orders"], ["dineInEnabled", "Dine-in"], ["pickupEnabled", "Takeaway"], ["deliveryEnabled", "Delivery"]] as const).map(([k, l]) => (
                <label key={k} className="flex items-center gap-2"><Switch checked={b[k]} onCheckedChange={(v) => quick(b, { [k]: v })} data-testid={`switch-${k}-${b.id}`} />{l}</label>
              ))}
            </div>
            <div className="px-5 pb-5 text-xs text-muted-foreground space-y-1">
              <p>Delivery areas: {b.deliveryZones.map((z) => `${z.name} (${pkr(z.fee)})`).join(", ") || "none"}</p>
              <p>Payments: {[b.paymentConfig.codEnabled && "Cash on delivery", b.paymentConfig.cashAtRestaurantEnabled && "Cash", b.paymentConfig.bankTransferEnabled && "Bank", b.paymentConfig.qrPaymentEnabled && "QR"].filter(Boolean).join(" · ")}</p>
              <p>Tax {b.taxRatePercent}% · Service {b.serviceChargePercent}% · Prep {b.estimatedPrepMinutes}m · Delivery {b.estimatedDeliveryMinutes}m</p>
            </div>
          </div>
        ))}
      </div>
      <Dialog open={!!d} onOpenChange={(v) => !v && setD(null)}>
        <DialogContent className="bg-card max-w-3xl max-h-[92dvh] overflow-y-auto">
          <DialogTitle>{d?.id ? `Edit ${d.name}` : "New branch"}</DialogTitle>
          {d && <div className="space-y-5">
            <div className="grid sm:grid-cols-2 gap-3">
              {([["name", "Name"], ["tagline", "Short line under the name"], ["city", "City"], ["address", "Address"], ["phone", "Phone"], ["email", "Email"], ["openingHours", "Hours"], ["statusMessage", "Message on the website"]] as const).map(([k, l]) => (
                <div key={k}><Label>{l}</Label><Input value={(d[k] as string | null | undefined) ?? ""} onChange={(e) => setD({ ...d, [k]: e.target.value })} data-testid={`input-branch-${k}`} /></div>
              ))}
              {([["estimatedPrepMinutes", "Cooking time (minutes)"], ["estimatedDeliveryMinutes", "Delivery time (minutes)"], ["taxRatePercent", "Tax %"], ["serviceChargePercent", "Service charge %"]] as const).map(([k, l]) => (
                <div key={k}><Label>{l}</Label><Input type="number" value={d[k] ?? 0} onChange={(e) => setD({ ...d, [k]: Number(e.target.value) })} /></div>
              ))}
            </div>
            <div>
              <div className="flex justify-between items-center"><Label>Delivery areas</Label><Button size="sm" variant="outline" onClick={() => setD({ ...d, deliveryZones: [...(d.deliveryZones ?? []), { name: "", fee: 150, minOrder: 1000, estimatedMinutes: 40 }] })}><Plus className="h-3.5 w-3.5 mr-1" />Zone</Button></div>
              <div className="mt-2 space-y-2">{(d.deliveryZones ?? []).map((z, i) => (
                <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-2 sm:grid-cols-[1fr_90px_100px_80px_auto]">
                  <Field label="Area" className="col-span-4 sm:col-span-1"><Input placeholder="e.g. City center" value={z.name} onChange={(e) => setD({ ...d, deliveryZones: d.deliveryZones!.map((x, j) => j === i ? { ...x, name: e.target.value } : x) })} /></Field>
                  <Field label="Fee (Rs.)"><Input type="number" title="Fee" value={z.fee} onChange={(e) => setD({ ...d, deliveryZones: d.deliveryZones!.map((x, j) => j === i ? { ...x, fee: Number(e.target.value) } : x) })} /></Field>
                  <Field label="Smallest order"><Input type="number" title="Min order" value={z.minOrder} onChange={(e) => setD({ ...d, deliveryZones: d.deliveryZones!.map((x, j) => j === i ? { ...x, minOrder: Number(e.target.value) } : x) })} /></Field>
                  <Field label="Minutes"><Input type="number" title="Minutes" value={z.estimatedMinutes} onChange={(e) => setD({ ...d, deliveryZones: d.deliveryZones!.map((x, j) => j === i ? { ...x, estimatedMinutes: Number(e.target.value) } : x) })} /></Field>
                  <Button size="icon" aria-label="Remove" variant="ghost" onClick={() => setD({ ...d, deliveryZones: d.deliveryZones!.filter((_, j) => j !== i) })}><X className="h-4 w-4" /></Button>
                </div>
              ))}</div>
            </div>
            <div className="rounded-lg border p-4 space-y-3">
              <Label>How guests can pay</Label>
              <div className="flex flex-wrap gap-4 text-sm">
                {([["codEnabled", "Cash on Delivery"], ["cashAtRestaurantEnabled", "Cash at Restaurant"], ["bankTransferEnabled", "Bank Transfer"], ["qrPaymentEnabled", "QR Payment"]] as const).map(([k, l]) => <label key={k} className="flex items-center gap-2"><Switch checked={pc[k]} onCheckedChange={(v) => setPc({ [k]: v })} />{l}</label>)}
              </div>
              {pc.bankTransferEnabled && <div className="grid sm:grid-cols-2 gap-2">{([["bankName", "Bank name"], ["bankAccountTitle", "Account title"], ["bankAccountNumber", "Account number"], ["bankIban", "IBAN"]] as const).map(([k, l]) => <div key={k}><Label className="text-xs">{l}</Label><Input value={pc[k] ?? ""} onChange={(e) => setPc({ [k]: e.target.value })} /></div>)}</div>}
              {pc.qrPaymentEnabled && <div className="grid sm:grid-cols-2 gap-2">{([["qrCodeLabel", "QR label"], ["qrCodeValue", "Wallet number"], ["qrInstructions", "Instructions"]] as const).map(([k, l]) => <div key={k}><Label className="text-xs">{l}</Label><Input value={pc[k] ?? ""} onChange={(e) => setPc({ [k]: e.target.value })} /></div>)}</div>}
              {pc.qrPaymentEnabled && (
                <div className="flex items-center gap-4">
                  {pc.qrImageUrl && <img src={img(pc.qrImageUrl)} alt="Payment QR code" className="h-28 w-28 rounded-lg border bg-white object-contain p-1" />}
                  <div className="space-y-1 text-sm">
                    <label className="inline-block cursor-pointer rounded-lg border px-3 py-2 font-medium hover:border-primary">
                      {uploading ? "Uploading..." : pc.qrImageUrl ? "Change QR picture" : "Upload QR picture"}
                      <input type="file" accept="image/*" className="hidden" data-testid="input-qr-image" onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        try { const qrImageUrl = await upload(f); setPc({ qrImageUrl }); } catch (er) { toast({ title: "Upload failed", description: errMsg(er), variant: "destructive" }); }
                      }} />
                    </label>
                    <p className="text-xs text-muted-foreground">Use the QR from your bank or wallet app. Guests can pay by QR only after you add it.</p>
                  </div>
                </div>
              )}
            </div>
            <Button className="w-full" onClick={save} disabled={create.isPending || update.isPending} data-testid="button-save-branch">Save branch</Button>
          </div>}
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}
