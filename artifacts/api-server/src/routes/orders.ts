import { randomInt } from "node:crypto";
import { Router, type IRouter, type Request, type Response } from "express";
import { eq, ne, desc, inArray, and, getTableColumns } from "drizzle-orm";
import {
  db,
  branchesTable,
  promotionsTable,
  ordersTable,
  orderItemsTable,
  reservationsTable,
  deliveryRidersTable,
  deletedOrdersTable,
} from "@workspace/db";
import {
  CreateOrderBody,
  GetOrderParams,
  TrackOrderParams,
  UpdateOrderStatusParams,
  UpdateOrderStatusBody,
  VerifyOrderPaymentParams,
  VerifyOrderPaymentBody,
} from "@workspace/api-zod";
import { ensureSeeded } from "../lib/seed";
import { deductRecipeStockForOrder } from "./inventory";
import { can } from "../lib/session";
import { HttpError } from "../lib/httpError";
import { nowInPakistan } from "../lib/bookings";
import {
  CLOSED_STATUSES,
  changeOrderStatus,
  deleteOrder,
  nextDailyNumber,
  seatTableForOrder,
} from "../lib/orderEffects";
import { addPayment, advancePaid, moreToPay, sumReceived } from "../lib/payments";
import {
  couponDiscount,
  money,
  orderTotals,
  priceLines,
  rupees,
  type RequestedLine,
} from "../lib/pricing";

const router: IRouter = Router();

function formatOrder(
  order: typeof ordersTable.$inferSelect,
  items: Array<typeof orderItemsTable.$inferSelect>,
) {
  return {
    ...order,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    items: items.map((it) => ({
      id: it.id,
      menuItemId: it.menuItemId,
      itemName: it.itemName,
      variantName: it.variantName,
      quantity: it.quantity,
      unitPrice: it.unitPrice,
      lineTotal: it.lineTotal,
      specialInstructions: it.specialInstructions,
      kitchenStation: it.kitchenStation,
      kitchenStatus: it.kitchenStatus,
      addons: it.addons ?? [],
    })),
  };
}

/** Letters and digits that are hard to mix up, long enough that order numbers cannot be guessed. */
function newOrderNumber() {
  const alphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
  const code = Array.from(
    { length: 6 },
    () => alphabet[randomInt(alphabet.length)],
  ).join("");
  return `MG-${new Date().toISOString().slice(2, 7).replace("-", "")}-${code}`;
}

/** What a customer may see about an order: no phone, address, receipt or staff notes. */
function forCustomer(order: ReturnType<typeof formatOrder>) {
  return {
    ...order,
    idempotencyKey: null,
    customerName: order.customerName.split(" ")[0],
    customerPhone: "",
    customerEmail: null,
    deliveryAddress: null,
    customerNotes: null,
    internalNotes: null,
    assignedStaff: null,
    receiptUrl: null,
    transactionRef: null,
    deliveryRiderId: null,
    extraCharges: order.extraCharges.map(({ id, name, amount }) => ({ id, name, amount })),
    payments: order.payments.map(({ id, amount, method }) => ({ id, amount, method })),
  };
}

async function hydrateOrders(orders: Array<typeof ordersTable.$inferSelect>) {
  if (orders.length === 0) return [];
  const orderIds = orders.map((o) => o.id);
  const items = await db
    .select()
    .from(orderItemsTable)
    .where(inArray(orderItemsTable.orderId, orderIds));

  const itemsByOrder = new Map<number, typeof items>();
  for (const it of items) {
    const arr = itemsByOrder.get(it.orderId) ?? [];
    arr.push(it);
    itemsByOrder.set(it.orderId, arr);
  }
  return orders.map((o) => formatOrder(o, itemsByOrder.get(o.id) ?? []));
}

// ── List Orders ─────────────────────────────────────────────────────────────
router.get("/orders", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const branchId = req.query.branchId
      ? Number(req.query.branchId)
      : undefined;
    const status =
      typeof req.query.status === "string" ? req.query.status : undefined;
    const paymentStatus =
      typeof req.query.paymentStatus === "string"
        ? req.query.paymentStatus
        : undefined;
    const orderType =
      typeof req.query.orderType === "string" ? req.query.orderType : undefined;
    const search =
      typeof req.query.search === "string"
        ? req.query.search.trim().toLowerCase()
        : "";

    let orders = await db
      .select()
      .from(ordersTable)
      .orderBy(desc(ordersTable.createdAt));

    if (branchId && !Number.isNaN(branchId)) {
      orders = orders.filter((o) => o.branchId === branchId);
    }
    if (status && status !== "all") {
      orders = orders.filter((o) => o.status === status);
    }
    if (paymentStatus && paymentStatus !== "all") {
      orders = orders.filter((o) => o.paymentStatus === paymentStatus);
    }
    if (orderType && orderType !== "all") {
      orders = orders.filter((o) => o.orderType === orderType);
    }
    if (search) {
      orders = orders.filter(
        (o) =>
          o.orderNumber.toLowerCase().includes(search) ||
          o.customerName.toLowerCase().includes(search) ||
          o.customerPhone.toLowerCase().includes(search),
      );
    }

    const hydrated = await hydrateOrders(orders);
    res.json(hydrated);
  } catch (err) {
    req.log.error({ err }, "Failed to list orders");
    res.status(500).json({ error: "Failed to load orders" });
  }
});

