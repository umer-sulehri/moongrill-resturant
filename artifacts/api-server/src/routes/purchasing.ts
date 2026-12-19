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
  financeTransactionsTable,
} from "@workspace/db";
import { ensureErpSeeded } from "../lib/seedErp";
import { HttpError } from "../lib/httpError";
import { nowInPakistan } from "../lib/bookings";
import { rupees } from "../lib/pricing";
import { lockItem, moveStock } from "../lib/stock";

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
    const updated = await db.transaction(async (tx) => {
      // The lock means a double tap, or two people, receive the goods only once.
      const [po] = await tx
        .select()
        .from(purchaseOrdersTable)
        .where(eq(purchaseOrdersTable.id, Number(req.params.id)))
        .for("update");
      if (!po) throw new HttpError(404, "Purchase order not found");
      if (po.status === "received") throw new HttpError(409, "These goods were already received.");
      if (po.status === "cancelled") throw new HttpError(409, "This purchase order was cancelled.");

      const lines = [...(po.items ?? [])].sort((a, b) => a.inventoryItemId - b.inventoryItemId);
      for (const line of lines) {
        const item = await lockItem(tx, line.inventoryItemId).catch(() => {
          throw new HttpError(409, `${line.inventoryItemName} is no longer in the ingredient list. Add it again first.`);
        });
        await moveStock(
          tx,
          item,
          line.quantity,
          {
            movementType: "purchase_receipt",
            branchId: po.branchId,
            unitCost: line.unitCost,
            reference: po.poNumber,
            reason: `Received from ${po.supplierName}`,
            actor: req.staff?.fullName ?? "Purchase Manager",
          },
          {
            unitCost: line.unitCost > 0 ? line.unitCost : item.unitCost,
            expiryDate: line.expiryDate ?? item.expiryDate,
          },
        );
      }
      const typed = typeof req.body?.invoiceNumber === "string" ? req.body.invoiceNumber.trim() : "";
      const [row] = await tx
        .update(purchaseOrdersTable)
        .set({
          status: "received",
          invoiceNumber: typed || (po.invoiceNumber ?? `INV-${po.poNumber}`),
          receivedAt: new Date(),
        })
        .where(eq(purchaseOrdersTable.id, po.id))
        .returning();
      return row;
    });
    res.json(updated);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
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
    const payment = await db.transaction(async (tx) => {
      const [supplier] = await tx
        .select()
        .from(suppliersTable)
        .where(eq(suppliersTable.id, d.supplierId));
      if (!supplier) throw new HttpError(404, "Supplier not found");

      let branchId: number | null = req.staff?.canAccessAllBranches ? null : (req.staff?.branchId ?? null);
      let reference = d.reference ?? null;
      if (d.purchaseOrderId) {
        const [po] = await tx
          .select()
          .from(purchaseOrdersTable)
          .where(eq(purchaseOrdersTable.id, d.purchaseOrderId))
          .for("update");
        if (!po || po.supplierId !== supplier.id)
          throw new HttpError(404, "This purchase order is not from this supplier.");
        const due = po.totalAmount - po.paidAmount;
        if (d.amount > due)
          throw new HttpError(409, due > 0 ? `Only ${rupees(due)} is left to pay on ${po.poNumber}.` : `${po.poNumber} is already fully paid.`);
        branchId = po.branchId;
        reference ??= po.poNumber;
        await tx
          .update(purchaseOrdersTable)
          .set({ paidAmount: po.paidAmount + d.amount })
          .where(eq(purchaseOrdersTable.id, po.id));
      }
      const [row] = await tx
        .insert(supplierPaymentsTable)
        .values({
          supplierId: supplier.id,
          purchaseOrderId: d.purchaseOrderId ?? null,
          amount: d.amount,
          paymentMethod: d.paymentMethod,
          reference,
          notes: d.notes ?? null,
        })
        .returning();
      await tx.insert(financeTransactionsTable).values({
        branchId,
        type: "expense",
        category: "Purchases",
        account: d.paymentMethod,
        amount: d.amount,
        description: `Supplier payment to ${supplier.name}${reference ? ` (${reference})` : ""}`,
        reference: reference ?? `SUP-PAY-${row.id}`,
        transactionDate: nowInPakistan().date,
      });
      return row;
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
    const id = Number(req.params.id);
    await db.delete(suppliersTable).where(eq(suppliersTable.id, id));
    res.json({ deleted: true });
  } catch (err) {
    req.log.error({ err }, "Failed to delete supplier");
    res.status(500).json({ error: "Failed to delete supplier" });
  }
});

export default router;
