import { Router, type IRouter, type Request, type Response } from "express";
import { and, desc, eq, inArray, notInArray } from "drizzle-orm";
import { HttpError } from "../lib/httpError";
import { CLOSED_STATUSES, freeJoinedTables, openOrdersOnTable, type Tx } from "../lib/orderEffects";
import {
  db,
  restaurantFloorsTable,
  restaurantAreasTable,
  restaurantTablesTable,
  tableSessionsTable,
  tableHistoryTable,
  ordersTable,
  customersTable,
} from "@workspace/db";

const router: IRouter = Router();

const fail = (res: Response, err: unknown) =>
  res
    .status(err instanceof HttpError ? err.status : 400)
    .json({ error: (err as Error).message });

async function lockTables(tx: Tx, ...ids: number[]) {
  const rows = await tx
    .select()
    .from(restaurantTablesTable)
    .where(inArray(restaurantTablesTable.id, ids))
    .orderBy(restaurantTablesTable.id)
    .for("update");
  return ids.map((id) => {
    const table = rows.find((t) => t.id === id);
    if (!table) throw new HttpError(404, "Table not found");
    return table;
  });
}

/** Moves the running orders of one table to another table of the same branch. */
const moveOrders = (tx: Tx, branchId: number, from: string, to: string) =>
  tx
    .update(ordersTable)
    .set({ tableNumber: to, updatedAt: new Date() })
    .where(
      and(
        eq(ordersTable.branchId, branchId),
        eq(ordersTable.tableNumber, from),
        notInArray(ordersTable.status, CLOSED_STATUSES),
      ),
    );

