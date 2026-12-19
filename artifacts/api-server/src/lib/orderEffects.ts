import { and, eq, gte, inArray, ne, notInArray, or, sql } from "drizzle-orm";
import {
  db,
  inventoryItemsTable,
  ordersTable,
  restaurantTablesTable,
  stockMovementsTable,
  tableHistoryTable,
  tableSessionsTable,
} from "@workspace/db";
import { nowInPakistan } from "./bookings";
import { HttpError } from "./httpError";
import { rupees } from "./pricing";

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Order = typeof ordersTable.$inferSelect;

export const CLOSED_STATUSES = ["completed", "cancelled"];
export const round3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * The next short number for this branch: Pickup-1, Pickup-2, D-1... It starts again each day,
 * but a number is never used twice while its order is still open.
 */
export async function nextDailyNumber(tx: Tx, branchId: number, orderType: string) {
  // Two orders at the same moment wait for each other here, so they cannot get one number.
  await tx.execute(sql`select pg_advisory_xact_lock(${branchId}, hashtext(${orderType}))`);
  const startOfDay = new Date(`${nowInPakistan().date}T00:00:00+05:00`);
  const [row] = await tx
    .select({ last: sql<number>`coalesce(max(${ordersTable.dailyNumber}), 0)::int` })
    .from(ordersTable)
    .where(
      and(
        eq(ordersTable.branchId, branchId),
        eq(ordersTable.orderType, orderType),
        or(
          gte(ordersTable.createdAt, startOfDay),
          notInArray(ordersTable.status, CLOSED_STATUSES),
        ),
      ),
    );
  return row.last + 1;
}

/** When something is added to an order that was already paid, staff must collect the rest. */
export const moreToPay = (order: Order, grandTotal: number) =>
  order.paymentStatus === "verified" && grandTotal > order.grandTotal
    ? {
        paymentStatus: "unpaid",
        paymentVerificationNote: `${rupees(order.grandTotal)} was already paid. Collect ${rupees(grandTotal - order.grandTotal)} more.`,
      }
    : {};

/** Orders still running on a table. */
export const openOrdersOnTable = (tx: Tx, branchId: number, table: string) =>
  tx
    .select({ id: ordersTable.id, orderNumber: ordersTable.orderNumber })
    .from(ordersTable)
    .where(
      and(
        eq(ordersTable.branchId, branchId),
        eq(ordersTable.orderType, "dine_in"),
        eq(ordersTable.tableNumber, table),
        notInArray(ordersTable.status, CLOSED_STATUSES),
      ),
    );

async function lockTable(tx: Tx, branchId: number, name: string) {
  const [table] = await tx
    .select()
    .from(restaurantTablesTable)
    .where(
      and(
        eq(restaurantTablesTable.branchId, branchId),
        eq(restaurantTablesTable.name, name),
      ),
    )
    .for("update");
  return table;
}

/** A dine-in order taken by staff marks its table busy. A second order joins the same guests. */
export async function seatTableForOrder(tx: Tx, order: Order, actor: string) {
  if (order.orderType !== "dine_in" || !order.tableNumber) return;
  const table = await lockTable(tx, order.branchId, order.tableNumber);
  if (!table) return;
  if (table.status === "unavailable")
    throw new HttpError(409, `${table.name} is out of use. Please choose another table.`);
  if (table.activeSessionId) return;

  const [session] = await tx
    .insert(tableSessionsTable)
    .values({
      branchId: order.branchId,
      tableId: table.id,
      tableName: table.name,
      waiterName: table.waiterName || actor,
      guestName: order.customerName,
      guestCount: table.capacity,
      status: "active",
    })
    .returning();
  await tx
    .update(restaurantTablesTable)
    .set({ status: "occupied", activeSessionId: session.id })
    .where(eq(restaurantTablesTable.id, table.id));
  await tx.insert(tableHistoryTable).values({
    branchId: order.branchId,
    tableId: table.id,
    tableName: table.name,
    action: "seated",
    details: `Order ${order.orderNumber}`,
    actor,
  });
}

