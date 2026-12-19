import { and, eq } from "drizzle-orm";
import { db, inventoryItemsTable, stockMovementsTable, storesTable, storeStockBalancesTable } from "@workspace/db";
import { HttpError } from "./httpError";
import { round3, type Tx } from "./orderEffects";

export type Item = typeof inventoryItemsTable.$inferSelect;
export type Store = typeof storesTable.$inferSelect;

/** Reads one ingredient and holds it, so two people cannot use the same stock at once. */
export async function lockItem(tx: Tx, id: number) {
  const [item] = await tx
    .select()
    .from(inventoryItemsTable)
    .where(eq(inventoryItemsTable.id, id))
    .for("update");
  if (!item || !item.isActive) throw new HttpError(404, "Ingredient not found");
  return item;
}

/** A main store keeps its stock on the ingredient itself, so it has no id here. */
export const placeId = (store: Store) => (store.storeType === "main" ? null : store.id);

export async function getStore(tx: Tx, id: number) {
  const [store] = await tx.select().from(storesTable).where(eq(storesTable.id, id));
  if (!store || !store.isActive) throw new HttpError(404, "This store or center was not found.");
  return store;
}

/** Stock never crosses from one branch to another by mistake. */
export function sameBranch(item: Item, store: Store) {
  if (item.branchId && store.branchId && item.branchId !== store.branchId)
    throw new HttpError(409, `${item.name} belongs to another branch.`);
}

async function balanceRow(tx: Tx, storeId: number, itemId: number) {
  const [row] = await tx
    .select()
    .from(storeStockBalancesTable)
    .where(and(eq(storeStockBalancesTable.storeId, storeId), eq(storeStockBalancesTable.inventoryItemId, itemId)));
  return row;
}

/** How much of a locked ingredient is in one place. */
export const stockAt = async (tx: Tx, item: Item, storeId: number | null) =>
  storeId === null ? item.currentStock : ((await balanceRow(tx, storeId, item.id))?.quantity ?? 0);

/** Saves the balance of a center or extra store. `values` is the new quantity, the amount to keep, or both. */
export async function saveBalance(
  tx: Tx,
  storeId: number,
  item: Item,
  values: { quantity?: number; keepQuantity?: number },
) {
  const row = await balanceRow(tx, storeId, item.id);
  if (row) {
    await tx
      .update(storeStockBalancesTable)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(storeStockBalancesTable.id, row.id));
    return;
  }
  const store = await getStore(tx, storeId);
  await tx.insert(storeStockBalancesTable).values({
    storeId,
    storeName: store.name,
    inventoryItemId: item.id,
    inventoryItemName: item.name,
    unit: item.unit,
    ...values,
  });
}

/**
 * The only way stock changes: the balance and its record are written together.
 * Positive adds, negative takes out. It never goes below zero.
 * Lock the ingredient first. Without a storeId it is the main store.
 */
export async function moveStock(
  tx: Tx,
  item: Item,
  quantity: number,
  entry: {
    movementType: string;
    reason: string;
    actor: string;
    reference?: string | null;
    branchId?: number | null;
    unitCost?: number;
    fromStoreName?: string;
    toStoreName?: string;
    storeId?: number | null;
    centerId?: number | null;
  },
  changes: Partial<typeof inventoryItemsTable.$inferInsert> = {},
) {
  const storeId = entry.storeId ?? null;
  const before = await stockAt(tx, item, storeId);
  const after = round3(before + quantity);
  if (after < 0) throw new HttpError(409, `Only ${before} ${item.unit} of ${item.name} is in stock here.`);

  const currentStock = storeId === null ? after : item.currentStock;
  if (storeId !== null) await saveBalance(tx, storeId, item, { quantity: after });
  if (storeId === null || Object.keys(changes).length)
    await tx
      .update(inventoryItemsTable)
      .set({ ...changes, currentStock, updatedAt: new Date() })
      .where(eq(inventoryItemsTable.id, item.id));

  const unitCost = entry.unitCost ?? item.unitCost;
  const [movement] = await tx
    .insert(stockMovementsTable)
    .values({
      ...entry,
      inventoryItemId: item.id,
      inventoryItemName: item.name,
      branchId: entry.branchId !== undefined ? entry.branchId : item.branchId,
      quantity: round3(quantity),
      unit: item.unit,
      unitCost,
      totalCost: Math.round(Math.abs(quantity) * unitCost),
    })
    .returning();
  return { movement, currentStock, left: after };
}

