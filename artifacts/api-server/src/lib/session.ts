import crypto from "node:crypto";
import type { Request, Response } from "express";
import { eq } from "drizzle-orm";
import { db, rolesTable, staffUsersTable } from "@workspace/db";
import { logger } from "./logger";

const COOKIE_NAME = "mg_staff_session";
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const isProduction = process.env.NODE_ENV === "production";

const secret = (() => {
  const fromEnv = process.env.SESSION_SECRET;
  if (fromEnv && fromEnv.length >= 32) return fromEnv;
  if (isProduction)
    throw new Error(
      "SESSION_SECRET must be set to at least 32 characters in production.",
    );
  logger.warn(
    "SESSION_SECRET is not set: using a temporary one, so staff are signed out on every restart.",
  );
  return crypto.randomBytes(32).toString("hex");
})();

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  return `${salt}:${crypto.scryptSync(password, salt, 64).toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  const target = Buffer.from(hash, "hex");
  return (
    candidate.length === target.length &&
    crypto.timingSafeEqual(candidate, target)
  );
}

const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

/** Fingerprints of the sample passwords that were published with the first version of this code. */
const PUBLISHED_PASSWORDS = new Set([
  "04b4b063c2038952abec8e274f99a6b9a964642d3cf5e98707aae82148f29f05",
  "62fbb63e0bf4a129d54a03f36abd5c053f2bf0ef01ed0a2b50c282ba899d8404",
  "723741774c6c6b940371654d496bac40efcf93156d702bb18c911ccb1dc2fc6d",
  "f3cdf766bd8256fded84ed1590ab9bbc192ee1e930bd86b450905dfa09d31105",
  "8fff2314d33629f99fee15951c8cdfc7ed3aaba6b0eeccf7c0c214acdd61bb93",
  "cbc4b84e916b23a4b5eab7314935287a4dcfddd78434ca04a329a3b9f848bb16",
  "cc20d259bfdfe0c860395901b914e56bf8b9e290ed5f455e6a75afad044620e1",
  "2e0dd881fee196391bf5792c713e5586e542e7e067b6ba83978ff9dbe805dff3",
  "b03d0eb2e3522d486d2347d5b2d55ea2f90cff667ed4f0c494ca3ef1a90cb88f",
]);
export const isPublishedPassword = (password: string) =>
  PUBLISHED_PASSWORDS.has(sha(password));

const sign = (payload: string) =>
  crypto.createHmac("sha256", secret).update(payload).digest("base64url");

/** Changing a password changes this value, which signs that person out everywhere. */
const passwordVersion = (passwordHash: string) =>
  sha(passwordHash).slice(0, 16);

/** The job a Super Admin has signed in as. */
type ActAs = { roleId: number; branchId: number };

/** The desktop app adds its name to every request; a browser does not. */
export const requestApp = (req: Request) =>
  /MoonGrillDesktop\//.test(req.headers["user-agent"] ?? "")
    ? "desktop"
    : "web";

export function setSessionCookie(
  res: Response,
  user: { id: number; passwordHash: string },
  as?: ActAs,
) {
  const payload = Buffer.from(
    JSON.stringify({
      uid: user.id,
      iat: Date.now(),
      v: passwordVersion(user.passwordHash),
      as,
    }),
  ).toString("base64url");
  res.cookie(COOKIE_NAME, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProduction,
    path: "/",
    maxAge: MAX_AGE_MS,
  });
}

export const clearSessionCookie = (res: Response) =>
  res.clearCookie(COOKIE_NAME, { path: "/" });

function readToken(
  req: Request,
): { uid: number; v: string; as?: ActAs } | null {
  const raw = (req.headers.cookie ?? "")
    .split(";")
    .map((p) => p.trim())
    .find((p) => p.startsWith(`${COOKIE_NAME}=`))
    ?.slice(COOKIE_NAME.length + 1);
  const [payload, sig] = (raw ?? "").split(".");
  if (!payload || !sig) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(sig);
  if (
    given.length !== expected.length ||
    !crypto.timingSafeEqual(given, expected)
  )
    return null;
  try {
    const p = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (
      typeof p?.uid !== "number" ||
      typeof p?.iat !== "number" ||
      Date.now() - p.iat > MAX_AGE_MS
    )
      return null;
    return { uid: p.uid, v: String(p.v), as: p.as };
  } catch {
    return null;
  }
}

type StaffUser = typeof staffUsersTable.$inferSelect;
type Role = typeof rolesTable.$inferSelect;

export function describeStaff(user: StaffUser, role: Role) {
  const isSuperAdmin = role.slug === "super-admin";
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    email: user.email,
    branchId: isSuperAdmin ? null : user.branchId,
    roleId: role.id,
    roleSlug: role.slug,
    roleName: role.name,
    permissions: role.permissions,
    canSwitchRoles: isSuperAdmin || role.slug === "owner",
    canAccessAllBranches: isSuperAdmin,
    /** A Super Admin who has signed in as another job. They have only that job's rights until they go back. */
    actingAs: false,
  };
}
export type Staff = ReturnType<typeof describeStaff>;

export async function getStaff(req: Request): Promise<Staff | null> {
  const token = readToken(req);
  if (!token) return null;
  const [row] = await db
    .select({ user: staffUsersTable, role: rolesTable })
    .from(staffUsersTable)
    .innerJoin(rolesTable, eq(rolesTable.id, staffUsersTable.roleId))
    .where(eq(staffUsersTable.id, token.uid));
  if (!row?.user.isActive || passwordVersion(row.user.passwordHash) !== token.v)
    return null;
  if (row.user.app !== requestApp(req)) return null;
  if (token.as && row.role.slug === "super-admin") {
    const [role] = await db
      .select()
      .from(rolesTable)
      .where(eq(rolesTable.id, token.as.roleId));
    if (!role || role.slug === "super-admin") return null;
    // The name keeps saying who it really is, so every record they make shows it.
    return {
      ...describeStaff(
        {
          ...row.user,
          fullName: `${row.user.fullName} (as ${role.name})`,
          branchId: token.as.branchId,
        },
        role,
      ),
      actingAs: true,
    };
  }
  return describeStaff(row.user, row.role);
}

export function can(
  staff: Staff | null | undefined,
  ...anyOf: string[]
): boolean {
  if (!staff) return false;
  if (staff.canSwitchRoles) return true;
  return anyOf.some((p) => staff.permissions.includes(p));
}