// ── Create Order (Server-Side Price Recalculation + Idempotency) ────────────
router.post("/orders", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const parsed = CreateOrderBody.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({
          error: parsed.error.issues[0]?.message ?? "Invalid order request",
        });
      return;
    }
    const d = parsed.data;

    // Duplicate order prevention via idempotencyKey
    if (d.idempotencyKey) {
      const [existing] = await db
        .select()
        .from(ordersTable)
        .where(eq(ordersTable.idempotencyKey, d.idempotencyKey));
      if (existing) {
        const [hydrated] = await hydrateOrders([existing]);
        res.status(201).json(forCustomer(hydrated));
        return;
      }
    }

    // 1. Verify branch & service availability
    const [branch] = await db
      .select()
      .from(branchesTable)
      .where(eq(branchesTable.id, d.branchId));

    if (!branch) {
      res.status(400).json({ error: "Selected branch not found" });
      return;
    }

    const channel = d.channel ?? "website";
    if (channel === "website" && (!branch.isOpen || !branch.acceptingOrders)) {
      res.status(400).json({
        error: `${branch.name} is currently not accepting online orders.`,
      });
      return;
    }

    if (d.orderType === "delivery" && !branch.deliveryEnabled) {
      res
        .status(400)
        .json({ error: "Delivery is currently disabled for this branch." });
      return;
    }
    if (d.orderType === "pickup" && !branch.pickupEnabled) {
      res
        .status(400)
        .json({ error: "Pickup is currently disabled for this branch." });
      return;
    }
    if (d.orderType === "dine_in" && !branch.dineInEnabled) {
      res
        .status(400)
        .json({
          error: "Dine-in ordering is currently disabled for this branch.",
        });
      return;
    }
    if (
      d.orderType === "delivery" &&
      (!d.deliveryAddress || !d.deliveryAddress.trim())
    ) {
      res
        .status(400)
        .json({ error: "Delivery address is required for delivery orders." });
      return;
    }

    // 2. Prices and rules come from the database, never from the browser
    const preparedLines = await priceLines(branch, d.orderType, d.items);
    const subtotal = money(
      preparedLines.reduce((sum, l) => sum + l.lineTotal, 0),
    );

    // 3. Delivery zone, fee and minimum order
    let deliveryFee = 0;
    let estimatedMinutes = branch.estimatedPrepMinutes;
    if (d.orderType === "delivery") {
      const zone = (branch.deliveryZones ?? []).find(
        (z) => z.name === d.deliveryZone,
      );
      if (!zone)
        throw new HttpError(
          400,
          "Please choose a delivery area from the list.",
        );
      if (channel === "website" && subtotal < zone.minOrder)
        throw new HttpError(
          400,
          `The minimum order for ${zone.name} is ${rupees(zone.minOrder)}.`,
        );
      deliveryFee = zone.fee;
      estimatedMinutes = zone.estimatedMinutes;
    }

    // 4. Payment method must be switched on for this branch
    const pay = branch.paymentConfig;
    const payOk = {
      cod: pay.codEnabled && d.orderType === "delivery",
      cash_at_restaurant:
        pay.cashAtRestaurantEnabled && d.orderType !== "delivery",
      bank_transfer: pay.bankTransferEnabled,
      qr_payment: pay.qrPaymentEnabled,
    }[d.paymentMethod];
    if (channel === "website" && !payOk)
      throw new HttpError(
        400,
        "This payment method is not available. Please choose another one.",
      );

    // 5. Payment status logic (uploading a receipt NEVER auto-verifies!)
    let paymentStatus: string = "unpaid";
    if (
      d.paymentMethod === "bank_transfer" ||
      d.paymentMethod === "qr_payment"
    ) {
      if (d.receiptUrl || d.transactionRef) {
        paymentStatus = "pending_verification";
      } else {
        paymentStatus = "unpaid";
      }
    } else if (channel === "pos" && d.orderType === "pickup" && !d.payLater) {
      // Takeaway is paid at the counter, unless the guest pays when collecting. Dine-in pays with the bill, delivery pays the rider.
      paymentStatus = "verified";
    }

    // Staff may choose the rider straight away. A guest on the website cannot.
    let rider: typeof deliveryRidersTable.$inferSelect | undefined;
    if (channel === "pos" && d.orderType === "delivery" && d.deliveryRiderId) {
      [rider] = await db
        .select()
        .from(deliveryRidersTable)
        .where(eq(deliveryRidersTable.id, d.deliveryRiderId));
      if (!rider?.isActive || (rider.branchId != null && rider.branchId !== branch.id))
        throw new HttpError(400, "This rider is not in the list any more. Choose another one.");
    }

    const couponCode = d.couponCode?.trim().toUpperCase() || null;
    const { createdOrder, createdItems } = await db.transaction(async (tx) => {
      let discountAmount = 0;
      if (couponCode) {
        // Locking the coupon means a "one use" coupon really is used once.
        const [promo] = await tx
          .select()
          .from(promotionsTable)
          .where(eq(promotionsTable.code, couponCode))
          .for("update");
        discountAmount = couponDiscount(promo, branch.id, subtotal);
        await tx
          .update(promotionsTable)
          .set({ usedCount: promo.usedCount + 1 })
          .where(eq(promotionsTable.id, promo.id));
      }
      const totals = orderTotals(branch, {
        orderType: d.orderType,
        subtotal,
        discountAmount,
        deliveryFee,
      });

      // A table has its own name, so only the other orders need a number to call out.
      const atTable = d.orderType === "dine_in" && d.tableNumber && d.tableNumber !== "Walk-in";
      const dailyNumber = atTable ? null : await nextDailyNumber(tx, branch.id, d.orderType);
      const [createdOrder] = await tx
        .insert(ordersTable)
        .values({
          dailyNumber,
          orderNumber: newOrderNumber(),
          idempotencyKey: d.idempotencyKey ?? null,
          branchId: branch.id,
          branchName: branch.name,
          channel,
          orderType: d.orderType,
          status: channel === "pos" ? "accepted" : "pending",
          paymentMethod: d.paymentMethod,
          paymentStatus,
          customerName: d.customerName.trim(),
          customerPhone: d.customerPhone.trim(),
          customerEmail: d.customerEmail ?? null,
          deliveryAddress: d.deliveryAddress ?? null,
          deliveryZone: d.deliveryZone ?? null,
          tableNumber: d.tableNumber ?? null,
          tableSessionId:
            channel === "pos" && req.body.tableSessionId
              ? Number(req.body.tableSessionId)
              : null,
          linkedTableName:
            channel === "pos" && req.body.linkedTableName
              ? String(req.body.linkedTableName)
              : null,
          deliveryStatus: d.orderType === "delivery" ? "new" : null,
          deliveryRiderId: rider?.id ?? null,
          deliveryRiderName: rider?.name ?? null,
          pickupTime: d.pickupTime ?? null,
          customerNotes: d.customerNotes ?? null,
          couponCode,
          receiptUrl: d.receiptUrl ?? null,
          transactionRef: d.transactionRef ?? null,
          estimatedMinutes,
          subtotal,
          discountAmount,
          deliveryFee,
          ...totals,
          ...(channel === "pos" && d.advance
            ? addPayment([], totals.grandTotal, d.advance, req.staff?.fullName ?? "Staff")
            : {}),
        })
        .returning();

      const createdItems = await tx
        .insert(orderItemsTable)
        .values(
          preparedLines.map((line) => ({
            orderId: createdOrder.id,
            ...line,
          })),
        )
        .returning();
      if (channel === "pos")
        await seatTableForOrder(tx, createdOrder, req.staff?.fullName ?? "Staff");
      return { createdOrder, createdItems };
    });

    // Automatic recipe-based inventory deduction on dish sale
    await deductRecipeStockForOrder(
      createdOrder.orderNumber,
      branch.id,
      preparedLines.map((l) => ({
        menuItemId: l.menuItemId,
        itemName: l.itemName,
        quantity: l.quantity,
      })),
    );

    const created = formatOrder(createdOrder, createdItems);
    res.status(201).json(channel === "pos" ? created : forCustomer(created));
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    // Two identical requests at the same moment: the second one gets the order the first one made.
    const key =
      typeof req.body?.idempotencyKey === "string"
        ? req.body.idempotencyKey
        : null;
    if (key) {
      const [existing] = await db
        .select()
        .from(ordersTable)
        .where(eq(ordersTable.idempotencyKey, key));
      if (existing) {
        const [order] = await hydrateOrders([existing]);
        res.status(201).json(forCustomer(order));
        return;
      }
    }
    req.log.error({ err }, "Failed to create order");
    res.status(500).json({ error: "Failed to place order" });
  }
});

