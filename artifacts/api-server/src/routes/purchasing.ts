import { Router, type IRouter, type Request, type Response } from "express";
import { and, eq, desc, asc, inArray } from "drizzle-orm";
import { z } from "zod/v4";
import {
  db,
  vendorCategoriesTable,
  suppliersTable,
  purchaseOrdersTable,
  supplierPaymentsTable,
  inventoryItemsTable,
  storesTable,
  financeTransactionsTable,
} from "@workspace/db";
import { ensureErpSeeded } from "../lib/seedErp";
import { HttpError } from "../lib/httpError";
import { nowInPakistan } from "../lib/bookings";
import { rupees } from "../lib/pricing";
import { getStore, lockItem, moveStock, placeId } from "../lib/stock";
import { round3, type Tx } from "../lib/orderEffects";

const router: IRouter = Router();

const CreateSupplierSchema = z.object({
  name: z.string().min(1),
  category: z.string().optional(),
  contactPerson: z.string().nullable().optional(),
  phone: z.string().min(5),
  email: z.string().nullable().optional(),
  address: z.string().nullable().optional(),
  paymentTerms: z.string().optional(),
  notes: z.string().nullable().optional(),
});

const CreatePOSchema = z.object({
  supplierId: z.number().int(),
  branchId: z.number().int().nullable().optional(),
  expectedDate: z.string().nullable().optional(),
  purchaseDate: z.string().nullable().optional(),
  collectorName: z.string().nullable().optional(),
  collectorPhone: z.string().nullable().optional(),
  receivingStoreId: z.number().int().nullable().optional(),
  /** The goods are already here: add them to stock now. */
  receivedNow: z.boolean().optional(),
  paidNow: z.object({ amount: z.number().positive(), paymentMethod: z.enum(["cash", "bank", "mobile_wallet"]) }).nullable().optional(),
  invoiceNumber: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  items: z
    .array(
      z.object({
        inventoryItemId: z.number().int(),
        quantity: z.number().positive(),
        unitCost: z.number().min(0),
        expiryDate: z.string().nullable().optional(),
      }),
    )
    .min(1),
});

const ReceiveSchema = z.object({
  invoiceNumber: z.string().max(60).nullable().optional(),
  receivedBy: z.string().max(80).nullable().optional(),
  /** What really came, in the same order as the lines of the order. Empty means everything came. */
  lines: z
    .array(z.object({ quantity: z.number().min(0), unitCost: z.number().min(0), expiryDate: z.string().nullable().optional() }))
    .optional(),
});

type PurchaseOrder = typeof purchaseOrdersTable.$inferSelect;

function fail(req: Request, res: Response, err: unknown, message: string) {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  req.log.error({ err }, message);
  res.status(500).json({ error: message });
}

/** Puts the goods that came into the store. Only what really came is added and owed. */
async function receiveGoods(tx: Tx, po: PurchaseOrder, d: z.infer<typeof ReceiveSchema>, actor: string) {
  if (po.status === "received") throw new HttpError(409, "These goods were already received.");
  if (po.status === "cancelled") throw new HttpError(409, "This purchase order was cancelled.");
  if (d.lines && d.lines.length !== po.items.length) throw new HttpError(400, "The list changed. Open the order again.");

  const items = po.items.map((line, i) => {
    const came = d.lines?.[i];
    const receivedQuantity = round3(came?.quantity ?? line.quantity);
    const unitCost = came?.unitCost ?? line.unitCost;
    return {
      ...line, receivedQuantity, unitCost,
      lineTotal: Math.round(receivedQuantity * unitCost),
      expiryDate: came?.expiryDate !== undefined ? came.expiryDate : line.expiryDate,
    };
  });
  if (!items.some((l) => l.receivedQuantity > 0)) throw new HttpError(400, "Nothing came. Cancel the order instead.");

  const store = po.receivingStoreId ? await getStore(tx, po.receivingStoreId) : null;
  for (const line of [...items].sort((a, b) => a.inventoryItemId - b.inventoryItemId)) {
    if (!line.receivedQuantity) continue;
    const item = await lockItem(tx, line.inventoryItemId).catch(() => {
      throw new HttpError(409, `${line.inventoryItemName} is no longer in the ingredient list. Add it again first.`);
    });
    await moveStock(
      tx, item, line.receivedQuantity,
      {
        movementType: "purchase_receipt",
        branchId: po.branchId,
        unitCost: line.unitCost,
        reference: po.poNumber,
        reason: `Received from ${po.supplierName}`,
        actor,
        toStoreName: store?.name ?? po.receivingStore ?? undefined,
        storeId: store && placeId(store),
      },
      {
        unitCost: line.unitCost > 0 ? line.unitCost : item.unitCost,
        expiryDate: line.expiryDate ?? item.expiryDate,
      },
    );
  }
  const [row] = await tx
    .update(purchaseOrdersTable)
    .set({
      status: "received",
      items,
      totalAmount: items.reduce((n, l) => n + l.lineTotal, 0),
      invoiceNumber: d.invoiceNumber?.trim() || po.invoiceNumber,
      receivedBy: d.receivedBy?.trim() || actor,
      receivedAt: new Date(),
    })
    .where(eq(purchaseOrdersTable.id, po.id))
    .returning();
  return row;
}

