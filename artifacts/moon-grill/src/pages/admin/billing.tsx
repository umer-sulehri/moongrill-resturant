import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AdminLayout, Panel } from "@/components/admin-layout";
import { useAdminScope } from "@/lib/store";
import { erpApi, type OrderBillRecord, type BillingResponse } from "@/lib/erp-api";
import { rs } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { Moon } from "@/components/pill";
import { Receipt, Printer, CheckCircle2, FileText, X } from "lucide-react";

export default function BillingPage() {
  const { scope } = useAdminScope();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [tab, setTab] = useState<"orders" | "bills">("orders");
  const [billOrder, setBillOrder] = useState<BillingResponse["billableOrders"][number] | null>(null);
  const [activeBill, setActiveBill] = useState<OrderBillRecord | null>(null);
  const [printMode, setPrintMode] = useState<"thermal" | "a4">("thermal");

  const { data, isLoading } = useQuery({
    queryKey: ["erp", "billing", scope],
    queryFn: () => erpApi.getBilling(scope),
  });

  const [form, setForm] = useState({
    discountAmount: "0",
    taxPercent: "0",
    serviceCharge: "0",
    paymentMethod: "cash",
    paymentStatus: "paid" as "paid" | "unpaid",
    amountPaid: "",
    notes: "",
  });

  const openBillBuilder = (o: BillingResponse["billableOrders"][number]) => {
    setForm({
      discountAmount: String(o.discountAmount || 0),
      taxPercent: String(o.taxAmount > 0 && o.subtotal > o.discountAmount ? Math.round((o.taxAmount / (o.subtotal - o.discountAmount)) * 10000) / 100 : 0),
      serviceCharge: String(o.serviceCharge || 0),
      paymentMethod: ["card", "bank_transfer", "qr_payment"].includes(o.paymentMethod) ? o.paymentMethod : "cash",
      paymentStatus: "paid",
      amountPaid: String(o.totalAmount || o.subtotal),
      notes: "",
    });
    setBillOrder(o);
  };

  const previewSubtotal = billOrder?.subtotal ?? 0;
  const previewDiscount = Number(form.discountAmount) || 0;
  const previewTaxable = Math.max(0, previewSubtotal - previewDiscount);
  const previewTax = Math.round((previewTaxable * (Number(form.taxPercent) || 0)) / 100);
  const previewService = Number(form.serviceCharge) || 0;
  const previewDelivery = billOrder?.deliveryFee ?? 0;
  const previewGrandTotal = Math.max(0, Math.round(previewTaxable + previewTax + previewService + previewDelivery));
  const previewChange = Math.max(0, (Number(form.amountPaid) || 0) - previewGrandTotal);

  const generateBill = useMutation({
    mutationFn: () =>
      erpApi.createBill({
        orderId: billOrder!.id,
        discountAmount: previewDiscount,
        taxPercent: Number(form.taxPercent) || 0,
        serviceCharge: previewService,
        paymentMethod: form.paymentMethod,
        paymentStatus: form.paymentStatus,
        amountPaid: form.paymentStatus === "paid" ? Number(form.amountPaid) || previewGrandTotal : 0,
        notes: form.notes || null,
      }),
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ["erp", "billing"] });
      setBillOrder(null);
      setActiveBill(created);
      toast({ title: `Bill ${created.billNumber} generated` });
    },
    onError: (e: Error) => toast({ title: "Could not generate bill", description: e.message, variant: "destructive" }),
  });

  const settleBill = useMutation({
    mutationFn: (b: OrderBillRecord) => erpApi.payBill(b.id, { amountPaid: b.grandTotal, paymentMethod: b.paymentMethod }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp", "billing"] });
      toast({ title: "Bill paid" });
    },
    onError: (e: Error) => toast({ title: "Not paid yet", description: e.message, variant: "destructive" }),
  });

  const summary = data?.summary;

  return (
    <AdminLayout title="Bills" requiredPermission="orders.view">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        <div className="rounded-xl border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Generated Bills</span>
            <Receipt className="h-4 w-4 text-primary" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold">{summary?.totalBills ?? 0}</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">Total Billed</p>
          <p className="mt-2 font-mono text-2xl font-semibold">{rs(summary?.totalBilled ?? 0)}</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">Collected / Paid</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-emerald-700">{rs(summary?.totalPaid ?? 0)}</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">Unpaid Bills</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-amber-700">{summary?.unpaidCount ?? 0}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-4">
        <button
          onClick={() => setTab("orders")}
          className={`rounded-lg px-3.5 py-2 text-xs font-medium border ${tab === "orders" ? "bg-primary text-primary-foreground border-primary" : "bg-card hover:bg-muted"}`}
        >
          Orders Ready for Billing ({data?.billableOrders.length ?? 0})
        </button>
        <button
          onClick={() => setTab("bills")}
          className={`rounded-lg px-3.5 py-2 text-xs font-medium border ${tab === "bills" ? "bg-primary text-primary-foreground border-primary" : "bg-card hover:bg-muted"}`}
        >
          Generated Bills & Receipts ({data?.bills.length ?? 0})
        </button>
      </div>

      {isLoading ? (
        <div className="p-10 text-center text-muted-foreground">Loading billing records...</div>
      ) : tab === "orders" ? (
        <Panel title="Generate Official Bill from Any Order">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/50 text-muted-foreground border-b">
                <tr>
                  <th className="px-4 py-3">Order #</th>
                  <th className="px-4 py-3">Customer / Table</th>
                  <th className="px-4 py-3">Type & Branch</th>
                  <th className="px-4 py-3">Items</th>
                  <th className="px-4 py-3">Order Total</th>
                  <th className="px-4 py-3">Bill Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data?.billableOrders.map((o) => {
                  const existingBill = data.bills.find((b) => b.id === o.billId);
                  return (
                    <tr key={o.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3 font-mono font-semibold">{o.orderNumber}</td>
                      <td className="px-4 py-3">
                        <p className="font-medium">{o.customerName}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {o.tableLabel ? `Table ${o.tableLabel}` : o.customerPhone ?? "Walk-in"}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <span className="capitalize font-medium">{o.orderType.replace("_", " ")}</span>
                        <span className="block text-[11px] text-muted-foreground">{o.branchName}</span>
                      </td>
                      <td className="px-4 py-3">
                        {o.items.slice(0, 2).map((it, idx) => (
                          <div key={idx} className="text-[11px]">
                            {it.quantity}× {it.name}
                          </div>
                        ))}
                        {o.items.length > 2 && <span className="text-[10px] text-muted-foreground">+{o.items.length - 2} more</span>}
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold">{rs(o.totalAmount)}</td>
                      <td className="px-4 py-3">
                        {o.billNumber ? (
                          <span className="rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 text-[11px] font-mono font-medium">
                            {o.billNumber}
                          </span>
                        ) : (
                          <span className="rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 text-[11px]">Not Billed</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {existingBill ? (
                          <button
                            onClick={() => setActiveBill(existingBill)}
                            className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-[11px] font-medium hover:border-primary hover:text-primary"
                          >
                            <Printer className="h-3.5 w-3.5" /> View / Print Bill
                          </button>
                        ) : (
                          <button
                            onClick={() => openBillBuilder(o)}
                            className="inline-flex items-center gap-1 rounded-md bg-primary text-primary-foreground px-3 py-1.5 text-[11px] font-medium hover:opacity-90"
                          >
                            <Receipt className="h-3.5 w-3.5" /> Generate Bill
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : (
        <Panel title="Generated Bills & Tax Invoices">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/50 text-muted-foreground border-b">
                <tr>
                  <th className="px-4 py-3">Bill #</th>
                  <th className="px-4 py-3">Order # / Date</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Grand Total</th>
                  <th className="px-4 py-3">Payment</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data?.bills.map((b) => (
                  <tr key={b.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3 font-mono font-semibold text-primary">{b.billNumber}</td>
                    <td className="px-4 py-3 font-mono text-muted-foreground">
                      {b.orderNumber}
                      <span className="block text-[10px]">{b.createdAt.slice(0, 16).replace("T", " ")}</span>
                    </td>
                    <td className="px-4 py-3 font-medium">{b.customerName}</td>
                    <td className="px-4 py-3 font-mono font-semibold">{rs(b.grandTotal)}</td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${b.paymentStatus === "paid" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                        {b.paymentStatus} · {b.paymentMethod}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        {b.paymentStatus !== "paid" && (
                          <button
                            onClick={() => settleBill.mutate(b)}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-600 text-white px-2.5 py-1 text-[11px] font-medium"
                          >
                            <CheckCircle2 className="h-3 w-3" /> Mark Paid
                          </button>
                        )}
                        <button
                          onClick={() => setActiveBill(b)}
                          className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium hover:border-primary"
                        >
                          <Printer className="h-3 w-3" /> Print Bill
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {/* Bill Builder Modal */}
      {billOrder && (
        <div className="fixed inset-0 z-50 bg-foreground/40 flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl border max-w-lg w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-display text-2xl">Bill for {billOrder.orderNumber}</h3>
                <p className="text-xs text-muted-foreground">{billOrder.customerName} · {billOrder.branchName}</p>
              </div>
              <button onClick={() => setBillOrder(null)}><X className="h-5 w-5" /></button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block mb-1 font-medium">Discount (Rs.)</label>
                <input type="number" value={form.discountAmount} onChange={(e) => setForm({ ...form, discountAmount: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Tax / GST (%)</label>
                <input type="number" value={form.taxPercent} onChange={(e) => setForm({ ...form, taxPercent: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Service Charge (Rs.)</label>
                <input type="number" value={form.serviceCharge} onChange={(e) => setForm({ ...form, serviceCharge: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Payment Method</label>
                <select value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background">
                  <option value="cash">Cash</option>
                  <option value="card">Card / POS</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="qr_payment">QR / Mobile Wallet</option>
                </select>
              </div>
              <div>
                <label className="block mb-1 font-medium">Payment Status</label>
                <select value={form.paymentStatus} onChange={(e) => setForm({ ...form, paymentStatus: e.target.value as "paid" | "unpaid" })} className="w-full rounded-lg border px-3 py-2 bg-background">
                  <option value="paid">Paid now</option>
                  <option value="unpaid">Pay later</option>
                </select>
              </div>
              <div>
                <label className="block mb-1 font-medium">Money received (Rs.)</label>
                <input type="number" value={form.amountPaid} onChange={(e) => setForm({ ...form, amountPaid: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
              </div>
            </div>

            <div className="mt-3 text-xs">
              <label className="block mb-1 font-medium">
                Notes {previewDiscount > (billOrder.discountAmount || 0) ? <span className="text-primary">(write why you give this discount)</span> : "(optional)"}
              </label>
              <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} data-testid="input-bill-notes" className="w-full rounded-lg border px-3 py-2 bg-background" />
            </div>

            <div className="mt-4 rounded-xl bg-muted/40 border p-4 space-y-1.5 text-xs font-mono">
              <div className="flex justify-between"><span>Subtotal</span><span>{rs(previewSubtotal)}</span></div>
              {previewDiscount > 0 && <div className="flex justify-between text-rose-700"><span>Discount</span><span>-{rs(previewDiscount)}</span></div>}
              {previewTax > 0 && <div className="flex justify-between"><span>GST / Tax ({form.taxPercent}%)</span><span>{rs(previewTax)}</span></div>}
              {previewService > 0 && <div className="flex justify-between"><span>Service Charge</span><span>{rs(previewService)}</span></div>}
              {previewDelivery > 0 && <div className="flex justify-between"><span>Delivery Fee</span><span>{rs(previewDelivery)}</span></div>}
              <div className="flex justify-between border-t pt-2 text-base font-bold text-primary">
                <span>Grand Total</span>
                <span>{rs(previewGrandTotal)}</span>
              </div>
              {form.paymentStatus === "paid" && previewChange > 0 && (
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>Change Due</span>
                  <span>{rs(previewChange)}</span>
                </div>
              )}
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setBillOrder(null)} className="rounded-lg border px-4 py-2 text-xs">Cancel</button>
              <button
                disabled={generateBill.isPending}
                onClick={() => generateBill.mutate()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-foreground px-4 py-2 text-xs font-medium disabled:opacity-50"
              >
                <Receipt className="h-3.5 w-3.5" /> {generateBill.isPending ? "Generating..." : "Generate & Preview Bill"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Official Printable Bill Modal (80mm Thermal Receipt + A4 Invoice) */}
      {activeBill && (
        <div className="fixed inset-0 z-50 bg-foreground/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-card rounded-2xl border max-w-2xl w-full p-6 shadow-2xl my-auto">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4 no-print">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setPrintMode("thermal")}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${printMode === "thermal" ? "bg-primary text-primary-foreground border-primary" : "bg-background"}`}
                >
                  80mm Thermal Receipt
                </button>
                <button
                  onClick={() => setPrintMode("a4")}
                  className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-medium ${printMode === "a4" ? "bg-primary text-primary-foreground border-primary" : "bg-background"}`}
                >
                  <FileText className="h-3.5 w-3.5" /> A4 Official Invoice
                </button>
              </div>
              <button onClick={() => setActiveBill(null)}><X className="h-5 w-5" /></button>
            </div>

            <div className={`mx-auto rounded-xl border bg-white text-black p-6 ${printMode === "thermal" ? "max-w-[340px] font-mono text-xs" : "w-full text-xs"}`}>
              <div className="text-center border-b border-dashed pb-4">
                <Moon className="h-16 w-auto mx-auto mb-2" />
                <p className="font-display text-xl font-bold tracking-tight">MOON GRILL FAMILY RESTAURANT</p>
                <p className="text-[11px] text-neutral-600">{activeBill.branchName}</p>
                {activeBill.branchAddress && <p className="text-[11px] text-neutral-500">{activeBill.branchAddress}</p>}
                {activeBill.branchPhone && <p className="text-[11px] text-neutral-500">Tel: {activeBill.branchPhone}</p>}
              </div>

              <div className="py-3 border-b border-dashed space-y-1 text-[11px]">
                <div className="flex justify-between"><span>Bill #:</span><strong>{activeBill.billNumber}</strong></div>
                <div className="flex justify-between"><span>Order #:</span><span>{activeBill.orderNumber}</span></div>
                <div className="flex justify-between"><span>Date:</span><span>{activeBill.createdAt.slice(0, 16).replace("T", " ")}</span></div>
                <div className="flex justify-between"><span>Customer:</span><span>{activeBill.customerName}</span></div>
                <div className="flex justify-between"><span>Type:</span><span className="uppercase">{activeBill.orderType.replace("_", " ")}{activeBill.tableLabel ? ` · Table ${activeBill.tableLabel}` : ""}</span></div>
              </div>

              <table className="w-full my-3 text-[11px]">
                <thead>
                  <tr className="border-b border-dashed text-left">
                    <th className="pb-1.5">Item</th>
                    <th className="pb-1.5 text-center">Qty</th>
                    <th className="pb-1.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-dashed">
                  {activeBill.items.map((it, idx) => (
                    <tr key={idx}>
                      <td className="py-1.5">
                        {it.name}
                        {it.variantName && <span className="block text-[10px] text-neutral-500">{it.variantName}</span>}
                      </td>
                      <td className="py-1.5 text-center">{it.quantity}</td>
                      <td className="py-1.5 text-right">{rs(it.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="border-t border-dashed pt-3 space-y-1 text-[11px]">
                <div className="flex justify-between"><span>Subtotal</span><span>{rs(activeBill.subtotal)}</span></div>
                {activeBill.discountAmount > 0 && <div className="flex justify-between"><span>Discount</span><span>-{rs(activeBill.discountAmount)}</span></div>}
                {activeBill.taxAmount > 0 && <div className="flex justify-between"><span>GST ({activeBill.taxPercent}%)</span><span>{rs(activeBill.taxAmount)}</span></div>}
                {activeBill.serviceCharge > 0 && <div className="flex justify-between"><span>Service Charge</span><span>{rs(activeBill.serviceCharge)}</span></div>}
                {activeBill.deliveryFee > 0 && <div className="flex justify-between"><span>Delivery Fee</span><span>{rs(activeBill.deliveryFee)}</span></div>}
                <div className="flex justify-between border-t border-dashed pt-2 text-sm font-bold">
                  <span>GRAND TOTAL</span>
                  <span>{rs(activeBill.grandTotal)}</span>
                </div>
                <div className="flex justify-between pt-1">
                  <span>Paid ({activeBill.paymentMethod.toUpperCase()})</span>
                  <span>{rs(activeBill.amountPaid)}</span>
                </div>
                {activeBill.changeDue > 0 && (
                  <div className="flex justify-between">
                    <span>Change Returned</span>
                    <span>{rs(activeBill.changeDue)}</span>
                  </div>
                )}
              </div>

              <div className="mt-4 pt-3 border-t border-dashed text-center text-[10px] text-neutral-500">
                <p className="font-semibold text-neutral-700">Thank you for dining with Moon Grill!</p>
                <p>Zafarwal · Jassar/Narowal · Fresh over live charcoal</p>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2 no-print">
              <button onClick={() => setActiveBill(null)} className="rounded-lg border px-4 py-2 text-xs">Close</button>
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-foreground px-5 py-2 text-xs font-medium"
              >
                <Printer className="h-3.5 w-3.5" /> Print Official Bill
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
