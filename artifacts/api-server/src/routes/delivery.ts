import { Router, type IRouter, type Request, type Response } from "express";
import { desc, eq, and, inArray } from "drizzle-orm";
import {
  db,
  ordersTable,
  deliveryRidersTable,
  branchesTable,
  financeTransactionsTable,
  riderCashHandoversTable,
} from "@workspace/db";

import { HttpError } from "../lib/httpError";
import { dateInPakistan, nowInPakistan } from "../lib/bookings";
import { changeOrderStatus } from "../lib/orderEffects";
import { leftToPay } from "../lib/payments";
import { rupees } from "../lib/pricing";

const router: IRouter = Router();

/** Delivered, paid in cash to the rider, and not given to the counter yet. */
const riderOwes = (o: typeof ordersTable.$inferSelect) =>
  o.orderType === "delivery" &&
  o.paymentMethod === "cod" &&
  o.status === "completed" &&
  !o.codHandedOver;

const STATUS_OF: Record<string, string> = {
  confirmed: "accepted",
  preparing: "preparing",
  ready_for_dispatch: "ready",
  out_for_delivery: "dispatched",
  delivered: "completed",
  failed: "cancelled",
  cancelled: "cancelled",
};

async function ensureDeliveryDefaults(branchId?: number) {
  const existingRiders = await db.select().from(deliveryRidersTable);
  if (existingRiders.length === 0) {
    await db.insert(deliveryRidersTable).values([
      {
        branchId: branchId || 1,
        name: "Usman Ali",
        phone: "+92 301 4455661",
        vehicleType: "Bike",
        vehicleNumber: "LEB-4412",
        status: "available",
        shiftStart: "12:00 PM",
        shiftEnd: "11:30 PM",
        zoneNames: ["City Center", "Model Town"],
        earningsPerDelivery: 150,
      },
      {
        branchId: branchId || 1,
        name: "Bilal Ahmed",
        phone: "+92 302 8899112",
        vehicleType: "Bike",
        vehicleNumber: "LEB-7821",
        status: "available",
        shiftStart: "02:00 PM",
        shiftEnd: "12:30 AM",
        zoneNames: ["City Center", "Cantt & Main Road"],
        earningsPerDelivery: 150,
      },
    ]);
  }
}

