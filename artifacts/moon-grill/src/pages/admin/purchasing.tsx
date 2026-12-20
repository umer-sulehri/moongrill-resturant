import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AdminLayout, Panel } from "@/components/admin-layout";
import { todayLocal, niceDate, label } from "@/lib/format";
import { useAdminScope } from "@/lib/store";
import { erpApi } from "@/lib/erp-api";
import { rs } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { Camera, CheckCircle2, CreditCard, FileImage, Plus, Printer, Trash2, Truck, X } from "lucide-react";
import { PurchaseReceipt } from "@/components/purchase-receipt";
import { useFileUpload } from "@/lib/upload";
import { Field } from "@/components/field";
import { img } from "@/lib/format";

export default function PurchasingPage() {
  const { scope } = useAdminScope();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [tab, setTab] = useState<"pos" | "suppliers" | "payments">("pos");
  const [showSupplier, setShowSupplier] = useState(false);
  const [showPO, setShowPO] = useState(false);
  const [payModal, setPayModal] = useState<{ supplierId: number; supplierName: string; poId?: number; outstanding: number } | null>(null);

  const [receiptId, setReceiptId] = useState<number | null>(null);
  const [receiving, setReceiving] = useState<{ id: number; supplierName: string; invoiceNumber: string; receivedBy: string; lines: Array<{ name: string; unit: string; ordered: number; quantity: string; unitCost: string; expiryDate: string }> } | null>(null);
  const { upload, uploading } = useFileUpload();

  const { data, isLoading } = useQuery({
    queryKey: ["erp", "purchasing", scope],
    queryFn: () => erpApi.getPurchasing(scope),
  });
  const { data: invData } = useQuery({
    queryKey: ["erp", "inventory", scope],
    queryFn: () => erpApi.getInventory(scope),
  });

  const [supForm, setSupForm] = useState({ name: "", category: "Meat & Poultry", contactPerson: "", phone: "", email: "", address: "", paymentTerms: "Net 15" });
  const [poFilter, setPoFilter] = useState<"all" | "today" | "upcoming">("all");
  const [poForm, setPoForm] = useState({
    supplierId: "",
    expectedDate: todayLocal(),
    purchaseDate: todayLocal(),
    collectorName: "",
    collectorPhone: "",
    receivingStore: "",
    invoiceNumber: "",
    notes: "",
    items: [{ inventoryItemId: "", quantity: "10", unitCost: "0", expiryDate: "" }],
  });
  const [payForm, setPayForm] = useState({ amount: "", paymentMethod: "bank", reference: "", notes: "" });

  const createSupplier = useMutation({
    mutationFn: () => erpApi.createSupplier(supForm),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp"] });
      setShowSupplier(false);
      setSupForm({ name: "", category: "Meat & Poultry", contactPerson: "", phone: "", email: "", address: "", paymentTerms: "Net 15" });
      toast({ title: "Supplier added" });
    },
    onError: (e: Error) => toast({ title: "Not saved", description: e.message, variant: "destructive" }),
  });

  const deleteSupplier = useMutation({
    mutationFn: (id: number) => erpApi.deleteSupplier(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp"] });
      toast({ title: "Supplier removed" });
    },
    onError: (e: Error) => toast({ title: "Not removed", description: e.message, variant: "destructive" }),
  });

  const createPO = useMutation({
    mutationFn: () =>
      erpApi.createPurchaseOrder({
        supplierId: Number(poForm.supplierId),
        // With "All branches" chosen, the order belongs to the branch of its first item.
        branchId: scope ?? invData?.items.find((i) => i.id === Number(poForm.items[0]?.inventoryItemId))?.branchId ?? null,
        expectedDate: poForm.expectedDate || null,
        collectorName: poForm.collectorName.trim() || null,
        collectorPhone: poForm.collectorPhone.trim() || null,
        receivingStoreId: poForm.receivingStore ? Number(poForm.receivingStore) : null,
        invoiceNumber: poForm.invoiceNumber || null,
        notes: poForm.notes || null,
        items: poForm.items
          .filter((i) => i.inventoryItemId && Number(i.quantity) > 0)
          .map((i) => ({
            inventoryItemId: Number(i.inventoryItemId),
            quantity: Number(i.quantity),
            unitCost: Number(i.unitCost) || 0,
            expiryDate: i.expiryDate || null,
          })),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp"] });
      setShowPO(false);
      toast({ title: "Purchase order saved" });
    },
    onError: (e: Error) => toast({ title: "Purchase order not saved", description: e.message, variant: "destructive" }),
  });

  const receivePO = useMutation({
    mutationFn: () =>
      erpApi.receivePurchaseOrder(receiving!.id, {
        invoiceNumber: receiving!.invoiceNumber,
        receivedBy: receiving!.receivedBy,
        lines: receiving!.lines.map((l) => ({ quantity: Number(l.quantity) || 0, unitCost: Number(l.unitCost) || 0, expiryDate: l.expiryDate || null })),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp"] });
      setReceiptId(receiving!.id);
      setReceiving(null);
      toast({ title: "Goods received and added to stock" });
    },
    onError: (e: Error) => toast({ title: "Not received", description: e.message, variant: "destructive" }),
  });
  const cancelPO = useMutation({
    mutationFn: (id: number) => erpApi.cancelPurchaseOrder(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp"] });
      toast({ title: "Purchase order cancelled" });
    },
    onError: (e: Error) => toast({ title: "Not cancelled", description: e.message, variant: "destructive" }),
  });
  const addBillPhoto = async (id: number, file?: File) => {
    if (!file) return;
    try {
      await erpApi.saveBillPhoto(id, await upload(file));
      qc.invalidateQueries({ queryKey: ["erp"] });
      toast({ title: "Supplier bill saved" });
    } catch (e) {
      toast({ title: "Bill not saved", description: (e as Error).message, variant: "destructive" });
    }
  };
  const stores = (invData?.stores ?? []).filter((s) => s.storeType !== "kitchen_center");
  const receiptPo = data?.purchaseOrders.find((p) => p.id === receiptId);

  const recordPayment = useMutation({
    mutationFn: () =>
      erpApi.recordSupplierPayment({
        supplierId: payModal!.supplierId,
        purchaseOrderId: payModal!.poId ?? null,
        amount: Number(payForm.amount),
        paymentMethod: payForm.paymentMethod,
        reference: payForm.reference || null,
        notes: payForm.notes || null,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp"] });
      setPayModal(null);
      toast({ title: "Payment saved. It is also in Money in and out." });
    },
    onError: (e: Error) => toast({ title: "Payment not saved", description: e.message, variant: "destructive" }),
  });

  const summary = data?.summary;

  return (
    <AdminLayout
      title="Suppliers and buying"
      requiredPermission="purchasing.manage"
      actions={
        <div className="flex gap-2">
          <button onClick={() => setShowSupplier(true)} className="rounded-lg border bg-card px-3 py-2 text-xs font-medium hover:border-primary">
            + Add supplier
          </button>
          <button onClick={() => setShowPO(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-foreground px-3.5 py-2 text-xs font-medium">
            <Plus className="h-3.5 w-3.5" /> New purchase order
          </button>
        </div>
      }
    >
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">Suppliers</p>
          <p className="mt-2 font-mono text-2xl font-semibold">{summary?.totalSuppliers ?? 0}</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">Bought</p>
          <p className="mt-2 font-mono text-2xl font-semibold">{rs(summary?.totalPurchased ?? 0)}</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">Paid</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-emerald-700">{rs(summary?.totalPaid ?? 0)}</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">Still to pay</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-rose-700">{rs(summary?.totalOutstanding ?? 0)}</p>
        </div>
      </div>

      <div className="flex gap-2 mb-4">
        {[
          { id: "pos", label: `Purchase orders (${data?.purchaseOrders.length ?? 0})` },
          { id: "suppliers", label: `Suppliers (${data?.suppliers.length ?? 0})` },
          { id: "payments", label: `Payments (${data?.payments.length ?? 0})` },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as typeof tab)}
            className={`rounded-lg px-3.5 py-2 text-xs font-medium border ${tab === t.id ? "bg-primary text-primary-foreground border-primary" : "bg-card hover:bg-muted"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="p-10 text-center text-muted-foreground">Loading...</div>
      ) : tab === "pos" ? (
        <Panel
          title="Purchase orders"
          action={
            <div className="flex gap-1.5">
              {[
                { id: "all", label: "All" },
                { id: "today", label: "Today" },
                { id: "upcoming", label: "Not arrived yet" },
              ].map((f) => (
                <button
                  key={f.id}
                  onClick={() => setPoFilter(f.id as typeof poFilter)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold border ${poFilter === f.id ? "bg-foreground text-background border-foreground" : "bg-background hover:bg-muted"}`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/50 text-muted-foreground border-b">
                <tr>
                  <th className="px-4 py-3">Order and bill</th>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3">Items</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3">Paid and left</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {(data?.purchaseOrders ?? [])
                  .filter((po) => {
                    const today = todayLocal();
                    if (poFilter === "today") return new Date(po.createdAt).toLocaleDateString("sv-SE") === today;
                    if (poFilter === "upcoming") return po.status === "sent";
                    return true;
                  })
                  .map((po) => (
                  <tr key={po.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <p className="font-mono font-semibold">{po.poNumber}</p>
                      <p className="text-[11px] text-muted-foreground">{po.invoiceNumber ?? "No bill yet"}</p>
                      {po.collectorName && <p className="text-[10px] text-primary">Collector: {po.collectorName}</p>}
                    </td>
                    <td className="px-4 py-3 font-medium">{po.supplierName}</td>
                    <td className="px-4 py-3">
                      {po.items.map((l, idx) => (
                        <div key={idx} className="text-[11px]">
                          {l.receivedQuantity ?? l.quantity} {l.unit} {l.inventoryItemName}
                          {l.receivedQuantity !== undefined && l.receivedQuantity !== l.quantity && <span className="text-amber-700"> (ordered {l.quantity})</span>}
                        </div>
                      ))}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${po.status === "received" ? "bg-emerald-100 text-emerald-800" : po.status === "cancelled" ? "bg-muted text-muted-foreground" : "bg-amber-100 text-amber-800"}`}>
                        {po.status === "sent" ? "on the way" : po.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold">{rs(po.totalAmount)}</td>
                    <td className="px-4 py-3 font-mono">
                      <span className="text-emerald-700">{rs(po.paidAmount)}</span>
                      {po.outstandingAmount > 0 && <span className="block text-rose-700">Due: {rs(po.outstandingAmount)}</span>}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        <button onClick={() => setReceiptId(po.id)} data-testid={`po-receipt-${po.id}`} className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium hover:border-primary hover:text-primary">
                          <Printer className="h-3 w-3" /> Receipt
                        </button>
                        {po.receiptUrl && (
                          <a href={img(po.receiptUrl)} target="_blank" rel="noreferrer" data-testid={`po-bill-${po.id}`} className="inline-flex items-center gap-1 rounded-md border border-emerald-300 px-2.5 py-1 text-[11px] font-medium text-emerald-800 hover:bg-emerald-50">
                            <FileImage className="h-3 w-3" /> See bill
                          </a>
                        )}
                        {po.status !== "cancelled" && (
                          <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium hover:border-primary hover:text-primary">
                            <Camera className="h-3 w-3" /> {uploading ? "Saving..." : po.receiptUrl ? "Change bill" : "Add bill photo"}
                            <input type="file" accept="image/*,application/pdf" className="hidden" disabled={uploading} data-testid={`po-photo-${po.id}`} onChange={(e) => { void addBillPhoto(po.id, e.target.files?.[0]); e.target.value = ""; }} />
                          </label>
                        )}
                        {po.status === "sent" && (
                          <button
                            data-testid={`po-receive-${po.id}`}
                            onClick={() => setReceiving({ id: po.id, supplierName: po.supplierName, invoiceNumber: po.invoiceNumber ?? "", receivedBy: "", lines: po.items.map((l) => ({ name: l.inventoryItemName, unit: l.unit, ordered: l.quantity, quantity: String(l.quantity), unitCost: String(l.unitCost), expiryDate: l.expiryDate ?? "" })) })}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-600 text-white px-2.5 py-1 text-[11px] font-medium hover:bg-emerald-700"
                          >
                            <CheckCircle2 className="h-3 w-3" /> Receive
                          </button>
                        )}
                        {po.outstandingAmount > 0 && po.status !== "cancelled" && (
                          <button
                            onClick={() => {
                              setPayForm({ amount: String(po.outstandingAmount), paymentMethod: "bank", reference: "", notes: "" });
                              setPayModal({ supplierId: po.supplierId, supplierName: po.supplierName, poId: po.id, outstanding: po.outstandingAmount });
                            }}
                            className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium hover:border-primary hover:text-primary"
                          >
                            <CreditCard className="h-3 w-3" /> Pay
                          </button>
                        )}
                        {po.status === "sent" && po.paidAmount === 0 && (
                          <button onClick={() => confirm(`Cancel ${po.poNumber}?`) && cancelPO.mutate(po.id)} className="rounded-md border border-rose-200 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50">Cancel</button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : tab === "suppliers" ? (
        <Panel title="All suppliers">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/50 text-muted-foreground border-b">
                <tr>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">When to pay</th>
                  <th className="px-4 py-3">Bought</th>
                  <th className="px-4 py-3">Paid</th>
                  <th className="px-4 py-3">Left to pay</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data?.suppliers.map((s) => (
                  <tr key={s.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <p className="font-medium flex items-center gap-1.5"><Truck className="h-3.5 w-3.5 text-primary" /> {s.name}</p>
                      <p className="text-[11px] text-muted-foreground">{s.address ?? "—"}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p>{s.contactPerson ?? "—"}</p>
                      <p className="text-[11px] font-mono text-muted-foreground">{s.phone}</p>
                    </td>
                    <td className="px-4 py-3">{s.paymentTerms}</td>
                    <td className="px-4 py-3 font-mono">{rs(s.totalPurchased)}</td>
                    <td className="px-4 py-3 font-mono text-emerald-700">{rs(s.totalPaid)}</td>
                    <td className="px-4 py-3 font-mono font-semibold text-rose-700">{rs(s.outstandingBalance)}</td>
                    <td className="px-4 py-3 text-right">
                      <button onClick={() => confirm(`Delete supplier ${s.name}?`) && deleteSupplier.mutate(s.id)} className="rounded-md border border-rose-200 text-rose-700 p-1 hover:bg-rose-50" title="Delete supplier">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : (
        <Panel title="Payments to suppliers">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/50 text-muted-foreground border-b">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Paid by</th>
                  <th className="px-4 py-3">Receipt number</th>
                  <th className="px-4 py-3">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data?.payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-mono text-muted-foreground">{niceDate(p.paidAt)}</td>
                    <td className="px-4 py-3 font-mono font-semibold text-emerald-700">{rs(p.amount)}</td>
                    <td className="px-4 py-3 text-[11px]">{label(p.paymentMethod)}</td>
                    <td className="px-4 py-3 font-mono">{p.reference ?? "—"}</td>
                    <td className="px-4 py-3 text-muted-foreground">{p.notes ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {/* Add Supplier Modal */}
      {showSupplier && (
        <div className="fixed inset-0 z-50 bg-foreground/40 flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl border max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-2xl">Add supplier</h3>
              <button aria-label="Close" onClick={() => setShowSupplier(false)}><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div><label className="block mb-1 font-medium">Supplier name *</label><input placeholder="e.g. Sialkot Prime Meats" value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" /></div>
              <div>
                <label className="block mb-1 font-medium">What they sell</label>
                <select value={supForm.category} onChange={(e) => setSupForm({ ...supForm, category: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background">
                  {["Meat & Poultry", "Dairy & Milk", "Produce & Vegetables", "Spices & Dry Goods", "Beverages & Bar", "Packaging & Disposables"].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div><label className="block mb-1 font-medium">Person to call</label><input placeholder="e.g. Haji Rashid" value={supForm.contactPerson} onChange={(e) => setSupForm({ ...supForm, contactPerson: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" /></div>
              <div><label className="block mb-1 font-medium">Phone *</label><input placeholder="+92 300 1234567" value={supForm.phone} onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" /></div>
              <div><label className="block mb-1 font-medium">Email</label><input placeholder="orders@supplier.pk" value={supForm.email} onChange={(e) => setSupForm({ ...supForm, email: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" /></div>
              <div><label className="block mb-1 font-medium">Address</label><input placeholder="City / Market address" value={supForm.address} onChange={(e) => setSupForm({ ...supForm, address: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" /></div>
              <div><label className="block mb-1 font-medium">When to pay them</label><input placeholder="e.g. after 15 days, or when it arrives" value={supForm.paymentTerms} onChange={(e) => setSupForm({ ...supForm, paymentTerms: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" /></div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setShowSupplier(false)} className="rounded-lg border px-4 py-2 text-xs">Cancel</button>
              <button disabled={!supForm.name.trim() || !supForm.phone.trim()} onClick={() => createSupplier.mutate()} className="rounded-lg bg-primary text-primary-foreground px-4 py-2 text-xs font-medium disabled:opacity-50">
                {!supForm.name.trim() ? "Type the name" : !supForm.phone.trim() ? "Type the phone" : "Save supplier"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create PO Modal */}
      {showPO && (
        <div className="fixed inset-0 z-50 bg-foreground/40 flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl border max-w-xl w-full p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-2xl">New purchase order</h3>
              <button aria-label="Close" onClick={() => setShowPO(false)}><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block mb-1 font-medium">Supplier *</label>
                  <select value={poForm.supplierId} onChange={(e) => setPoForm({ ...poForm, supplierId: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background">
                    <option value="">Choose supplier...</option>
                    {data?.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block mb-1 font-medium">Who collects it</label>
                  <input placeholder="e.g. Ali Raza" value={poForm.collectorName} onChange={(e) => setPoForm({ ...poForm, collectorName: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block mb-1 font-medium">Their phone</label>
                  <input placeholder="+92 300 0000000" value={poForm.collectorPhone} onChange={(e) => setPoForm({ ...poForm, collectorPhone: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
                </div>
                <div>
                  <label className="block mb-1 font-medium">Goes to</label>
                  <select value={poForm.receivingStore} onChange={(e) => setPoForm({ ...poForm, receivingStore: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background">
                    <option value="">Main Store</option>
                    {stores.filter((s) => s.storeType === "store").map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block mb-1 font-medium">Arrives on</label>
                  <input type="date" value={poForm.expectedDate} onChange={(e) => setPoForm({ ...poForm, expectedDate: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-medium">What to buy *</label>
                  <button
                    type="button"
                    onClick={() => setPoForm({ ...poForm, items: [...poForm.items, { inventoryItemId: "", quantity: "10", unitCost: "0", expiryDate: "" }] })}
                    className="text-primary hover:underline font-medium"
                  >
                    + Add item
                  </button>
                </div>
                <div className="space-y-2">
                  {poForm.items.map((line, idx) => (
                    <div key={idx} className="grid grid-cols-12 items-end gap-2">
                      <Field label="Raw material" className="col-span-12 sm:col-span-5"><select
                        value={line.inventoryItemId}
                        onChange={(e) => {
                          const inv = invData?.items.find((i) => i.id === Number(e.target.value));
                          const next = [...poForm.items];
                          next[idx].inventoryItemId = e.target.value;
                          if (inv) next[idx].unitCost = String(inv.unitCost);
                          setPoForm({ ...poForm, items: next });
                        }}
                        className="w-full rounded-lg border px-2 py-2 bg-background"
                      >
                        <option value="">Choose item...</option>
                        {invData?.items.map((inv) => <option key={inv.id} value={inv.id}>{inv.name} ({inv.unit})</option>)}
                      </select></Field>
                      <Field label="Amount" className="col-span-3 sm:col-span-2"><input type="number" placeholder="Amount" value={line.quantity} onChange={(e) => { const next = [...poForm.items]; next[idx].quantity = e.target.value; setPoForm({ ...poForm, items: next }); }} className="w-full rounded-lg border px-2 py-2 bg-background" /></Field>
                      <Field label="Price each (Rs.)" className="col-span-3 sm:col-span-2"><input type="number" placeholder="Price each" value={line.unitCost} onChange={(e) => { const next = [...poForm.items]; next[idx].unitCost = e.target.value; setPoForm({ ...poForm, items: next }); }} className="w-full rounded-lg border px-2 py-2 bg-background" /></Field>
                      <Field label="Use before" className="col-span-6 sm:col-span-3"><input type="date" value={line.expiryDate} onChange={(e) => { const next = [...poForm.items]; next[idx].expiryDate = e.target.value; setPoForm({ ...poForm, items: next }); }} className="w-full rounded-lg border px-2 py-2 bg-background" /></Field>
                    </div>
                  ))}
                </div>
              </div>
              <Field label="Supplier bill number (optional)"><input placeholder="e.g. INV-2041" value={poForm.invoiceNumber} onChange={(e) => setPoForm({ ...poForm, invoiceNumber: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" /></Field>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setShowPO(false)} className="rounded-lg border px-4 py-2 text-xs">Cancel</button>
              <button disabled={!poForm.supplierId || createPO.isPending} onClick={() => createPO.mutate()} className="rounded-lg bg-primary text-primary-foreground px-4 py-2 text-xs font-medium disabled:opacity-50">
                {poForm.supplierId ? "Save order" : "Choose a supplier"}
              </button>
            </div>
          </div>
        </div>
      )}

      {receiptPo && <PurchaseReceipt po={receiptPo} supplier={data?.suppliers.find((s) => s.id === receiptPo.supplierId)} payments={data?.payments ?? []} onClose={() => setReceiptId(null)} />}

      {/* Receive Goods Modal */}
      {receiving && (
        <div className="fixed inset-0 z-50 bg-foreground/40 flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl border max-w-2xl w-full p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-1">
              <h3 className="font-display text-2xl">Receive from {receiving.supplierName}</h3>
              <button aria-label="Close" onClick={() => setReceiving(null)}><X className="h-5 w-5" /></button>
            </div>
            <p className="mb-4 text-xs text-muted-foreground">Type what really came. Only this amount goes into stock.</p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b text-muted-foreground"><tr><th className="py-2 pr-2">Item</th><th className="p-2">Ordered</th><th className="p-2">Received</th><th className="p-2">Price each</th><th className="p-2">Expiry</th></tr></thead>
                <tbody className="divide-y">
                  {receiving.lines.map((l, i) => {
                    const set = (v: Partial<typeof l>) => setReceiving({ ...receiving, lines: receiving.lines.map((x, j) => (j === i ? { ...x, ...v } : x)) });
                    return (
                      <tr key={i}>
                        <td className="py-2 pr-2 font-medium">{l.name}</td>
                        <td className="p-2 font-mono">{l.ordered} {l.unit}</td>
                        <td className="p-2"><input type="number" min={0} aria-label={`${l.name} received`} data-testid={`receive-${i}`} value={l.quantity} onChange={(e) => set({ quantity: e.target.value })} className="w-20 rounded-lg border bg-background px-2 py-2" /></td>
                        <td className="p-2"><input type="number" min={0} aria-label={`${l.name} price`} value={l.unitCost} onChange={(e) => set({ unitCost: e.target.value })} className="w-20 rounded-lg border bg-background px-2 py-2" /></td>
                        <td className="p-2"><input type="date" aria-label={`${l.name} expiry`} value={l.expiryDate} onChange={(e) => set({ expiryDate: e.target.value })} className="rounded-lg border bg-background px-2 py-2" /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
              <label><span className="block mb-1 font-medium">Received by</span><input value={receiving.receivedBy} onChange={(e) => setReceiving({ ...receiving, receivedBy: e.target.value })} placeholder="Optional" className="w-full rounded-lg border px-3 py-2 bg-background" /></label>
              <label><span className="block mb-1 font-medium">Supplier bill number</span><input value={receiving.invoiceNumber} onChange={(e) => setReceiving({ ...receiving, invoiceNumber: e.target.value })} placeholder="Optional" className="w-full rounded-lg border px-3 py-2 bg-background" /></label>
            </div>
            <div className="mt-5 flex items-center justify-end gap-2">
              <p className="mr-auto text-sm font-semibold">Total {rs(receiving.lines.reduce((n, l) => n + Math.round((Number(l.quantity) || 0) * (Number(l.unitCost) || 0)), 0))}</p>
              <button onClick={() => setReceiving(null)} className="rounded-lg border px-4 py-2 text-xs">Close</button>
              <button data-testid="receive-save" disabled={receivePO.isPending || !receiving.lines.some((l) => Number(l.quantity) > 0)} onClick={() => receivePO.mutate()} className="rounded-lg bg-emerald-600 text-white px-4 py-2 text-xs font-medium disabled:opacity-50">Add to stock</button>
            </div>
          </div>
        </div>
      )}

      {/* Supplier Payment Modal */}
      {payModal && (
        <div className="fixed inset-0 z-50 bg-foreground/40 flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl border max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-2xl">Pay {payModal.supplierName}</h3>
              <button aria-label="Close" onClick={() => setPayModal(null)}><X className="h-5 w-5" /></button>
            </div>
            <p className="text-xs text-muted-foreground mb-3">Left to pay: <strong className="font-mono text-foreground">{rs(payModal.outstanding)}</strong></p>
            <div className="space-y-3 text-xs">
              <Field label="How much do you pay? (Rs.)"><input type="number" placeholder="e.g. 15000" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" /></Field>
              <Field label="How do you pay?"><select value={payForm.paymentMethod} onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background">
                <option value="bank">Bank transfer</option>
                <option value="cash">Cash</option>
                <option value="mobile_wallet">Mobile wallet (Raast, EasyPaisa)</option>
              </select></Field>
              <Field label="Receipt number (optional)"><input placeholder="e.g. TX-88123" value={payForm.reference} onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" /></Field>
              <Field label="Note (optional)"><input placeholder="e.g. paid half now" value={payForm.notes} onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" /></Field>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setPayModal(null)} className="rounded-lg border px-4 py-2 text-xs">Cancel</button>
              <button disabled={!Number(payForm.amount) || recordPayment.isPending} onClick={() => recordPayment.mutate()} className="rounded-lg bg-primary text-primary-foreground px-4 py-2 text-xs font-medium disabled:opacity-50">
                {Number(payForm.amount) ? "Save payment" : "Type the amount"}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