/** Records money given to a supplier: on the order, in the payment list and in Finance. */
async function payOrder(
  tx: Tx,
  po: PurchaseOrder,
  d: { amount: number; paymentMethod: string; reference?: string | null; notes?: string | null },
) {
  const due = po.totalAmount - po.paidAmount;
  if (d.amount > due)
    throw new HttpError(409, due > 0 ? `Only ${rupees(due)} is left to pay on ${po.poNumber}.` : `${po.poNumber} is already fully paid.`);
  const reference = d.reference || po.poNumber;
  await tx.update(purchaseOrdersTable).set({ paidAmount: po.paidAmount + d.amount }).where(eq(purchaseOrdersTable.id, po.id));
  const [row] = await tx
    .insert(supplierPaymentsTable)
    .values({
      supplierId: po.supplierId, purchaseOrderId: po.id, amount: d.amount,
      paymentMethod: d.paymentMethod, reference, notes: d.notes ?? null,
    })
    .returning();
  await tx.insert(financeTransactionsTable).values({
    branchId: po.branchId,
    type: "expense",
    category: "Purchases",
    account: d.paymentMethod,
    amount: d.amount,
    description: `Supplier payment to ${po.supplierName} (${reference})`,
    reference,
    transactionDate: nowInPakistan().date,
  });
  return row;
}

const SupplierPaymentSchema = z.object({
  supplierId: z.number().int(),
  purchaseOrderId: z.number().int().nullable().optional(),
  amount: z.number().positive(),
  paymentMethod: z.enum(["cash", "bank", "mobile_wallet"]).default("bank"),
  reference: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
});

