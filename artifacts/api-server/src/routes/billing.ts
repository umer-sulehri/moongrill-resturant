import { Router, type IRouter, type Request, type Response } from "express";
import { eq, desc, inArray } from "drizzle-orm";
import { z } from "zod/v4";
import { HttpError } from "../lib/httpError";
import { ORDER_METHOD, advancePaid, leftToPay } from "../lib/payments";
import { rupees, sumCharges } from "../lib/pricing";
import {
  db,
  orderBillsTable,
  ordersTable,
  orderItemsTable,
  branchesTable,
} from "@workspace/db";

const router: IRouter = Router();

const CreateBillSchema = z.object({
  orderId: z.number().int(),
  // Left out means: keep what the order already has.
  discountAmount: z.number().min(0).optional(),
  taxPercent: z.number().min(0).max(50).optional(),
  serviceCharge: z.number().min(0).optional(),
  paymentMethod: z.string().default("cash"),
  paymentStatus: z.enum(["unpaid", "paid"]).default("paid"),
  amountPaid: z.number().min(0).optional(),
  notes: z.string().nullable().optional(),
  generatedBy: z.string().optional(),
});

router.get("/billing", async (req: Request, res: Response) => {
  try {
    const branchId = req.query.branchId ? Number(req.query.branchId) : undefined;
    const [bills, orders, branches] = await Promise.all([
      db.select().from(orderBillsTable).orderBy(desc(orderBillsTable.createdAt)).limit(100),
      db.select().from(ordersTable).orderBy(desc(ordersTable.createdAt)).limit(60),
      db.select().from(branchesTable),
    ]);

    const branchMap = new Map(branches.map((b) => [b.id, b]));
    const orderIds = orders.map((o) => o.id);
    const allOrderItems = orderIds.length
      ? await db.select().from(orderItemsTable).where(inArray(orderItemsTable.orderId, orderIds))
      : [];

    const itemsByOrder = new Map<number, typeof allOrderItems>();
    for (const oi of allOrderItems) {
      const list = itemsByOrder.get(oi.orderId) ?? [];
      list.push(oi);
      itemsByOrder.set(oi.orderId, list);
    }

    const filteredBills = branchId ? bills.filter((b) => b.branchId === branchId) : bills;
    const filteredOrders = branchId ? orders.filter((o) => o.branchId === branchId) : orders;

    const totalBilled = filteredBills.reduce((s, b) => s + b.grandTotal, 0);
    const totalPaid = filteredBills.filter((b) => b.paymentStatus === "paid").reduce((s, b) => s + b.grandTotal, 0);
    const unpaidCount = filteredBills.filter((b) => b.paymentStatus !== "paid").length;

    res.json({
      bills: filteredBills.map((b) => {
        const br = branchMap.get(b.branchId);
        return {
          ...b,
          branchName: br?.name ?? "Moon Grill",
          branchAddress: br?.address ?? "",
          branchPhone: br?.phone ?? "",
          createdAt: b.createdAt.toISOString(),
        };
      }),
      billableOrders: filteredOrders.map((o) => {
        const br = branchMap.get(o.branchId);
        const oItems = itemsByOrder.get(o.id) ?? [];
        const existingBill = bills.find((b) => b.orderId === o.id);
        return {
          id: o.id,
          orderNumber: o.orderNumber,
          branchId: o.branchId,
          branchName: br?.name ?? "Moon Grill",
          customerName: o.customerName,
          customerPhone: o.customerPhone,
          orderType: o.orderType,
          tableLabel: o.tableNumber,
          subtotal: o.subtotal,
          discountAmount: o.discountAmount,
          deliveryFee: o.deliveryFee,
          extraCharges: o.extraCharges.map(({ name, amount }) => ({ name, amount })),
          dailyNumber: o.dailyNumber,
          taxAmount: o.taxAmount,
          serviceCharge: o.serviceChargeAmount,
          totalAmount: o.grandTotal,
          advanceAmount: advancePaid(o),
          status: o.status,
          paymentStatus: o.paymentStatus,
          paymentMethod: o.paymentMethod,
          billId: existingBill?.id ?? null,
          billNumber: existingBill?.billNumber ?? null,
          items: oItems.map((it) => ({
            name: it.itemName,
            variantName: it.variantName,
            quantity: it.quantity,
            unitPrice: it.unitPrice,
            lineTotal: it.lineTotal,
          })),
          createdAt: o.createdAt.toISOString(),
        };
      }),
      summary: {
        totalBills: filteredBills.length,
        totalBilled: Math.round(totalBilled),
        totalPaid: Math.round(totalPaid),
        unpaidCount,
      },
    });
  } catch (err) {
    req.log.error({ err }, "Failed to fetch billing data");
    res.status(500).json({ error: "Failed to load billing records" });
  }
});

