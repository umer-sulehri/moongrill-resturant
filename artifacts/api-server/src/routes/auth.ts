import { Router, type IRouter, type Request, type Response } from "express";
import { asc, eq } from "drizzle-orm";
import { z } from "zod/v4";
import { branchesTable, db, rolesTable, staffUsersTable } from "@workspace/db";
import {
  clearSessionCookie,
  describeStaff,
  hashPassword,
  isPublishedPassword,
  requestApp,
  setSessionCookie,
  verifyPassword,
} from "../lib/session";
import { Limiter } from "../lib/rateLimit";

const router: IRouter = Router();
const failedLogins = new Limiter(8, 15 * 60 * 1000);

const LoginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

const Password = z
  .string()
  .min(8, "Use at least 8 characters for the password.")
  .refine(
    (p) => !isPublishedPassword(p),
    "That password is public. Please choose another one.",
  );

/** Owners manage their own branch's staff; only a Super Admin can touch owners and super admins. */
async function roleProblem(
  actor: { canAccessAllBranches: boolean },
  roleId: number,
  app = "web",
): Promise<string | null> {
  if (app === "desktop" && !actor.canAccessAllBranches)
    return "Only a Super Admin can manage desktop logins.";
  const [role] = await db
    .select()
    .from(rolesTable)
    .where(eq(rolesTable.id, roleId));
  if (!role) return "That role does not exist.";
  if (app === "desktop" && role.slug === "super-admin")
    return "The Super Admin works on the website. Choose another job for the desktop app.";
  if (
    !actor.canAccessAllBranches &&
    ["super-admin", "owner"].includes(role.slug)
  )
    return "Only a Super Admin can give this role.";
  return null;
}

router.post("/auth/login", async (req: Request, res: Response) => {
  try {
    const parsed = LoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Username and password are required" });
      return;
    }

    const uname = parsed.data.username.trim().toLowerCase();
    const attemptKey = `${req.ip}:${uname}`;
    if (failedLogins.isBlocked(attemptKey)) {
      res
        .status(429)
        .json({
          error:
            "Too many wrong tries. Please wait 15 minutes, or ask a manager to reset the password.",
        });
      return;
    }
    const [user] = await db
      .select()
      .from(staffUsersTable)
      .where(eq(staffUsersTable.username, uname));
    if (
      !user ||
      !user.isActive ||
      !verifyPassword(parsed.data.password, user.passwordHash)
    ) {
      failedLogins.add(attemptKey);
      res.status(401).json({ error: "Wrong username or password." });
      return;
    }
    if (
      process.env.NODE_ENV === "production" &&
      isPublishedPassword(parsed.data.password)
    ) {
      res
        .status(403)
        .json({
          error:
            "This sample password is public. Set a new one with: pnpm staff-password " +
            uname,
        });
      return;
    }
    failedLogins.clear(attemptKey);
    if (user.app !== requestApp(req)) {
      res.status(403).json({
        error:
          user.app === "desktop"
            ? "This login works only in the desktop app."
            : "This login works only on the website. Ask the Super Admin for a desktop login.",
      });
      return;
    }

    const [role] = await db
      .select()
      .from(rolesTable)
      .where(eq(rolesTable.id, user.roleId));
    if (!role) {
      res.status(500).json({ error: "User role configuration missing" });
      return;
    }

    await db
      .update(staffUsersTable)
      .set({ lastLoginAt: new Date() })
      .where(eq(staffUsersTable.id, user.id));
    setSessionCookie(res, user);
    res.json({ authenticated: true, user: describeStaff(user, role) });
  } catch (err) {
    req.log.error({ err }, "Login error");
    res.status(500).json({ error: "Login failed" });
  }
});

router.get("/auth/me", async (req: Request, res: Response) => {
  try {
    const user = req.staff;
    if (!user) {
      res.json({ authenticated: false, user: null });
      return;
    }
    res.json({ authenticated: true, user });
  } catch (err) {
    req.log.error({ err }, "Auth check failed");
    res.status(500).json({ error: "Failed to verify session" });
  }
});

router.post("/auth/logout", (_req: Request, res: Response) => {
  clearSessionCookie(res);
  res.json({ loggedOut: true });
});

const ActAsSchema = z.object({
  roleId: z.number().int().nullable(),
  branchId: z.number().int().nullable().optional(),
});