// ── Purchasing Overview (Suppliers + POs + Payments) ────────────────────────
router.get("/purchasing", async (req: Request, res: Response) => {
  try {
    await ensureErpSeeded();
    const branchId = req.query.branchId ? Number(req.query.branchId) : undefined;

    const existingVCats = await db.select().from(vendorCategoriesTable);
    if (existingVCats.length === 0) {
      await db.insert(vendorCategoriesTable).values([
        { name: "Meat & Poultry" },
        { name: "Dairy & Milk" },
        { name: "Produce & Vegetables" },
        { name: "Spices & Dry Goods" },
        { name: "Beverages & Bar" },
        { name: "Packaging & Disposables" },
      ]);
    }

    const [suppliers, pos, payments, vendorCategories] = await Promise.all([
      db.select().from(suppliersTable).orderBy(asc(suppliersTable.name)),
      db.select().from(purchaseOrdersTable).orderBy(desc(purchaseOrdersTable.id)),
      db.select().from(supplierPaymentsTable).orderBy(desc(supplierPaymentsTable.id)),
      db.select().from(vendorCategoriesTable).orderBy(asc(vendorCategoriesTable.name)),
    ]);

    const filteredPos =
      branchId && !Number.isNaN(branchId)
        ? pos.filter((p) => p.branchId === null || p.branchId === branchId)
        : pos;

    const supplierStats = suppliers.map((s) => {
      const sPos = filteredPos.filter((p) => p.supplierId === s.id && p.status !== "cancelled");
      const came = sPos.filter((p) => p.status === "received");
      const totalPurchased = came.reduce((sum, p) => sum + p.totalAmount, 0);
      const totalPaid = sPos.reduce((sum, p) => sum + p.paidAmount, 0);
      return {
        ...s,
        totalPurchased,
        totalPaid,
        // Only goods that arrived are owed.
        outstandingBalance: came.reduce((sum, p) => sum + Math.max(0, p.totalAmount - p.paidAmount), 0),
        poCount: sPos.length,
      };
    });

    res.json({
      vendorCategories,
      suppliers: supplierStats.filter((s) => s.isActive || s.outstandingBalance > 0),
      purchaseOrders: filteredPos.map((p) => ({
        ...p,
        outstandingAmount: Math.max(0, p.totalAmount - p.paidAmount),
        createdAt: p.createdAt.toISOString(),
        receivedAt: p.receivedAt ? p.receivedAt.toISOString() : null,
      })),
      payments: payments.filter((pm) => filteredPos.some((p) => p.id === pm.purchaseOrderId) || !pm.purchaseOrderId).map((pm) => ({ ...pm, paidAt: pm.paidAt.toISOString() })),
      summary: {
        totalSuppliers: suppliers.filter((s) => s.isActive).length,
        totalPurchased: filteredPos
          .filter((p) => p.status === "received")
          .reduce((s, p) => s + p.totalAmount, 0),
        totalPaid: filteredPos
          .filter((p) => p.status !== "cancelled")
          .reduce((s, p) => s + p.paidAmount, 0),
        totalOutstanding: filteredPos
          .filter((p) => p.status === "received")
          .reduce((s, p) => s + Math.max(0, p.totalAmount - p.paidAmount), 0),
      },
    });
  } catch (err) {
    req.log.error({ err }, "Failed to fetch purchasing data");
    res.status(500).json({ error: "Failed to load purchasing data" });
  }
});

