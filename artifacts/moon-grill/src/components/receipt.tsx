import { useState } from "react";
import { createPortal } from "react-dom";
import { Printer, X } from "lucide-react";
import type { Branch, Order } from "@workspace/api-client-react";
import type { OrderBillRecord } from "@/lib/erp-api";
import { Button } from "@/components/ui/button";
import { Moon } from "@/components/pill";
import { METHOD_LABEL, TYPE_LABEL, advancePaid, orderLabel, pkr } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface ReceiptData {
  label: string;
  number: string;
  branchName: string;
  branchAddress?: string;
  branchPhone?: string;
  date: string;
  orderType: string;
  guest: string;
  phone?: string | null;
  address?: string | null;
  items: Array<{ name: string; variantName?: string | null; quantity: number; lineTotal: number }>;
  rows: Array<[name: string, amount: number]>;
  total: number;
  advance?: number;
  paid: boolean;
  method: string;
  amountPaid?: number;
  changeDue?: number;
}

const realPhone = (phone?: string | null) => (phone && phone !== "00000" ? phone : null);

/** The receipt of an order as it is right now, paid or not. */
export function orderReceipt(o: Order, branch?: Pick<Branch, "name" | "address" | "phone">): ReceiptData {
  return {
    label: orderLabel(o), number: o.orderNumber, branchName: branch?.name ?? o.branchName, branchAddress: branch?.address, branchPhone: branch?.phone,
    date: o.createdAt, orderType: o.orderType, guest: o.customerName, phone: realPhone(o.customerPhone),
    address: [o.deliveryAddress, o.deliveryZone].filter(Boolean).join(", ") || null,
    items: o.items.map((i) => ({ name: i.itemName, variantName: [i.variantName, ...i.addons.map((a) => a.optionName)].filter(Boolean).join(", "), quantity: i.quantity, lineTotal: i.lineTotal })),
    rows: [["Dishes", o.subtotal], ["Discount", -o.discountAmount], ["Tax", o.taxAmount], ["Service", o.serviceChargeAmount], ["Delivery", o.deliveryFee], ...(o.extraCharges ?? []).map((c): [string, number] => [c.name, c.amount])],
    total: o.grandTotal, advance: advancePaid(o), paid: o.paymentStatus === "verified", method: o.paymentMethod,
  };
}

/** The receipt of a bill, with the money received and the change. */
export function billReceipt(b: OrderBillRecord): ReceiptData {
  return {
    label: orderLabel({ ...b, tableNumber: b.tableLabel }), number: b.billNumber, branchName: b.branchName, branchAddress: b.branchAddress, branchPhone: b.branchPhone,
    date: b.createdAt, orderType: b.orderType, guest: b.customerName, phone: realPhone(b.customerPhone), items: b.items,
    rows: [["Dishes", b.subtotal], ["Discount", -b.discountAmount], ["Tax", b.taxAmount], ["Service", b.serviceCharge], ["Delivery", b.deliveryFee], ...(b.extraCharges ?? []).map((c): [string, number] => [c.name, c.amount])],
    total: b.grandTotal, advance: b.advanceAmount, paid: b.paymentStatus === "paid", method: b.paymentMethod, amountPaid: b.amountPaid, changeDue: b.changeDue,
  };
}

/** Shows a receipt to print. Only the receipt itself goes on the paper. */
export function ReceiptDialog({ data: r, onClose }: { data: ReceiptData; onClose: () => void }) {
  const [wide, setWide] = useState(false);
  const line = (k: string, v: string, bold = false) => <div key={k} className={cn("flex justify-between gap-3", bold && "font-bold")}><span>{k}</span><span className="text-right tabular-nums">{v}</span></div>;
  return createPortal(
    <div className="receipt-sheet fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-foreground/50 p-4" role="dialog" aria-modal="true" aria-label="Receipt" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className={cn("receipt-box my-auto w-full rounded-2xl bg-card p-4 shadow-2xl", wide ? "max-w-2xl" : "max-w-sm")}>
        <div className="no-print mb-3 flex items-center justify-between gap-2">
          <div className="flex rounded-lg border p-1 text-sm">
            {([[false, "Small printer"], [true, "A4 page"]] as const).map(([v, l]) => <button key={l} type="button" aria-pressed={wide === v} onClick={() => setWide(v)} className={cn("rounded-md px-3 py-1.5", wide === v && "bg-primary text-primary-foreground")}>{l}</button>)}
          </div>
          <button type="button" aria-label="Close receipt" onClick={onClose} className="grid h-10 w-10 place-items-center"><X className="h-5 w-5" /></button>
        </div>
        <div className={cn("bg-white p-4 text-[13px] leading-snug text-black", !wide && "font-mono text-xs")} data-testid="receipt">
          <div className="border-b border-dashed border-neutral-400 pb-3 text-center">
            <Moon className="mx-auto mb-1 h-14 w-auto" />
            <p className="text-base font-bold">Moon Grill Family Restaurant</p>
            {r.branchAddress && <p>{r.branchAddress}</p>}
            {r.branchPhone && <p>Tel: {r.branchPhone}</p>}
            <p className="mt-2 text-xl font-bold">{r.label}</p>
          </div>
          <div className="space-y-0.5 border-b border-dashed border-neutral-400 py-2">
            {line("Number", r.number)}
            {line("Date", new Date(r.date).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }))}
            {line("Order", TYPE_LABEL[r.orderType] ?? r.orderType)}
            {r.guest !== "Walk-in Guest" && line("Guest", r.guest)}
            {r.phone && line("Phone", r.phone)}
            {r.address && line("Address", r.address)}
          </div>
          <div className="space-y-1.5 border-b border-dashed border-neutral-400 py-2">
            {r.items.map((i, k) => (
              <div key={k} className="flex justify-between gap-3">
                <span>{i.quantity} x {i.name}{i.variantName && <span className="block pl-4">{i.variantName}</span>}</span>
                <span className="shrink-0 tabular-nums">{pkr(i.lineTotal)}</span>
              </div>
            ))}
          </div>
          <div className="space-y-0.5 py-2">
            {r.rows.filter(([, v]) => v !== 0).map(([k, v], i) => <div key={i}>{line(k, pkr(v))}</div>)}
            <div className="border-t border-dashed border-neutral-400 pt-1.5 text-base">{line("Total", pkr(r.total), true)}</div>
            {Boolean(r.advance) && line("Advance paid", pkr(r.advance))}
            {r.paid ? line(r.advance ? "Rest paid by" : "Paid by", METHOD_LABEL[r.method] ?? METHOD_LABEL.cash_at_restaurant) : line(r.advance ? "Left to pay" : "Not paid yet", pkr(r.total - (r.advance ?? 0)), true)}
            {r.paid && Boolean(r.changeDue) && <>{line("Received", pkr(r.amountPaid ?? 0))}{line("Change", pkr(r.changeDue ?? 0))}</>}
          </div>
          <p className="border-t border-dashed border-neutral-400 pt-2 text-center">Thank you for coming to Moon Grill</p>
        </div>
        <Button className="no-print mt-3 h-12 w-full text-base" onClick={() => window.print()} data-testid="button-print"><Printer className="mr-2 h-5 w-5" /> Print</Button>
      </div>
    </div>,
    document.body,
  );
}
