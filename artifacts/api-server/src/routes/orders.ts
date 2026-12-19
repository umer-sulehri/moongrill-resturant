import { Router, type IRouter, type Request, type Response } from "express";
import { eq, desc, inArray, and } from "drizzle-orm";
import {
  db,
  branchesTable,
  menuItemsTable,
  menuVariantsTable,
  addonGroupsTable,
  addonOptionsTable,
  branchMenuItemsTable,
  promotionsTable,
  ordersTable,
  orderItemsTable,
  reservationsTable,
  type OrderAddonSnapshotData,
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
      addons: it.addons ?? [],
    })),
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
    const branchId = req.query.branchId ? Number(req.query.branchId) : undefined;
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const paymentStatus = typeof req.query.paymentStatus === "string" ? req.query.paymentStatus : undefined;
    const orderType = typeof req.query.orderType === "string" ? req.query.orderType : undefined;
    const search = typeof req.query.search === "string" ? req.query.search.trim().toLowerCase() : "";

    let orders = await db.select().from(ordersTable).orderBy(desc(ordersTable.createdAt));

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
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid order request" });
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
        res.status(201).json(hydrated);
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
      res.status(400).json({ error: "Delivery is currently disabled for this branch." });
      return;
    }
    if (d.orderType === "pickup" && !branch.pickupEnabled) {
      res.status(400).json({ error: "Pickup is currently disabled for this branch." });
      return;
    }
    if (d.orderType === "dine_in" && !branch.dineInEnabled) {
      res.status(400).json({ error: "Dine-in ordering is currently disabled for this branch." });
      return;
    }
    if (d.orderType === "delivery" && (!d.deliveryAddress || !d.deliveryAddress.trim())) {
      res.status(400).json({ error: "Delivery address is required for delivery orders." });
      return;
    }

    // 2. Fetch authoritative menu items, variants, add-on options, and branch overrides from DB
    const itemIds = [...new Set(d.items.map((i) => i.menuItemId))];
    const [dbItems, dbVariants, dbBranchSettings, dbAddonGroups, dbAddonOptions] = await Promise.all([
      db.select().from(menuItemsTable).where(inArray(menuItemsTable.id, itemIds)),
      db.select().from(menuVariantsTable).where(inArray(menuVariantsTable.menuItemId, itemIds)),
      db
        .select()
        .from(branchMenuItemsTable)
        .where(
          and(
            eq(branchMenuItemsTable.branchId, branch.id),
            inArray(branchMenuItemsTable.menuItemId, itemIds),
          ),
        ),
      db.select().from(addonGroupsTable),
      db.select().from(addonOptionsTable),
    ]);

    const itemMap = new Map(dbItems.map((i) => [i.id, i]));
    const variantMap = new Map(dbVariants.map((v) => [v.id, v]));
    const branchSettingMap = new Map(dbBranchSettings.map((b) => [b.menuItemId, b]));
    const groupMap = new Map(dbAddonGroups.map((g) => [g.id, g]));
    const optionMap = new Map(dbAddonOptions.map((o) => [o.id, o]));

    let subtotal = 0;
    const preparedLines: Array<{
      menuItemId: number;
      itemName: string;
      variantName: string | null;
      quantity: number;
      unitPrice: number;
      lineTotal: number;
      specialInstructions: string | null;
      kitchenStation: string;
      addons: OrderAddonSnapshotData[];
    }> = [];

    for (const line of d.items) {
      const dbItem = itemMap.get(line.menuItemId);
      if (!dbItem || !dbItem.isPublished) {
        res.status(400).json({ error: `Menu item #${line.menuItemId} is unavailable.` });
        return;
      }

      const bs = branchSettingMap.get(dbItem.id);
      if (bs && !bs.isAvailable) {
        res.status(400).json({ error: `${dbItem.name} is currently sold out at ${branch.name}.` });
        return;
      }

      let baseUnitPrice = bs?.priceOverride ?? dbItem.basePrice;
      let variantName: string | null = null;
      if (line.variantId) {
        const variant = variantMap.get(line.variantId);
        if (!variant || variant.menuItemId !== dbItem.id) {
          res.status(400).json({ error: `Invalid portion/variant selected for ${dbItem.name}.` });
          return;
        }
        baseUnitPrice = variant.price;
        variantName = variant.name;
      }

      const addonSnapshots: OrderAddonSnapshotData[] = [];
      let addonsUnitTotal = 0;
      for (const optId of line.addonOptionIds ?? []) {
        const opt = optionMap.get(optId);
        if (!opt || !opt.isAvailable) continue;
        const grp = groupMap.get(opt.addonGroupId);
        addonsUnitTotal += opt.price;
        addonSnapshots.push({
          addonOptionId: opt.id,
          groupName: grp?.name ?? "Add-on",
          optionName: opt.name,
          price: opt.price,
        });
      }

      const unitPrice = Math.round((baseUnitPrice + addonsUnitTotal) * 100) / 100;
      const lineTotal = Math.round(unitPrice * line.quantity * 100) / 100;
      subtotal += lineTotal;

      preparedLines.push({
        menuItemId: dbItem.id,
        itemName: dbItem.name,
        variantName,
        quantity: line.quantity,
        unitPrice,
        lineTotal,
        specialInstructions: line.specialInstructions ?? null,
        kitchenStation: dbItem.kitchenStation,
        addons: addonSnapshots,
      });
    }

    // 3. Server-side coupon discount validation
    let discountAmount = 0;
    let appliedCouponCode: string | null = null;
    if (d.couponCode && d.couponCode.trim()) {
      const codeUpper = d.couponCode.trim().toUpperCase();
      const [promo] = await db
        .select()
        .from(promotionsTable)
        .where(eq(promotionsTable.code, codeUpper));

      if (
        promo &&
        promo.isActive &&
        (promo.branchId === null || promo.branchId === branch.id) &&
        subtotal >= promo.minOrderAmount &&
        (promo.usageLimit === null || promo.usedCount < promo.usageLimit)
      ) {
        if (promo.discountType === "percentage") {
          discountAmount = Math.round((subtotal * promo.discountValue) / 100);
          if (promo.maxDiscountAmount && discountAmount > promo.maxDiscountAmount) {
            discountAmount = promo.maxDiscountAmount;
          }
        } else {
          discountAmount = Math.min(promo.discountValue, subtotal);
        }
        appliedCouponCode = promo.code;
        await db
          .update(promotionsTable)
          .set({ usedCount: promo.usedCount + 1 })
          .where(eq(promotionsTable.id, promo.id));
      }
    }

    // 4. Server-side delivery fee, tax & service charge
    let deliveryFee = 0;
    let estimatedMinutes = branch.estimatedPrepMinutes;
    if (d.orderType === "delivery") {
      const zones = branch.deliveryZones ?? [];
      const matchedZone = zones.find((z) => z.name === d.deliveryZone) ?? zones[0];
      deliveryFee = matchedZone ? matchedZone.fee : 150;
      estimatedMinutes = matchedZone ? matchedZone.estimatedMinutes : branch.estimatedDeliveryMinutes;
    }

    const taxableAmount = Math.max(0, subtotal - discountAmount);
    const taxAmount = Math.round((taxableAmount * (branch.taxRatePercent ?? 0)) / 100);
    const serviceChargeAmount =
      d.orderType === "dine_in"
        ? Math.round((taxableAmount * (branch.serviceChargePercent ?? 0)) / 100)
        : 0;

    const grandTotal = Math.max(
      0,
      Math.round((taxableAmount + taxAmount + serviceChargeAmount + deliveryFee) * 100) / 100,
    );

    // 5. Payment status logic (uploading a receipt NEVER auto-verifies!)
    let paymentStatus: string = "unpaid";
    if (d.paymentMethod === "bank_transfer" || d.paymentMethod === "qr_payment") {
      if (d.receiptUrl || d.transactionRef) {
        paymentStatus = "pending_verification";
      } else {
        paymentStatus = "unpaid";
      }
    } else if (channel === "pos") {
      paymentStatus = "verified";
    }

    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const orderNumber = `MG-${new Date().toISOString().slice(2, 7).replace("-", "")}-${randomSuffix}`;

    const [createdOrder] = await db
      .insert(ordersTable)
      .values({
        orderNumber,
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
        tableSessionId: req.body.tableSessionId ? Number(req.body.tableSessionId) : null,
        linkedTableName: req.body.linkedTableName ? String(req.body.linkedTableName) : null,
        deliveryStatus: d.orderType === "delivery" ? "new" : null,
        pickupTime: d.pickupTime ?? null,
        customerNotes: d.customerNotes ?? null,
        couponCode: appliedCouponCode,
        receiptUrl: d.receiptUrl ?? null,
        transactionRef: d.transactionRef ?? null,
        estimatedMinutes,
        subtotal,
        discountAmount,
        taxAmount,
        serviceChargeAmount,
        deliveryFee,
        grandTotal,
      })
      .returning();

    const createdItems = await db
      .insert(orderItemsTable)
      .values(
        preparedLines.map((line) => ({
          orderId: createdOrder.id,
          ...line,
        })),
      )
      .returning();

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

    res.status(201).json(formatOrder(createdOrder, createdItems));
  } catch (err) {
    req.log.error({ err }, "Failed to create order");
    res.status(500).json({ error: "Failed to place order" });
  }
});

