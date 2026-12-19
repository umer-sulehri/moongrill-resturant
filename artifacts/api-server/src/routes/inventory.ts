import { Router, type IRouter, type Request, type Response } from "express";
import { and, eq, desc, asc, inArray } from "drizzle-orm";
import { z } from "zod/v4";
import {
  db,
  storesTable,
  rawMaterialCategoriesTable,
  storeStockBalancesTable,
  inventoryItemsTable,
  stockMovementsTable,
  recipesTable,
  recipeIngredientsTable,
  menuItemsTable,
  suppliersTable,
  financeTransactionsTable,
} from "@workspace/db";
import { ensureErpSeeded } from "../lib/seedErp";
import { HttpError } from "../lib/httpError";
import { logger } from "../lib/logger";
import { nowInPakistan } from "../lib/bookings";
import { round3 } from "../lib/orderEffects";
import { lockItem, moveStock } from "../lib/stock";

const router: IRouter = Router();

const CreateInventorySchema = z.object({
  branchId: z.number().int().nullable().optional(),
  sku: z.string().min(1),
  name: z.string().min(1),
  category: z.string().min(1),
  unit: z.string().min(1),
  currentStock: z.number().min(0).default(0),
  minStock: z.number().min(0).default(5),
  reorderQty: z.number().min(0).default(20),
  unitCost: z.number().min(0).default(0),
  supplierId: z.number().int().nullable().optional(),
  expiryDate: z.string().nullable().optional(),
});

const AdjustStockSchema = z.object({
  inventoryItemId: z.number().int(),
  movementType: z.enum(["purchase_receipt", "sale_consumption", "wastage", "damage", "manual_adjustment"]),
  quantity: z.number(), // positive for in, or positive magnitude for wastage/damage (we normalize sign)
  reason: z.string().min(1),
  reference: z.string().nullable().optional(),
  actor: z.string().optional(),
  expiryDate: z.string().nullable().optional(),
});

const RecipeSchema = z.object({
  menuItemId: z.number().int(),
  name: z.string().min(1),
  yieldServings: z.number().int().min(1).default(1),
  prepTimeMinutes: z.number().int().min(1).default(20),
  instructions: z.string().nullable().optional(),
  ingredients: z.array(
    z.object({
      inventoryItemId: z.number().int(),
      quantity: z.number().positive(),
    }),
  ),
});

const DEFAULT_STORES = [
  { name: "Main Store", storeType: "main" },
  { name: "BarbiQ", storeType: "kitchen_center" },
  { name: "Fast Food", storeType: "kitchen_center" },
  { name: "Chinese", storeType: "kitchen_center" },
  { name: "Pakistani", storeType: "kitchen_center" },
  { name: "Tandoor", storeType: "kitchen_center" },
  { name: "Bar", storeType: "kitchen_center" },
  { name: "Pakwan Center", storeType: "kitchen_center" },
  { name: "Continental", storeType: "kitchen_center" },
];

const DEFAULT_RAW_CATEGORIES = [
  "Dairy & Milk",
  "Meat & Beef",
  "Poultry",
  "Liquid Items",
  "Vegetables & Produce",
  "Spices & Dry Goods",
  "Grains & Flour",
  "Beverages",
  "Packaging",
];

async function ensureStoresAndCategories(branchId?: number) {
  const existingStores = await db.select().from(storesTable);
  if (existingStores.length === 0) {
    await db.insert(storesTable).values(
      DEFAULT_STORES.map((s) => ({
        branchId: branchId ?? 1,
        name: s.name,
        storeType: s.storeType,
      })),
    );
  }
  const existingCats = await db.select().from(rawMaterialCategoriesTable);
  if (existingCats.length === 0) {
    await db
      .insert(rawMaterialCategoriesTable)
      .values(DEFAULT_RAW_CATEGORIES.map((name) => ({ name })));
  }
}