router.post("/purchasing/vendor-categories", async (req: Request, res: Response) => {
  try {
    const name = String(req.body.name || "").trim();
    if (!name) { res.status(400).json({ error: "Category name is required" }); return; }
    const [row] = await db
      .insert(vendorCategoriesTable)
      .values({ name, description: req.body.description || null })
      .returning();
    res.status(201).json(row);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.post("/purchasing/suppliers", async (req: Request, res: Response) => {
  try {
    await ensureErpSeeded();
    const parsed = CreateSupplierSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid supplier" });
      return;
    }
    const [created] = await db.insert(suppliersTable).values(parsed.data).returning();
    res.status(201).json(created);
  } catch (err) {
    req.log.error({ err }, "Failed to create supplier");
    res.status(500).json({ error: "Failed to create supplier" });
  }
});

router.post("/purchasing/orders", async (req: Request, res: Response) => {
  try {
    await ensureErpSeeded();
    const parsed = CreatePOSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid purchase order" });
      return;
    }
    const d = parsed.data;
    const [supplier] = await db
      .select()
      .from(suppliersTable)
      .where(eq(suppliersTable.id, d.supplierId));
    if (!supplier) {
      res.status(404).json({ error: "Supplier not found" });
      return;
    }

    const stores = await db.select().from(storesTable).where(eq(storesTable.isActive, true));
    const store = d.receivingStoreId
      ? stores.find((s) => s.id === d.receivingStoreId)
      : stores.find((s) => s.storeType === "main" && s.branchId === (d.branchId ?? s.branchId));
    if (!store || (d.branchId && store.branchId !== d.branchId)) throw new HttpError(404, "Choose the store that gets the goods.");

    const ids = d.items.map((l) => l.inventoryItemId);
    if (new Set(ids).size < ids.length) throw new HttpError(400, "The same item is in the list twice.");
    const invItems = await db.select().from(inventoryItemsTable).where(and(inArray(inventoryItemsTable.id, ids), eq(inventoryItemsTable.isActive, true)));
    const lines = d.items.map((l) => {
      const inv = invItems.find((i) => i.id === l.inventoryItemId);
      if (!inv) throw new HttpError(404, "One of the items is no longer in the list.");
      if (inv.branchId && store.branchId && inv.branchId !== store.branchId) throw new HttpError(409, `${inv.name} belongs to another branch.`);
      return {
        inventoryItemId: inv.id,
        inventoryItemName: inv.name,
        quantity: round3(l.quantity),
        unit: inv.unit,
        unitCost: l.unitCost,
        lineTotal: Math.round(l.quantity * l.unitCost),
        expiryDate: l.expiryDate ?? null,
      };
    });

    const today = nowInPakistan().date;
    const actor = req.staff?.fullName ?? "Staff";
    const saved = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(purchaseOrdersTable)
        .values({
          poNumber: `NEW-${crypto.randomUUID()}`,
          supplierId: supplier.id,
          supplierName: supplier.name,
          branchId: d.branchId ?? store.branchId,
          status: "sent",
          expectedDate: d.expectedDate ?? null,
          purchaseDate: d.purchaseDate ?? today,
          collectorName: d.collectorName ?? null,
          collectorPhone: d.collectorPhone ?? null,
          receivingStore: store.name,
          receivingStoreId: store.id,
          invoiceNumber: d.invoiceNumber ?? null,
          totalAmount: lines.reduce((s, l) => s + l.lineTotal, 0),
          paidAmount: 0,
          notes: d.notes ?? null,
          items: lines,
        })
        .returning();
      // The number comes from the record itself, so two people never get the same one.
      let [po] = await tx
        .update(purchaseOrdersTable)
        .set({ poNumber: `PO-${today.slice(0, 4)}-${String(created.id).padStart(5, "0")}` })
        .where(eq(purchaseOrdersTable.id, created.id))
        .returning();
      if (d.receivedNow) po = await receiveGoods(tx, po, { receivedBy: d.collectorName, invoiceNumber: d.invoiceNumber }, actor);
      if (d.paidNow) {
        await payOrder(tx, po, d.paidNow);
        po = { ...po, paidAmount: po.paidAmount + d.paidNow.amount };
      }
      return po;
    });

    res.status(201).json(saved);
  } catch (err) {
    fail(req, res, err, "Failed to save the buying list");
  }
});

// ── Receive Purchase Order -> Automatically Stock In Inventory ──────────────
const lockOrder = async (tx: Tx, id: number) => {
  // The lock means a double tap, or two people, change the order only once.
  const [po] = await tx.select().from(purchaseOrdersTable).where(eq(purchaseOrdersTable.id, id)).for("update");
  if (!po) throw new HttpError(404, "Purchase order not found");
  return po;
};

router.post("/purchasing/orders/:id/receive", async (req: Request, res: Response) => {
  try {
    const parsed = ReceiveSchema.safeParse(req.body ?? {});
    if (!parsed.success) throw new HttpError(400, "Check the amounts and prices.");
    res.json(
      await db.transaction(async (tx) =>
        receiveGoods(tx, await lockOrder(tx, Number(req.params.id)), parsed.data, req.staff?.fullName ?? "Staff"),
      ),
    );
  } catch (err) {
    fail(req, res, err, "Failed to receive the goods");
  }
});

/** The photo of the supplier's bill. It can be changed, but not swapped for a link to another site. */
router.post("/purchasing/orders/:id/bill-photo", async (req: Request, res: Response) => {
  try {
    const receiptUrl = req.body?.receiptUrl;
    if (typeof receiptUrl !== "string" || !/^\/objects\/[\w./-]{1,200}$/.test(receiptUrl) || receiptUrl.includes(".."))
      throw new HttpError(400, "Upload the photo of the bill first.");
    const [row] = await db
      .update(purchaseOrdersTable)
      .set({ receiptUrl })
      .where(eq(purchaseOrdersTable.id, Number(req.params.id)))
      .returning();
    if (!row) throw new HttpError(404, "Purchase order not found");
    res.json({ id: row.id, receiptUrl: row.receiptUrl });
  } catch (err) {
    fail(req, res, err, "Failed to save the bill photo");
  }
});

