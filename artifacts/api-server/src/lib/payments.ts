import type { OrderPayment, ordersTable } from "@workspace/db";
import { HttpError } from "./httpError";
import { money, rupees } from "./pricing";

type Order = typeof ordersTable.$inferSelect;

export const PAYMENT_METHODS = ["cash", "card", "bank_transfer", "qr_payment"];
/** How the till names a payment, and how the order stores it. */
export const ORDER_METHOD: Record<string, string> = { cash: "cash_at_restaurant" };
const tillMethod = (orderMethod: string) =>
  orderMethod === "cod" || orderMethod === "cash_at_restaurant" ? "cash" : orderMethod;

/** Money the guest gave before the final payment. */
export const advancePaid = (order: Pick<Order, "payments">) =>
  money(order.payments.reduce((sum, p) => sum + p.amount, 0));

/** What still has to be collected: by the rider for cash on delivery, at the counter for the rest. */
export const leftToPay = (order: Pick<Order, "payments" | "grandTotal">) =>
  money(order.grandTotal - advancePaid(order));

/** Every rupee really received for an order, with the way it was paid. */
export function moneyReceived(
  order: Pick<Order, "payments" | "grandTotal" | "paymentStatus" | "paymentMethod" | "status">,
): Array<{ method: string; amount: number }> {
  if (order.status === "cancelled" || order.paymentStatus === "refunded") return [];
  const advance = order.payments.map(({ method, amount }) => ({ method, amount }));
  return order.paymentStatus === "verified"
    ? [...advance, { method: tillMethod(order.paymentMethod), amount: leftToPay(order) }]
    : advance;
}
export const sumReceived = (order: Parameters<typeof moneyReceived>[0]) =>
  moneyReceived(order).reduce((sum, p) => sum + p.amount, 0);

/** Writes down an advance. When it covers the whole order, the order is simply paid. */
export function addPayment(
  payments: OrderPayment[],
  grandTotal: number,
  given: { amount?: unknown; method?: unknown },
  by: string,
) {
  const amount = Number(given.amount);
  const method = String(given.method ?? "");
  if (!Number.isInteger(amount) || amount < 1)
    throw new HttpError(400, "Enter the advance in whole rupees.");
  if (!PAYMENT_METHODS.includes(method)) throw new HttpError(400, "Choose how the guest paid the advance.");
  const left = leftToPay({ payments, grandTotal });
  if (amount > left) throw new HttpError(400, `Only ${rupees(left)} is left to pay.`);
  if (amount === left)
    return { paymentStatus: "verified", paymentMethod: ORDER_METHOD[method] ?? method, paymentVerificationNote: null };
  return {
    payments: [
      ...payments,
      { id: Math.max(0, ...payments.map((p) => p.id)) + 1, amount, method, by, at: new Date().toISOString() },
    ],
  };
}

/** When something is added to an order that was already paid, the paid money becomes an advance and the rest is collected. */
export const moreToPay = (order: Order, grandTotal: number) =>
  order.paymentStatus === "verified" && grandTotal > order.grandTotal
    ? {
        paymentStatus: "unpaid",
        payments: [
          ...order.payments,
          {
            id: Math.max(0, ...order.payments.map((p) => p.id)) + 1,
            amount: leftToPay(order),
            method: tillMethod(order.paymentMethod),
            by: "Paid earlier",
            at: new Date().toISOString(),
          },
        ],
        // The rider brings the rest.
        ...(order.orderType === "delivery" ? { paymentMethod: "cod" } : {}),
      }
    : {};
