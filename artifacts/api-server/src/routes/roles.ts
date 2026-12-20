import { Router, type IRouter, type Request, type Response } from "express";
import { eq, asc, sql } from "drizzle-orm";
import { z } from "zod/v4";
import { db, rolesTable, staffUsersTable } from "@workspace/db";
import { ALL_PERMISSIONS, ensureErpSeeded } from "../lib/seedErp";

const router: IRouter = Router();

const CreateRoleSchema = z.object({
  name: z.string().min(2),
  description: z.string().nullable().optional(),
  permissions: z.array(z.string()).default([]),
});

const UpdateRoleSchema = z.object({
  name: z.string().min(2).optional(),
  description: z.string().nullable().optional(),
  permissions: z.array(z.string()).optional(),
});

router.get("/roles", async (req: Request, res: Response) => {
  try {
    await ensureErpSeeded();
    const roles = await db.select().from(rolesTable).orderBy(sql`case when ${rolesTable.slug} = 'general-manager' then 2 else ${rolesTable.id} end`, asc(rolesTable.id));
    res.json({
      roles: roles.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
      allPermissions: ALL_PERMISSIONS,
    });
  } catch (err) {
    req.log.error({ err }, "Failed to list roles");
    res.status(500).json({ error: "Failed to load roles and permissions" });
  }
});

router.post("/roles", async (req: Request, res: Response) => {
  try {
    await ensureErpSeeded();
    const parsed = CreateRoleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid role" });
      return;
    }
    const slug = parsed.data.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");

    const [created] = await db
      .insert(rolesTable)
      .values({
        name: parsed.data.name.trim(),
        slug: `${slug}-${Math.floor(10 + Math.random() * 90)}`,
        description: parsed.data.description ?? null,
        isSystem: false,
        permissions: parsed.data.permissions,
      })
      .returning();

    res.status(201).json({ ...created, createdAt: created.createdAt.toISOString() });
  } catch (err) {
    req.log.error({ err }, "Failed to create role");
    res.status(500).json({ error: "Failed to create custom role (name may already exist)" });
  }
});

router.patch("/roles/:id", async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const parsed = UpdateRoleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid role update" });
      return;
    }

    const updates: Record<string, unknown> = {};
    if (parsed.data.name !== undefined) updates.name = parsed.data.name.trim();
    if (parsed.data.description !== undefined) updates.description = parsed.data.description;
    if (parsed.data.permissions !== undefined) updates.permissions = parsed.data.permissions;

    const [updated] = await db
      .update(rolesTable)
      .set(updates)
      .where(eq(rolesTable.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: "Role not found" });
      return;
    }
    res.json({ ...updated, createdAt: updated.createdAt.toISOString() });
  } catch (err) {
    req.log.error({ err }, "Failed to update role");
    res.status(500).json({ error: "Failed to update role" });
  }
});

router.delete("/roles/:id", async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const [existing] = await db.select().from(rolesTable).where(eq(rolesTable.id, id));
    if (!existing) {
      res.status(404).json({ error: "Role not found" });
      return;
    }
    if (existing.isSystem) {
      res.status(400).json({ error: "System roles (Super Admin / Owner) cannot be deleted, though their permissions can be viewed." });
      return;
    }
    const users = await db
      .select({ username: staffUsersTable.username })
      .from(staffUsersTable)
      .where(eq(staffUsersTable.roleId, id));
    if (users.length) {
      res.status(409).json({
        error: `${users.map((u) => u.username).join(", ")} still ${users.length === 1 ? "has" : "have"} this job. Delete the login or give it another job first.`,
      });
      return;
    }
    await db.delete(rolesTable).where(eq(rolesTable.id, id));
    res.json({ deleted: true });
  } catch (err) {
    req.log.error({ err }, "Failed to delete role");
    res.status(500).json({ error: "Failed to delete role" });
  }
});

export default router;
