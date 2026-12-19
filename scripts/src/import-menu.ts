/**
 * Adds the real Moon Grill menu to the database. Safe to run again: a dish that is
 * already there (matched by its FM code) is left alone, so edits made in the admin stay.
 *
 *   pnpm import-menu            add missing dishes
 *   pnpm import-menu --dry-run  show what would change, save nothing
 */
import { and, eq, inArray, notInArray } from "drizzle-orm";
import {
  db,
  pool,
  branchesTable,
  branchMenuItemsTable,
  addonGroupsTable,
  menuCategoriesTable,
  menuItemAddonGroupsTable,
  menuItemsTable,
  menuSubcategoriesTable,
  menuVariantsTable,
  websiteSettingsTable,
} from "@workspace/db";
import { MENU, PHOTOS, SAMPLE_CATEGORIES, SAMPLE_TO_CODE, SAMPLE_TO_HIDE, type Dish, type Price } from "./data/menu.ts";

const dryRun = process.argv.includes("--dry-run");
class DryRun extends Error {}

const slugify = (s: string) =>
  s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function pricesOf(dish: Dish): Price[] {
  return dish.length === 3 ? [["", dish[1], dish[2]]] : dish[1];
}

async function main() {
  const count = { added: 0, updated: 0, kept: 0, hidden: 0 };

  await db.transaction(async (tx) => {
    const branches = await tx.select().from(branchesTable);
    if (branches.length === 0) throw new Error("No branches yet. Start the API once, then run this again.");

    const existing = await tx.select().from(menuItemsTable);
    const codeOwner = new Map<string, (typeof existing)[number]>();
    for (const item of existing)
      for (const code of (item.sku ?? "").split(/[,\s]+/)) if (code) codeOwner.set(code, item);
    const sampleByCode = new Map(Object.entries(SAMPLE_TO_CODE).map(([slug, code]) => [code, slug]));
    const bySlug = new Map(existing.map((i) => [i.slug, i]));

    for (const [c, cat] of MENU.entries()) {
      await tx
        .insert(menuCategoriesTable)
        .values({ name: cat.name, slug: cat.slug, imageUrl: cat.image, sortOrder: c + 1, isPublished: cat.published ?? true })
        .onConflictDoNothing({ target: menuCategoriesTable.slug });
      const [category] = await tx.select().from(menuCategoriesTable).where(eq(menuCategoriesTable.slug, cat.slug));

      let order = 0;
      for (const [s, section] of cat.sections.entries()) {
        const subSlug = `${cat.slug}-${slugify(section.name)}`;
        await tx
          .insert(menuSubcategoriesTable)
          .values({ categoryId: category.id, name: section.name, slug: subSlug, sortOrder: s + 1 })
          .onConflictDoNothing({ target: menuSubcategoriesTable.slug });
        const [sub] = await tx.select().from(menuSubcategoriesTable).where(eq(menuSubcategoriesTable.slug, subSlug));

        for (const dish of section.dishes) {
          order += 1;
          const name = dish[0];
          const prices = pricesOf(dish);
          const codes = prices.map((p) => p[1]);
          if (codes.some((code) => codeOwner.has(code))) {
            count.kept += 1;
            continue;
          }

          const values = {
            categoryId: category.id,
            subcategoryId: sub.id,
            name,
            imageUrl: PHOTOS[codes[0]] ?? null,
            sku: codes.join(", "),
            basePrice: Math.min(...prices.map((p) => p[2])),
            compareAtPrice: null,
            isPublished: cat.published ?? true,
            isFeatured: name.startsWith("Moon Special"),
            isPopular: false,
            isNew: false,
            prepTimeMinutes: section.prep ?? 20,
            kitchenStation: section.station ?? cat.station,
            sortOrder: order,
          };

          const sample = bySlug.get(sampleByCode.get(codes[0]) ?? "");
          let itemId: number;
          if (sample) {
            // The old sample text described a different recipe or size, so it is cleared too.
            await tx
              .update(menuItemsTable)
              .set({ ...values, description: null, slug: slugify(name) })
              .where(eq(menuItemsTable.id, sample.id));
            await tx.delete(menuVariantsTable).where(eq(menuVariantsTable.menuItemId, sample.id));
            await tx
              .update(branchMenuItemsTable)
              .set({ priceOverride: null })
              .where(eq(branchMenuItemsTable.menuItemId, sample.id));
            // Paid sample add-ons have made-up prices. Only the free spice choice stays.
            const paid = await tx
              .select({ id: addonGroupsTable.id })
              .from(addonGroupsTable)
              .where(notInArray(addonGroupsTable.name, ["Spice Preference"]));
            if (paid.length)
              await tx.delete(menuItemAddonGroupsTable).where(
                and(
                  eq(menuItemAddonGroupsTable.menuItemId, sample.id),
                  inArray(menuItemAddonGroupsTable.addonGroupId, paid.map((g) => g.id)),
                ),
              );
            itemId = sample.id;
            count.updated += 1;
          } else {
            const [created] = await tx
              .insert(menuItemsTable)
              .values({ ...values, slug: slugify(name), description: null })
              .returning({ id: menuItemsTable.id });
            itemId = created.id;
            const dineInOnly = section.dineInOnly?.includes(name) ?? false;
            await tx.insert(branchMenuItemsTable).values(
              branches.map((b) => ({
                branchId: b.id,
                menuItemId: itemId,
                pickupEnabled: !dineInOnly,
                deliveryEnabled: !dineInOnly,
              })),
            );
            count.added += 1;
          }
          if (dish.length === 2)
            await tx.insert(menuVariantsTable).values(
              prices.map(([label, , price], i) => ({ menuItemId: itemId, name: label, price, sortOrder: i + 1 })),
            );
        }
      }
    }

    // Samples are only touched once: on the run that actually brings the real menu in.
    if (count.added > 0) {
      const hidden = await tx
        .update(menuItemsTable)
        .set({ isPublished: false, isFeatured: false })
        .where(and(inArray(menuItemsTable.slug, SAMPLE_TO_HIDE), eq(menuItemsTable.isPublished, true)))
        .returning({ id: menuItemsTable.id });
      count.hidden = hidden.length;

      const used = await tx
        .selectDistinct({ id: menuItemsTable.categoryId })
        .from(menuItemsTable)
        .where(eq(menuItemsTable.isPublished, true));
      await tx
        .update(menuCategoriesTable)
        .set({ isPublished: false, sortOrder: 99 })
        .where(
          and(
            inArray(menuCategoriesTable.slug, SAMPLE_CATEGORIES),
            notInArray(menuCategoriesTable.id, used.map((u) => u.id)),
          ),
        );

      // The homepage advertised a sample dish that is not on the real menu.
      await tx
        .update(websiteSettingsTable)
        .set({
          specialDishTitle: "Moon Special Mutton Karahi",
          specialDishDescription: "Our house special mutton karahi. Order a half, or a full to share with the family.",
          specialDishPrice: 2250,
          specialDishOriginalPrice: null,
        })
        .where(eq(websiteSettingsTable.specialDishTitle, "Mutton Patyala Karahi"));
    }

    if (dryRun) throw new DryRun();
  }).catch((err) => {
    if (!(err instanceof DryRun)) throw err;
  });

  console.log(
    `${dryRun ? "[dry run, nothing saved] " : ""}Menu: ${count.added} added, ${count.updated} sample dishes updated, ` +
      `${count.hidden} sample dishes hidden, ${count.kept} already there.`,
  );
}

main()
  .catch((err) => {
    console.error("Menu import failed, nothing was saved:", err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