// ── Inventory Summary & Items ───────────────────────────────────────────────
router.get("/inventory", async (req: Request, res: Response) => {
  try {
    await ensureErpSeeded();
    const branchId = req.query.branchId ? Number(req.query.branchId) : undefined;
    await ensureStoresAndCategories(branchId);

    const [items, suppliers, movements, stores, rawCategories, storeBalances] = await Promise.all([
      db.select().from(inventoryItemsTable).where(eq(inventoryItemsTable.isActive, true)).orderBy(asc(inventoryItemsTable.name)),
      db.select().from(suppliersTable),
      db.select().from(stockMovementsTable).orderBy(desc(stockMovementsTable.createdAt)).limit(100),
      db.select().from(storesTable).orderBy(asc(storesTable.id)),
      db.select().from(rawMaterialCategoriesTable).orderBy(asc(rawMaterialCategoriesTable.name)),
      db.select().from(storeStockBalancesTable).orderBy(asc(storeStockBalancesTable.storeName)),
    ]);

    const supplierMap = new Map(suppliers.map((s) => [s.id, s.name]));
    const filtered =
      branchId && !Number.isNaN(branchId)
        ? items.filter((i) => i.branchId === null || i.branchId === branchId)
        : items;

    const now = new Date();
    const soonThreshold = new Date();
    soonThreshold.setDate(now.getDate() + 7);

    const enriched = filtered.map((it) => {
      const isLowStock = it.currentStock <= it.minStock;
      let expiryStatus: "ok" | "expiring_soon" | "expired" = "ok";
      if (it.expiryDate) {
        const exp = new Date(it.expiryDate);
        if (exp < now) expiryStatus = "expired";
        else if (exp <= soonThreshold) expiryStatus = "expiring_soon";
      }
      return {
        ...it,
        supplierName: it.supplierId ? supplierMap.get(it.supplierId) ?? null : null,
        stockValue: Math.round(it.currentStock * it.unitCost),
        isLowStock,
        expiryStatus,
      };
    });

    const filteredMovements =
      branchId && !Number.isNaN(branchId)
        ? movements.filter((m) => m.branchId === null || m.branchId === branchId)
        : movements;

    const wastageMovements = filteredMovements.filter(
      (m) => m.movementType === "wastage" || m.movementType === "damage",
    );

    res.json({
      items: enriched,
      stores,
      rawCategories,
      storeBalances,
      movements: filteredMovements.map((m) => ({ ...m, createdAt: m.createdAt.toISOString() })),
      alerts: {
        lowStockCount: enriched.filter((i) => i.isLowStock).length,
        expiringSoonCount: enriched.filter((i) => i.expiryStatus === "expiring_soon").length,
        expiredCount: enriched.filter((i) => i.expiryStatus === "expired").length,
        totalValuation: enriched.reduce((s, i) => s + i.stockValue, 0),
        totalWastageCost: wastageMovements.reduce((s, m) => s + Math.abs(m.totalCost), 0),
      },
    });
  } catch (err) {
    req.log.error({ err }, "Failed to fetch inventory");
    res.status(500).json({ error: "Failed to load inventory" });
  }
});

