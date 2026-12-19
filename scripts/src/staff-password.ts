/**
 * Sets a new password for a staff login and shows it once.
 *
 *   pnpm staff-password superadmin     new password for one person
 *   pnpm staff-password --all          new passwords for everyone
 *
 * If "superadmin" does not exist yet (a brand new database), it is created.
 */
import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { db, pool, rolesTable, staffUsersTable } from "@workspace/db";

// Same format as artifacts/api-server/src/lib/session.ts
function hashPassword(password: string) {
  const salt = crypto.randomBytes(16).toString("hex");
  return `${salt}:${crypto.scryptSync(password, salt, 64).toString("hex")}`;
}

function newPassword() {
  const letters = "abcdefghjkmnpqrstuvwxyz23456789";
  const part = () => Array.from({ length: 4 }, () => letters[crypto.randomInt(letters.length)]).join("");
  return `${part()}-${part()}-${part()}`;
}

async function main() {
  const target = process.argv[2]?.trim().toLowerCase();
  if (!target) throw new Error("Say whose password to change, for example: pnpm staff-password superadmin");

  if (target === "superadmin" || target === "--all") {
    const [existing] = await db.select().from(staffUsersTable).where(eq(staffUsersTable.username, "superadmin"));
    if (!existing) {
      const [role] = await db.select().from(rolesTable).where(eq(rolesTable.slug, "super-admin"));
      if (!role) throw new Error("Start the app and open the website once first, then run this again.");
      await db.insert(staffUsersTable).values({
        username: "superadmin",
        fullName: "Super Admin",
        passwordHash: hashPassword(newPassword()),
        roleId: role.id,
      });
    }
  }

  const users = (await db.select().from(staffUsersTable)).filter((u) => target === "--all" || u.username === target);
  if (!users.length) throw new Error(`There is no staff login called "${target}".`);

  console.log("\nNew passwords. Write them down now, they are not shown again:\n");
  for (const user of users) {
    const password = newPassword();
    await db
      .update(staffUsersTable)
      .set({ passwordHash: hashPassword(password) })
      .where(eq(staffUsersTable.id, user.id));
    console.log(`  ${user.username.padEnd(20)} ${password}`);
  }
  console.log("");
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
