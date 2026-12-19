import type { Order } from "@workspace/api-client-react";
import { leftToPay } from "@/lib/format";

/** 0300 1234567 and +92 300 1234567 are the same guest. Made-up numbers belong to nobody. */
const phoneKey = (phone: string) => {
  const digits = phone.replace(/\D/g, "").slice(-10);
  return digits.length === 10 && !/0{6}|(\d)\1{6}/.test(digits) ? digits : null;
};

export interface ReturningGuest {
  name: string;
  visits: number;
  spent: number;
  last: Order;
  /** The dishes this guest orders most. */
  usual: Array<{ menuItemId: number; name: string }>;
  /** The newest order with an address, to fill in a delivery. */
  lastDelivery?: Order;
}

/** What we know about a phone number from earlier orders. Nothing for a new guest. */
export function returningGuest(phone: string, orders: Order[], exceptId?: number): ReturningGuest | null {
  const key = phoneKey(phone);
  if (!key) return null;
  const before = orders
    .filter((o) => o.id !== exceptId && (!exceptId || o.id < exceptId) && o.status !== "cancelled" && phoneKey(o.customerPhone) === key)
    .sort((a, b) => b.id - a.id);
  if (!before.length) return null;
  const count = new Map<number, { menuItemId: number; name: string; n: number }>();
  for (const i of before.flatMap((o) => o.items)) {
    const seen = count.get(i.menuItemId) ?? { menuItemId: i.menuItemId, name: i.itemName, n: 0 };
    count.set(i.menuItemId, { ...seen, n: seen.n + i.quantity });
  }
  return {
    name: before.find((o) => o.customerName !== "Walk-in Guest")?.customerName ?? "Guest",
    visits: before.length,
    spent: before.reduce((sum, o) => sum + o.grandTotal - leftToPay(o), 0),
    last: before[0],
    usual: [...count.values()].sort((a, b) => b.n - a.n).slice(0, 3),
    lastDelivery: before.find((o) => o.deliveryAddress),
  };
}