router.get("/floors", async (req: Request, res: Response) => {
  try {
    const branchId = req.query.branchId ? Number(req.query.branchId) : 1;
    let floors = await db
      .select()
      .from(restaurantFloorsTable)
      .where(eq(restaurantFloorsTable.branchId, branchId))
      .orderBy(restaurantFloorsTable.sortOrder, restaurantFloorsTable.id);

    if (floors.length === 0) {
      floors = await db
        .insert(restaurantFloorsTable)
        .values([
          { branchId, name: "Ground Floor", sortOrder: 1 },
          { branchId, name: "First Floor", sortOrder: 2 },
        ])
        .returning();
    }

    let areas = await db
      .select()
      .from(restaurantAreasTable)
      .where(eq(restaurantAreasTable.branchId, branchId))
      .orderBy(restaurantAreasTable.sortOrder, restaurantAreasTable.id);

    if (areas.length === 0) {
      areas = await db
        .insert(restaurantAreasTable)
        .values([
          { branchId, floorId: floors[0].id, name: "Main Hall", sortOrder: 1 },
          { branchId, floorId: floors[0].id, name: "Family Lounge", sortOrder: 2 },
          { branchId, floorId: floors[1]?.id ?? floors[0].id, name: "Outdoor Terrace", sortOrder: 3 },
        ])
        .returning();
    }

    const sessions = await db
      .select()
      .from(tableSessionsTable)
      .where(eq(tableSessionsTable.branchId, branchId))
      .orderBy(desc(tableSessionsTable.openedAt));

    const history = await db
      .select()
      .from(tableHistoryTable)
      .where(eq(tableHistoryTable.branchId, branchId))
      .orderBy(desc(tableHistoryTable.createdAt))
      .limit(100);

    res.json({ floors, areas, sessions, history });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post("/floors", async (req: Request, res: Response) => {
  try {
    const b = req.body;
    const [row] = await db
      .insert(restaurantFloorsTable)
      .values({
        branchId: Number(b.branchId || 1),
        name: String(b.name || "").trim(),
        sortOrder: Number(b.sortOrder ?? 0),
      })
      .returning();
    res.status(201).json(row);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.delete("/floors/:id", async (req: Request, res: Response) => {
  try {
    await db.delete(restaurantFloorsTable).where(eq(restaurantFloorsTable.id, Number(req.params.id)));
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.post("/areas", async (req: Request, res: Response) => {
  try {
    const b = req.body;
    const [row] = await db
      .insert(restaurantAreasTable)
      .values({
        branchId: Number(b.branchId || 1),
        floorId: b.floorId ? Number(b.floorId) : null,
        name: String(b.name || "").trim(),
        sortOrder: Number(b.sortOrder ?? 0),
      })
      .returning();
    res.status(201).json(row);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.delete("/areas/:id", async (req: Request, res: Response) => {
  try {
    await db.delete(restaurantAreasTable).where(eq(restaurantAreasTable.id, Number(req.params.id)));
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.patch("/tables/:id/layout", async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const b = req.body;
    const updates: Record<string, unknown> = {};
    if (b.posX !== undefined) updates.posX = Math.round(Number(b.posX));
    if (b.posY !== undefined) updates.posY = Math.round(Number(b.posY));
    if (b.width !== undefined) updates.width = Math.round(Number(b.width));
    if (b.height !== undefined) updates.height = Math.round(Number(b.height));
    if (b.rotation !== undefined) updates.rotation = Math.round(Number(b.rotation));
    if (b.floorName !== undefined) updates.floorName = String(b.floorName);
    if (b.section !== undefined) updates.section = String(b.section);
    if (b.capacity !== undefined) updates.capacity = Number(b.capacity);
    if (b.shape !== undefined) updates.shape = String(b.shape);
    if (b.waiterName !== undefined) updates.waiterName = b.waiterName;
    if (b.name !== undefined) updates.name = String(b.name);

    const [row] = await db
      .update(restaurantTablesTable)
      .set(updates)
      .where(eq(restaurantTablesTable.id, id))
      .returning();
    if (!row) { res.status(404).json({ error: "Table not found" }); return; }
    res.json(row);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.post("/tables/:id/session", async (req: Request, res: Response) => {
  try {
    const b = req.body;
    const session = await db.transaction(async (tx) => {
      const [table] = await lockTables(tx, Number(req.params.id));
      if (table.activeSessionId)
        throw new HttpError(400, `${table.name} already has guests. Close that table first.`);
      const [row] = await tx
        .insert(tableSessionsTable)
        .values({
          branchId: table.branchId,
          tableId: table.id,
          tableName: table.name,
          waiterName: b.waiterName || table.waiterName || "Staff",
          guestName: b.guestName || "Walk-in Guest",
          guestCount: Number(b.guestCount || table.capacity),
          status: "active",
          notes: b.notes || null,
        })
        .returning();
      await tx
        .update(restaurantTablesTable)
        .set({ status: "occupied", activeSessionId: row.id, waiterName: row.waiterName })
        .where(eq(restaurantTablesTable.id, table.id));
      await tx.insert(tableHistoryTable).values({
        branchId: table.branchId,
        tableId: table.id,
        tableName: table.name,
        action: "seated",
        details: `${row.guestName} (${row.guestCount} guests)`,
        actor: req.staff?.fullName ?? "Staff",
      });
      return row;
    });
    res.status(201).json(session);
  } catch (err) {
    fail(res, err);
  }
});

router.post("/tables/:id/transfer", async (req: Request, res: Response) => {
  try {
    const moved = await db.transaction(async (tx) => {
      const [from, to] = await lockTables(tx, Number(req.params.id), Number(req.body.targetTableId));
      if (from.branchId !== to.branchId)
        throw new HttpError(400, "Both tables must be in the same branch");
      if (from.id === to.id || to.status !== "available")
        throw new HttpError(400, "Choose a free table to move to");
      await tx
        .update(restaurantTablesTable)
        .set({ status: from.status, activeSessionId: from.activeSessionId, waiterName: from.waiterName })
        .where(eq(restaurantTablesTable.id, to.id));
      await tx
        .update(restaurantTablesTable)
        .set({ status: "available", activeSessionId: null })
        .where(eq(restaurantTablesTable.id, from.id));
      if (from.activeSessionId)
        await tx
          .update(tableSessionsTable)
          .set({ tableId: to.id, tableName: to.name })
          .where(eq(tableSessionsTable.id, from.activeSessionId));
      await moveOrders(tx, from.branchId, from.name, to.name);
      await tx.insert(tableHistoryTable).values({
        branchId: from.branchId,
        tableId: to.id,
        tableName: to.name,
        action: "transferred",
        details: `Transferred from ${from.name} to ${to.name}`,
        actor: req.staff?.fullName ?? "Staff",
      });
      return { from: from.name, to: to.name };
    });
    res.json({ ok: true, ...moved });
  } catch (err) {
    fail(res, err);
  }
});

router.post("/tables/:id/merge", async (req: Request, res: Response) => {
  try {
    await db.transaction(async (tx) => {
      const [src, tgt] = await lockTables(tx, Number(req.params.id), Number(req.body.targetTableId));
      if (src.id === tgt.id) throw new HttpError(400, "Choose a different table to join");
      if (src.branchId !== tgt.branchId)
        throw new HttpError(400, "Both tables must be in the same branch");
      if (src.mergedIntoTableId || tgt.mergedIntoTableId)
        throw new HttpError(400, "One of these tables is already joined to another");
      if (src.activeSessionId && tgt.activeSessionId)
        await tx
          .update(tableSessionsTable)
          .set({ status: "closed", closedAt: new Date() })
          .where(eq(tableSessionsTable.id, src.activeSessionId));
      else if (src.activeSessionId)
        await tx
          .update(tableSessionsTable)
          .set({ tableId: tgt.id, tableName: tgt.name })
          .where(eq(tableSessionsTable.id, src.activeSessionId));
      const session = tgt.activeSessionId ?? src.activeSessionId;
      await tx
        .update(restaurantTablesTable)
        .set({ mergedIntoTableId: tgt.id, status: "occupied", activeSessionId: null })
        .where(eq(restaurantTablesTable.id, src.id));
      if (session)
        await tx
          .update(restaurantTablesTable)
          .set({ status: "occupied", activeSessionId: session })
          .where(eq(restaurantTablesTable.id, tgt.id));
      await moveOrders(tx, src.branchId, src.name, tgt.name);
      await tx.insert(tableHistoryTable).values({
        branchId: src.branchId,
        tableId: src.id,
        tableName: src.name,
        action: "merged",
        details: `Merged ${src.name} into ${tgt.name}`,
        actor: req.staff?.fullName ?? "Staff",
      });
    });
    res.json({ ok: true });
  } catch (err) {
    fail(res, err);
  }
});

router.post("/tables/:id/split", async (req: Request, res: Response) => {
  try {
    await db.transaction(async (tx) => {
      const [src] = await lockTables(tx, Number(req.params.id));
      if (!src.mergedIntoTableId) throw new HttpError(400, `${src.name} is not joined to another table`);
      await tx
        .update(restaurantTablesTable)
        .set({ mergedIntoTableId: null, status: "available" })
        .where(eq(restaurantTablesTable.id, src.id));
      await tx.insert(tableHistoryTable).values({
        branchId: src.branchId,
        tableId: src.id,
        tableName: src.name,
        action: "split",
        details: `Unmerged / split ${src.name}`,
        actor: req.staff?.fullName ?? "Staff",
      });
    });
    res.json({ ok: true });
  } catch (err) {
    fail(res, err);
  }
});

router.post("/tables/:id/close-session", async (req: Request, res: Response) => {
  try {
    const nextStatus = req.body.nextStatus === "cleaning" ? "cleaning" : "available";
    await db.transaction(async (tx) => {
      const [table] = await lockTables(tx, Number(req.params.id));
      const [open] = await openOrdersOnTable(tx, table.branchId, table.name);
      if (open)
        throw new HttpError(409, `${table.name} still has an open order (${open.orderNumber}). Complete or cancel it first.`);
      if (table.activeSessionId)
        await tx
          .update(tableSessionsTable)
          .set({ status: "closed", closedAt: new Date() })
          .where(eq(tableSessionsTable.id, table.activeSessionId));
      await tx
        .update(restaurantTablesTable)
        .set({ status: nextStatus, activeSessionId: null, mergedIntoTableId: null })
        .where(eq(restaurantTablesTable.id, table.id));
      await freeJoinedTables(tx, table.id);
      await tx.insert(tableHistoryTable).values({
        branchId: table.branchId,
        tableId: table.id,
        tableName: table.name,
        action: nextStatus === "cleaning" ? "cleaning" : "closed",
        details: `Table moved to ${nextStatus}`,
        actor: req.staff?.fullName ?? "Staff",
      });
    });
    res.json({ ok: true, status: nextStatus });
  } catch (err) {
    fail(res, err);
  }
});

router.get("/customers", async (req: Request, res: Response) => {
  try {
    const branchId = req.query.branchId ? Number(req.query.branchId) : undefined;
    const rows = await db
      .select()
      .from(customersTable)
      .where(branchId ? eq(customersTable.branchId, branchId) : undefined)
      .orderBy(desc(customersTable.createdAt));
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post("/customers", async (req: Request, res: Response) => {
  try {
    const b = req.body;
    const [row] = await db
      .insert(customersTable)
      .values({
        branchId: b.branchId ? Number(b.branchId) : 1,
        name: String(b.name || "").trim(),
        phone: String(b.phone || "").trim(),
        email: b.email || null,
        address: b.address || null,
        preferences: b.preferences || null,
        notes: b.notes || null,
      })
      .returning();
    res.status(201).json(row);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.patch("/customers/:id", async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const b = req.body;
    const updates: Record<string, unknown> = {};
    if (b.name !== undefined) updates.name = b.name;
    if (b.phone !== undefined) updates.phone = b.phone;
    if (b.email !== undefined) updates.email = b.email;
    if (b.address !== undefined) updates.address = b.address;
    if (b.preferences !== undefined) updates.preferences = b.preferences;
    if (b.notes !== undefined) updates.notes = b.notes;
    const [row] = await db
      .update(customersTable)
      .set(updates)
      .where(eq(customersTable.id, id))
      .returning();
    if (!row) { res.status(404).json({ error: "Customer not found" }); return; }
    res.json(row);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

export default router;