// ── Add Items (or Attached Take Away Parcel) to an Existing Order ───────────
router.post("/orders/:id/items", async (req: Request, res: Response) => {
  try {
    const orderId = Number(req.params.id);
    const [current] = await db
      .select()
      .from(ordersTable)
      .where(eq(ordersTable.id, orderId));
    if (!current) throw new HttpError(404, "Order not found");
    const [branch] = await db
      .select()
      .from(branchesTable)
      .where(eq(branchesTable.id, current.branchId));

    const requested: Array<RequestedLine & { isTakeAway?: boolean }> =
      Array.isArray(req.body?.items) ? req.body.items : [];
    const priced = await priceLines(branch, current.orderType, requested);
    const lines = priced.map((line, i) => {
      const tag =
        req.body?.asTakeAway || requested[i].isTakeAway
          ? "[TAKE AWAY PARCEL]"
          : "[ADDED ITEM]";
      return {
        ...line,
        orderId,
        specialInstructions: [tag, line.specialInstructions]
          .filter(Boolean)
          .join(" "),
      };
    });
    const added = lines.reduce((sum, l) => sum + l.lineTotal, 0);

    const updated = await db.transaction(async (tx) => {
      // Lock the order so two people adding at once cannot overwrite each other's total.
      const [order] = await tx
        .select()
        .from(ordersTable)
        .where(eq(ordersTable.id, orderId))
        .for("update");
      if (order.status === "cancelled" || order.status === "completed")
        throw new HttpError(
          400,
          `This order is ${order.status}. Please start a new order.`,
        );

      await tx.insert(orderItemsTable).values(lines);
      const subtotal = money(order.subtotal + added);
      const totals = orderTotals(branch, { ...order, subtotal });
      const [row] = await tx
        .update(ordersTable)
        .set({
          subtotal,
          ...totals,
          status:
            order.status === "ready" || order.status === "dispatched"
              ? "preparing"
              : order.status,
          ...moreToPay(order, totals.grandTotal),
          updatedAt: new Date(),
        })
        .where(eq(ordersTable.id, orderId))
        .returning();
      return row;
    });

    await deductRecipeStockForOrder(
      updated.orderNumber,
      updated.branchId,
      lines.map((l) => ({
        menuItemId: l.menuItemId,
        itemName: l.itemName,
        quantity: l.quantity,
      })),
    );
    const [hydrated] = await hydrateOrders([updated]);
    res.json(hydrated);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    req.log.error({ err }, "Failed to add items to order");
    res.status(500).json({ error: "Failed to add items to order" });
  }
});

