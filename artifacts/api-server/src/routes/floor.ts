import { Router, type IRouter, type Request, type Response } from "express";
import { and, desc, eq, notInArray } from "drizzle-orm";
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
    const id = Number(req.params.id);
    const b = req.body;
    const [table] = await db.select().from(restaurantTablesTable).where(eq(restaurantTablesTable.id, id));
    if (!table) { res.status(404).json({ error: "Table not found" }); return; }

    if (table.activeSessionId) {
      res.status(400).json({ error: `${table.name} already has guests. Close that table first.` });
      return;
    }

    const [session] = await db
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

    await db
      .update(restaurantTablesTable)
      .set({ status: "occupied", activeSessionId: session.id, waiterName: session.waiterName })
      .where(eq(restaurantTablesTable.id, id));

    await db.insert(tableHistoryTable).values({
      branchId: table.branchId,
      tableId: table.id,
      tableName: table.name,
      action: "seated",
      details: `${session.guestName} (${session.guestCount} guests)`,
      actor: session.waiterName || "Staff",
    });

    res.status(201).json(session);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.post("/tables/:id/transfer", async (req: Request, res: Response) => {
  try {
    const fromId = Number(req.params.id);
    const toId = Number(req.body.targetTableId);
    const [fromTable] = await db.select().from(restaurantTablesTable).where(eq(restaurantTablesTable.id, fromId));
    const [toTable] = await db.select().from(restaurantTablesTable).where(eq(restaurantTablesTable.id, toId));
    if (!fromTable || !toTable) { res.status(404).json({ error: "Table not found" }); return; }
    if (fromTable.branchId !== toTable.branchId) { res.status(400).json({ error: "Both tables must be in the same branch" }); return; }
    if (toTable.status !== "available") { res.status(400).json({ error: "Target table must be available" }); return; }

    await db
      .update(restaurantTablesTable)
      .set({ status: fromTable.status, activeSessionId: fromTable.activeSessionId, waiterName: fromTable.waiterName })
      .where(eq(restaurantTablesTable.id, toId));

    await db
      .update(restaurantTablesTable)
      .set({ status: "available", activeSessionId: null })
      .where(eq(restaurantTablesTable.id, fromId));

    if (fromTable.activeSessionId) {
      await db
        .update(tableSessionsTable)
        .set({ tableId: toTable.id, tableName: toTable.name })
        .where(eq(tableSessionsTable.id, fromTable.activeSessionId));
    }

    await db
      .update(ordersTable)
      .set({ tableNumber: toTable.name, updatedAt: new Date() })
      .where(
        and(
          eq(ordersTable.branchId, fromTable.branchId),
          eq(ordersTable.tableNumber, fromTable.name),
          notInArray(ordersTable.status, ["completed", "cancelled"]),
        ),
      );

    await db.insert(tableHistoryTable).values({
      branchId: fromTable.branchId,
      tableId: toTable.id,
      tableName: toTable.name,
      action: "transferred",
      details: `Transferred from ${fromTable.name} to ${toTable.name}`,
      actor: req.body.actor || "Staff",
    });

    res.json({ ok: true, from: fromTable.name, to: toTable.name });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.post("/tables/:id/merge", async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const targetId = Number(req.body.targetTableId);
    const [src] = await db.select().from(restaurantTablesTable).where(eq(restaurantTablesTable.id, id));
    const [tgt] = await db.select().from(restaurantTablesTable).where(eq(restaurantTablesTable.id, targetId));
    if (!src || !tgt) { res.status(404).json({ error: "Table not found" }); return; }

    await db
      .update(restaurantTablesTable)
      .set({ mergedIntoTableId: targetId, status: "occupied" })
      .where(eq(restaurantTablesTable.id, id));

    await db.insert(tableHistoryTable).values({
      branchId: src.branchId,
      tableId: src.id,
      tableName: src.name,
      action: "merged",
      details: `Merged ${src.name} into ${tgt.name}`,
      actor: req.body.actor || "Staff",
    });

    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.post("/tables/:id/split", async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const [src] = await db.select().from(restaurantTablesTable).where(eq(restaurantTablesTable.id, id));
    if (!src) { res.status(404).json({ error: "Table not found" }); return; }

    await db
      .update(restaurantTablesTable)
      .set({ mergedIntoTableId: null, status: "available" })
      .where(eq(restaurantTablesTable.id, id));

    await db.insert(tableHistoryTable).values({
      branchId: src.branchId,
      tableId: src.id,
      tableName: src.name,
      action: "split",
      details: `Unmerged / split ${src.name}`,
      actor: req.body.actor || "Staff",
    });

    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.post("/tables/:id/close-session", async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const [table] = await db.select().from(restaurantTablesTable).where(eq(restaurantTablesTable.id, id));
    if (!table) { res.status(404).json({ error: "Table not found" }); return; }

    if (table.activeSessionId) {
      await db
        .update(tableSessionsTable)
        .set({ status: "closed", closedAt: new Date() })
        .where(eq(tableSessionsTable.id, table.activeSessionId));
    }

    const nextStatus = req.body.nextStatus === "cleaning" ? "cleaning" : "available";
    await db
      .update(restaurantTablesTable)
      .set({ status: nextStatus, activeSessionId: null, mergedIntoTableId: null })
      .where(eq(restaurantTablesTable.id, id));

    await db.insert(tableHistoryTable).values({
      branchId: table.branchId,
      tableId: table.id,
      tableName: table.name,
      action: nextStatus === "cleaning" ? "cleaning" : "closed",
      details: `Table moved to ${nextStatus}`,
      actor: req.body.actor || "Staff",
    });

    res.json({ ok: true, status: nextStatus });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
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