router.post("/purchasing/orders/:id/cancel", async (req: Request, res: Response) => {
  try {
    const row = await db.transaction(async (tx) => {
      const po = await lockOrder(tx, Number(req.params.id));
      if (po.status !== "sent") throw new HttpError(409, `This order is already ${po.status}.`);
      if (po.paidAmount > 0) throw new HttpError(409, `${rupees(po.paidAmount)} is already paid on this order, so it cannot be cancelled.`);
      const [saved] = await tx.update(purchaseOrdersTable).set({ status: "cancelled" }).where(eq(purchaseOrdersTable.id, po.id)).returning();
      return saved;
    });
    res.json(row);
  } catch (err) {
    fail(req, res, err, "Failed to cancel the order");
  }
});

// ── Record Supplier Payment -> Updates PO Paid Amount & Finance Ledger ──────
router.post("/purchasing/payments", async (req: Request, res: Response) => {
  try {
    await ensureErpSeeded();
    const parsed = SupplierPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid payment" });
      return;
    }
    const d = parsed.data;
    const payment = await db.transaction(async (tx) => {
      if (d.purchaseOrderId) {
        const po = await lockOrder(tx, d.purchaseOrderId);
        if (po.supplierId !== d.supplierId) throw new HttpError(404, "This purchase order is not from this supplier.");
        if (po.status === "cancelled") throw new HttpError(409, "This order was cancelled.");
        return payOrder(tx, po, d);
      }
      // No order chosen: the oldest unpaid goods are paid first.
      const branchId = req.staff?.canAccessAllBranches ? Number(req.body.branchId) || null : (req.staff?.branchId ?? null);
      const owed = (
        await tx
          .select()
          .from(purchaseOrdersTable)
          .where(and(eq(purchaseOrdersTable.supplierId, d.supplierId), eq(purchaseOrdersTable.status, "received")))
          .orderBy(asc(purchaseOrdersTable.id))
          .for("update")
      ).filter((p) => p.totalAmount > p.paidAmount && (!branchId || !p.branchId || p.branchId === branchId));
      const total = owed.reduce((n, p) => n + p.totalAmount - p.paidAmount, 0);
      if (d.amount > total) throw new HttpError(409, total > 0 ? `Only ${rupees(total)} is owed to this supplier.` : "Nothing is owed to this supplier.");
      let left = d.amount, first;
      for (const po of owed) {
        const amount = Math.min(left, po.totalAmount - po.paidAmount);
        if (amount <= 0) break;
        const row = await payOrder(tx, po, { ...d, amount });
        first ??= row;
        left -= amount;
      }
      return first;
    });
    res.status(201).json(payment);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    req.log.error({ err }, "Failed to record supplier payment");
    res.status(500).json({ error: "Failed to record supplier payment" });
  }
});

router.patch("/purchasing/suppliers/:id", async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const parsed = CreateSupplierSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid supplier update" });
      return;
    }
    const [updated] = await db.update(suppliersTable).set(parsed.data).where(eq(suppliersTable.id, id)).returning();
    if (!updated) {
      res.status(404).json({ error: "Supplier not found" });
      return;
    }
    res.json(updated);
  } catch (err) {
    req.log.error({ err }, "Failed to update supplier");
    res.status(500).json({ error: "Failed to update supplier" });
  }
});

router.delete("/purchasing/suppliers/:id", async (req: Request, res: Response) => {
  try {
    // Hidden, not erased: old orders and payments stay readable.
    const id = Number(req.params.id);
    const owed = (await db.select().from(purchaseOrdersTable).where(eq(purchaseOrdersTable.supplierId, id))).filter(
      (p) => p.status === "sent" || (p.status === "received" && p.totalAmount > p.paidAmount),
    );
    if (owed.length) throw new HttpError(409, `${owed[0].poNumber} is still open. Finish and pay it first.`);
    const [row] = await db.update(suppliersTable).set({ isActive: false }).where(eq(suppliersTable.id, id)).returning();
    if (!row) throw new HttpError(404, "Supplier not found");
    res.json({ deleted: true });
  } catch (err) {
    fail(req, res, err, "Failed to remove the supplier");
  }
});

export default router;