// ── Add Items (or Attached Take Away Parcel) to an Existing Order ───────────
router.post("/orders/:id/items", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const orderId = Number(req.params.id);
    if (!orderId || Number.isNaN(orderId)) {
      res.status(400).json({ error: "Invalid order ID" });
      return;
    }

    const [order] = await db.select().from(ordersTable).where(eq(ordersTable.id, orderId));
    if (!order) {
      res.status(404).json({ error: "Order not found" });
      return;
    }
    if (order.status === "cancelled") {
      res.status(400).json({ error: "Cannot add items to a cancelled order." });
      return;
    }

    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    const asTakeAway = Boolean(req.body?.asTakeAway);
    if (rawItems.length === 0) {
      res.status(400).json({ error: "Please select at least one item to add." });
      return;
    }

    const [branch] = await db.select().from(branchesTable).where(eq(branchesTable.id, order.branchId));
    const itemIds: number[] = [...new Set<number>(rawItems.map((i: { menuItemId: number }) => Number(i.menuItemId)).filter(Boolean))];
    const [dbItems, dbVariants, dbBranchSettings, dbAddonGroups, dbAddonOptions] = await Promise.all([
      db.select().from(menuItemsTable).where(inArray(menuItemsTable.id, itemIds)),
      db.select().from(menuVariantsTable).where(inArray(menuVariantsTable.menuItemId, itemIds)),
      db
        .select()
        .from(branchMenuItemsTable)
        .where(and(eq(branchMenuItemsTable.branchId, order.branchId), inArray(branchMenuItemsTable.menuItemId, itemIds))),
      db.select().from(addonGroupsTable),
      db.select().from(addonOptionsTable),
    ]);

    const itemMap = new Map(dbItems.map((i) => [i.id, i]));
    const variantMap = new Map(dbVariants.map((v) => [v.id, v]));
    const branchSettingMap = new Map(dbBranchSettings.map((b) => [b.menuItemId, b]));
    const groupMap = new Map(dbAddonGroups.map((g) => [g.id, g]));
    const optionMap = new Map(dbAddonOptions.map((o) => [o.id, o]));

    let addedSubtotal = 0;
    const preparedLines: Array<{
      orderId: number;
      menuItemId: number;
      itemName: string;
      variantName: string | null;
      quantity: number;
      unitPrice: number;
      lineTotal: number;
      specialInstructions: string | null;
      kitchenStation: string;
      addons: OrderAddonSnapshotData[];
    }> = [];

    for (const line of rawItems) {
      const dbItem = itemMap.get(Number(line.menuItemId));
      if (!dbItem) {
        res.status(400).json({ error: `Menu item #${line.menuItemId} not found.` });
        return;
      }
      const qty = Math.max(1, Number(line.quantity) || 1);
      const bs = branchSettingMap.get(dbItem.id);
      let baseUnitPrice = bs?.priceOverride ?? dbItem.basePrice;
      let variantName: string | null = null;
      if (line.variantId) {
        const variant = variantMap.get(Number(line.variantId));
        if (variant && variant.menuItemId === dbItem.id) {
          baseUnitPrice = variant.price;
          variantName = variant.name;
        }
      }

      const addonSnapshots: OrderAddonSnapshotData[] = [];
      let addonsUnitTotal = 0;
      for (const optId of line.addonOptionIds ?? []) {
        const opt = optionMap.get(Number(optId));
        if (!opt || !opt.isAvailable) continue;
        const grp = groupMap.get(opt.addonGroupId);
        addonsUnitTotal += opt.price;
        addonSnapshots.push({
          addonOptionId: opt.id,
          groupName: grp?.name ?? "Add-on",
          optionName: opt.name,
          price: opt.price,
        });
      }

      const unitPrice = Math.round((baseUnitPrice + addonsUnitTotal) * 100) / 100;
      const lineTotal = Math.round(unitPrice * qty * 100) / 100;
      addedSubtotal += lineTotal;

      const isLineTakeAway = asTakeAway || Boolean(line.isTakeAway);
      const rawNote = typeof line.specialInstructions === "string" ? line.specialInstructions.trim() : "";
      const tag = isLineTakeAway ? "[TAKE AWAY PARCEL]" : "[ADDED ITEM]";
      const specialInstructions = rawNote ? `${tag} ${rawNote}` : tag;

      preparedLines.push({
        orderId: order.id,
        menuItemId: dbItem.id,
        itemName: dbItem.name,
        variantName,
        quantity: qty,
        unitPrice,
        lineTotal,
        specialInstructions,
        kitchenStation: dbItem.kitchenStation,
        addons: addonSnapshots,
      });
    }

    await db.insert(orderItemsTable).values(preparedLines);

    const newSubtotal = Math.round((order.subtotal + addedSubtotal) * 100) / 100;
    const taxableAmount = Math.max(0, newSubtotal - order.discountAmount);
    const taxAmount = Math.round((taxableAmount * (branch?.taxRatePercent ?? 0)) / 100);
    const serviceChargeAmount =
      order.orderType === "dine_in"
        ? Math.round((taxableAmount * (branch?.serviceChargePercent ?? 0)) / 100)
        : 0;
    const newGrandTotal = Math.max(
      0,
      Math.round((taxableAmount + taxAmount + serviceChargeAmount + order.deliveryFee) * 100) / 100,
    );

    const nextStatus = order.status === "ready" || order.status === "completed" ? "preparing" : order.status;
    const [updatedOrder] = await db
      .update(ordersTable)
      .set({
        subtotal: newSubtotal,
        taxAmount,
        serviceChargeAmount,
        grandTotal: newGrandTotal,
        status: nextStatus,
        updatedAt: new Date(),
      })
      .where(eq(ordersTable.id, order.id))
      .returning();

    await deductRecipeStockForOrder(
      order.orderNumber,
      order.branchId,
      preparedLines.map((l) => ({
        menuItemId: l.menuItemId,
        itemName: l.itemName,
        quantity: l.quantity,
      })),
    );

    const [hydrated] = await hydrateOrders([updatedOrder]);
    res.status(200).json(hydrated);
  } catch (err) {
    req.log.error({ err }, "Failed to add items to order");
    res.status(500).json({ error: "Failed to add items to order" });
  }
});

