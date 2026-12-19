import { Router, type IRouter, type Request, type Response } from "express";
import { eq, desc, asc } from "drizzle-orm";
import { z } from "zod/v4";
import {
  db,
  vendorCategoriesTable,
  suppliersTable,
  purchaseOrdersTable,
  supplierPaymentsTable,
  inventoryItemsTable,
  stockMovementsTable,
  financeTransactionsTable,
} from "@workspace/db";
import { ensureErpSeeded } from "../lib/seedErp";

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
  receivingStore: z.string().nullable().optional(),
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
      db.select().from(purchaseOrdersTable).orderBy(desc(purchaseOrdersTable.createdAt)),
      db.select().from(supplierPaymentsTable).orderBy(desc(supplierPaymentsTable.paidAt)),
      db.select().from(vendorCategoriesTable).orderBy(asc(vendorCategoriesTable.name)),
    ]);

    const filteredPos =
      branchId && !Number.isNaN(branchId)
        ? pos.filter((p) => p.branchId === null || p.branchId === branchId)
        : pos;

    const supplierStats = suppliers.map((s) => {
      const sPos = pos.filter((p) => p.supplierId === s.id && p.status !== "cancelled");
      const totalPurchased = sPos.reduce((sum, p) => sum + p.totalAmount, 0);
      const totalPaid = sPos.reduce((sum, p) => sum + p.paidAmount, 0);
      return {
        ...s,
        totalPurchased,
        totalPaid,
        outstandingBalance: Math.max(0, totalPurchased - totalPaid),
        poCount: sPos.length,
      };
    });

    res.json({
      vendorCategories,
      suppliers: supplierStats,
      purchaseOrders: filteredPos.map((p) => ({
        ...p,
        outstandingAmount: Math.max(0, p.totalAmount - p.paidAmount),
        createdAt: p.createdAt.toISOString(),
        receivedAt: p.receivedAt ? p.receivedAt.toISOString() : null,
      })),
      payments: payments.map((pm) => ({ ...pm, paidAt: pm.paidAt.toISOString() })),
      summary: {
        totalSuppliers: suppliers.length,
        totalPurchased: filteredPos
          .filter((p) => p.status !== "cancelled")
          .reduce((s, p) => s + p.totalAmount, 0),
        totalPaid: filteredPos
          .filter((p) => p.status !== "cancelled")
          .reduce((s, p) => s + p.paidAmount, 0),
        totalOutstanding: filteredPos
          .filter((p) => p.status !== "cancelled")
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

    const invItems = await db.select().from(inventoryItemsTable);
    const invMap = new Map(invItems.map((i) => [i.id, i]));

    const lines = d.items.map((l) => {
      const inv = invMap.get(l.inventoryItemId);
      const lineTotal = Math.round(l.quantity * l.unitCost);
      return {
        inventoryItemId: l.inventoryItemId,
        inventoryItemName: inv?.name ?? `Item #${l.inventoryItemId}`,
        quantity: l.quantity,
        unit: inv?.unit ?? "unit",
        unitCost: l.unitCost,
        lineTotal,
        expiryDate: l.expiryDate ?? null,
      };
    });

    const totalAmount = lines.reduce((s, l) => s + l.lineTotal, 0);
    const poNumber = `PO-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const [created] = await db
      .insert(purchaseOrdersTable)
      .values({
        poNumber,
        supplierId: supplier.id,
        supplierName: supplier.name,
        branchId: d.branchId ?? null,
        status: "sent",
        expectedDate: d.expectedDate ?? null,
        purchaseDate: d.purchaseDate ?? new Date().toISOString().slice(0, 10),
        collectorName: d.collectorName ?? null,
        collectorPhone: d.collectorPhone ?? null,
        receivingStore: d.receivingStore ?? "Main Store",
        invoiceNumber: d.invoiceNumber ?? null,
        totalAmount,
        paidAmount: 0,
        notes: d.notes ?? null,
        items: lines,
      })
      .returning();

    res.status(201).json(created);
  } catch (err) {
    req.log.error({ err }, "Failed to create purchase order");
    res.status(500).json({ error: "Failed to create purchase order" });
  }
});

// ── Receive Purchase Order -> Automatically Stock In Inventory ──────────────
router.post("/purchasing/orders/:id/receive", async (req: Request, res: Response) => {
  try {
    await ensureErpSeeded();
    const id = Number(req.params.id);
    const [po] = await db
      .select()
      .from(purchaseOrdersTable)
      .where(eq(purchaseOrdersTable.id, id));
    if (!po) {
      res.status(404).json({ error: "Purchase order not found" });
      return;
    }
    if (po.status === "received") {
      res.status(400).json({ error: "Purchase order already received" });
      return;
    }

    for (const line of po.items ?? []) {
      const [inv] = await db
        .select()
        .from(inventoryItemsTable)
        .where(eq(inventoryItemsTable.id, line.inventoryItemId));
      if (!inv) continue;

      const nextStock = Math.round((inv.currentStock + line.quantity) * 1000) / 1000;
      await db
        .update(inventoryItemsTable)
        .set({
          currentStock: nextStock,
          unitCost: line.unitCost > 0 ? line.unitCost : inv.unitCost,
          expiryDate: line.expiryDate ?? inv.expiryDate,
          updatedAt: new Date(),
        })
        .where(eq(inventoryItemsTable.id, inv.id));

      await db.insert(stockMovementsTable).values({
        inventoryItemId: inv.id,
        inventoryItemName: inv.name,
        branchId: po.branchId,
        movementType: "purchase_receipt",
        quantity: line.quantity,
        unit: inv.unit,
        unitCost: line.unitCost,
        totalCost: line.lineTotal,
        reference: po.poNumber,
        reason: `Received from ${po.supplierName}`,
        actor: "Purchase Manager",
      });
    }

    const invoiceNumber =
      typeof req.body?.invoiceNumber === "string" && req.body.invoiceNumber.trim()
        ? req.body.invoiceNumber.trim()
        : po.invoiceNumber ?? `INV-${po.poNumber}`;

    const [updated] = await db
      .update(purchaseOrdersTable)
      .set({
        status: "received",
        invoiceNumber,
        receivedAt: new Date(),
      })
      .where(eq(purchaseOrdersTable.id, po.id))
      .returning();

    res.json(updated);
  } catch (err) {
    req.log.error({ err }, "Failed to receive purchase order");
    res.status(500).json({ error: "Failed to receive purchase order" });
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
    const [supplier] = await db
      .select()
      .from(suppliersTable)
      .where(eq(suppliersTable.id, d.supplierId));
    if (!supplier) {
      res.status(404).json({ error: "Supplier not found" });
      return;
    }

    let branchId: number | null = null;
    let poRef = d.reference ?? null;

    if (d.purchaseOrderId) {
      const [po] = await db
        .select()
        .from(purchaseOrdersTable)
        .where(eq(purchaseOrdersTable.id, d.purchaseOrderId));
      if (po) {
        branchId = po.branchId;
        poRef = poRef ?? po.poNumber;
        await db
          .update(purchaseOrdersTable)
          .set({ paidAmount: Math.min(po.totalAmount, po.paidAmount + d.amount) })
          .where(eq(purchaseOrdersTable.id, po.id));
      }
    }

    const [payment] = await db
      .insert(supplierPaymentsTable)
      .values({
        supplierId: d.supplierId,
        purchaseOrderId: d.purchaseOrderId ?? null,
        amount: d.amount,
        paymentMethod: d.paymentMethod,
        reference: poRef,
        notes: d.notes ?? null,
      })
      .returning();

    // Auto-record in Finance & Accounting
    await db.insert(financeTransactionsTable).values({
      branchId,
      type: "expense",
      category: "Purchases",
      account: d.paymentMethod,
      amount: d.amount,
      description: `Supplier payment to ${supplier.name}${poRef ? ` (${poRef})` : ""}`,
      reference: poRef ?? `SUP-PAY-${payment.id}`,
      transactionDate: new Date().toISOString().slice(0, 10),
    });

    res.status(201).json(payment);
  } catch (err) {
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
    const id = Number(req.params.id);
    await db.delete(suppliersTable).where(eq(suppliersTable.id, id));
    res.json({ deleted: true });
  } catch (err) {
    req.log.error({ err }, "Failed to delete supplier");
    res.status(500).json({ error: "Failed to delete supplier" });
  }
});

export default router;