router.post("/billing", async (req: Request, res: Response) => {
  try {
    const parsed = CreateBillSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid bill data" });
      return;
    }

    const d = parsed.data;
    const { created, branch } = await db.transaction(async (tx) => {
      // The lock makes two tills billing the same order wait for each other.
      const [order] = await tx
        .select()
        .from(ordersTable)
        .where(eq(ordersTable.id, d.orderId))
        .for("update");
      if (!order) throw new HttpError(404, "Order not found");
      if (order.status === "cancelled")
        throw new HttpError(400, "This order was cancelled, so it cannot be billed.");

      const [existing] = await tx
        .select()
        .from(orderBillsTable)
        .where(eq(orderBillsTable.orderId, order.id))
        .orderBy(desc(orderBillsTable.id))
        .limit(1);
      if (existing?.paymentStatus === "paid" && order.paymentStatus === "verified")
        throw new HttpError(409, `This order is already billed and paid (${existing.billNumber}).`);

      const orderItems = await tx
        .select()
        .from(orderItemsTable)
        .where(eq(orderItemsTable.orderId, order.id));
      const [branch] = await tx
        .select()
        .from(branchesTable)
        .where(eq(branchesTable.id, order.branchId));

      const subtotal = order.subtotal;
      const discountAmount = d.discountAmount ?? order.discountAmount;
      const serviceCharge = d.serviceCharge ?? order.serviceChargeAmount;
      const taxedBefore = subtotal - order.discountAmount;
      const taxPercent =
        d.taxPercent ??
        (taxedBefore > 0 ? Math.round((order.taxAmount / taxedBefore) * 10000) / 100 : 0);
      if (discountAmount > subtotal)
        throw new HttpError(400, "The discount is more than the bill.");
      if (discountAmount > order.discountAmount && !d.notes?.trim())
        throw new HttpError(400, "Write the reason for the extra discount in the notes.");
      const taxable = subtotal - discountAmount;
      const taxAmount =
        d.taxPercent === undefined && discountAmount === order.discountAmount
          ? order.taxAmount
          : Math.round((taxable * taxPercent) / 100);
      const deliveryFee = order.deliveryFee ?? 0;
      const grandTotal = Math.round(
        taxable + taxAmount + serviceCharge + deliveryFee + sumCharges(order.extraCharges),
      );
      const paid = d.paymentStatus === "paid";
      // An advance was received before, so only the rest is paid now.
      const advanceAmount = advancePaid(order);
      const due = grandTotal - advanceAmount;
      if (due < 0)
        throw new HttpError(400, `The guest already paid ${rupees(advanceAmount)} in advance, more than this bill.`);
      const amountPaid = d.amountPaid ?? (paid ? due : 0);
      if (paid && amountPaid < due)
        throw new HttpError(400, `${advanceAmount ? "There is still" : "The bill is"} ${rupees(due)}${advanceAmount ? " to pay" : ""}, but only ${rupees(amountPaid)} was entered.`);

      const values = {
        orderId: order.id,
        orderNumber: order.orderNumber,
        branchId: order.branchId,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        orderType: order.orderType,
        tableLabel: order.tableNumber,
        items: orderItems.map((it) => ({
          name: it.itemName,
          variantName: it.variantName,
          quantity: it.quantity,
          unitPrice: it.unitPrice,
          lineTotal: it.lineTotal,
        })),
        subtotal,
        discountAmount,
        taxPercent,
        taxAmount,
        serviceCharge,
        deliveryFee,
        extraCharges: order.extraCharges.map(({ name, amount }) => ({ name, amount })),
        dailyNumber: order.dailyNumber,
        advanceAmount,
        grandTotal,
        paymentMethod: d.paymentMethod,
        paymentStatus: d.paymentStatus,
        amountPaid,
        changeDue: paid ? amountPaid - due : 0,
        notes: d.notes ?? null,
        generatedBy: req.staff?.fullName ?? "Cashier",
      };
      // One order, one bill: making it again refreshes the same bill number.
      const [created] = existing
        ? await tx
            .update(orderBillsTable)
            .set(values)
            .where(eq(orderBillsTable.id, existing.id))
            .returning()
        : await tx
            .insert(orderBillsTable)
            .values({
              ...values,
              billNumber: `MG-BILL-${order.orderNumber.replace(/^MG-/, "")}`,
            })
            .returning();

      // The order shows the same total as its bill, so sales reports match the till.
      await tx
        .update(ordersTable)
        .set({
          discountAmount,
          taxAmount,
          serviceChargeAmount: serviceCharge,
          grandTotal,
          updatedAt: new Date(),
          ...(paid
            ? {
                paymentStatus: "verified",
                paymentMethod: ORDER_METHOD[d.paymentMethod] ?? d.paymentMethod,
              }
            : {}),
        })
        .where(eq(ordersTable.id, order.id));
      return { created, branch };
    });

    res.status(201).json({
      ...created,
      branchName: branch?.name ?? "Moon Grill",
      branchAddress: branch?.address ?? "",
      branchPhone: branch?.phone ?? "",
      createdAt: created.createdAt.toISOString(),
    });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    req.log.error({ err }, "Failed to generate bill");
    res.status(500).json({ error: "Failed to generate order bill" });
  }
});