// ── Public Order Tracking ───────────────────────────────────────────────────
router.get("/orders/track/:orderNumber", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const params = TrackOrderParams.safeParse({ orderNumber: req.params.orderNumber });
    if (!params.success) {
      res.status(400).json({ error: "Invalid order number" });
      return;
    }
    const [order] = await db
      .select()
      .from(ordersTable)
      .where(eq(ordersTable.orderNumber, params.data.orderNumber.trim().toUpperCase()));

    if (!order) {
      res.status(404).json({ error: "Order not found. Please check your order reference number." });
      return;
    }
    const [hydrated] = await hydrateOrders([order]);
    res.json(hydrated);
  } catch (err) {
    req.log.error({ err }, "Failed to track order");
    res.status(500).json({ error: "Failed to track order" });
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
    const params = UpdateOrderStatusParams.safeParse({ id: Number(req.params.id) });
    if (!params.success) {
      res.status(400).json({ error: "Invalid order ID" });
      return;
    }
    const parsed = UpdateOrderStatusBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid status update" });
      return;
    }
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (parsed.data.status !== undefined) updates.status = parsed.data.status;
    if (parsed.data.internalNotes !== undefined) updates.internalNotes = parsed.data.internalNotes;
    if (parsed.data.assignedStaff !== undefined) updates.assignedStaff = parsed.data.assignedStaff;

    const [updated] = await db
      .update(ordersTable)
      .set(updates)
      .where(eq(ordersTable.id, params.data.id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: "Order not found" });
      return;
    }
    const [hydrated] = await hydrateOrders([updated]);
    res.json(hydrated);
  } catch (err) {
    req.log.error({ err }, "Failed to update order status");
    res.status(500).json({ error: "Failed to update order status" });
  }
});