// ── Guest details and extra charges on an open order ────────────────────────
/** Changes one open order with its row locked, and sends the fresh order back. */
async function editOpenOrder(
  req: Request,
  res: Response,
  change: (order: typeof ordersTable.$inferSelect) => Partial<typeof ordersTable.$inferInsert>,
) {
  try {
    const updated = await db.transaction(async (tx) => {
      const [order] = await tx
        .select()
        .from(ordersTable)
        .where(eq(ordersTable.id, Number(req.params.id)))
        .for("update");
      if (!order) throw new HttpError(404, "Order not found");
      if (CLOSED_STATUSES.includes(order.status))
        throw new HttpError(409, `This order is already ${order.status} and cannot be changed.`);
      const [row] = await tx
        .update(ordersTable)
        .set({ ...change(order), updatedAt: new Date() })
        .where(eq(ordersTable.id, order.id))
        .returning();
      return row;
    });
    const [hydrated] = await hydrateOrders([updated]);
    res.json(hydrated);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    req.log.error({ err }, "Failed to change order");
    res.status(500).json({ error: "Failed to change the order" });
  }
}

router.patch("/orders/:id/guest", (req: Request, res: Response) =>
  editOpenOrder(req, res, (order) => {
    const name = String(req.body?.customerName ?? "").trim().slice(0, 100);
    const phone = String(req.body?.customerPhone ?? "").trim().slice(0, 30);
    if (order.orderType === "delivery" && phone.length < 5)
      throw new HttpError(400, "A delivery needs a phone number.");
    if (phone && phone.length < 5) throw new HttpError(400, "Please check the phone number.");
    return { customerName: name || "Walk-in Guest", customerPhone: phone || "00000" };
  }),
);