/** Lets a Super Admin sign in as any job in any branch, and go back ({ roleId: null }). */
router.post("/auth/act-as", async (req: Request, res: Response) => {
  try {
    const staff = req.staff;
    if (!staff || !(staff.canAccessAllBranches || staff.actingAs)) {
      res
        .status(403)
        .json({ error: "Only a Super Admin can sign in as another job." });
      return;
    }
    const parsed = ActAsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Choose a job and a branch." });
      return;
    }
    const { roleId, branchId } = parsed.data;
    const [user] = await db
      .select()
      .from(staffUsersTable)
      .where(eq(staffUsersTable.id, staff.id));
    if (roleId === null) {
      setSessionCookie(res, user);
      res.json({ ok: true });
      return;
    }
    const [[role], [branch]] = await Promise.all([
      db.select().from(rolesTable).where(eq(rolesTable.id, roleId)),
      db
        .select()
        .from(branchesTable)
        .where(eq(branchesTable.id, branchId ?? 0)),
    ]);
    if (!role || role.slug === "super-admin" || !branch) {
      res.status(400).json({ error: "Choose a job and a branch." });
      return;
    }
    setSessionCookie(res, user, { roleId: role.id, branchId: branch.id });
    req.log.info(
      { staffId: user.id, role: role.slug, branchId: branch.id },
      "Super Admin signed in as another job",
    );
    res.json({ ok: true });
  } catch (err) {
    req.log.error({ err }, "Failed to change job");
    res.status(500).json({ error: "Could not sign in as this job." });
  }
});

// Staff accounts management (Super Admin & Owner only)
router.get("/auth/users", async (req: Request, res: Response) => {
  try {
    const session = req.staff;
    if (!session || !session.canSwitchRoles) {
      res
        .status(403)
        .json({ error: "Only Owner or Super Admin can manage staff logins" });
      return;
    }
    const app = req.query.app === "desktop" ? "desktop" : "web";
    if (app === "desktop" && !session.canAccessAllBranches) {
      res
        .status(403)
        .json({ error: "Only a Super Admin can manage desktop logins." });
      return;
    }
    const [users, roles] = await Promise.all([
      db
        .select()
        .from(staffUsersTable)
        .where(eq(staffUsersTable.app, app))
        .orderBy(asc(staffUsersTable.id)),
      db.select().from(rolesTable),
    ]);
    const roleMap = new Map(roles.map((r) => [r.id, r]));
    // Branch owners only see staff accounts belonging to their own branch; Super Admin sees all
    const visibleUsers = session.canAccessAllBranches
      ? users
      : users.filter((u) => u.branchId === session.branchId);
    res.json(
      visibleUsers.map((u) => ({
        id: u.id,
        username: u.username,
        fullName: u.fullName,
        email: u.email,
        roleId: u.roleId,
        roleName: roleMap.get(u.roleId)?.name ?? "Unknown",
        roleSlug: roleMap.get(u.roleId)?.slug ?? "",
        branchId: u.branchId,
        isActive: u.isActive,
        lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
        createdAt: u.createdAt.toISOString(),
      })),
    );
  } catch (err) {
    req.log.error({ err }, "Failed to list staff users");
    res.status(500).json({ error: "Failed to load staff users" });
  }
});

const CreateUserSchema = z.object({
  username: z.string().trim().min(2, "Type a username with at least 2 letters."),
  fullName: z.string().trim().min(2, "Type the name."),
  email: z.string().nullable().optional(),
  password: Password,
  roleId: z.number().int(),
  branchId: z.number().int().nullable().optional(),
  app: z.enum(["web", "desktop"]).default("web"),
});

router.post("/auth/users", async (req: Request, res: Response) => {
  try {
    const session = req.staff;
    if (!session || !session.canSwitchRoles) {
      res
        .status(403)
        .json({ error: "Only Owner or Super Admin can create staff logins" });
      return;
    }
    const parsed = CreateUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ error: parsed.error.issues[0]?.message ?? "Invalid user" });
      return;
    }
    const { app } = parsed.data;
    const problem = await roleProblem(session, parsed.data.roleId, app);
    if (problem) {
      res.status(403).json({ error: problem });
      return;
    }
    const assignedBranchId = session.canAccessAllBranches
      ? (parsed.data.branchId ?? null)
      : session.branchId;
    if (app === "desktop" && !assignedBranchId) {
      res.status(400).json({ error: "Choose the branch." });
      return;
    }
    const [taken] = await db
      .select({ app: staffUsersTable.app })
      .from(staffUsersTable)
      .where(
        eq(staffUsersTable.username, parsed.data.username.toLowerCase()),
      );
    if (taken) {
      res.status(409).json({
        error: `That username is already used for a ${taken.app === "desktop" ? "desktop" : "website"} login. Choose another one.`,
      });
      return;
    }

    const [created] = await db
      .insert(staffUsersTable)
      .values({
        username: parsed.data.username.trim().toLowerCase(),
        fullName: parsed.data.fullName.trim(),
        email: parsed.data.email || null,
        passwordHash: hashPassword(parsed.data.password),
        roleId: parsed.data.roleId,
        branchId: assignedBranchId,
        app,
        isActive: true,
      })
      .returning();

    res.status(201).json({
      id: created.id,
      username: created.username,
      fullName: created.fullName,
      roleId: created.roleId,
      isActive: created.isActive,
    });
  } catch (err) {
    req.log.error({ err }, "Failed to create staff user");
    res
      .status(500)
      .json({
        error: "Failed to create staff user (username may already exist)",
      });
  }
});