router.post("/inventory/items", async (req: Request, res: Response) => {
  try {
    await ensureErpSeeded();
    const parsed = CreateInventorySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid inventory item" });
      return;
    }
    const d = parsed.data;
    const existingItems = await db
      .select()
      .from(inventoryItemsTable)
      .where(eq(inventoryItemsTable.isActive, true));
    if (
      existingItems.some(
        (it) =>
          it.sku.trim().toLowerCase() === d.sku.trim().toLowerCase() ||
          it.name.trim().toLowerCase() === d.name.trim().toLowerCase(),
      )
    ) {
      res.status(409).json({ error: `Ingredient "${d.name}" or SKU "${d.sku}" already exists.` });
      return;
    }
    const [created] = await db
      .insert(inventoryItemsTable)
      .values({
        branchId: d.branchId ?? null,
        sku: d.sku.trim(),
        name: d.name.trim(),
        category: d.category,
        unit: d.unit,
        currentStock: d.currentStock,
        minStock: d.minStock,
        reorderQty: d.reorderQty,
        unitCost: d.unitCost,
        supplierId: d.supplierId ?? null,
        expiryDate: d.expiryDate ?? null,
      })
      .returning();

    if (d.currentStock > 0) {
      await db.insert(stockMovementsTable).values({
        inventoryItemId: created.id,
        inventoryItemName: created.name,
        branchId: created.branchId,
        movementType: "manual_adjustment",
        quantity: d.currentStock,
        unit: created.unit,
        unitCost: created.unitCost,
        totalCost: Math.round(d.currentStock * created.unitCost),
        reference: "OPENING",
        reason: "Opening stock balance",
        actor: "Admin",
      });
    }

    res.status(201).json(created);
  } catch (err) {
    req.log.error({ err }, "Failed to create inventory item");
    res.status(500).json({ error: "Failed to create inventory item" });
  }
});

router.patch("/inventory/items/:id", async (req: Request, res: Response) => {
  try {
    const parsed = CreateInventorySchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid update" });
      return;
    }
    // Only save what was sent: the schema's defaults are for new ingredients.
    const sent = Object.fromEntries(
      Object.entries(parsed.data).filter(([key]) => key in req.body && key !== "currentStock"),
    );
    const counted = "currentStock" in req.body ? parsed.data.currentStock : undefined;
    const updated = await db.transaction(async (tx) => {
      const item = await lockItem(tx, Number(req.params.id));
      const [row] = await tx
        .update(inventoryItemsTable)
        .set({ ...sent, updatedAt: new Date() })
        .where(eq(inventoryItemsTable.id, item.id))
        .returning();
      if (counted === undefined || counted === item.currentStock) return row;
      const { currentStock } = await moveStock(tx, row, round3(counted - item.currentStock), {
        movementType: "manual_adjustment",
        reason: `Stock count corrected from ${item.currentStock} to ${counted}`,
        reference: "COUNT",
        actor: req.staff?.fullName ?? "Staff",
      });
      return { ...row, currentStock };
    });
    res.json(updated);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    req.log.error({ err }, "Failed to update ingredient");
    res.status(500).json({ error: "Failed to update ingredient" });
  }
});