router.post("/orders/:id/charges", (req: Request, res: Response) =>
  editOpenOrder(req, res, (order) => {
    const name = String(req.body?.name ?? "").trim().slice(0, 60);
    const amount = Number(req.body?.amount);
    if (!name) throw new HttpError(400, "Write what the charge is for.");
    if (!Number.isInteger(amount) || amount < 1 || amount > 1_000_000)
      throw new HttpError(400, "Enter the amount in whole rupees.");
    if (order.codHandedOver) throw new HttpError(409, "The cash for this order is already handed over.");
    const grandTotal = money(order.grandTotal + amount);
    return {
      extraCharges: [
        ...order.extraCharges,
        { id: Math.max(0, ...order.extraCharges.map((c) => c.id)) + 1, name, amount, by: req.staff?.fullName ?? "Staff" },
      ],
      grandTotal,
      ...moreToPay(order, grandTotal),
    };
  }),
);

router.delete("/orders/:id/charges/:chargeId", (req: Request, res: Response) =>
  editOpenOrder(req, res, (order) => {
    const charge = order.extraCharges.find((c) => c.id === Number(req.params.chargeId));
    if (!charge) throw new HttpError(404, "This charge was already removed.");
    if (order.paymentStatus === "verified")
      throw new HttpError(409, "The guest has already paid this charge.");
    const grandTotal = money(order.grandTotal - charge.amount);
    if (advancePaid(order) > grandTotal)
      throw new HttpError(409, "The guest already paid more than that in advance. Remove the advance first.");
    return { extraCharges: order.extraCharges.filter((c) => c !== charge), grandTotal };
  }),
);

// ── Advance payment: part of the money before the order is finished ─────────
router.post("/orders/:id/payments", (req: Request, res: Response) =>
  editOpenOrder(req, res, (order) => {
    if (order.paymentStatus === "verified") throw new HttpError(409, "This order is already paid.");
    // The screen sends what it showed as left, so one payment pressed twice is not counted twice.
    if (Number(req.body?.left) !== money(order.grandTotal - advancePaid(order)))
      throw new HttpError(409, "This order changed. Check the amount that is left and try again.");
    return addPayment(order.payments, order.grandTotal, req.body ?? {}, req.staff?.fullName ?? "Staff");
  }),
);

router.delete("/orders/:id/payments/:paymentId", (req: Request, res: Response) =>
  editOpenOrder(req, res, (order) => {
    if (order.paymentStatus === "verified") throw new HttpError(409, "This order is already paid.");
    const payment = order.payments.find((p) => p.id === Number(req.params.paymentId));
    if (!payment) throw new HttpError(404, "This advance was already removed.");
    req.log.info({ orderId: order.id, payment, by: req.staff?.fullName }, "Advance payment removed");
    return { payments: order.payments.filter((p) => p !== payment) };
  }),
);

// ── Public Order Tracking ───────────────────────────────────────────────────
router.get(
  "/orders/track/:orderNumber",
  async (req: Request, res: Response) => {
    try {
      await ensureSeeded();
      const params = TrackOrderParams.safeParse({
        orderNumber: req.params.orderNumber,
      });
      if (!params.success) {
        res.status(400).json({ error: "Invalid order number" });
        return;
      }
      const [order] = await db
        .select()
        .from(ordersTable)
        .where(
          eq(
            ordersTable.orderNumber,
            params.data.orderNumber.trim().toUpperCase(),
          ),
        );

      if (!order) {
        res
          .status(404)
          .json({
            error: "Order not found. Please check your order reference number.",
          });
        return;
      }
      const [hydrated] = await hydrateOrders([order]);
      res.json(forCustomer(hydrated));
    } catch (err) {
      req.log.error({ err }, "Failed to track order");
      res.status(500).json({ error: "Failed to track order" });
    }
  },
);

// ── Deleted orders ──────────────────────────────────────────────────────────
router.get("/orders/deleted", async (req: Request, res: Response) => {
  try {
    const branchId = Number(req.query.branchId) || undefined;
    const { snapshot: _full, ...columns } = getTableColumns(deletedOrdersTable);
    res.json(
      await db
        .select(columns)
        .from(deletedOrdersTable)
        .where(branchId ? eq(deletedOrdersTable.branchId, branchId) : undefined)
        .orderBy(desc(deletedOrdersTable.id))
        .limit(200),
    );
  } catch (err) {
    req.log.error({ err }, "Failed to list deleted orders");
    res.status(500).json({ error: "Deleted orders did not load" });
  }
});

