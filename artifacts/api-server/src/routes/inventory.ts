import { Router, type IRouter, type Request, type Response } from "express";
import { and, eq, desc, asc, inArray, isNull, or, sql } from "drizzle-orm";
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
  menuCategoriesTable,
  branchesTable,
  purchaseOrdersTable,
  suppliersTable,
  financeTransactionsTable,
} from "@workspace/db";
import { ensureErpSeeded } from "../lib/seedErp";
import { HttpError } from "../lib/httpError";
import { logger } from "../lib/logger";
import { nowInPakistan } from "../lib/bookings";
import { round3, type Tx } from "../lib/orderEffects";
import {
  buyPlan, ensureStores, getStore, lockItem, moveStock, placeId, sameBranch, saveBalance, stockAt, transferStock,
} from "../lib/stock";

const router: IRouter = Router();

/** Sends the reason to the person when it is a known one, and hides the rest. */
function fail(req: Request, res: Response, err: unknown, message: string) {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  req.log.error({ err }, message);
  res.status(500).json({ error: message });
}
function read<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new HttpError(400, issue ? `${issue.path.join(" ")}: ${issue.message}` : "Please check what you typed.");
  }
  return parsed.data;
}
const who = (req: Request) => req.staff?.fullName ?? "Staff";

const Amount = z.number().min(0).max(1_000_000);
const Picture = { icon: z.string().max(16).nullable().optional(), imageUrl: z.string().max(300).nullable().optional() };

const CreateInventorySchema = z.object({
  branchId: z.number().int().nullable().optional(),
  sku: z.string().optional(),
  name: z.string().trim().min(1),
  category: z.string().trim().min(1),
  unit: z.string().min(1),
  currentStock: Amount.default(0),
  minStock: Amount.default(5),
  reorderQty: Amount.default(20),
  unitCost: Amount.default(0),
  supplierId: z.number().int().nullable().optional(),
  expiryDate: z.string().nullable().optional(),
  ...Picture,
});

const Lines = z.array(z.object({ inventoryItemId: z.number().int(), quantity: Amount.positive() })).min(1).max(100);