/** Takes stock from one place and puts it in another, with a record on both sides. */
export async function transferStock(
  tx: Tx,
  item: Item,
  from: Store,
  to: Store,
  quantity: number,
  entry: { reason: string; actor: string; back?: boolean },
) {
  if (from.id === to.id) throw new HttpError(400, "Choose two different places.");
  sameBranch(item, from);
  sameBranch(item, to);
  const common = {
    reason: entry.reason,
    actor: entry.actor,
    fromStoreName: from.name,
    toStoreName: to.name,
    reference: `${entry.back ? "BACK" : "OUT"}-${(entry.back ? from : to).code ?? to.id}`.toUpperCase(),
  };
  const out = await moveStock(tx, item, -quantity, {
    ...common,
    movementType: entry.back ? "stock_return" : "stock_out",
    storeId: placeId(from),
  });
  await moveStock(tx, { ...item, currentStock: out.currentStock }, quantity, {
    ...common,
    movementType: entry.back ? "stock_return" : "stock_in",
    storeId: placeId(to),
  });
  return out;
}

const STORES = [
  ["main-store", "Main Store", "🏬"],
  ["barbiq", "BarbiQ", "🍢"],
  ["fast-food", "Fast Food", "🍔"],
  ["chinese", "Chinese", "🥡"],
  ["pakistani", "Pakistani", "🍛"],
  ["tandoor", "Tandoor", "🫓"],
  ["bar", "Bar", "🍹"],
  ["pakwan-center", "Pakwan Center", "🍲"],
  ["continental", "Continental", "🍝"],
] as const;

/** Every branch gets its own main store and centers, once. */
export async function ensureStores(branchIds: number[]) {
  const missing = async (on: Pick<Tx, "select">) => {
    const main = await on.select().from(storesTable).where(eq(storesTable.storeType, "main"));
    return branchIds.filter((id) => !main.some((s) => s.branchId === id));
  };
  if (!(await missing(db)).length) return;
  await db.transaction(async (tx) => {
    await tx.execute("select pg_advisory_xact_lock(771001)");
    for (const branchId of await missing(tx))
      await tx.insert(storesTable).values(
        STORES.map(([code, name, icon]) => ({
          branchId, code, name, icon, storeType: code === "main-store" ? "main" : "kitchen_center",
        })),
      );
  });
}

/**
 * What to buy of one ingredient. Every center says how much it should always have.
 * What the store has (and what is already ordered) covers the centers first; only the rest is bought.
 */
export function buyPlan(
  item: { minStock: number; reorderQty: number },
  inStores: number,
  onOrder: number,
  centers: Array<{ storeId: number; have: number; keep: number }>,
) {
  const short = centers
    .map((c) => ({ ...c, short: round3(Math.max(0, c.keep - c.have)) }))
    .filter((c) => c.short > 0);
  const need = round3(short.reduce((n, c) => n + c.short, 0));
  const left = round3(inStores + onOrder - need);
  const forCenters = Math.max(0, -left);
  const spare = Math.max(0, left);
  const forStore =
    item.minStock > 0 && spare <= item.minStock ? round3(Math.max(item.reorderQty, item.minStock - spare)) : 0;

  let rest = forCenters;
  const perCenter = short.map((c, i) => {
    const buy = i === short.length - 1 ? round3(rest) : round3((c.short * forCenters) / need);
    rest -= buy;
    return { ...c, buy };
  });
  return {
    centers: perCenter,
    need,
    canGiveNow: round3(Math.min(need, inStores)),
    onOrder: round3(onOrder),
    forCenters: round3(forCenters),
    forStore,
    buy: round3(forCenters + forStore),
  };
}