router.delete("/orders/:id", async (req: Request, res: Response) => {
  try {
    const reason = String(req.body?.reason ?? "").trim().slice(0, 200);
    if (!reason) throw new HttpError(400, "Write why you are deleting this order.");
    await db.transaction(async (tx) => {
      const [order] = await tx
        .select()
        .from(ordersTable)
        .where(eq(ordersTable.id, Number(req.params.id)))
        .for("update");
      if (!order) throw new HttpError(404, "This order was already deleted.");
      // The screen sends the money it showed, so a payment taken meanwhile is not missed.
      if (!(Math.abs(Number(req.body?.received) - sumReceived(order)) < 0.01))
        throw new HttpError(409, "A payment on this order just changed. Check it and try again.");
      await deleteOrder(tx, order, reason, req.staff?.fullName ?? "Staff");
    });
    res.json({ deleted: true });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    req.log.error({ err }, "Failed to delete order");
    res.status(500).json({ error: "The order was not deleted. Please try again." });
  }
});

// ── Single Order ────────────────────────────────────────────────────────────
router.get("/orders/:id", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const params = GetOrderParams.safeParse({ id: Number(req.params.id) });
    if (!params.success) {
      res.status(400).json({ error: "Invalid order ID" });
      return;
    }
    const [order] = await db
      .select()
      .from(ordersTable)
      .where(eq(ordersTable.id, params.data.id));
    if (!order) {
      res.status(404).json({ error: "Order not found" });
      return;
    }
    const [hydrated] = await hydrateOrders([order]);
    res.json(hydrated);
  } catch (err) {
    req.log.error({ err }, "Failed to fetch order");
    res.status(500).json({ error: "Failed to fetch order" });
  }
});

// ── Update Order Status / Notes / Staff ─────────────────────────────────────
router.patch("/orders/:id/status", async (req: Request, res: Response) => {
  try {
    const params = UpdateOrderStatusParams.safeParse({
      id: Number(req.params.id),
    });
    if (!params.success) {
      res.status(400).json({ error: "Invalid order ID" });
      return;
    }
    const parsed = UpdateOrderStatusBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid status update" });
      return;
    }
    const { status: next, internalNotes, assignedStaff } = parsed.data;
    const updated = await db.transaction(async (tx) => {
      const [order] = await tx
        .select()
        .from(ordersTable)
        .where(eq(ordersTable.id, params.data.id))
        .for("update");
      if (!order) throw new HttpError(404, "Order not found");
      if (next !== undefined && next !== order.status) {
        // Kitchen staff move food along; only order staff may complete or cancel.
        if (
          !can(req.staff, "orders.manage") &&
          !["accepted", "preparing", "ready"].includes(next)
        )
          throw new HttpError(403, "Please ask the counter to do this.");
        await changeOrderStatus(tx, order, next, req.staff?.fullName ?? "Staff");
      }
      const [row] = await tx
        .update(ordersTable)
        .set({
          updatedAt: new Date(),
          ...(internalNotes !== undefined ? { internalNotes } : {}),
          ...(assignedStaff !== undefined ? { assignedStaff } : {}),
        })
        .where(eq(ordersTable.id, order.id))
        .returning();
      return row;
    });
    const [hydrated] = await hydrateOrders([updated]);
    res.json(hydrated);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    req.log.error({ err }, "Failed to update order status");
    res.status(500).json({ error: "Failed to update order status" });
  }
});

// ── Verify / Reject Payment Receipt ─────────────────────────────────────────
router.patch("/orders/:id/payment", async (req: Request, res: Response) => {
  try {
    const params = VerifyOrderPaymentParams.safeParse({
      id: Number(req.params.id),
    });
    if (!params.success) {
      res.status(400).json({ error: "Invalid order ID" });
      return;
    }
    const parsed = VerifyOrderPaymentBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid payment verification payload" });
      return;
    }

    const [updated] = await db
      .update(ordersTable)
      .set({
        paymentStatus: parsed.data.paymentStatus,
        paymentVerificationNote: parsed.data.paymentVerificationNote ?? null,
        updatedAt: new Date(),
      })
      .where(eq(ordersTable.id, params.data.id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: "Order not found" });
      return;
    }
    const [hydrated] = await hydrateOrders([updated]);
    res.json(hydrated);
  } catch (err) {
    req.log.error({ err }, "Failed to verify payment");
    res.status(500).json({ error: "Failed to update payment status" });
  }
});

