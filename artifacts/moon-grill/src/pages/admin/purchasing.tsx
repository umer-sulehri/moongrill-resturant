import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AdminLayout, Panel } from "@/components/admin-layout";
import { useAdminScope } from "@/lib/store";
import { erpApi } from "@/lib/erp-api";
import { rs } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { Plus, Truck, CheckCircle2, CreditCard, Trash2, X } from "lucide-react";

export default function PurchasingPage() {
  const { scope } = useAdminScope();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [tab, setTab] = useState<"pos" | "suppliers" | "payments">("pos");
  const [showSupplier, setShowSupplier] = useState(false);
  const [showPO, setShowPO] = useState(false);
  const [payModal, setPayModal] = useState<{ supplierId: number; supplierName: string; poId?: number; outstanding: number } | null>(null);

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
    expectedDate: new Date().toISOString().slice(0, 10),
    purchaseDate: new Date().toISOString().slice(0, 10),
    collectorName: "",
    collectorPhone: "",
    receivingStore: "Main Store",
    invoiceNumber: "",
    notes: "",
    items: [{ inventoryItemId: "", quantity: "10", unitCost: "0", expiryDate: "" }],
  });
  const [payForm, setPayForm] = useState({ amount: "", paymentMethod: "bank", reference: "", notes: "" });

  const createSupplier = useMutation({
    mutationFn: () => erpApi.createSupplier(supForm),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp", "purchasing"] });
      setShowSupplier(false);
      setSupForm({ name: "", category: "Meat & Poultry", contactPerson: "", phone: "", email: "", address: "", paymentTerms: "Net 15" });
      toast({ title: "Supplier added" });
    },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  const deleteSupplier = useMutation({
    mutationFn: (id: number) => erpApi.deleteSupplier(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp", "purchasing"] });
      toast({ title: "Supplier deleted" });
    },
  });

  const createPO = useMutation({
    mutationFn: () =>
      erpApi.createPurchaseOrder({
        supplierId: Number(poForm.supplierId),
        branchId: scope,
        expectedDate: poForm.expectedDate || null,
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
      qc.invalidateQueries({ queryKey: ["erp", "purchasing"] });
      setShowPO(false);
      toast({ title: "Purchase Order created" });
    },
    onError: (e: Error) => toast({ title: "Failed to create PO", description: e.message, variant: "destructive" }),
  });

  const receivePO = useMutation({
    mutationFn: (id: number) => erpApi.receivePurchaseOrder(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp", "purchasing"] });
      qc.invalidateQueries({ queryKey: ["erp", "inventory"] });
      toast({ title: "Goods received — inventory stock automatically updated" });
    },
  });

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
      qc.invalidateQueries({ queryKey: ["erp", "purchasing"] });
      qc.invalidateQueries({ queryKey: ["erp", "finance"] });
      setPayModal(null);
      toast({ title: "Supplier payment recorded & synced to Finance" });
    },
    onError: (e: Error) => toast({ title: "Payment failed", description: e.message, variant: "destructive" }),
  });

  const summary = data?.summary;

  return (
    <AdminLayout
      title="Suppliers & Purchasing"
      requiredPermission="purchasing.manage"
      actions={
        <div className="flex gap-2">
          <button onClick={() => setShowSupplier(true)} className="rounded-lg border bg-card px-3 py-2 text-xs font-medium hover:border-primary">
            + Add Supplier
          </button>
          <button onClick={() => setShowPO(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-foreground px-3.5 py-2 text-xs font-medium">
            <Plus className="h-3.5 w-3.5" /> New Purchase Order
          </button>
        </div>
      }
    >
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">Active Suppliers</p>
          <p className="mt-2 font-mono text-2xl font-semibold">{summary?.totalSuppliers ?? 0}</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">Total Purchased</p>
          <p className="mt-2 font-mono text-2xl font-semibold">{rs(summary?.totalPurchased ?? 0)}</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">Total Paid</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-emerald-700">{rs(summary?.totalPaid ?? 0)}</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">Supplier Outstanding</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-rose-700">{rs(summary?.totalOutstanding ?? 0)}</p>
        </div>
      </div>

      <div className="flex gap-2 mb-4">
        {[
          { id: "pos", label: `Purchase Orders & Invoices (${data?.purchaseOrders.length ?? 0})` },
          { id: "suppliers", label: `Suppliers (${data?.suppliers.length ?? 0})` },
          { id: "payments", label: `Payment History (${data?.payments.length ?? 0})` },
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
        <div className="p-10 text-center text-muted-foreground">Loading purchasing records...</div>
      ) : tab === "pos" ? (
        <Panel
          title="Purchase Orders, Today's Purchases & Stock In (GRN)"
          action={
            <div className="flex gap-1.5">
              {[
                { id: "all", label: "All POs" },
                { id: "today", label: "Today's Purchases" },
                { id: "upcoming", label: "Stock In (Pending)" },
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
                  <th className="px-4 py-3">PO / Invoice</th>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3">Items</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3">Paid / Due</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {(data?.purchaseOrders ?? [])
                  .filter((po) => {
                    const today = new Date().toISOString().slice(0, 10);
                    if (poFilter === "today") return po.createdAt.slice(0, 10) === today;
                    if (poFilter === "upcoming") return po.status !== "received";
                    return true;
                  })
                  .map((po) => (
                  <tr key={po.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <p className="font-mono font-semibold">{po.poNumber}</p>
                      <p className="text-[11px] text-muted-foreground">{po.invoiceNumber ?? "No invoice yet"}</p>
                      {(po as typeof po & { collectorName?: string }).collectorName && (
                        <p className="text-[10px] text-primary">Collector: {(po as typeof po & { collectorName?: string }).collectorName}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 font-medium">{po.supplierName}</td>
                    <td className="px-4 py-3">
                      {po.items.map((l, idx) => (
                        <div key={idx} className="text-[11px]">
                          {l.quantity} {l.unit} {l.inventoryItemName}
                        </div>
                      ))}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${po.status === "received" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                        {po.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold">{rs(po.totalAmount)}</td>
                    <td className="px-4 py-3 font-mono">
                      <span className="text-emerald-700">{rs(po.paidAmount)}</span>
                      {po.outstandingAmount > 0 && <span className="block text-rose-700">Due: {rs(po.outstandingAmount)}</span>}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        {po.status !== "received" && (
                          <button
                            onClick={() => receivePO.mutate(po.id)}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-600 text-white px-2.5 py-1 text-[11px] font-medium hover:bg-emerald-700"
                          >
                            <CheckCircle2 className="h-3 w-3" /> Receive Stock
                          </button>
                        )}
                        {po.outstandingAmount > 0 && (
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
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : tab === "suppliers" ? (
        <Panel title="Supplier Directory & Balances">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/50 text-muted-foreground border-b">
                <tr>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Terms</th>
                  <th className="px-4 py-3">Purchased</th>
                  <th className="px-4 py-3">Paid</th>
                  <th className="px-4 py-3">Outstanding</th>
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
        <Panel title="Supplier Payment History">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/50 text-muted-foreground border-b">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Reference</th>
                  <th className="px-4 py-3">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data?.payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-mono text-muted-foreground">{p.paidAt.slice(0, 10)}</td>
                    <td className="px-4 py-3 font-mono font-semibold text-emerald-700">{rs(p.amount)}</td>
                    <td className="px-4 py-3 uppercase text-[11px]">{p.paymentMethod}</td>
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
              <h3 className="font-display text-2xl">Add Supplier</h3>
              <button onClick={() => setShowSupplier(false)}><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div><label className="block mb-1 font-medium">Supplier Company Name *</label><input placeholder="e.g. Sialkot Prime Meats" value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" /></div>
              <div>
                <label className="block mb-1 font-medium">Vendor Category</label>
                <select value={supForm.category} onChange={(e) => setSupForm({ ...supForm, category: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background">
                  {["Meat & Poultry", "Dairy & Milk", "Produce & Vegetables", "Spices & Dry Goods", "Beverages & Bar", "Packaging & Disposables"].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div><label className="block mb-1 font-medium">Contact Person</label><input placeholder="e.g. Haji Rashid" value={supForm.contactPerson} onChange={(e) => setSupForm({ ...supForm, contactPerson: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" /></div>
              <div><label className="block mb-1 font-medium">Phone Number *</label><input placeholder="+92 300 1234567" value={supForm.phone} onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" /></div>
              <div><label className="block mb-1 font-medium">Email Address</label><input placeholder="orders@supplier.pk" value={supForm.email} onChange={(e) => setSupForm({ ...supForm, email: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" /></div>
              <div><label className="block mb-1 font-medium">Business Address</label><input placeholder="City / Market address" value={supForm.address} onChange={(e) => setSupForm({ ...supForm, address: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" /></div>
              <div><label className="block mb-1 font-medium">Payment Terms</label><input placeholder="e.g. Net 15 or Cash on Delivery" value={supForm.paymentTerms} onChange={(e) => setSupForm({ ...supForm, paymentTerms: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" /></div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setShowSupplier(false)} className="rounded-lg border px-4 py-2 text-xs">Cancel</button>
              <button disabled={!supForm.name.trim() || !supForm.phone.trim()} onClick={() => createSupplier.mutate()} className="rounded-lg bg-primary text-primary-foreground px-4 py-2 text-xs font-medium disabled:opacity-50">
                Save Supplier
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
              <h3 className="font-display text-2xl">Create Purchase Order</h3>
              <button onClick={() => setShowPO(false)}><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block mb-1 font-medium">Supplier *</label>
                  <select value={poForm.supplierId} onChange={(e) => setPoForm({ ...poForm, supplierId: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background">
                    <option value="">Select supplier...</option>
                    {data?.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block mb-1 font-medium">Collector / Person Getting Items</label>
                  <input placeholder="e.g. Ali Raza" value={poForm.collectorName} onChange={(e) => setPoForm({ ...poForm, collectorName: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block mb-1 font-medium">Collector Phone</label>
                  <input placeholder="+92 300 0000000" value={poForm.collectorPhone} onChange={(e) => setPoForm({ ...poForm, collectorPhone: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
                </div>
                <div>
                  <label className="block mb-1 font-medium">Receiving Store</label>
                  <input value={poForm.receivingStore} onChange={(e) => setPoForm({ ...poForm, receivingStore: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
                </div>
                <div>
                  <label className="block mb-1 font-medium">Expected Delivery</label>
                  <input type="date" value={poForm.expectedDate} onChange={(e) => setPoForm({ ...poForm, expectedDate: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-medium">Order Items *</label>
                  <button
                    type="button"
                    onClick={() => setPoForm({ ...poForm, items: [...poForm.items, { inventoryItemId: "", quantity: "10", unitCost: "0", expiryDate: "" }] })}
                    className="text-primary hover:underline font-medium"
                  >
                    + Add Line
                  </button>
                </div>
                <div className="space-y-2">
                  {poForm.items.map((line, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2">
                      <select
                        value={line.inventoryItemId}
                        onChange={(e) => {
                          const inv = invData?.items.find((i) => i.id === Number(e.target.value));
                          const next = [...poForm.items];
                          next[idx].inventoryItemId = e.target.value;
                          if (inv) next[idx].unitCost = String(inv.unitCost);
                          setPoForm({ ...poForm, items: next });
                        }}
                        className="col-span-5 rounded-lg border px-2 py-2 bg-background"
                      >
                        <option value="">Select item...</option>
                        {invData?.items.map((inv) => <option key={inv.id} value={inv.id}>{inv.name} ({inv.unit})</option>)}
                      </select>
                      <input type="number" placeholder="Qty" value={line.quantity} onChange={(e) => { const next = [...poForm.items]; next[idx].quantity = e.target.value; setPoForm({ ...poForm, items: next }); }} className="col-span-2 rounded-lg border px-2 py-2 bg-background" />
                      <input type="number" placeholder="Unit Rs" value={line.unitCost} onChange={(e) => { const next = [...poForm.items]; next[idx].unitCost = e.target.value; setPoForm({ ...poForm, items: next }); }} className="col-span-2 rounded-lg border px-2 py-2 bg-background" />
                      <input type="date" value={line.expiryDate} onChange={(e) => { const next = [...poForm.items]; next[idx].expiryDate = e.target.value; setPoForm({ ...poForm, items: next }); }} className="col-span-3 rounded-lg border px-2 py-2 bg-background" />
                    </div>
                  ))}
                </div>
              </div>
              <input placeholder="Invoice # (optional)" value={poForm.invoiceNumber} onChange={(e) => setPoForm({ ...poForm, invoiceNumber: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setShowPO(false)} className="rounded-lg border px-4 py-2 text-xs">Cancel</button>
              <button disabled={!poForm.supplierId || createPO.isPending} onClick={() => createPO.mutate()} className="rounded-lg bg-primary text-primary-foreground px-4 py-2 text-xs font-medium disabled:opacity-50">
                Create Purchase Order
              </button>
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
              <button onClick={() => setPayModal(null)}><X className="h-5 w-5" /></button>
            </div>
            <p className="text-xs text-muted-foreground mb-3">Outstanding Balance: <strong className="font-mono text-foreground">{rs(payModal.outstanding)}</strong></p>
            <div className="space-y-3 text-xs">
              <input type="number" placeholder="Payment Amount (Rs.)" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
              <select value={payForm.paymentMethod} onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background">
                <option value="bank">Bank Transfer</option>
                <option value="cash">Cash</option>
                <option value="mobile_wallet">Mobile Wallet (Raast / EasyPaisa)</option>
              </select>
              <input placeholder="Transaction Reference #" value={payForm.reference} onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
              <input placeholder="Notes" value={payForm.notes} onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setPayModal(null)} className="rounded-lg border px-4 py-2 text-xs">Cancel</button>
              <button disabled={!Number(payForm.amount) || recordPayment.isPending} onClick={() => recordPayment.mutate()} className="rounded-lg bg-primary text-primary-foreground px-4 py-2 text-xs font-medium disabled:opacity-50">
                Record Payment
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
