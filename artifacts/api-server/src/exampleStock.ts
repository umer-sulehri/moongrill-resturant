/**
 * Adds example raw materials and center stock to the first branch, once.
 * Every item has a code that starts with EX- and every record says "Example data".
 *   DATABASE_URL=... npx tsx src/exampleStock.ts
 */
import { and, asc, eq, like } from "drizzle-orm";
import { db, pool, branchesTable, inventoryItemsTable, storesTable, suppliersTable } from "@workspace/db";
import { ensureStores, moveStock, saveBalance } from "./lib/stock";

/** center: [given, should always keep, used, wasted] */
type Uses = Record<string, [number, number, number, number]>;
const ROWS: Array<[name: string, category: string, unit: string, stock: number, min: number, reorder: number, price: number, uses: Uses]> = [
  ["Milk (Buffalo)", "Dairy & Milk", "litre", 60, 20, 40, 220, { bar: [25, 25, 14, 1], "pakwan-center": [8, 8, 5, 0], continental: [5, 6, 3, 0] }],
  ["Milk (Goat)", "Dairy & Milk", "litre", 15, 5, 10, 300, { bar: [5, 5, 2, 0] }],
  ["Yogurt", "Dairy & Milk", "kg", 30, 10, 20, 250, { barbiq: [8, 8, 6, 0], pakistani: [8, 8, 5, 0.5], tandoor: [3, 3, 2, 0] }],
  ["Cream", "Dairy & Milk", "litre", 12, 4, 8, 900, { continental: [4, 4, 2.5, 0], bar: [2, 2, 1, 0] }],
  ["Beef boneless", "Meat & Beef", "kg", 40, 12, 25, 1300, { barbiq: [10, 12, 8, 0], pakistani: [8, 8, 6, 0], chinese: [4, 4, 2.5, 0], "pakwan-center": [8, 10, 7, 0] }],
  ["Beef mince", "Meat & Beef", "kg", 20, 6, 15, 1200, { barbiq: [8, 8, 5, 0.5], "fast-food": [6, 6, 4, 0] }],
  ["Chicken boneless", "Poultry", "kg", 45, 15, 30, 950, { "fast-food": [12, 15, 10, 0.5], chinese: [8, 8, 5, 0], continental: [6, 6, 4, 0], barbiq: [10, 10, 7, 0] }],
  ["Eggs", "Poultry", "piece", 360, 120, 240, 28, { "fast-food": [60, 60, 35, 3], chinese: [60, 60, 40, 0], tandoor: [12, 12, 6, 0] }],
  ["Onion", "Vegetables & Produce", "kg", 80, 25, 50, 120, { pakistani: [15, 15, 10, 1], barbiq: [6, 6, 4, 0], chinese: [5, 5, 3, 0], "pakwan-center": [12, 12, 9, 0] }],
  ["Tomato", "Vegetables & Produce", "kg", 50, 15, 40, 150, { pakistani: [12, 14, 10, 0.5], "fast-food": [4, 4, 3, 0], "pakwan-center": [6, 6, 4, 0] }],
  ["Potato", "Vegetables & Produce", "kg", 60, 20, 40, 90, { "fast-food": [20, 25, 16, 1] }],
  ["Garlic", "Vegetables & Produce", "kg", 10, 3, 6, 500, { pakistani: [2, 2, 1, 0], chinese: [1.5, 1.5, 0.8, 0] }],
  ["Capsicum", "Vegetables & Produce", "kg", 15, 5, 10, 300, { chinese: [5, 5, 3, 0.5], "fast-food": [3, 3, 2, 0], continental: [2, 2, 1, 0] }],
  ["Lemon", "Vegetables & Produce", "kg", 8, 3, 6, 250, { bar: [3, 4, 2, 0], barbiq: [1, 1, 0.5, 0] }],
  ["Salt", "Spices & Dry Goods", "kg", 25, 5, 20, 60, { pakistani: [2, 2, 0.5, 0], tandoor: [2, 2, 0.5, 0], "pakwan-center": [2, 2, 1, 0] }],
  ["Red chilli powder", "Spices & Dry Goods", "kg", 10, 3, 6, 900, { pakistani: [1.5, 1.5, 0.6, 0], barbiq: [1.5, 1.5, 0.8, 0] }],
  ["Sugar", "Spices & Dry Goods", "kg", 40, 10, 30, 160, { bar: [8, 8, 4, 0] }],
  ["Tea leaves", "Spices & Dry Goods", "kg", 6, 2, 5, 1800, { bar: [1.5, 1.5, 0.5, 0] }],
  ["Flour (Atta)", "Grains & Flour", "kg", 120, 40, 80, 130, { tandoor: [40, 40, 28, 0] }],
  ["Fine flour (Maida)", "Grains & Flour", "kg", 50, 15, 40, 150, { tandoor: [15, 15, 9, 0], "fast-food": [10, 12, 8, 0] }],
  ["Basmati rice", "Grains & Flour", "kg", 100, 30, 75, 380, { "pakwan-center": [35, 45, 30, 0], chinese: [10, 10, 6, 0] }],
  ["Pasta", "Grains & Flour", "kg", 10, 4, 10, 450, { continental: [4, 4, 2, 0] }],
  ["Noodles", "Grains & Flour", "kg", 12, 4, 10, 500, { chinese: [5, 6, 4, 0] }],
  ["Cooking oil", "Liquid Items", "litre", 80, 25, 50, 520, { "fast-food": [20, 20, 12, 0], pakistani: [10, 10, 6, 0], chinese: [8, 8, 4, 0], "pakwan-center": [10, 10, 7, 0] }],
  ["Soya sauce", "Liquid Items", "litre", 8, 3, 6, 600, { chinese: [3, 3, 1, 0] }],
  ["Ketchup", "Liquid Items", "kg", 20, 6, 12, 400, { "fast-food": [6, 6, 3, 0] }],
  ["Cold drink bottle", "Beverages", "piece", 240, 96, 240, 80, { bar: [96, 96, 52, 0] }],
  ["Mineral water", "Beverages", "piece", 200, 72, 144, 50, { bar: [72, 72, 40, 0] }],
  ["Takeaway box", "Packaging", "piece", 500, 150, 500, 25, { "fast-food": [100, 100, 60, 0], pakistani: [40, 40, 25, 0], chinese: [40, 40, 22, 0] }],
];
const SUPPLIER: Array<[RegExp, RegExp]> = [[/dairy/i, /dairy/i], [/beef|poultry/i, /meats & poultry/i], [/spices|grains|liquid/i, /spices/i], [/packaging/i, /packaging/i]];
const note = { actor: "Example data", reference: "EXAMPLE" };