// ── Kitchen Display System (KDS) Tickets ────────────────────────────────────
router.get("/kitchen/tickets", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const branchId = req.query.branchId
      ? Number(req.query.branchId)
      : undefined;
    const station =
      typeof req.query.station === "string" ? req.query.station : undefined;

    const activeStatuses = ["pending", "accepted", "preparing", "ready"];
    let orders = await db
      .select()
      .from(ordersTable)
      .where(inArray(ordersTable.status, activeStatuses))
      .orderBy(ordersTable.createdAt);

    if (branchId && !Number.isNaN(branchId)) {
      orders = orders.filter((o) => o.branchId === branchId);
    }

    const hydrated = await hydrateOrders(orders);
    const now = Date.now();

    const tickets = hydrated
      // Everything is on the table already, so the kitchen has nothing left to do.
      .filter((o) => o.items.some((it) => !["served", "voided"].includes(it.kitchenStatus)))
      .map((o) => {
        const filteredItems =
          station && station !== "All"
            ? o.items.filter((it) => it.kitchenStation === station)
            : o.items;
        return {
          orderId: o.id,
          orderNumber: o.orderNumber,
          dailyNumber: o.dailyNumber,
          branchId: o.branchId,
          branchName: o.branchName,
          orderType: o.orderType,
          tableNumber: o.tableNumber,
          linkedTableName: o.linkedTableName,
          customerName: o.customerName,
          status: o.status,
          elapsedMinutes: Math.max(
            1,
            Math.floor((now - new Date(o.createdAt).getTime()) / 60000),
          ),
          customerNotes: o.customerNotes,
          items: filteredItems,
          createdAt: o.createdAt,
        };
      })
      .filter((t) => t.items.length > 0);

    res.json(tickets);
  } catch (err) {
    req.log.error({ err }, "Failed to load kitchen tickets");
    res.status(500).json({ error: "Failed to load kitchen tickets" });
  }
});