const AdjustStockSchema = z.object({
  inventoryItemId: z.number().int(),
  movementType: z.enum(["purchase_receipt", "sale_consumption", "wastage", "damage", "manual_adjustment", "center_use", "stock_return"]),
  /** The center or extra store. Empty means the main store. */
  storeId: z.number().int().nullable().optional(),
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

const DEFAULT_CATEGORIES = [
  ["Dairy & Milk", "🥛"], ["Meat & Beef", "🥩"], ["Poultry", "🍗"], ["Vegetables & Produce", "🥦"],
  ["Spices & Dry Goods", "🌶️"], ["Grains & Flour", "🌾"], ["Liquid Items", "🫗"], ["Beverages", "🥤"], ["Packaging", "📦"],
];

async function ensureStoresAndCategories() {
  const branches = await db.select({ id: branchesTable.id }).from(branchesTable);
  await ensureStores(branches.map((b) => b.id));
  const [any] = await db.select().from(rawMaterialCategoriesTable).limit(1);
  if (!any)
    await db
      .insert(rawMaterialCategoriesTable)
      .values(DEFAULT_CATEGORIES.map(([name, icon], i) => ({ name, icon, sortOrder: i + 1 })))
      .onConflictDoNothing();
}

const branchOf = (req: Request) => Number(req.query.branchId) || undefined;

// ── Inventory Summary & Items ───────────────────────────────────────────────
router.get("/inventory", async (req: Request, res: Response) => {
  try {
    await ensureErpSeeded();
    const branchId = branchOf(req);
    await ensureStoresAndCategories();

    const [items, suppliers, movements, allStores, rawCategories, allBalances, openOrders, menuCategories] = await Promise.all([
      db.select().from(inventoryItemsTable).where(eq(inventoryItemsTable.isActive, true)).orderBy(asc(inventoryItemsTable.name)),
      db.select().from(suppliersTable),
      db.select().from(stockMovementsTable).orderBy(desc(stockMovementsTable.createdAt)).limit(100),
      db.select().from(storesTable).where(eq(storesTable.isActive, true)).orderBy(asc(storesTable.id)),
      db.select().from(rawMaterialCategoriesTable).orderBy(asc(rawMaterialCategoriesTable.sortOrder), asc(rawMaterialCategoriesTable.name)),
      db.select().from(storeStockBalancesTable).orderBy(asc(storeStockBalancesTable.id)),
      db.select().from(purchaseOrdersTable).where(eq(purchaseOrdersTable.status, "sent")),
      db
        .select({ id: menuCategoriesTable.id, name: menuCategoriesTable.name, centerCode: menuCategoriesTable.centerCode })
        .from(menuCategoriesTable)
        .orderBy(asc(menuCategoriesTable.sortOrder), asc(menuCategoriesTable.id)),
    ]);
    const stores = allStores.filter((s) => !branchId || s.branchId === branchId);
    const storeIds = new Set(stores.map((s) => s.id));
    const storeBalances = allBalances.filter((b) => storeIds.has(b.storeId));

    const supplierMap = new Map(suppliers.map((s) => [s.id, s.name]));
    const filtered =
      branchId && !Number.isNaN(branchId)
        ? items.filter((i) => i.branchId === null || i.branchId === branchId)
        : items;

    const now = new Date();
    const soonThreshold = new Date();
    soonThreshold.setDate(now.getDate() + 7);

    const enriched = filtered.map((it) => {
      const isLowStock = it.minStock > 0 && it.currentStock <= it.minStock;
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

    // What to buy: for each center, and to fill the store again.
    const centerIds = new Set(stores.filter((s) => s.storeType === "kitchen_center").map((s) => s.id));
    const ordered = new Map<number, number>();
    for (const po of openOrders.filter((p) => !branchId || !p.branchId || p.branchId === branchId))
      for (const l of po.items) ordered.set(l.inventoryItemId, (ordered.get(l.inventoryItemId) ?? 0) + l.quantity);
    const toBuy = filtered
      .map((it) => {
        const places = storeBalances.filter((b) => b.inventoryItemId === it.id);
        const extra = places.filter((b) => !centerIds.has(b.storeId)).reduce((n, b) => n + b.quantity, 0);
        return {
          inventoryItemId: it.id,
          ...buyPlan(
            it,
            it.currentStock + extra,
            ordered.get(it.id) ?? 0,
            places
              .filter((b) => centerIds.has(b.storeId))
              .map((b) => ({ storeId: b.storeId, have: b.quantity, keep: b.keepQuantity })),
          ),
        };
      })
      .filter((p) => p.buy > 0 || p.need > 0);

    const filteredMovements =
      branchId && !Number.isNaN(branchId)
        ? movements.filter((m) => m.branchId === null || m.branchId === branchId)
        : movements;

    // Added up over every record, not only the newest ones sent to the screen.
    const [wasted] = await db
      .select({ count: sql<number>`count(*)::int`, cost: sql<number>`coalesce(sum(abs(${stockMovementsTable.totalCost})), 0)::float8` })
      .from(stockMovementsTable)
      .where(
        and(
          inArray(stockMovementsTable.movementType, ["wastage", "damage"]),
          branchId ? or(isNull(stockMovementsTable.branchId), eq(stockMovementsTable.branchId, branchId)) : undefined,
        ),
      );

    res.json({
      items: enriched,
      stores,
      rawCategories,
      storeBalances,
      toBuy,
      menuCategories,
      movements: filteredMovements.map((m) => ({ ...m, createdAt: m.createdAt.toISOString() })),
      alerts: {
        lowStockCount: enriched.filter((i) => i.isLowStock).length,
        expiringSoonCount: enriched.filter((i) => i.expiryStatus === "expiring_soon").length,
        expiredCount: enriched.filter((i) => i.expiryStatus === "expired").length,
        totalValuation: enriched.reduce((s, i) => s + i.stockValue, 0),
        totalWastageCost: wasted.cost,
        wastageCount: wasted.count,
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
    const d = read(CreateInventorySchema, req.body);
    const sku = d.sku?.trim() || `ING-${Date.now().toString(36).toUpperCase()}`;
    const same = await db
      .select({ branchId: inventoryItemsTable.branchId })
      .from(inventoryItemsTable)
      .where(
        and(
          eq(inventoryItemsTable.isActive, true),
          or(sql`lower(trim(${inventoryItemsTable.name})) = ${d.name.toLowerCase()}`, sql`lower(trim(${inventoryItemsTable.sku})) = ${sku.toLowerCase()}`),
        ),
      );
    if (same.some((it) => !it.branchId || !d.branchId || it.branchId === d.branchId))
      throw new HttpError(409, `${d.name} is already in the list.`);
    await db.insert(rawMaterialCategoriesTable).values({ name: d.category, sortOrder: 50 }).onConflictDoNothing();
    const [created] = await db
      .insert(inventoryItemsTable)
      .values({
        branchId: d.branchId ?? null,
        sku,
        name: d.name,
        icon: d.icon ?? null,
        imageUrl: d.imageUrl ?? null,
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
        actor: who(req),
      });
    }

    res.status(201).json(created);
  } catch (err) {
    fail(req, res, err, "Failed to add the item");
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
      if (parsed.data.unit && parsed.data.unit !== item.unit) {
        const [used] = await tx.select().from(stockMovementsTable).where(eq(stockMovementsTable.inventoryItemId, item.id)).limit(1);
        if (used) throw new HttpError(409, `${item.name} is already counted in ${item.unit}. Add a new item to use another unit.`);
      }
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

// ── Stores, centers and categories ──────────────────────────────────────────
const StoreSchema = z.object({ name: z.string().trim().min(1).max(60), ...Picture });

router.post("/inventory/stores", async (req: Request, res: Response) => {
  try {
    const d = read(StoreSchema.extend({ branchId: z.number().int(), storeType: z.enum(["store", "kitchen_center"]) }), req.body);
    const code = d.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || `store-${Date.now()}`;
    const rows = await db.select().from(storesTable).where(eq(storesTable.branchId, d.branchId));
    if (rows.some((s) => s.isActive && s.name.toLowerCase() === d.name.toLowerCase()))
      throw new HttpError(409, `There is already a "${d.name}".`);
    const [row] = await db
      .insert(storesTable)
      .values({ ...d, code: rows.some((s) => s.code === code) ? `${code}-${Date.now()}` : code })
      .returning();
    res.status(201).json(row);
  } catch (err) {
    fail(req, res, err, "Failed to add the store");
  }
});

router.patch("/inventory/stores/:id", async (req: Request, res: Response) => {
  try {
    const d = read(StoreSchema.partial().extend({ isActive: z.boolean().optional() }), req.body);
    const row = await db.transaction(async (tx) => {
      const store = await getStore(tx, Number(req.params.id));
      if (d.isActive === false) {
        if (store.storeType === "main") throw new HttpError(409, "The main store cannot be removed.");
        const left = await tx.select().from(storeStockBalancesTable).where(eq(storeStockBalancesTable.storeId, store.id));
        if (left.some((b) => b.quantity > 0))
          throw new HttpError(409, `${store.name} still has stock. Send it back to the store first.`);
      }
      const [saved] = await tx.update(storesTable).set(d).where(eq(storesTable.id, store.id)).returning();
      if (d.name)
        await tx.update(storeStockBalancesTable).set({ storeName: d.name }).where(eq(storeStockBalancesTable.storeId, store.id));
      return saved;
    });
    res.json(row);
  } catch (err) {
    fail(req, res, err, "Failed to save the store");
  }
});

const CategorySchema = z.object({
  name: z.string().trim().min(1).max(60),
  description: z.string().nullable().optional(),
  ...Picture,
});
const checkCategoryName = async (tx: Pick<Tx, "select">, name: string, id?: number) => {
  const all = await tx.select().from(rawMaterialCategoriesTable);
  if (all.some((c) => c.id !== id && c.name.toLowerCase() === name.toLowerCase()))
    throw new HttpError(409, `There is already a category "${name}".`);
};

router.post("/inventory/categories", async (req: Request, res: Response) => {
  try {
    const d = read(CategorySchema, req.body);
    await checkCategoryName(db, d.name);
    const [row] = await db.insert(rawMaterialCategoriesTable).values({ ...d, sortOrder: 40 }).returning();
    res.status(201).json(row);
  } catch (err) {
    fail(req, res, err, "Failed to add the category");
  }
});

router.patch("/inventory/categories/:id", async (req: Request, res: Response) => {
  try {
    const d = read(CategorySchema.partial(), req.body);
    const id = Number(req.params.id);
    const row = await db.transaction(async (tx) => {
      const [old] = await tx.select().from(rawMaterialCategoriesTable).where(eq(rawMaterialCategoriesTable.id, id)).for("update");
      if (!old) throw new HttpError(404, "Category not found");
      if (d.name && d.name !== old.name) {
        await checkCategoryName(tx, d.name, id);
        await tx.update(inventoryItemsTable).set({ category: d.name }).where(eq(inventoryItemsTable.category, old.name));
      }
      const [saved] = await tx.update(rawMaterialCategoriesTable).set(d).where(eq(rawMaterialCategoriesTable.id, id)).returning();
      return saved;
    });
    res.json(row);
  } catch (err) {
    fail(req, res, err, "Failed to save the category");
  }
});

router.delete("/inventory/categories/:id", async (req: Request, res: Response) => {
  try {
    await db.transaction(async (tx) => {
      const [old] = await tx.select().from(rawMaterialCategoriesTable).where(eq(rawMaterialCategoriesTable.id, Number(req.params.id))).for("update");
      if (!old) throw new HttpError(404, "Category not found");
      const [used] = await tx
        .select()
        .from(inventoryItemsTable)
        .where(and(eq(inventoryItemsTable.category, old.name), eq(inventoryItemsTable.isActive, true)))
        .limit(1);
      if (used) throw new HttpError(409, `${old.name} still has items in it, like ${used.name}.`);
      await tx.delete(rawMaterialCategoriesTable).where(eq(rawMaterialCategoriesTable.id, old.id));
    });
    res.json({ deleted: true });
  } catch (err) {
    fail(req, res, err, "Failed to remove the category");
  }
});

/** Which center cooks a part of the menu. Its dishes then use that center's stock. */
router.post("/inventory/dish-centers", async (req: Request, res: Response) => {
  try {
    const d = read(z.object({ menuCategoryId: z.number().int(), centerCode: z.string().nullable() }), req.body);
    const [row] = await db
      .update(menuCategoriesTable)
      .set({ centerCode: d.centerCode })
      .where(eq(menuCategoriesTable.id, d.menuCategoryId))
      .returning();
    if (!row) throw new HttpError(404, "Menu part not found");
    res.json({ id: row.id, centerCode: row.centerCode });
  } catch (err) {
    fail(req, res, err, "Failed to save");
  }
});

// ── Stock out: from a store to a center ─────────────────────────────────────
const StockOutSchema = z.object({
  fromStoreId: z.number().int().optional(),
  toStoreId: z.number().int().optional(),
  toStoreName: z.string().optional(),
  inventoryItemId: z.number().int().optional(),
  quantity: Amount.positive().optional(),
  lines: Lines.optional(),
  reason: z.string().max(200).optional(),
});

router.post("/inventory/stock-out", async (req: Request, res: Response) => {
  try {
    await ensureErpSeeded();
    await ensureStoresAndCategories();
    const d = read(StockOutSchema, req.body);
    const lines = d.lines ?? read(Lines, [{ inventoryItemId: d.inventoryItemId, quantity: d.quantity }]);
    if (new Set(lines.map((l) => l.inventoryItemId)).size < lines.length)
      throw new HttpError(400, "The same item is in the list twice.");

    const result = await db.transaction(async (tx) => {
      let to = d.toStoreId ? await getStore(tx, d.toStoreId) : undefined;
      let from = d.fromStoreId ? await getStore(tx, d.fromStoreId) : undefined;
      let first;
      // Always lock items in the same order, so two people cannot block each other.
      for (const line of [...lines].sort((a, b) => a.inventoryItemId - b.inventoryItemId)) {
        const item = await lockItem(tx, line.inventoryItemId);
        const branchId = item.branchId ?? to?.branchId ?? req.staff?.branchId;
        if (!to || !from) {
          const stores = (await tx.select().from(storesTable).where(eq(storesTable.isActive, true))).filter(
            (s) => !branchId || s.branchId === branchId,
          );
          to ??= stores.find((s) => s.name === d.toStoreName?.trim());
          from ??= stores.find((s) => s.storeType === "main");
        }
        if (!to || !from) throw new HttpError(404, "Choose which center gets it.");
        const moved = await transferStock(tx, item, from, to, round3(line.quantity), {
          reason: d.reason?.trim() || `Given to ${to.name}`,
          actor: who(req),
        });
        first ??= moved;
      }
      return first;
    });
    res.status(201).json(result);
  } catch (err) {
    fail(req, res, err, "Failed to give out stock");
  }
});

/** Counting: staff type what is left. What is missing in a center was used there. */
router.post("/inventory/count", async (req: Request, res: Response) => {
  try {
    const d = read(
      z.object({
        storeId: z.number().int(),
        lines: z.array(z.object({ inventoryItemId: z.number().int(), left: Amount })).min(1).max(300),
      }),
      req.body,
    );
    const changed = await db.transaction(async (tx) => {
      const store = await getStore(tx, d.storeId);
      const center = store.storeType === "kitchen_center";
      let n = 0;
      for (const line of [...d.lines].sort((a, b) => a.inventoryItemId - b.inventoryItemId)) {
        const item = await lockItem(tx, line.inventoryItemId);
        sameBranch(item, store);
        const before = await stockAt(tx, item, placeId(store));
        const change = round3(line.left - before);
        if (!change) continue;
        await moveStock(tx, item, change, {
          movementType: center && change < 0 ? "center_use" : "manual_adjustment",
          reason: `Counted ${line.left} ${item.unit} left, the record said ${before}`,
          reference: "COUNT",
          actor: who(req),
          branchId: store.branchId,
          storeId: placeId(store),
        });
        n++;
      }
      return n;
    });
    res.status(201).json({ changed });
  } catch (err) {
    fail(req, res, err, "Failed to save the count");
  }
});

/** How much a center should always have of an item. */
router.post("/inventory/levels", async (req: Request, res: Response) => {
  try {
    const d = read(z.object({ storeId: z.number().int(), inventoryItemId: z.number().int(), keep: Amount }), req.body);
    await db.transaction(async (tx) => {
      const store = await getStore(tx, d.storeId);
      const item = await lockItem(tx, d.inventoryItemId);
      sameBranch(item, store);
      if (store.storeType === "main")
        await tx.update(inventoryItemsTable).set({ minStock: d.keep }).where(eq(inventoryItemsTable.id, item.id));
      else await saveBalance(tx, store.id, item, { keepQuantity: round3(d.keep) });
    });
    res.json({ ok: true });
  } catch (err) {
    fail(req, res, err, "Failed to save");
  }
});

// ── Ledger: every change of every item, with the balance after it ───────────
router.get("/inventory/ledger", async (req: Request, res: Response) => {
  try {
    const branchId = branchOf(req) ?? null;
    const itemId = Number(req.query.inventoryItemId) || null;
    const place = req.query.place === "main" ? 0 : Number(req.query.place) || null;
    const limit = Math.min(Number(req.query.limit) || 200, 1000);
    // Counted back from today's balance, so the last line always equals the stock on the screen.
    const rows = await db.execute(sql`
      select l.* from (
        select m.id, m.inventory_item_id as "inventoryItemId", m.movement_type as "movementType", m.quantity, m.unit,
          m.total_cost as "totalCost", m.reference, m.reason, m.actor, m.from_store_name as "fromStoreName", m.to_store_name as "toStoreName",
          m.store_id as "storeId", m.center_id as "centerId",
          to_char(m.created_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "createdAt",
          round((case when m.store_id is null then i.current_stock else coalesce(b.quantity, 0) end
            - coalesce(sum(m.quantity) over (partition by m.inventory_item_id, m.store_id order by m.id desc rows between unbounded preceding and 1 preceding), 0))::numeric, 3)::float8 as balance
        from stock_movements m
        join inventory_items i on i.id = m.inventory_item_id
        left join store_stock_balances b on b.store_id = m.store_id and b.inventory_item_id = m.inventory_item_id
        where (${branchId}::int is null or i.branch_id is null or i.branch_id = ${branchId}::int)
          and (${itemId}::int is null or i.id = ${itemId}::int)
      ) l
      where (${place}::int is null
        or (${place}::int = 0 and l."storeId" is null)
        or l."storeId" = ${place}::int or l."centerId" = ${place}::int)
      order by l.id desc limit ${limit}`);
    res.json(rows.rows);
  } catch (err) {
    fail(req, res, err, "Failed to load the ledger");
  }
});

// ── What each center got, used, wasted and has left, between two days ───────
router.get("/inventory/usage", async (req: Request, res: Response) => {
  try {
    const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
    const today = nowInPakistan().date;
    const from = read(day, req.query.from ?? today), to = read(day, req.query.to ?? today);
    const branchId = branchOf(req) ?? null;
    // Times are saved in UTC. A day here is a day in Pakistan.
    const rows = await db.execute<{ storeId: number; itemId: number; direct: boolean; later: boolean; type: string; qty: number; cost: number }>(sql`
      select s.id as "storeId", m.inventory_item_id as "itemId", m.store_id is distinct from s.id as direct,
        m.created_at >= (${to}::date + 1)::timestamp - interval '5 hours' as later,
        m.movement_type as type, sum(m.quantity)::float8 as qty, sum(m.quantity * m.unit_cost)::float8 as cost
      from stock_movements m join stores s on s.id = coalesce(m.center_id, m.store_id)
      where m.created_at >= ${from}::date::timestamp - interval '5 hours'
        and (${branchId}::int is null or s.branch_id = ${branchId}::int)
      group by 1, 2, 3, 4, 5`);
    const balances = await db.select().from(storeStockBalancesTable);
    const out = new Map<string, Record<"storeId" | "inventoryItemId" | "opening" | "got" | "used" | "wasted" | "returned" | "corrected" | "closing" | "usedCost" | "wastedCost", number>>();
    const place = (storeId: number, inventoryItemId: number) => {
      const key = `${storeId}:${inventoryItemId}`;
      let row = out.get(key);
      if (!row) {
        const now = balances.find((b) => b.storeId === storeId && b.inventoryItemId === inventoryItemId)?.quantity ?? 0;
        out.set(key, (row = { storeId, inventoryItemId, opening: now, got: 0, used: 0, wasted: 0, returned: 0, corrected: 0, closing: now, usedCost: 0, wastedCost: 0 }));
      }
      return row;
    };
    for (const m of rows.rows) {
      const row = place(m.storeId, m.itemId);
      if (!m.direct) {
        row.opening -= m.qty;
        if (m.later) row.closing -= m.qty;
      }
      if (m.later) continue;
      if (["sale_consumption", "sale_return", "center_use"].includes(m.type)) {
        row.used -= m.qty;
        row.usedCost -= m.cost;
        // Taken straight from the main store: it passed through the center.
        if (m.direct) row.got -= m.qty;
      } else if (["wastage", "damage"].includes(m.type)) {
        row.wasted -= m.qty;
        row.wastedCost -= m.cost;
      } else if (m.type === "stock_return" || m.type === "stock_out") row.returned -= m.qty;
      else if (["stock_in", "purchase_receipt"].includes(m.type)) row.got += m.qty;
      else row.corrected += m.qty;
    }
    res.json({
      from, to,
      rows: [...out.values()]
        .map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, round3(v)])))
        .filter((r) => r.got || r.used || r.wasted || r.returned || r.corrected),
    });
  } catch (err) {
    fail(req, res, err, "Failed to load what the centers used");
  }
});

router.delete("/inventory/items/:id", async (req: Request, res: Response) => {
  try {
    // Hidden, not erased: its stock history and recipes stay readable.
    await db.transaction(async (tx) => {
      const item = await lockItem(tx, Number(req.params.id));
      if (item.currentStock > 0)
        throw new HttpError(409, `${item.currentStock} ${item.unit} of ${item.name} is still in stock. Use it or record it as wasted first.`);
      const [there] = await tx
        .select()
        .from(storeStockBalancesTable)
        .where(and(eq(storeStockBalancesTable.inventoryItemId, item.id), sql`${storeStockBalancesTable.quantity} > 0`));
      if (there) throw new HttpError(409, `${there.storeName} still has ${there.quantity} ${item.unit} of ${item.name}.`);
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
    const out = ["wastage", "damage", "sale_consumption", "center_use", "stock_return"].includes(d.movementType);
    const quantity = out
      ? -Math.abs(d.quantity)
      : d.movementType === "purchase_receipt"
        ? Math.abs(d.quantity)
        : d.quantity;
    if (!quantity) throw new HttpError(400, "Enter how much.");

    const result = await db.transaction(async (tx) => {
      const item = await lockItem(tx, d.inventoryItemId);
      const store = d.storeId ? await getStore(tx, d.storeId) : null;
      if (store) sameBranch(item, store);
      if (d.movementType === "stock_return") {
        if (!store || store.storeType === "main") throw new HttpError(400, "Choose the center that sends it back.");
        const [main] = await tx
          .select()
          .from(storesTable)
          .where(and(eq(storesTable.storeType, "main"), store.branchId ? eq(storesTable.branchId, store.branchId) : isNull(storesTable.branchId)));
        if (!main) throw new HttpError(404, "This branch has no main store.");
        return transferStock(tx, item, store, main, Math.abs(quantity), { reason: d.reason, actor: who(req), back: true });
      }
      const moved = await moveStock(
        tx,
        item,
        quantity,
        {
          movementType: d.movementType,
          reference: d.reference ?? null,
          reason: d.reason,
          actor: who(req),
          storeId: store && placeId(store),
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
          description: `${d.movementType === "wastage" ? "Stock Wastage" : "Damaged Stock"}: ${item.name} (${Math.abs(quantity)} ${item.unit})${store ? ` at ${store.name}` : ""} — ${d.reason}`,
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
    const [recipes, ingredients, invItems, menuItems, menuCategories] = await Promise.all([
      db.select().from(recipesTable).orderBy(asc(recipesTable.name)),
      db.select().from(recipeIngredientsTable),
      db.select().from(inventoryItemsTable),
      db.select().from(menuItemsTable),
      db.select().from(menuCategoriesTable),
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
        imageUrl: menuItem?.imageUrl ?? null,
        usesCenterCode: r.centerCode ?? menuCategories.find((c) => c.id === menuItem?.categoryId)?.centerCode ?? null,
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

/** Dishes of one menu part can be cooked in different centers. */
router.patch("/recipes/:id", async (req: Request, res: Response) => {
  try {
    const d = read(z.object({ centerCode: z.string().nullable() }), req.body);
    const [row] = await db.update(recipesTable).set(d).where(eq(recipesTable.id, Number(req.params.id))).returning();
    if (!row) throw new HttpError(404, "Recipe not found");
    res.json(row);
  } catch (err) {
    fail(req, res, err, "Failed to save");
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
 * The center that cooks the dish uses its own stock first. What it does not have comes from the main store.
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

    const centerOf = new Map(
      (
        await db
          .select({ menuItemId: menuItemsTable.id, centerCode: menuCategoriesTable.centerCode })
          .from(menuItemsTable)
          .innerJoin(menuCategoriesTable, eq(menuCategoriesTable.id, menuItemsTable.categoryId))
          .where(inArray(menuItemsTable.id, menuIds))
      ).map((m) => [m.menuItemId, m.centerCode]),
    );
    const centers = await db
      .select()
      .from(storesTable)
      .where(and(eq(storesTable.branchId, branchId), eq(storesTable.storeType, "kitchen_center"), eq(storesTable.isActive, true)));

    // Recipes are shared by all branches, stock is not: use this branch's own item of the same name.
    const listed = await db
      .select()
      .from(inventoryItemsTable)
      .where(inArray(inventoryItemsTable.id, [...new Set(recipeIngs.map((i) => i.inventoryItemId))]));
    const own = await db
      .select()
      .from(inventoryItemsTable)
      .where(and(eq(inventoryItemsTable.isActive, true), or(isNull(inventoryItemsTable.branchId), eq(inventoryItemsTable.branchId, branchId))));
    const here = new Map(
      listed.map((l) => [
        l.id,
        (own.find((o) => o.id === l.id) ?? own.find((o) => o.name.trim().toLowerCase() === l.name.trim().toLowerCase() && o.unit === l.unit))?.id,
      ]),
    );
    const itemIds = [...new Set([...here.values()].filter((id): id is number => id !== undefined))];
    if (!itemIds.length) return;

    await db.transaction(async (tx) => {
      // Always lock ingredients in the same order, so two orders cannot block each other.
      const items = await tx
        .select()
        .from(inventoryItemsTable)
        .where(inArray(inventoryItemsTable.id, itemIds))
        .orderBy(inventoryItemsTable.id)
        .for("update");
      const left = new Map(items.map((i) => [i.id, i]));
      for (const line of lines) {
        const recipe = recipeByMenu.get(line.menuItemId);
        if (!recipe) continue;
        const code = recipe.centerCode ?? centerOf.get(line.menuItemId);
        const center = code ? centers.find((c) => c.code === code) : undefined;
        for (const ing of ingsByRecipe.get(recipe.id) ?? []) {
          let item = left.get(here.get(ing.inventoryItemId) ?? 0);
          const needed = round3((ing.quantity * line.quantity) / Math.max(1, recipe.yieldServings));
          if (!item || needed <= 0) continue;
          const fromCenter = center ? Math.min(needed, await stockAt(tx, item, center.id)) : 0;
          // The kitchen may cook with stock nobody recorded, so an order is never refused here.
          const fromMain = Math.min(round3(needed - fromCenter), item.currentStock);
          const missing = round3(needed - fromCenter - fromMain);
          const entry = {
            movementType: "sale_consumption",
            branchId,
            reference: orderNumber,
            reason: `${line.quantity}x ${line.itemName}${missing > 0 ? ` (needed ${needed}, only ${round3(needed - missing)} in stock)` : ""}`,
            actor: "Auto-Recipe Engine",
            centerId: center?.id ?? null,
          };
          if (fromCenter > 0) await moveStock(tx, item, -fromCenter, { ...entry, storeId: center!.id });
          if (fromMain > 0 || fromCenter === 0) {
            const { currentStock } = await moveStock(tx, item, -fromMain, entry);
            item = { ...item, currentStock };
            left.set(item.id, item);
          }
        }
      }
    });
  } catch (err) {
    // An order is never lost because stock could not be updated, but it must be visible.
    logger.error({ err, orderNumber }, "Could not deduct ingredients");
  }
}

export default router;