const [branch] = await db.select().from(branchesTable).orderBy(asc(branchesTable.id)).limit(1);
if (!branch) throw new Error("There is no branch yet.");
await ensureStores([branch.id]);
const added = await db.transaction(async (tx) => {
  const [before] = await tx.select().from(inventoryItemsTable).where(like(inventoryItemsTable.sku, "EX-%")).limit(1);
  if (before) return 0;
  const stores = await tx.select().from(storesTable).where(and(eq(storesTable.branchId, branch.id), eq(storesTable.isActive, true)));
  const suppliers = await tx.select().from(suppliersTable).where(eq(suppliersTable.isActive, true));
  const names = new Set((await tx.select().from(inventoryItemsTable).where(eq(inventoryItemsTable.isActive, true))).map((i) => i.name.toLowerCase()));
  let n = 0;
  for (const [name, category, unit, stock, minStock, reorderQty, unitCost, uses] of ROWS) {
    if (names.has(name.toLowerCase())) continue;
    const wanted = SUPPLIER.find(([c]) => c.test(category))?.[1];
    let [item] = await tx
      .insert(inventoryItemsTable)
      .values({
        branchId: branch.id, sku: `EX-${String(n + 1).padStart(2, "0")}`, name, category, unit, currentStock: 0, minStock, reorderQty, unitCost,
        supplierId: (wanted && suppliers.find((s) => wanted.test(s.name))?.id) || null,
      })
      .returning();
    const move = async (quantity: number, movementType: string, reason: string, place: { storeId?: number; toStoreName?: string; fromStoreName?: string } = {}) => {
      const { currentStock } = await moveStock(tx, item, quantity, { ...note, movementType, reason, ...place });
      item = { ...item, currentStock };
    };
    await move(stock, "manual_adjustment", "Example opening stock");
    for (const [code, [given, keep, used, wasted]] of Object.entries(uses)) {
      const center = stores.find((s) => s.code === code);
      if (!center) continue;
      const names = { fromStoreName: "Main Store", toStoreName: center.name };
      await move(-given, "stock_out", `Example: given to ${center.name}`, names);
      await move(given, "stock_in", `Example: given to ${center.name}`, { ...names, storeId: center.id });
      await move(-used, "center_use", "Example: counted at closing", { storeId: center.id });
      if (wasted) await move(-wasted, "wastage", "Example: spoiled", { storeId: center.id });
      await saveBalance(tx, center.id, item, { keepQuantity: keep });
    }
    n++;
  }
  return n;
});
console.log(added ? `${added} example items added to ${branch.name}.` : "The example items are already there. Nothing changed.");
await pool.end();
