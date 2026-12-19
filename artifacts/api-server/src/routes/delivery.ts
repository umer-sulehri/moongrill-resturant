import { Router, type IRouter, type Request, type Response } from "express";
import { desc, eq, and } from "drizzle-orm";
import {
  db,
  ordersTable,
  deliveryRidersTable,
  deliveryZonesTable,
  riderCashHandoversTable,
} from "@workspace/db";

const router: IRouter = Router();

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

  const existingZones = await db.select().from(deliveryZonesTable);
  if (existingZones.length === 0) {
    await db.insert(deliveryZonesTable).values([
      {
        branchId: branchId || 1,
        name: "City Center",
        areas: "Tehsil Chowk, Main Bazaar, Railway Road",
        deliveryFee: 100,
        minOrderAmount: 500,
        estimatedMinutes: 25,
      },
      {
        branchId: branchId || 1,
        name: "Model Town",
        areas: "Model Town A & B, College Road",
        deliveryFee: 150,
        minOrderAmount: 800,
        estimatedMinutes: 35,
      },
      {
        branchId: branchId || 1,
        name: "Cantt & Main Road",
        areas: "Shakargarh Road, Bypass, Housing Colony",
        deliveryFee: 200,
        minOrderAmount: 1000,
        estimatedMinutes: 45,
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

    const zones = await db
      .select()
      .from(deliveryZonesTable)
      .where(branchId ? eq(deliveryZonesTable.branchId, branchId) : undefined)
      .orderBy(deliveryZonesTable.id);

    const handovers = await db
      .select()
      .from(riderCashHandoversTable)
      .where(branchId ? eq(riderCashHandoversTable.branchId, branchId) : undefined)
      .orderBy(desc(riderCashHandoversTable.handedOverAt));

    const todayStr = new Date().toISOString().slice(0, 10);
    const todayOrders = allOrders.filter(
      (o) => new Date(o.createdAt).toISOString().slice(0, 10) === todayStr,
    );

    const summary = {
      totalToday: todayOrders.length,
      pending: allOrders.filter((o) => ["pending", "new", "confirmed"].includes(o.deliveryStatus || o.status)).length,
      preparing: allOrders.filter((o) => (o.deliveryStatus || o.status) === "preparing" || o.status === "accepted").length,
      readyForDispatch: allOrders.filter((o) => (o.deliveryStatus || o.status) === "ready" || o.deliveryStatus === "ready_for_dispatch").length,
      outForDelivery: allOrders.filter((o) => (o.deliveryStatus || o.status) === "dispatched" || o.deliveryStatus === "out_for_delivery").length,
      completed: allOrders.filter((o) => o.status === "completed" || o.deliveryStatus === "delivered").length,
      failed: allOrders.filter((o) => o.status === "cancelled" || o.deliveryStatus === "failed").length,
      activeRiders: riders.filter((r) => r.isActive && r.status !== "off_duty").length,
      codOutstanding: allOrders
        .filter((o) => o.paymentMethod === "cod" && o.status !== "cancelled" && !o.codHandedOver)
        .reduce((s, o) => s + Number(o.grandTotal || 0), 0),
      totalFeesCollected: allOrders
        .filter((o) => o.status !== "cancelled")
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

router.post("/delivery/zones", async (req: Request, res: Response) => {
  try {
    const b = req.body;
    const [row] = await db
      .insert(deliveryZonesTable)
      .values({
        branchId: b.branchId ? Number(b.branchId) : 1,
        name: String(b.name || "").trim(),
        areas: String(b.areas || "").trim(),
        deliveryFee: Number(b.deliveryFee ?? 150),
        minOrderAmount: Number(b.minOrderAmount ?? 500),
        estimatedMinutes: Number(b.estimatedMinutes ?? 35),
        isActive: b.isActive ?? true,
      })
      .returning();
    res.status(201).json(row);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.patch("/delivery/zones/:id", async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const b = req.body;
    const updates: Record<string, unknown> = {};
    if (b.name !== undefined) updates.name = b.name;
    if (b.areas !== undefined) updates.areas = b.areas;
    if (b.deliveryFee !== undefined) updates.deliveryFee = Number(b.deliveryFee);
    if (b.minOrderAmount !== undefined) updates.minOrderAmount = Number(b.minOrderAmount);
    if (b.estimatedMinutes !== undefined) updates.estimatedMinutes = Number(b.estimatedMinutes);
    if (b.isActive !== undefined) updates.isActive = Boolean(b.isActive);

    const [row] = await db
      .update(deliveryZonesTable)
      .set(updates)
      .where(eq(deliveryZonesTable.id, id))
      .returning();
    if (!row) { res.status(404).json({ error: "Zone not found" }); return; }
    res.json(row);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.delete("/delivery/zones/:id", async (req: Request, res: Response) => {
  try {
    await db.delete(deliveryZonesTable).where(eq(deliveryZonesTable.id, Number(req.params.id)));
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.patch("/delivery/orders/:id", async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const b = req.body;
    const updates: Record<string, unknown> = { updatedAt: new Date() };

    if (b.deliveryRiderId !== undefined) {
      updates.deliveryRiderId = b.deliveryRiderId ? Number(b.deliveryRiderId) : null;
    }
    if (b.deliveryRiderName !== undefined) {
      updates.deliveryRiderName = b.deliveryRiderName || null;
    }
    if (b.deliveryStatus !== undefined) {
      updates.deliveryStatus = b.deliveryStatus;
      if (b.deliveryStatus === "confirmed") updates.status = "accepted";
      if (b.deliveryStatus === "preparing") updates.status = "preparing";
      if (b.deliveryStatus === "ready_for_dispatch") updates.status = "ready";
      if (b.deliveryStatus === "out_for_delivery") {
        updates.status = "dispatched";
        updates.dispatchedAt = new Date();
      }
      if (b.deliveryStatus === "delivered") {
        updates.status = "completed";
        updates.deliveredAt = new Date();
      }
      if (b.deliveryStatus === "failed" || b.deliveryStatus === "cancelled") {
        updates.status = "cancelled";
      }
    }
    if (b.deliveryFailureReason !== undefined) {
      updates.deliveryFailureReason = b.deliveryFailureReason;
    }
    if (b.codCollected !== undefined) {
      updates.codCollected = Boolean(b.codCollected);
      if (b.codCollected) updates.paymentStatus = "verified";
    }

    const [row] = await db
      .update(ordersTable)
      .set(updates)
      .where(eq(ordersTable.id, id))
      .returning();
    if (!row) { res.status(404).json({ error: "Order not found" }); return; }

    if (b.deliveryRiderId && b.deliveryStatus === "out_for_delivery") {
      await db
        .update(deliveryRidersTable)
        .set({ status: "on_delivery" })
        .where(eq(deliveryRidersTable.id, Number(b.deliveryRiderId)));
    } else if (row.deliveryRiderId && (b.deliveryStatus === "delivered" || b.deliveryStatus === "failed")) {
      await db
        .update(deliveryRidersTable)
        .set({ status: "available" })
        .where(eq(deliveryRidersTable.id, row.deliveryRiderId));
    }

    res.json(row);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.post("/delivery/handovers", async (req: Request, res: Response) => {
  try {
    const b = req.body;
    const riderId = Number(b.riderId);
    const [rider] = await db
      .select()
      .from(deliveryRidersTable)
      .where(eq(deliveryRidersTable.id, riderId));
    if (!rider) { res.status(404).json({ error: "Rider not found" }); return; }

    const orderIds: number[] = Array.isArray(b.orderIds) ? b.orderIds.map(Number) : [];
    const expectedAmount = Number(b.expectedAmount ?? 0);
    const handedOverAmount = Number(b.handedOverAmount ?? 0);
    const variance = handedOverAmount - expectedAmount;

    const [handover] = await db
      .insert(riderCashHandoversTable)
      .values({
        branchId: rider.branchId ?? 1,
        riderId,
        riderName: rider.name,
        orderIds,
        expectedAmount,
        handedOverAmount,
        variance,
        receivedBy: b.receivedBy || "Cashier",
        notes: b.notes || null,
      })
      .returning();

    for (const oid of orderIds) {
      await db
        .update(ordersTable)
        .set({ codCollected: true, codHandedOver: true, paymentStatus: "verified", updatedAt: new Date() })
        .where(eq(ordersTable.id, oid));
    }

    res.status(201).json(handover);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

export default router;
