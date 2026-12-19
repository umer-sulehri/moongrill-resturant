export function pkr(n: number | null | undefined): string {
  const v = Math.round(Number(n ?? 0));
  return `Rs. ${v.toLocaleString("en-PK")}`;
}
export const rs = pkr;

export function img(url: string | null | undefined, fallback = "/images/dish-mutton-karahi.jpg"): string {
  if (!url) return fallback;
  if (url.startsWith("/objects/")) return "/api/storage" + url;
  return url;
}

export const STATUS_LABEL: Record<string, string> = {
  pending: "Pending",
  accepted: "Accepted",
  preparing: "Preparing",
  ready: "Ready",
  dispatched: "Dispatched",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const PAYMENT_LABEL: Record<string, string> = {
  unpaid: "Unpaid",
  receipt_submitted: "Receipt Submitted",
  pending_verification: "Pending Verification",
  verified: "Verified",
  rejected: "Rejected",
  refunded: "Refunded",
};

export const METHOD_LABEL: Record<string, string> = {
  cod: "Cash on Delivery",
  cash_at_restaurant: "Cash at Restaurant",
  bank_transfer: "Bank Transfer",
  qr_payment: "QR Payment",
  card: "Card",
};

/** How a guest can pay at the till. */
export const PAY = [["cash", "Cash"], ["card", "Card"], ["bank_transfer", "Bank"], ["qr_payment", "QR"]] as const;
export const payLabel = (method: string) => PAY.find(([id]) => id === method)?.[1] ?? method;

type Payable = { grandTotal: number; paymentStatus: string; payments?: Array<{ amount: number }> };
/** Money already received before the final payment. */
export const advancePaid = (o: Pick<Payable, "payments">) => (o.payments ?? []).reduce((n, p) => n + p.amount, 0);
export const leftToPay = (o: Payable) => (o.paymentStatus === "verified" ? 0 : o.grandTotal - advancePaid(o));

export const TYPE_LABEL: Record<string, string> = {
  delivery: "Delivery",
  pickup: "Takeaway",
  dine_in: "Dine-in",
};

export const STATUS_TONE: Record<string, string> = {
  pending: "bg-amber-100 text-amber-900 border-amber-300",
  accepted: "bg-sky-100 text-sky-900 border-sky-300",
  preparing: "bg-orange-100 text-orange-900 border-orange-300",
  ready: "bg-emerald-100 text-emerald-900 border-emerald-300",
  dispatched: "bg-indigo-100 text-indigo-900 border-indigo-300",
  completed: "bg-stone-200 text-stone-800 border-stone-300",
  cancelled: "bg-rose-100 text-rose-900 border-rose-300",
  unpaid: "bg-stone-100 text-stone-700 border-stone-300",
  receipt_submitted: "bg-amber-100 text-amber-900 border-amber-300",
  pending_verification: "bg-amber-100 text-amber-900 border-amber-300",
  verified: "bg-emerald-100 text-emerald-900 border-emerald-300",
  rejected: "bg-rose-100 text-rose-900 border-rose-300",
  refunded: "bg-violet-100 text-violet-900 border-violet-300",
  confirmed: "bg-emerald-100 text-emerald-900 border-emerald-300",
  seated: "bg-sky-100 text-sky-900 border-sky-300",
  no_show: "bg-rose-100 text-rose-900 border-rose-300",
  available: "bg-emerald-100 text-emerald-900 border-emerald-300",
  reserved: "bg-amber-100 text-amber-900 border-amber-300",
  occupied: "bg-orange-100 text-orange-900 border-orange-300",
  cleaning: "bg-sky-100 text-sky-900 border-sky-300",
  unavailable: "bg-stone-200 text-stone-700 border-stone-300",
};

export function label(s: string): string {
  return STATUS_LABEL[s] ?? PAYMENT_LABEL[s] ?? TYPE_LABEL[s] ?? s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Drinks and sides staff add to almost every order. Whole words, so "steak" is not "tea". */
export const QUICK_EXTRA = /\b(cola|coke|pepsi|sprite|7up|cold drinks?|water|raita|salad|roti|naan|tea|lassi|fries)\b/i;

export function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function slugify(s: string): string {
  return s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function errMsg(e: unknown): string {
  if (!e) return "Something went wrong";
  const anyE = e as { data?: { error?: string }; message?: string };
  return anyE?.data?.error ?? anyE?.message ?? "Something went wrong";
}

/** Today as YYYY-MM-DD on this device's clock. */
export const todayLocal = () => new Date().toLocaleDateString("sv-SE");

/** What the guest will pay, shown before ordering. The server works out the final total itself. */
export function orderCharges(branch: { taxRatePercent: number; serviceChargePercent: number } | undefined, orderType: string, amount: number) {
  const tax = Math.round((amount * (branch?.taxRatePercent ?? 0)) / 100);
  const service = orderType === "dine_in" ? Math.round((amount * (branch?.serviceChargePercent ?? 0)) / 100) : 0;
  return { tax, service, total: amount + tax + service };
}

/** How staff call an order: Table T-01, Pickup-3, D-2. */
export function orderLabel(o: { orderType: string; orderNumber: string; tableNumber?: string | null; dailyNumber?: number | null }) {
  if (o.dailyNumber) return `${{ pickup: "Pickup", delivery: "D" }[o.orderType] ?? "Walk-in"}-${o.dailyNumber}`;
  return o.orderType === "dine_in" && o.tableNumber && o.tableNumber !== "Walk-in" ? `Table ${o.tableNumber}` : o.orderNumber;
}

/** Where an order is now, in words for the counter. */
export const STAGE: Record<string, string> = { pending: "New, not accepted", accepted: "Waiting for kitchen", preparing: "Cooking", ready: "Ready", dispatched: "On the way" };

/** How long since a moment, like "20 min", "1h 10m" or "3 days". */
export function since(when: string) {
  const min = Math.max(0, Math.floor((Date.now() - new Date(when).getTime()) / 60000));
  if (min < 1) return "Now";
  if (min < 60) return `${min} min`;
  if (min < 1440) return `${Math.floor(min / 60)}h ${min % 60}m`;
  const days = Math.floor(min / 1440);
  return `${days} day${days === 1 ? "" : "s"}`;
}
export const ago = (when: string) => (Date.now() - new Date(when).getTime() < 60000 ? "Just now" : `${since(when)} ago`);

type Cooking = { status: string; items: Array<{ kitchenStatus?: string }> };
/** Every dish is cooked. The order may say so itself, or each of its dishes. */
export const isReady = (o: Cooking) => {
  const dishes = o.items.filter((i) => i.kitchenStatus !== "voided");
  return o.status === "ready" || (["accepted", "preparing"].includes(o.status) && dishes.length > 0 && dishes.every((i) => i.kitchenStatus === "ready" || i.kitchenStatus === "served"));
};
export const isServed = (o: Cooking) => o.items.some((i) => i.kitchenStatus === "served") && o.items.every((i) => ["served", "voided"].includes(i.kitchenStatus ?? ""));
export const stageOf = (o: Cooking) => (isReady(o) ? (isServed(o) ? "Served" : "Ready") : STAGE[o.status] ?? o.status);