router.get("/delivery", async (req: Request, res: Response) => {
  try {
    const branchId = req.query.branchId ? Number(req.query.branchId) : undefined;
    await ensureDeliveryDefaults(branchId);

    const allOrders = await db
      .select()
      .from(ordersTable)
      .where(
        branchId
          ? and(eq(ordersTable.orderType, "delivery"), eq(ordersTable.branchId, branchId))
          : eq(ordersTable.orderType, "delivery"),
      )
      .orderBy(desc(ordersTable.createdAt));

    const riders = await db
      .select()
      .from(deliveryRidersTable)
      .where(branchId ? eq(deliveryRidersTable.branchId, branchId) : undefined)
      .orderBy(deliveryRidersTable.id);

    // Delivery areas live on the branch: the same list the guest chooses from at checkout.
    const branches = await db
      .select()
      .from(branchesTable)
      .where(branchId ? eq(branchesTable.id, branchId) : undefined)
      .orderBy(branchesTable.id);
    const zones = branches.flatMap((branch) =>
      (branch.deliveryZones ?? []).map((zone, i) => ({
        id: branch.id * 1000 + i,
        branchId: branch.id,
        branchName: branch.name,
        name: zone.name,
        deliveryFee: zone.fee,
        minOrderAmount: zone.minOrder,
        estimatedMinutes: zone.estimatedMinutes,
      })),
    );

    const handovers = await db
      .select()
      .from(riderCashHandoversTable)
      .where(branchId ? eq(riderCashHandoversTable.branchId, branchId) : undefined)
      .orderBy(desc(riderCashHandoversTable.handedOverAt));

    const today = nowInPakistan().date;
    const todayOrders = allOrders.filter((o) => dateInPakistan(o.createdAt) === today);

    const count = (...statuses: string[]) => allOrders.filter((o) => statuses.includes(o.status)).length;
    const summary = {
      totalToday: todayOrders.length,
      pending: count("pending"),
      preparing: count("accepted", "preparing"),
      readyForDispatch: count("ready"),
      outForDelivery: count("dispatched"),
      completed: count("completed"),
      failed: count("cancelled"),
      activeRiders: riders.filter((r) => r.isActive && r.status !== "off_duty").length,
      codOutstanding: allOrders
        .filter(riderOwes)
        .reduce((s, o) => s + leftToPay(o), 0),
      totalFeesCollected: allOrders
        .filter((o) => o.status !== "cancelled" && o.paymentStatus === "verified")
        .reduce((s, o) => s + Number(o.deliveryFee || 0), 0),
    };

    res.json({ orders: allOrders, riders, zones, handovers, summary });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post("/delivery/riders", async (req: Request, res: Response) => {
  try {
    const b = req.body;
    const [row] = await db
      .insert(deliveryRidersTable)
      .values({
        branchId: b.branchId ? Number(b.branchId) : 1,
        name: String(b.name || "").trim(),
        phone: String(b.phone || "").trim(),
        vehicleType: b.vehicleType || "Bike",
        vehicleNumber: b.vehicleNumber || null,
        status: b.status || "available",
        shiftStart: b.shiftStart || "12:00 PM",
        shiftEnd: b.shiftEnd || "11:00 PM",
        zoneNames: Array.isArray(b.zoneNames) ? b.zoneNames : [],
        earningsPerDelivery: Number(b.earningsPerDelivery ?? 150),
      })
      .returning();
    res.status(201).json(row);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.patch("/delivery/riders/:id", async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const b = req.body;
    const updates: Record<string, unknown> = {};
    if (b.name !== undefined) updates.name = b.name;
    if (b.phone !== undefined) updates.phone = b.phone;
    if (b.vehicleType !== undefined) updates.vehicleType = b.vehicleType;
    if (b.vehicleNumber !== undefined) updates.vehicleNumber = b.vehicleNumber;
    if (b.status !== undefined) updates.status = b.status;
    if (b.shiftStart !== undefined) updates.shiftStart = b.shiftStart;
    if (b.shiftEnd !== undefined) updates.shiftEnd = b.shiftEnd;
    if (b.zoneNames !== undefined) updates.zoneNames = b.zoneNames;
    if (b.earningsPerDelivery !== undefined) updates.earningsPerDelivery = Number(b.earningsPerDelivery);
    if (b.isActive !== undefined) updates.isActive = Boolean(b.isActive);

    const [row] = await db
      .update(deliveryRidersTable)
      .set(updates)
      .where(eq(deliveryRidersTable.id, id))
      .returning();
    if (!row) { res.status(404).json({ error: "Rider not found" }); return; }
    res.json(row);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.delete("/delivery/riders/:id", async (req: Request, res: Response) => {
  try {
    await db.delete(deliveryRidersTable).where(eq(deliveryRidersTable.id, Number(req.params.id)));
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.patch("/delivery/orders/:id", async (req: Request, res: Response) => {
  try {
    const b = req.body;
    const updated = await db.transaction(async (tx) => {
      const [order] = await tx
        .select()
        .from(ordersTable)
        .where(eq(ordersTable.id, Number(req.params.id)))
        .for("update");
      if (!order) throw new HttpError(404, "Order not found");

      const updates: Partial<typeof ordersTable.$inferInsert> = { updatedAt: new Date() };
      if (b.deliveryRiderId !== undefined) {
        updates.deliveryRiderId = null;
        updates.deliveryRiderName = null;
        if (b.deliveryRiderId) {
          const [rider] = await tx
            .select()
            .from(deliveryRidersTable)
            .where(eq(deliveryRidersTable.id, Number(b.deliveryRiderId)));
          if (!rider) throw new HttpError(404, "Rider not found");
          if (order.codHandedOver) throw new HttpError(409, "The cash for this order is already handed over.");
          updates.deliveryRiderId = rider.id;
          updates.deliveryRiderName = rider.name;
        }
      }
      const riderId = updates.deliveryRiderId !== undefined ? updates.deliveryRiderId : order.deliveryRiderId;
      if (b.deliveryStatus !== undefined) {
        const next = STATUS_OF[b.deliveryStatus];
        if (!next && b.deliveryStatus !== "new") throw new HttpError(400, "Unknown delivery step");
        if (["out_for_delivery", "delivered"].includes(b.deliveryStatus) && !riderId)
          throw new HttpError(409, "Choose a rider first.");
        if (next) await changeOrderStatus(tx, order, next, req.staff?.fullName ?? "Staff");
        updates.deliveryStatus = b.deliveryStatus;
        if (b.deliveryStatus === "out_for_delivery") updates.dispatchedAt = new Date();
        if (b.deliveryStatus === "delivered") updates.deliveredAt = new Date();
      }
      if (b.deliveryFailureReason !== undefined) updates.deliveryFailureReason = b.deliveryFailureReason;
      // The rider has the cash. It counts as received at the counter only after the handover.
      if (b.codCollected !== undefined) updates.codCollected = Boolean(b.codCollected);

      const [row] = await tx
        .update(ordersTable)
        .set(updates)
        .where(eq(ordersTable.id, order.id))
        .returning();
      if (riderId && b.deliveryStatus === "out_for_delivery")
        await tx.update(deliveryRidersTable).set({ status: "on_delivery" }).where(eq(deliveryRidersTable.id, riderId));
      if (riderId && ["delivered", "failed", "cancelled"].includes(b.deliveryStatus)) {
        const [stillOut] = await tx
          .select({ id: ordersTable.id })
          .from(ordersTable)
          .where(and(eq(ordersTable.deliveryRiderId, riderId), eq(ordersTable.status, "dispatched")))
          .limit(1);
        if (!stillOut)
          await tx.update(deliveryRidersTable).set({ status: "available" }).where(eq(deliveryRidersTable.id, riderId));
      }
      return row;
    });
    res.json(updated);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    req.log.error({ err }, "Failed to update delivery");
    res.status(500).json({ error: "Failed to update delivery" });
  }
});

router.post("/delivery/handovers", async (req: Request, res: Response) => {
  try {
    const b = req.body;
    const orderIds = [...new Set((Array.isArray(b.orderIds) ? b.orderIds : []).map(Number))] as number[];
    const handedOverAmount = Number(b.handedOverAmount);
    if (!orderIds.length) throw new HttpError(400, "This rider has no delivered cash orders to hand over.");
    if (!(handedOverAmount >= 0)) throw new HttpError(400, "Enter the cash you received.");

    const handover = await db.transaction(async (tx) => {
      const [rider] = await tx
        .select()
        .from(deliveryRidersTable)
        .where(eq(deliveryRidersTable.id, Number(b.riderId)));
      if (!rider) throw new HttpError(404, "Rider not found");
      const orders = await tx
        .select()
        .from(ordersTable)
        .where(inArray(ordersTable.id, orderIds))
        .orderBy(ordersTable.id)
        .for("update");
      if (orders.length !== orderIds.length || orders.some((o) => o.deliveryRiderId !== rider.id || !riderOwes(o)))
        throw new HttpError(409, "These orders changed. Refresh the page and check again.");

      // The server adds up the orders itself, so a short amount cannot be hidden.
      const expectedAmount = orders.reduce((sum, o) => sum + leftToPay(o), 0);
      const variance = handedOverAmount - expectedAmount;
      const notes = String(b.notes || "").trim();
      if (variance !== 0 && !notes)
        throw new HttpError(
          409,
          `The cash should be ${rupees(expectedAmount)}. It is ${rupees(Math.abs(variance))} ${variance < 0 ? "short" : "too much"}. Write the reason in the notes to save it anyway.`,
        );
      const receivedBy = req.staff?.fullName ?? "Cashier";
      const [row] = await tx
        .insert(riderCashHandoversTable)
        .values({
          branchId: rider.branchId ?? orders[0].branchId,
          riderId: rider.id,
          riderName: rider.name,
          orderIds,
          expectedAmount,
          handedOverAmount,
          variance,
          receivedBy,
          notes: notes || null,
        })
        .returning();
      await tx
        .update(ordersTable)
        .set({ codCollected: true, codHandedOver: true, paymentStatus: "verified", updatedAt: new Date() })
        .where(inArray(ordersTable.id, orderIds));
      if (variance !== 0)
        await tx.insert(financeTransactionsTable).values({
          branchId: row.branchId,
          type: variance < 0 ? "expense" : "income",
          category: "Rider cash difference",
          account: "cash",
          amount: Math.abs(variance),
          description: `${rider.name}: ${rupees(Math.abs(variance))} ${variance < 0 ? "short" : "extra"}. ${notes}`,
          reference: `RIDER-${row.id}`,
          transactionDate: nowInPakistan().date,
        });
      return row;
    });
    res.status(201).json(handover);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    req.log.error({ err }, "Failed to record the handover");
    res.status(500).json({ error: "Failed to record the handover" });
  }
});

export default router;
