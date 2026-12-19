import { eq } from "drizzle-orm";
import { inventoryItemsTable, stockMovementsTable } from "@workspace/db";
import { HttpError } from "./httpError";
import { round3, type Tx } from "./orderEffects";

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

/**
 * The only way stock changes: the balance and its record are written together.
 * Positive adds, negative takes out. It never goes below zero.
 */
export async function moveStock(
  tx: Tx,
  item: typeof inventoryItemsTable.$inferSelect,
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
  },
  changes: Partial<typeof inventoryItemsTable.$inferInsert> = {},
) {
  const currentStock = round3(item.currentStock + quantity);
  if (currentStock < 0)
    throw new HttpError(409, `Only ${item.currentStock} ${item.unit} of ${item.name} is in stock.`);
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
  return { movement, currentStock };
}