const UpdateUserSchema = z.object({
  username: CreateUserSchema.shape.username.optional(),
  fullName: CreateUserSchema.shape.fullName.optional(),
  roleId: z.number().int().optional(),
  password: Password.optional(),
  isActive: z.boolean().optional(),
  branchId: z.number().int().nullable().optional(),
});

router.patch("/auth/users/:id", async (req: Request, res: Response) => {
  try {
    const session = req.staff;
    if (!session || !session.canSwitchRoles) {
      res
        .status(403)
        .json({ error: "Only Owner or Super Admin can update staff logins" });
      return;
    }
    const id = Number(req.params.id);
    const parsed = UpdateUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ error: parsed.error.issues[0]?.message ?? "Invalid update" });
      return;
    }
    const [target] = await db
      .select()
      .from(staffUsersTable)
      .where(eq(staffUsersTable.id, id));
    if (
      !target ||
      (!session.canAccessAllBranches && target.branchId !== session.branchId)
    ) {
      res.status(404).json({ error: "Staff user not found" });
      return;
    }
    // An owner may change their own password, but not other owners.
    const problem =
      (target.id === session.id
        ? null
        : await roleProblem(session, target.roleId, target.app)) ??
      (parsed.data.roleId === undefined || parsed.data.roleId === target.roleId
        ? null
        : await roleProblem(session, parsed.data.roleId, target.app));
    if (problem) {
      res.status(403).json({ error: problem });
      return;
    }
    if (
      target.id === session.id &&
      (parsed.data.isActive === false ||
        (parsed.data.roleId ?? target.roleId) !== target.roleId)
    ) {
      res
        .status(400)
        .json({
          error:
            "You cannot change your own role or switch off your own account.",
        });
      return;
    }
    const { username, fullName, roleId, branchId } = parsed.data;
    if (
      !session.canAccessAllBranches &&
      (username !== undefined || fullName !== undefined || branchId !== undefined)
    ) {
      res.status(403).json({
        error: "Only a Super Admin can change the name, username or branch of a login.",
      });
      return;
    }
    // Without a branch nobody but a Super Admin can open anything.
    if (
      session.canAccessAllBranches &&
      (branchId !== undefined || (roleId ?? target.roleId) !== target.roleId)
    ) {
      const [[role], [branch]] = await Promise.all([
        db.select().from(rolesTable).where(eq(rolesTable.id, roleId ?? target.roleId)),
        db
          .select()
          .from(branchesTable)
          .where(eq(branchesTable.id, (branchId === undefined ? target.branchId : branchId) ?? 0)),
      ]);
      if (role?.slug !== "super-admin" && !branch) {
        res.status(400).json({ error: "Choose the branch." });
        return;
      }
    }
    const newUsername = username?.toLowerCase();
    if (newUsername && newUsername !== target.username) {
      const [taken] = await db
        .select({ id: staffUsersTable.id })
        .from(staffUsersTable)
        .where(eq(staffUsersTable.username, newUsername));
      if (taken) {
        res.status(409).json({ error: "That username is already used. Choose another one." });
        return;
      }
    }
    const updates: Partial<typeof staffUsersTable.$inferInsert> = {
      username: newUsername,
      fullName,
      roleId,
      branchId,
    };
    if (parsed.data.password)
      updates.passwordHash = hashPassword(parsed.data.password);
    if (parsed.data.isActive !== undefined)
      updates.isActive = parsed.data.isActive;

    if (Object.values(updates).every((v) => v === undefined)) {
      res.status(400).json({ error: "Nothing to change." });
      return;
    }
    const [updated] = await db
      .update(staffUsersTable)
      .set(updates)
      .where(eq(staffUsersTable.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: "Staff user not found" });
      return;
    }
    if (updated.id === session.id && parsed.data.password)
      setSessionCookie(res, updated);
    res.json({
      id: updated.id,
      username: updated.username,
      roleId: updated.roleId,
      isActive: updated.isActive,
    });
  } catch (err) {
    req.log.error({ err }, "Failed to update staff user");
    res.status(500).json({ error: "Failed to update staff user" });
  }
});

/** The person is signed out at once. Orders and bills they made keep their name. */
router.delete("/auth/users/:id", async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (id === req.staff?.id) {
      res.status(400).json({ error: "You cannot delete your own login." });
      return;
    }
    const [gone] = await db
      .delete(staffUsersTable)
      .where(eq(staffUsersTable.id, id))
      .returning({ username: staffUsersTable.username });
    if (!gone) {
      res.status(404).json({ error: "This login was already deleted." });
      return;
    }
    req.log.info({ username: gone.username, by: req.staff?.username }, "Staff login deleted");
    res.json({ deleted: true });
  } catch (err) {
    req.log.error({ err }, "Failed to delete staff login");
    res.status(500).json({ error: "The login was not deleted. Please try again." });
  }
});

export default router;