// ── Item-level Kitchen Status & Bump ────────────────────────────────────────
router.patch(
  "/orders/:id/items/:itemId/kitchen-status",
  async (req: Request, res: Response) => {
    try {
      const itemId = Number(req.params.itemId);
      const kitchenStatus = String(req.body.kitchenStatus || "");
      const allowed = ["queued", "preparing", "ready", "served", "voided"];
      if (!allowed.includes(kitchenStatus)) {
        res.status(400).json({ error: "Invalid kitchenStatus" });
        return;
      }
      const orderId = Number(req.params.id);
      const updated = await db.transaction(async (tx) => {
        const [order] = await tx
          .select({ status: ordersTable.status })
          .from(ordersTable)
          .where(eq(ordersTable.id, orderId))
          .for("update");
        const [item] = await tx
          .update(orderItemsTable)
          .set({ kitchenStatus })
          .where(and(eq(orderItemsTable.id, itemId), eq(orderItemsTable.orderId, orderId)))
          .returning();
        if (!order || !item) return undefined;
        // The order follows its dishes: ready with the last dish, and cooking again if one goes back.
        if (["accepted", "preparing", "ready"].includes(order.status)) {
          const dishes = (
            await tx
              .select({ s: orderItemsTable.kitchenStatus })
              .from(orderItemsTable)
              .where(eq(orderItemsTable.orderId, orderId))
          ).filter((d) => d.s !== "voided");
          const done = (s: string) => s === "ready" || s === "served";
          const next =
            dishes.length && dishes.every((d) => done(d.s))
              ? "ready"
              : kitchenStatus === "preparing" || order.status === "ready"
                ? "preparing"
                : order.status;
          if (next !== order.status)
            await tx
              .update(ordersTable)
              .set({ status: next, updatedAt: new Date() })
              .where(eq(ordersTable.id, orderId));
        }
        return item;
      });
      if (!updated) {
        res.status(404).json({ error: "Order item not found" });
        return;
      }
      res.json(updated);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  },
);

router.post("/orders/:id/items/bump", async (req: Request, res: Response) => {
  try {
    const orderId = Number(req.params.id);
    const next = String(req.body.kitchenStatus || "ready");
    if (!["queued", "preparing", "ready", "served"].includes(next)) {
      res.status(400).json({ error: "Invalid kitchenStatus" });
      return;
    }
    const open = await db.transaction(async (tx) => {
      const [order] = await tx
        .select({ status: ordersTable.status })
        .from(ordersTable)
        .where(eq(ordersTable.id, orderId))
        .for("update");
      // A finished, cancelled or dispatched order must not jump back to the kitchen.
      if (!order || ["completed", "cancelled", "dispatched"].includes(order.status))
        return false;
      if (next === "served" && order.status !== "ready")
        throw new HttpError(409, "The kitchen is still cooking this order.");
      await tx
        .update(orderItemsTable)
        .set({ kitchenStatus: next })
        .where(
          and(
            eq(orderItemsTable.orderId, orderId),
            ne(orderItemsTable.kitchenStatus, "voided"),
          ),
        );
      if (next === "ready" || next === "preparing")
        await tx
          .update(ordersTable)
          .set({ status: next, updatedAt: new Date() })
          .where(eq(ordersTable.id, orderId));
      return true;
    });
    if (!open) {
      res.status(409).json({ error: "This order has already left the kitchen." });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(400).json({ error: (err as Error).message });
  }
});

// ── Admin Dashboard KPIs ────────────────────────────────────────────────────
router.get("/admin/dashboard", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const branchId = req.query.branchId
      ? Number(req.query.branchId)
      : undefined;

    const [branches, allOrders, allItems, allReservations] = await Promise.all([
      db.select().from(branchesTable),
      db.select().from(ordersTable).orderBy(desc(ordersTable.createdAt)),
      db.select().from(orderItemsTable),
      db.select().from(reservationsTable),
    ]);

    const filteredOrders =
      branchId && !Number.isNaN(branchId)
        ? allOrders.filter((o) => o.branchId === branchId)
        : allOrders;

    const filteredOrderIds = new Set(filteredOrders.map((o) => o.id));
    const nonCancelled = filteredOrders.filter((o) => o.status !== "cancelled");

    // Sales means money received, the same rule as the Finance page.
    const paid = nonCancelled.filter((o) => o.paymentStatus === "verified");
    const totalRevenue = nonCancelled.reduce((sum, o) => sum + sumReceived(o), 0);
    const totalOrders = filteredOrders.length;
    const activeOrdersCount = filteredOrders.filter((o) =>
      ["pending", "accepted", "preparing", "ready", "dispatched"].includes(
        o.status,
      ),
    ).length;
    const pendingVerificationsCount = filteredOrders.filter(
      (o) =>
        o.paymentStatus === "pending_verification" ||
        o.paymentStatus === "receipt_submitted",
    ).length;

    const todayStr = nowInPakistan().date;
    const filteredReservations =
      branchId && !Number.isNaN(branchId)
        ? allReservations.filter((r) => r.branchId === branchId)
        : allReservations;
    const todayReservationsCount = filteredReservations.filter(
      (r) => r.reservationDate === todayStr && r.status !== "cancelled",
    ).length;

    const averageOrderValue =
      paid.length > 0
        ? Math.round(paid.reduce((sum, o) => sum + o.grandTotal, 0) / paid.length)
        : 0;

    // Revenue by branch. Only the Super Admin may see the other branch.
    const visibleBranches = req.staff?.canAccessAllBranches
      ? branches
      : branches.filter((b) => b.id === req.staff?.branchId);
    const revenueByBranch = visibleBranches.map((b) => {
      const bOrders = allOrders.filter(
        (o) =>
          o.branchId === b.id &&
          sumReceived(o) > 0,
      );
      return {
        branchId: b.id,
        branchName: b.name,
        revenue: bOrders.reduce((s, o) => s + sumReceived(o), 0),
        orderCount: bOrders.length,
      };
    });

    // Orders by status
    const statusMap = new Map<string, number>();
    const serviceMap = new Map<string, number>();
    for (const o of filteredOrders) {
      statusMap.set(o.status, (statusMap.get(o.status) ?? 0) + 1);
      serviceMap.set(o.orderType, (serviceMap.get(o.orderType) ?? 0) + 1);
    }

    // Top selling items
    const itemStats = new Map<
      string,
      { quantitySold: number; revenue: number }
    >();
    for (const it of allItems) {
      if (!filteredOrderIds.has(it.orderId)) continue;
      const cur = itemStats.get(it.itemName) ?? { quantitySold: 0, revenue: 0 };
      cur.quantitySold += it.quantity;
      cur.revenue += it.lineTotal;
      itemStats.set(it.itemName, cur);
    }
    const topSellingItems = [...itemStats.entries()]
      .map(([itemName, stat]) => ({ itemName, ...stat }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);

    const recentOrders = await hydrateOrders(filteredOrders.slice(0, 8));

    res.json({
      totalRevenue,
      totalOrders,
      activeOrdersCount,
      pendingVerificationsCount,
      todayReservationsCount,
      averageOrderValue,
      revenueByBranch,
      ordersByStatus: [...statusMap.entries()].map(([status, count]) => ({
        status,
        count,
      })),
      ordersByServiceType: [...serviceMap.entries()].map(([status, count]) => ({
        status,
        count,
      })),
      topSellingItems,
      recentOrders,
    });
  } catch (err) {
    req.log.error({ err }, "Failed to load admin dashboard");
    res.status(500).json({ error: "Failed to load admin dashboard" });
  }
});

export default router;
