const KEY = "moongrill.recentOrders";

/** Order numbers placed on this device, newest first. Only the numbers are kept, no personal details. */
export function recentOrders(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}
export function rememberOrder(orderNumber: string) {
  localStorage.setItem(KEY, JSON.stringify([orderNumber, ...recentOrders().filter((x) => x !== orderNumber)].slice(0, 5)));
}