// ── Verify / Reject Payment Receipt ─────────────────────────────────────────
router.patch("/orders/:id/payment", async (req: Request, res: Response) => {
  try {
    const params = VerifyOrderPaymentParams.safeParse({ id: Number(req.params.id) });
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
    const branchId = req.query.branchId ? Number(req.query.branchId) : undefined;
    const station = typeof req.query.station === "string" ? req.query.station : undefined;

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
      .map((o) => {
        const filteredItems =
          station && station !== "All"
            ? o.items.filter((it) => it.kitchenStation === station)
            : o.items;
        return {
          orderId: o.id,
          orderNumber: o.orderNumber,
          branchId: o.branchId,
          branchName: o.branchName,
          orderType: o.orderType,
          tableNumber: o.tableNumber,
          linkedTableName: o.linkedTableName,
          customerName: o.customerName,
          status: o.status,
          elapsedMinutes: Math.max(1, Math.floor((now - new Date(o.createdAt).getTime()) / 60000)),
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
router.patch("/orders/:id/items/:itemId/kitchen-status", async (req: Request, res: Response) => {
  try {
    const itemId = Number(req.params.itemId);
    const kitchenStatus = String(req.body.kitchenStatus || "");
    const allowed = ["queued", "preparing", "ready", "served", "voided"];
    if (!allowed.includes(kitchenStatus)) {
      res.status(400).json({ error: "Invalid kitchenStatus" });
      return;
    }
    const [updated] = await db
      .update(orderItemsTable)
      .set({ kitchenStatus })
      .where(eq(orderItemsTable.id, itemId))
      .returning();
    if (!updated) {
      res.status(404).json({ error: "Order item not found" });
      return;
    }
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.post("/orders/:id/items/bump", async (req: Request, res: Response) => {
  try {
    const orderId = Number(req.params.id);
    const nextKitchenStatus = String(req.body.kitchenStatus || "ready");
    await db
      .update(orderItemsTable)
      .set({ kitchenStatus: nextKitchenStatus })
      .where(eq(orderItemsTable.orderId, orderId));

    if (nextKitchenStatus === "ready" || nextKitchenStatus === "preparing") {
      await db
        .update(ordersTable)
        .set({ status: nextKitchenStatus, updatedAt: new Date() })
        .where(eq(ordersTable.id, orderId));
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// ── Admin Dashboard KPIs ────────────────────────────────────────────────────
router.get("/admin/dashboard", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const branchId = req.query.branchId ? Number(req.query.branchId) : undefined;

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

    const totalRevenue = nonCancelled.reduce((sum, o) => sum + o.grandTotal, 0);
    const totalOrders = filteredOrders.length;
    const activeOrdersCount = filteredOrders.filter((o) =>
      ["pending", "accepted", "preparing", "ready", "dispatched"].includes(o.status),
    ).length;
    const pendingVerificationsCount = filteredOrders.filter(
      (o) => o.paymentStatus === "pending_verification" || o.paymentStatus === "receipt_submitted",
    ).length;

    const todayStr = new Date().toISOString().slice(0, 10);
    const filteredReservations =
      branchId && !Number.isNaN(branchId)
        ? allReservations.filter((r) => r.branchId === branchId)
        : allReservations;
    const todayReservationsCount = filteredReservations.filter(
      (r) => r.reservationDate === todayStr && r.status !== "cancelled",
    ).length;

    const averageOrderValue =
      nonCancelled.length > 0 ? Math.round(totalRevenue / nonCancelled.length) : 0;

    // Revenue by branch
    const revenueByBranch = branches.map((b) => {
      const bOrders = allOrders.filter((o) => o.branchId === b.id && o.status !== "cancelled");
      return {
        branchId: b.id,
        branchName: b.name,
        revenue: bOrders.reduce((s, o) => s + o.grandTotal, 0),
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
    const itemStats = new Map<string, { quantitySold: number; revenue: number }>();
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
      ordersByStatus: [...statusMap.entries()].map(([status, count]) => ({ status, count })),
      ordersByServiceType: [...serviceMap.entries()].map(([status, count]) => ({ status, count })),
      topSellingItems,
      recentOrders,
    });
  } catch (err) {
    req.log.error({ err }, "Failed to load admin dashboard");
    res.status(500).json({ error: "Failed to load admin dashboard" });
  }
});

export default router;