/** Tables joined to this one become free together with it. */
export const freeJoinedTables = (tx: Tx, tableId: number) =>
  tx
    .update(restaurantTablesTable)
    .set({ status: "available", mergedIntoTableId: null })
    .where(eq(restaurantTablesTable.mergedIntoTableId, tableId));

/** When the last order of a table is completed, the table is free again. */
async function freeTableAfterOrder(tx: Tx, order: Order, actor: string) {
  if (order.orderType !== "dine_in" || !order.tableNumber) return;
  const table = await lockTable(tx, order.branchId, order.tableNumber);
  if (!table?.activeSessionId) return;
  if ((await openOrdersOnTable(tx, order.branchId, table.name)).length) return;

  await tx
    .update(tableSessionsTable)
    .set({ status: "closed", closedAt: new Date() })
    .where(eq(tableSessionsTable.id, table.activeSessionId));
  await tx
    .update(restaurantTablesTable)
    .set({ status: "available", activeSessionId: null })
    .where(eq(restaurantTablesTable.id, table.id));
  await freeJoinedTables(tx, table.id);
  await tx.insert(tableHistoryTable).values({
    branchId: order.branchId,
    tableId: table.id,
    tableName: table.name,
    action: "closed",
    details: `Order ${order.orderNumber} completed`,
    actor,
  });
}

/** Puts back what an order took from stock. Only for orders cancelled before cooking. */
async function returnIngredients(tx: Tx, order: Order, actor: string) {
  const used = await tx
    .select()
    .from(stockMovementsTable)
    .where(
      and(
        eq(stockMovementsTable.reference, order.orderNumber),
        eq(stockMovementsTable.movementType, "sale_consumption"),
        ne(stockMovementsTable.quantity, 0),
      ),
    );
  if (!used.length) return;
  const back = new Map<number, number>();
  for (const m of used)
    back.set(m.inventoryItemId, round3((back.get(m.inventoryItemId) ?? 0) - m.quantity));

  const items = await tx
    .select()
    .from(inventoryItemsTable)
    .where(inArray(inventoryItemsTable.id, [...back.keys()]))
    .orderBy(inventoryItemsTable.id)
    .for("update");
  for (const item of items) {
    const quantity = back.get(item.id) ?? 0;
    await tx
      .update(inventoryItemsTable)
      .set({ currentStock: round3(item.currentStock + quantity), updatedAt: new Date() })
      .where(eq(inventoryItemsTable.id, item.id));
    await tx.insert(stockMovementsTable).values({
      inventoryItemId: item.id,
      inventoryItemName: item.name,
      branchId: order.branchId,
      movementType: "sale_return",
      quantity,
      unit: item.unit,
      unitCost: item.unitCost,
      totalCost: Math.round(quantity * item.unitCost),
      reference: order.orderNumber,
      reason: "Order cancelled before cooking",
      actor,
    });
  }
}

/**
 * Checks a status change and does what must go with it. Call it inside the transaction,
 * with the order row locked, from every place that changes an order's status.
 */
export async function changeOrderStatus(
  tx: Tx,
  order: Order,
  next: string,
  actor: string,
) {
  if (next === order.status) return;
  if (CLOSED_STATUSES.includes(order.status))
    throw new HttpError(400, `This order is already ${order.status} and cannot be changed.`);

  if (next === "completed") {
    // The rider brings cash on delivery later. Everyone else pays first.
    const riderCash = order.orderType === "delivery" && order.paymentMethod === "cod";
    if (order.paymentStatus !== "verified" && !riderCash)
      throw new HttpError(409, "Take the payment first, then complete the order.");
  }
  await tx
    .update(ordersTable)
    .set({ status: next, updatedAt: new Date() })
    .where(eq(ordersTable.id, order.id));
  if (next === "completed") await freeTableAfterOrder(tx, order, actor);
  if (next === "cancelled" && ["pending", "accepted"].includes(order.status))
    await returnIngredients(tx, order, actor);
}
