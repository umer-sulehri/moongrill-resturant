import { createPortal } from "react-dom";
import { Printer, X } from "lucide-react";
import { useListBranches } from "@workspace/api-client-react";
import type { PurchasingResponse } from "@/lib/erp-api";
import { Button } from "@/components/ui/button";
import { Moon } from "@/components/pill";
import { pkr } from "@/lib/format";

type PurchaseOrder = PurchasingResponse["purchaseOrders"][number];
type Supplier = PurchasingResponse["suppliers"][number];
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Karachi" });
const METHOD: Record<string, string> = { cash: "Cash", bank: "Bank transfer", mobile_wallet: "Mobile wallet" };

/** The purchase order on paper: an order before the goods come, a goods receipt after. */
export function PurchaseReceipt({ po, supplier, payments, onClose }: { po: PurchaseOrder; supplier?: Supplier; payments: PurchasingResponse["payments"]; onClose: () => void }) {
  const { data: branches = [] } = useListBranches();
  const branch = branches.find((b) => b.id === po.branchId);
  const received = po.status === "received";
  const left = po.totalAmount - po.paidAmount;
  const facts: Array<[string, string | null | undefined]> = [
    ["Number", po.poNumber], ["Supplier", po.supplierName], ["Supplier phone", supplier?.phone], ["Ordered", when(po.createdAt)],
    [received ? "Received" : "Expected", received ? po.receivedAt && when(po.receivedAt) : po.expectedDate],
    ["Store", po.receivingStore], ["Collected by", po.collectorName], ["Received by", po.receivedBy], ["Supplier bill no.", po.invoiceNumber],
  ];
  const cell = "border border-neutral-400 px-2 py-1.5";
  return createPortal(
    <div className="receipt-sheet fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-foreground/50 p-4" role="dialog" aria-modal="true" aria-label="Purchase receipt" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="receipt-box my-auto w-full max-w-2xl rounded-2xl bg-card p-4 shadow-2xl">
        <button type="button" aria-label="Close receipt" onClick={onClose} className="no-print ml-auto grid h-10 w-10 place-items-center"><X className="h-5 w-5" /></button>
        <div className="bg-white p-4 text-[13px] leading-snug text-black" data-testid="purchase-receipt">
          <div className="border-b border-neutral-400 pb-3 text-center">
            <Moon className="mx-auto mb-1 h-14 w-auto" />
            <p className="text-base font-bold">{branch?.name ?? "Moon Grill Family Restaurant"}</p>
            {branch?.address && <p>{branch.address}</p>}
            {branch?.phone && <p>Tel: {branch.phone}</p>}
            <p className="mt-2 text-xl font-bold">{received ? "Goods receipt" : po.status === "cancelled" ? "Purchase order (cancelled)" : "Purchase order"}</p>
          </div>
          <dl className="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-2">
            {facts.filter(([, v]) => v).map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt>{k}</dt><dd className="text-right font-semibold">{v}</dd></div>)}
          </dl>
          <table className="w-full border-collapse text-left">
            <thead><tr>{["Item", "Ordered", ...(received ? ["Received"] : []), "Price", "Total"].map((h, i) => <th key={h} className={`${cell} ${i ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
            <tbody>{po.items.map((l, i) => (
              <tr key={i}><td className={cell}>{l.inventoryItemName}</td><td className={`${cell} text-right`}>{l.quantity} {l.unit}</td>{received && <td className={`${cell} text-right`}>{l.receivedQuantity ?? l.quantity} {l.unit}</td>}<td className={`${cell} text-right`}>{pkr(l.unitCost)}</td><td className={`${cell} text-right`}>{pkr(l.lineTotal)}</td></tr>
            ))}</tbody>
          </table>
          <div className="ml-auto mt-3 max-w-xs space-y-1">
            <div className="flex justify-between text-base font-bold"><span>Total</span><span>{pkr(po.totalAmount)}</span></div>
            {payments.filter((p) => p.purchaseOrderId === po.id).map((p) => <div key={p.id} className="flex justify-between gap-3"><span>Paid {when(p.paidAt).split(",")[0]}, {METHOD[p.paymentMethod] ?? p.paymentMethod}</span><span>{pkr(p.amount)}</span></div>)}
            <div className="flex justify-between border-t border-neutral-400 pt-1 font-bold"><span>{left > 0 ? "Left to pay" : left < 0 ? "Paid too much" : "Fully paid"}</span><span>{left ? pkr(Math.abs(left)) : ""}</span></div>
          </div>
          <div className="mt-12 grid grid-cols-2 gap-10 text-center"><p className="border-t border-neutral-500 pt-1">Supplier signature</p><p className="border-t border-neutral-500 pt-1">Receiver signature</p></div>
        </div>
        <Button className="no-print mt-3 h-12 w-full text-base" onClick={() => window.print()}><Printer className="mr-2 h-5 w-5" /> Print receipt</Button>
      </div>
    </div>,
    document.body,
  );
}