router.post("/inventory/stores", async (req: Request, res: Response) => {
  try {
    const name = String(req.body.name || "").trim();
    if (!name) { res.status(400).json({ error: "Store name is required" }); return; }
    const [row] = await db
      .insert(storesTable)
      .values({
        branchId: req.body.branchId ? Number(req.body.branchId) : 1,
        name,
        storeType: req.body.storeType === "main" ? "main" : "kitchen_center",
      })
      .returning();
    res.status(201).json(row);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.post("/inventory/categories", async (req: Request, res: Response) => {
  try {
    const name = String(req.body.name || "").trim();
    if (!name) { res.status(400).json({ error: "Category name is required" }); return; }
    const [row] = await db
      .insert(rawMaterialCategoriesTable)
      .values({ name, description: req.body.description || null })
      .returning();
    res.status(201).json(row);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.post("/inventory/stock-out", async (req: Request, res: Response) => {
  try {
    await ensureErpSeeded();
    const toStoreName = String(req.body.toStoreName || "").trim();
    const fromStoreName = String(req.body.fromStoreName || "Main Store").trim();
    const quantity = round3(Number(req.body.quantity));
    if (!Number(req.body.inventoryItemId) || !toStoreName || !(quantity > 0))
      throw new HttpError(400, "Choose the ingredient, the kitchen and how much to give.");

    const result = await db.transaction(async (tx) => {
      const item = await lockItem(tx, Number(req.body.inventoryItemId));
      const stores = await tx.select().from(storesTable).where(eq(storesTable.name, toStoreName));
      const store = stores.find((s) => s.branchId === item.branchId) ?? stores[0];
      if (!store) throw new HttpError(404, `There is no kitchen called "${toStoreName}".`);

      const moved = await moveStock(tx, item, -quantity, {
        movementType: "stock_out",
        reference: `OUT-${toStoreName.toUpperCase().replace(/[^A-Z0-9]+/g, "")}`,
        reason: String(req.body.reason || `Issued to ${toStoreName}`).trim(),
        fromStoreName,
        toStoreName,
        actor: String(req.body.actor || req.staff?.fullName || "Storekeeper").trim(),
      });
      const [balance] = await tx
        .select()
        .from(storeStockBalancesTable)
        .where(
          and(
            eq(storeStockBalancesTable.storeId, store.id),
            eq(storeStockBalancesTable.inventoryItemId, item.id),
          ),
        );
      if (balance)
        await tx
          .update(storeStockBalancesTable)
          .set({ quantity: round3(balance.quantity + quantity), updatedAt: new Date() })
          .where(eq(storeStockBalancesTable.id, balance.id));
      else
        await tx.insert(storeStockBalancesTable).values({
          storeId: store.id,
          storeName: store.name,
          inventoryItemId: item.id,
          inventoryItemName: item.name,
          quantity,
          unit: item.unit,
        });
      return moved;
    });
    res.status(201).json(result);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    req.log.error({ err }, "Failed to give out stock");
    res.status(500).json({ error: "Failed to give out stock" });
  }
});

router.delete("/inventory/items/:id", async (req: Request, res: Response) => {
  try {
    // Hidden, not erased: its stock history and recipes stay readable.
    await db.transaction(async (tx) => {
      const item = await lockItem(tx, Number(req.params.id));
      if (item.currentStock > 0)
        throw new HttpError(409, `${item.currentStock} ${item.unit} of ${item.name} is still in stock. Use it or record it as wasted first.`);
      await tx
        .update(inventoryItemsTable)
        .set({ isActive: false, updatedAt: new Date() })
        .where(eq(inventoryItemsTable.id, item.id));
    });
    res.json({ deleted: true });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    req.log.error({ err }, "Failed to delete ingredient");
    res.status(500).json({ error: "Failed to delete ingredient" });
  }
});

router.post("/inventory/movements", async (req: Request, res: Response) => {
  try {
    await ensureErpSeeded();
    const parsed = AdjustStockSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid stock movement" });
      return;
    }
    const d = parsed.data;
    const out = ["wastage", "damage", "sale_consumption"].includes(d.movementType);
    const quantity = out
      ? -Math.abs(d.quantity)
      : d.movementType === "purchase_receipt"
        ? Math.abs(d.quantity)
        : d.quantity;
    if (!quantity) throw new HttpError(400, "Enter how much.");

    const result = await db.transaction(async (tx) => {
      const item = await lockItem(tx, d.inventoryItemId);
      const moved = await moveStock(
        tx,
        item,
        quantity,
        {
          movementType: d.movementType,
          reference: d.reference ?? null,
          reason: d.reason,
          actor: req.staff?.fullName ?? d.actor ?? "Staff",
        },
        d.expiryDate !== undefined ? { expiryDate: d.expiryDate } : {},
      );
      // The cost of waste is shown in Finance.
      if ((d.movementType === "wastage" || d.movementType === "damage") && moved.movement.totalCost > 0)
        await tx.insert(financeTransactionsTable).values({
          branchId: item.branchId,
          type: "expense",
          category: "Wastage",
          account: "cash",
          amount: moved.movement.totalCost,
          description: `${d.movementType === "wastage" ? "Stock Wastage" : "Damaged Stock"}: ${item.name} (${Math.abs(quantity)} ${item.unit}) — ${d.reason}`,
          reference: d.reference ?? `WST-${moved.movement.id}`,
          transactionDate: nowInPakistan().date,
        });
      return moved;
    });
    res.status(201).json(result);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    req.log.error({ err }, "Failed to record stock movement");
    res.status(500).json({ error: "Failed to record stock movement" });
  }
});

// ── Recipes & Dish Cost / Profit Margin Calculation ─────────────────────────
router.get("/recipes", async (req: Request, res: Response) => {
  try {
    await ensureErpSeeded();
    const [recipes, ingredients, invItems, menuItems] = await Promise.all([
      db.select().from(recipesTable).orderBy(asc(recipesTable.name)),
      db.select().from(recipeIngredientsTable),
      db.select().from(inventoryItemsTable),
      db.select().from(menuItemsTable),
    ]);

    const invMap = new Map(invItems.map((i) => [i.id, i]));
    const menuMap = new Map(menuItems.map((m) => [m.id, m]));
    const ingsByRecipe = new Map<number, typeof ingredients>();
    for (const ing of ingredients) {
      const arr = ingsByRecipe.get(ing.recipeId) ?? [];
      arr.push(ing);
      ingsByRecipe.set(ing.recipeId, arr);
    }

    const result = recipes.map((r) => {
      const lines = (ingsByRecipe.get(r.id) ?? []).map((ing) => {
        const inv = invMap.get(ing.inventoryItemId);
        const unitCost = inv?.unitCost ?? 0;
        const lineCost = Math.round(ing.quantity * unitCost);
        return {
          ...ing,
          unitCost,
          lineCost,
          availableStock: inv?.currentStock ?? 0,
        };
      });

      const totalRecipeCost = lines.reduce((s, l) => s + l.lineCost, 0);
      const costPerServing = Math.round(totalRecipeCost / Math.max(1, r.yieldServings));
      const menuItem = menuMap.get(r.menuItemId);
      const sellingPrice = menuItem?.basePrice ?? 0;
      const grossProfit = sellingPrice - costPerServing;
      const profitMarginPercent = sellingPrice > 0 ? Math.round((grossProfit / sellingPrice) * 100) : 0;
      const foodCostPercent = sellingPrice > 0 ? Math.round((costPerServing / sellingPrice) * 100) : 0;

      return {
        ...r,
        sellingPrice,
        totalRecipeCost,
        costPerServing,
        grossProfit,
        profitMarginPercent,
        foodCostPercent,
        kitchenStation: menuItem?.kitchenStation ?? "Main Kitchen",
        ingredients: lines,
      };
    });

    res.json(result);
  } catch (err) {
    req.log.error({ err }, "Failed to load recipes");
    res.status(500).json({ error: "Failed to load recipes" });
  }
});

router.post("/recipes", async (req: Request, res: Response) => {
  try {
    await ensureErpSeeded();
    const parsed = RecipeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid recipe" });
      return;
    }
    const d = parsed.data;
    const [menuItem] = await db
      .select()
      .from(menuItemsTable)
      .where(eq(menuItemsTable.id, d.menuItemId));

    if (!menuItem) {
      res.status(404).json({ error: "Menu item not found" });
      return;
    }

    const [recipe] = await db
      .insert(recipesTable)
      .values({
        menuItemId: menuItem.id,
        menuItemName: menuItem.name,
        name: d.name,
        yieldServings: d.yieldServings,
        prepTimeMinutes: d.prepTimeMinutes,
        instructions: d.instructions ?? null,
        isActive: true,
      })
      .returning();

    if (d.ingredients.length > 0) {
      const invIds = d.ingredients.map((i) => i.inventoryItemId);
      const invList = await db
        .select()
        .from(inventoryItemsTable)
        .where(inArray(inventoryItemsTable.id, invIds));
      const invMap = new Map(invList.map((i) => [i.id, i]));

      const rows = d.ingredients
        .map((ing) => {
          const inv = invMap.get(ing.inventoryItemId);
          if (!inv) return null;
          return {
            recipeId: recipe.id,
            inventoryItemId: inv.id,
            inventoryItemName: inv.name,
            quantity: ing.quantity,
            unit: inv.unit,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      if (rows.length > 0) {
        await db.insert(recipeIngredientsTable).values(rows);
      }
    }

    res.status(201).json(recipe);
  } catch (err) {
    req.log.error({ err }, "Failed to create recipe");
    res.status(500).json({ error: "Failed to create recipe" });
  }
});

router.delete("/recipes/:id", async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!id || Number.isNaN(id)) {
      res.status(400).json({ error: "Invalid recipe ID" });
      return;
    }
    await db.delete(recipesTable).where(eq(recipesTable.id, id));
    res.json({ deleted: true });
  } catch (err) {
    req.log.error({ err }, "Failed to delete recipe");
    res.status(500).json({ error: "Failed to delete recipe" });
  }
});

/**
 * Helper called automatically when an order is created — deducts ingredients
 * from inventory based on active dish recipes and logs sale_consumption movements.
 */
export async function deductRecipeStockForOrder(
  orderNumber: string,
  branchId: number,
  lines: Array<{ menuItemId: number; itemName: string; quantity: number }>,
) {
  try {
    await ensureErpSeeded();
    const menuIds = [...new Set(lines.map((l) => l.menuItemId))];
    if (menuIds.length === 0) return;

    const recipes = await db
      .select()
      .from(recipesTable)
      .where(inArray(recipesTable.menuItemId, menuIds));
    if (recipes.length === 0) return;

    const recipeByMenu = new Map(recipes.filter((r) => r.isActive).map((r) => [r.menuItemId, r]));
    const recipeIds = [...recipeByMenu.values()].map((r) => r.id);
    if (recipeIds.length === 0) return;

    const recipeIngs = await db
      .select()
      .from(recipeIngredientsTable)
      .where(inArray(recipeIngredientsTable.recipeId, recipeIds));

    const ingsByRecipe = new Map<number, typeof recipeIngs>();
    for (const ing of recipeIngs) {
      const arr = ingsByRecipe.get(ing.recipeId) ?? [];
      arr.push(ing);
      ingsByRecipe.set(ing.recipeId, arr);
    }

    await db.transaction(async (tx) => {
      // Always lock ingredients in the same order, so two orders cannot block each other.
      const items = await tx
        .select()
        .from(inventoryItemsTable)
        .where(inArray(inventoryItemsTable.id, [...new Set(recipeIngs.map((i) => i.inventoryItemId))]))
        .orderBy(inventoryItemsTable.id)
        .for("update");
      const left = new Map(items.map((i) => [i.id, i]));
      for (const line of lines) {
        const recipe = recipeByMenu.get(line.menuItemId);
        if (!recipe) continue;
        for (const ing of ingsByRecipe.get(recipe.id) ?? []) {
          const item = left.get(ing.inventoryItemId);
          const needed = round3((ing.quantity * line.quantity) / Math.max(1, recipe.yieldServings));
          if (!item || needed <= 0) continue;
          // The kitchen may cook with stock nobody recorded, so an order is never refused here.
          const taken = Math.min(needed, item.currentStock);
          const { currentStock } = await moveStock(tx, item, -taken, {
            movementType: "sale_consumption",
            branchId,
            reference: orderNumber,
            reason: `Auto-deducted for ${line.quantity}x ${line.itemName}${taken < needed ? ` (needed ${needed}, only ${taken} in stock)` : ""}`,
            actor: "Auto-Recipe Engine",
          });
          left.set(item.id, { ...item, currentStock });
        }
      }
    });
  } catch (err) {
    // An order is never lost because stock could not be updated, but it must be visible.
    logger.error({ err, orderNumber }, "Could not deduct ingredients");
  }
}

export default router;