router.patch("/billing/:id/pay", async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const updated = await db.transaction(async (tx) => {
      const [found] = await tx
        .select({ orderId: orderBillsTable.orderId })
        .from(orderBillsTable)
        .where(eq(orderBillsTable.id, id));
      if (!found) throw new HttpError(404, "Bill not found");
      const [order] = await tx
        .select()
        .from(ordersTable)
        .where(eq(ordersTable.id, found.orderId))
        .for("update");
      const [bill] = await tx
        .select()
        .from(orderBillsTable)
        .where(eq(orderBillsTable.id, id));
      if (bill.paymentStatus === "paid") throw new HttpError(409, "This bill is already paid.");
      if (order?.status === "cancelled") throw new HttpError(400, "This order was cancelled.");
      if (order && order.grandTotal !== bill.grandTotal)
        throw new HttpError(409, "Something was added after this bill. Make the bill again first.");

      const due = order ? leftToPay(order) : bill.grandTotal;
      const amountPaid = Number(req.body?.amountPaid ?? due);
      if (!(amountPaid >= due))
        throw new HttpError(400, `There is ${rupees(due)} to pay. Enter the full amount.`);
      const paymentMethod = String(req.body?.paymentMethod || bill.paymentMethod);
      const [row] = await tx
        .update(orderBillsTable)
        .set({
          paymentStatus: "paid",
          amountPaid,
          advanceAmount: bill.grandTotal - due,
          changeDue: amountPaid - due,
          paymentMethod,
        })
        .where(eq(orderBillsTable.id, id))
        .returning();
      await tx
        .update(ordersTable)
        .set({
          paymentStatus: "verified",
          paymentMethod: ORDER_METHOD[paymentMethod] ?? paymentMethod,
          updatedAt: new Date(),
        })
        .where(eq(ordersTable.id, bill.orderId));
      return row;
    });

    res.json({ ...updated, createdAt: updated.createdAt.toISOString() });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    req.log.error({ err }, "Failed to mark bill paid");
    res.status(500).json({ error: "Failed to mark bill paid" });
  }
});

export default router;
