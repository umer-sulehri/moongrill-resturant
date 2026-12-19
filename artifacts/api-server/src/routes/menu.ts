import { Router, type IRouter, type Request, type Response } from "express";
import { eq, asc, inArray } from "drizzle-orm";
import {
  db,
  branchesTable,
  menuCategoriesTable,
  menuSubcategoriesTable,
  menuItemsTable,
  menuVariantsTable,
  addonGroupsTable,
  addonOptionsTable,
  menuItemAddonGroupsTable,
  branchMenuItemsTable,
} from "@workspace/db";
import {
  CreateCategoryBody,
  UpdateCategoryBody,
  UpdateCategoryParams,
  DeleteCategoryParams,
  CreateMenuItemBody,
  UpdateMenuItemBody,
  UpdateMenuItemParams,
  DeleteMenuItemParams,
  CreateAddonGroupBody,
  UpdateAddonGroupBody,
  UpdateAddonGroupParams,
  DeleteAddonGroupParams,
} from "@workspace/api-zod";
import { ensureSeeded } from "../lib/seed";

const router: IRouter = Router();

async function buildAdminMenuItems(categoryIdFilter?: number, searchFilter?: string) {
  const [items, variants, links, branchSettings] = await Promise.all([
    db.select().from(menuItemsTable).orderBy(asc(menuItemsTable.sortOrder), asc(menuItemsTable.id)),
    db.select().from(menuVariantsTable).orderBy(asc(menuVariantsTable.sortOrder), asc(menuVariantsTable.id)),
    db.select().from(menuItemAddonGroupsTable),
    db.select().from(branchMenuItemsTable),
  ]);

  const variantsByItem = new Map<number, typeof variants>();
  for (const v of variants) {
    const arr = variantsByItem.get(v.menuItemId) ?? [];
    arr.push(v);
    variantsByItem.set(v.menuItemId, arr);
  }

  const addonsByItem = new Map<number, number[]>();
  for (const l of links) {
    const arr = addonsByItem.get(l.menuItemId) ?? [];
    arr.push(l.addonGroupId);
    addonsByItem.set(l.menuItemId, arr);
  }

  const branchSettingsByItem = new Map<number, typeof branchSettings>();
  for (const bs of branchSettings) {
    const arr = branchSettingsByItem.get(bs.menuItemId) ?? [];
    arr.push(bs);
    branchSettingsByItem.set(bs.menuItemId, arr);
  }

  let filtered = items;
  if (categoryIdFilter !== undefined && !Number.isNaN(categoryIdFilter)) {
    filtered = filtered.filter((it) => it.categoryId === categoryIdFilter);
  }
  if (searchFilter && searchFilter.trim()) {
    const q = searchFilter.trim().toLowerCase();
    filtered = filtered.filter(
      (it) =>
        it.name.toLowerCase().includes(q) ||
        (it.description ?? "").toLowerCase().includes(q) ||
        (it.sku ?? "").toLowerCase().includes(q),
    );
  }

  return filtered.map((it) => ({
    ...it,
    variants: (variantsByItem.get(it.id) ?? []).map((v) => ({
      id: v.id,
      name: v.name,
      price: v.price,
      isAvailable: v.isAvailable,
      sortOrder: v.sortOrder,
    })),
    addonGroupIds: addonsByItem.get(it.id) ?? [],
    branchSettings: (branchSettingsByItem.get(it.id) ?? []).map((bs) => ({
      branchId: bs.branchId,
      isAvailable: bs.isAvailable,
      priceOverride: bs.priceOverride,
      dineInEnabled: bs.dineInEnabled,
      pickupEnabled: bs.pickupEnabled,
      deliveryEnabled: bs.deliveryEnabled,
    })),
  }));
}

// ── Public Branch-Specific Dynamic Menu ─────────────────────────────────────
router.get("/menu/public", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const branchId = Number(req.query.branchId);
    if (!branchId || Number.isNaN(branchId)) {
      res.status(400).json({ error: "branchId query parameter is required" });
      return;
    }

    const [branch] = await db
      .select()
      .from(branchesTable)
      .where(eq(branchesTable.id, branchId));

    if (!branch) {
      res.status(404).json({ error: "Branch not found" });
      return;
    }

    const [categories, subcategories, items, variants, addonGroups, addonOptions, itemAddonLinks, branchSettings] =
      await Promise.all([
        db
          .select()
          .from(menuCategoriesTable)
          .where(eq(menuCategoriesTable.isPublished, true))
          .orderBy(asc(menuCategoriesTable.sortOrder), asc(menuCategoriesTable.id)),
        db
          .select()
          .from(menuSubcategoriesTable)
          .where(eq(menuSubcategoriesTable.isPublished, true))
          .orderBy(asc(menuSubcategoriesTable.sortOrder), asc(menuSubcategoriesTable.id)),
        db
          .select()
          .from(menuItemsTable)
          .where(eq(menuItemsTable.isPublished, true))
          .orderBy(asc(menuItemsTable.sortOrder), asc(menuItemsTable.id)),
        db
          .select()
          .from(menuVariantsTable)
          .orderBy(asc(menuVariantsTable.sortOrder), asc(menuVariantsTable.id)),
        db.select().from(addonGroupsTable).orderBy(asc(addonGroupsTable.id)),
        db
          .select()
          .from(addonOptionsTable)
          .orderBy(asc(addonOptionsTable.sortOrder), asc(addonOptionsTable.id)),
        db.select().from(menuItemAddonGroupsTable),
        db
          .select()
          .from(branchMenuItemsTable)
          .where(eq(branchMenuItemsTable.branchId, branchId)),
      ]);

    const categoryMap = new Map(categories.map((c) => [c.id, c]));
    const branchSettingByItem = new Map(branchSettings.map((b) => [b.menuItemId, b]));

    const optionsByGroup = new Map<number, typeof addonOptions>();
    for (const opt of addonOptions) {
      if (!opt.isAvailable) continue;
      const arr = optionsByGroup.get(opt.addonGroupId) ?? [];
      arr.push(opt);
      optionsByGroup.set(opt.addonGroupId, arr);
    }

    const groupMap = new Map(
      addonGroups.map((g) => [
        g.id,
        {
          id: g.id,
          name: g.name,
          description: g.description,
          isRequired: g.isRequired,
          minSelect: g.minSelect,
          maxSelect: g.maxSelect,
          options: (optionsByGroup.get(g.id) ?? []).map((o) => ({
            id: o.id,
            name: o.name,
            price: o.price,
            isAvailable: o.isAvailable,
            sortOrder: o.sortOrder,
          })),
        },
      ]),
    );

    const variantsByItem = new Map<number, typeof variants>();
    for (const v of variants) {
      if (!v.isAvailable) continue;
      const arr = variantsByItem.get(v.menuItemId) ?? [];
      arr.push(v);
      variantsByItem.set(v.menuItemId, arr);
    }

    const groupIdsByItem = new Map<number, number[]>();
    for (const link of itemAddonLinks) {
      const arr = groupIdsByItem.get(link.menuItemId) ?? [];
      arr.push(link.addonGroupId);
      groupIdsByItem.set(link.menuItemId, arr);
    }

    const categoryIdParam = req.query.categoryId ? Number(req.query.categoryId) : undefined;
    const searchParam = typeof req.query.search === "string" ? req.query.search.trim().toLowerCase() : "";
    const serviceTypeParam = typeof req.query.serviceType === "string" ? req.query.serviceType : undefined;
    const featuredOnly = req.query.featuredOnly === "true";

    const customerItems = [];
    for (const it of items) {
      const cat = categoryMap.get(it.categoryId);
      if (!cat) continue;

      const bs = branchSettingByItem.get(it.id);
      // A sold-out dish stays on the menu, marked "Sold out", so guests know it exists.
      const dineInEnabled = bs ? bs.dineInEnabled : true;
      const pickupEnabled = bs ? bs.pickupEnabled : true;
      const deliveryEnabled = bs ? bs.deliveryEnabled : true;

      if (serviceTypeParam === "delivery" && !deliveryEnabled) continue;
      if (serviceTypeParam === "pickup" && !pickupEnabled) continue;
      if (serviceTypeParam === "dine_in" && !dineInEnabled) continue;
      if (categoryIdParam && it.categoryId !== categoryIdParam) continue;
      if (featuredOnly && !it.isFeatured) continue;
      if (
        searchParam &&
        !it.name.toLowerCase().includes(searchParam) &&
        !(it.description ?? "").toLowerCase().includes(searchParam) &&
        !cat.name.toLowerCase().includes(searchParam)
      ) {
        continue;
      }

      const resolvedPrice = bs?.priceOverride ?? it.basePrice;
      const itemGroups = (groupIdsByItem.get(it.id) ?? [])
        .map((gid) => groupMap.get(gid))
        .filter((g): g is NonNullable<typeof g> => Boolean(g));

      customerItems.push({
        id: it.id,
        categoryId: it.categoryId,
        subcategoryId: it.subcategoryId,
        categoryName: cat.name,
        name: it.name,
        slug: it.slug,
        description: it.description,
        imageUrl: it.imageUrl,
        price: resolvedPrice,
        compareAtPrice: it.compareAtPrice,
        isAvailable: bs ? bs.isAvailable : true,
        isFeatured: it.isFeatured,
        isPopular: it.isPopular,
        isNew: it.isNew,
        prepTimeMinutes: it.prepTimeMinutes,
        kitchenStation: it.kitchenStation,
        dietaryTags: it.dietaryTags ?? [],
        allergens: it.allergens ?? [],
        dineInEnabled,
        pickupEnabled,
        deliveryEnabled,
        variants: (variantsByItem.get(it.id) ?? []).map((v) => ({
          id: v.id,
          name: v.name,
          price: v.price,
          isAvailable: v.isAvailable,
          sortOrder: v.sortOrder,
        })),
        addonGroups: itemGroups,
      });
    }

    res.json({
      branch,
      categories,
      subcategories,
      items: customerItems,
    });
  } catch (err) {
    req.log.error({ err }, "Failed to fetch branch menu");
    res.status(500).json({ error: "Failed to load branch menu" });
  }
});

// ── Categories CRUD ─────────────────────────────────────────────────────────
router.get("/menu/categories", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const cats = await db
      .select()
      .from(menuCategoriesTable)
      .orderBy(asc(menuCategoriesTable.sortOrder), asc(menuCategoriesTable.id));
    res.json(cats);
  } catch (err) {
    req.log.error({ err }, "Failed to list categories");
    res.status(500).json({ error: "Failed to load categories" });
  }
});

router.post("/menu/categories", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const parsed = CreateCategoryBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid category" });
      return;
    }
    const existingCats = await db.select().from(menuCategoriesTable);
    const trimmedName = parsed.data.name.trim();
    const trimmedSlug = parsed.data.slug.trim().toLowerCase();
    if (
      existingCats.some(
        (c) =>
          c.name.trim().toLowerCase() === trimmedName.toLowerCase() ||
          c.slug.trim().toLowerCase() === trimmedSlug,
      )
    ) {
      res.status(409).json({ error: `Category "${trimmedName}" already exists. Duplicate categories are not allowed.` });
      return;
    }
    const [created] = await db
      .insert(menuCategoriesTable)
      .values({
        name: trimmedName,
        slug: trimmedSlug,
        description: parsed.data.description ?? null,
        imageUrl: parsed.data.imageUrl ?? null,
        sortOrder: parsed.data.sortOrder ?? 0,
        isPublished: parsed.data.isPublished ?? true,
      })
      .returning();
    res.status(201).json(created);
  } catch (err) {
    req.log.error({ err }, "Failed to create category");
    res.status(500).json({ error: "Failed to create category" });
  }
});

router.patch("/menu/categories/:id", async (req: Request, res: Response) => {
  try {
    const params = UpdateCategoryParams.safeParse({ id: Number(req.params.id) });
    if (!params.success) {
      res.status(400).json({ error: "Invalid category ID" });
      return;
    }
    const parsed = UpdateCategoryBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid category update" });
      return;
    }
    const [updated] = await db
      .update(menuCategoriesTable)
      .set(parsed.data)
      .where(eq(menuCategoriesTable.id, params.data.id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: "Category not found" });
      return;
    }
    res.json(updated);
  } catch (err) {
    req.log.error({ err }, "Failed to update category");
    res.status(500).json({ error: "Failed to update category" });
  }
});

router.delete("/menu/categories/:id", async (req: Request, res: Response) => {
  try {
    const params = DeleteCategoryParams.safeParse({ id: Number(req.params.id) });
    if (!params.success) {
      res.status(400).json({ error: "Invalid category ID" });
      return;
    }
    await db.delete(menuCategoriesTable).where(eq(menuCategoriesTable.id, params.data.id));
    res.json({ deleted: true });
  } catch (err) {
    req.log.error({ err }, "Failed to delete category");
    res.status(500).json({ error: "Failed to delete category" });
  }
});

// ── Subcategories CRUD ──────────────────────────────────────────────────────
router.get("/menu/subcategories", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const categoryId = req.query.categoryId ? Number(req.query.categoryId) : undefined;
    const rows = await db
      .select()
      .from(menuSubcategoriesTable)
      .where(categoryId ? eq(menuSubcategoriesTable.categoryId, categoryId) : undefined)
      .orderBy(asc(menuSubcategoriesTable.sortOrder), asc(menuSubcategoriesTable.id));
    res.json(rows);
  } catch (err) {
    req.log.error({ err }, "Failed to list subcategories");
    res.status(500).json({ error: "Failed to list subcategories" });
  }
});

router.post("/menu/subcategories", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const b = req.body;
    const name = String(b.name || "").trim();
    const categoryId = Number(b.categoryId);
    if (!name || !categoryId) {
      res.status(400).json({ error: "categoryId and name are required" });
      return;
    }
    const slug = String(b.slug || name.toLowerCase().replace(/[^a-z0-9]+/g, "-"));
    const [created] = await db
      .insert(menuSubcategoriesTable)
      .values({
        categoryId,
        name,
        slug,
        description: b.description ?? null,
        sortOrder: Number(b.sortOrder ?? 0),
        isPublished: b.isPublished ?? true,
      })
      .returning();
    res.status(201).json(created);
  } catch (err) {
    req.log.error({ err }, "Failed to create subcategory");
    res.status(400).json({ error: (err as Error).message });
  }
});

router.patch("/menu/subcategories/:id", async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const b = req.body;
    const updates: Record<string, unknown> = {};
    if (b.categoryId !== undefined) updates.categoryId = Number(b.categoryId);
    if (b.name !== undefined) updates.name = b.name;
    if (b.slug !== undefined) updates.slug = b.slug;
    if (b.description !== undefined) updates.description = b.description;
    if (b.sortOrder !== undefined) updates.sortOrder = Number(b.sortOrder);
    if (b.isPublished !== undefined) updates.isPublished = Boolean(b.isPublished);
    const [updated] = await db
      .update(menuSubcategoriesTable)
      .set(updates)
      .where(eq(menuSubcategoriesTable.id, id))
      .returning();
    if (!updated) { res.status(404).json({ error: "Subcategory not found" }); return; }
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.delete("/menu/subcategories/:id", async (req: Request, res: Response) => {
  try {
    await db.delete(menuSubcategoriesTable).where(eq(menuSubcategoriesTable.id, Number(req.params.id)));
    res.json({ deleted: true });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// ── Menu Items CRUD ─────────────────────────────────────────────────────────
router.get("/menu/items", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const categoryId = req.query.categoryId ? Number(req.query.categoryId) : undefined;
    const search = typeof req.query.search === "string" ? req.query.search : undefined;
    const result = await buildAdminMenuItems(categoryId, search);
    res.json(result);
  } catch (err) {
    req.log.error({ err }, "Failed to list menu items");
    res.status(500).json({ error: "Failed to list menu items" });
  }
});

router.post("/menu/items", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const parsed = CreateMenuItemBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid menu item" });
      return;
    }
    const d = parsed.data;
    const [created] = await db
      .insert(menuItemsTable)
      .values({
        categoryId: d.categoryId,
        subcategoryId: req.body.subcategoryId ? Number(req.body.subcategoryId) : null,
        name: d.name,
        slug: d.slug,
        sku: d.sku ?? null,
        description: d.description ?? null,
        imageUrl: d.imageUrl ?? null,
        basePrice: d.basePrice,
        compareAtPrice: d.compareAtPrice ?? null,
        isPublished: d.isPublished ?? true,
        isFeatured: d.isFeatured ?? false,
        isPopular: d.isPopular ?? false,
        isNew: d.isNew ?? false,
        prepTimeMinutes: d.prepTimeMinutes ?? 20,
        kitchenStation: d.kitchenStation ?? "Main Kitchen",
        dietaryTags: d.dietaryTags ?? [],
        allergens: d.allergens ?? [],
        sortOrder: d.sortOrder ?? 0,
      })
      .returning();

    if (d.variants && d.variants.length > 0) {
      await db.insert(menuVariantsTable).values(
        d.variants.map((v, idx) => ({
          menuItemId: created.id,
          name: v.name,
          price: v.price,
          isAvailable: v.isAvailable ?? true,
          sortOrder: v.sortOrder ?? idx,
        })),
      );
    }

    if (d.addonGroupIds && d.addonGroupIds.length > 0) {
      await db.insert(menuItemAddonGroupsTable).values(
        d.addonGroupIds.map((gid) => ({
          menuItemId: created.id,
          addonGroupId: gid,
        })),
      );
    }

    if (d.branchSettings && d.branchSettings.length > 0) {
      await db.insert(branchMenuItemsTable).values(
        d.branchSettings.map((bs) => ({
          branchId: bs.branchId,
          menuItemId: created.id,
          isAvailable: bs.isAvailable,
          priceOverride: bs.priceOverride ?? null,
          dineInEnabled: bs.dineInEnabled,
          pickupEnabled: bs.pickupEnabled,
          deliveryEnabled: bs.deliveryEnabled,
        })),
      );
    } else {
      const branches = await db.select({ id: branchesTable.id }).from(branchesTable);
      if (branches.length > 0) {
        await db.insert(branchMenuItemsTable).values(
          branches.map((b) => ({
            branchId: b.id,
            menuItemId: created.id,
            isAvailable: true,
            priceOverride: null,
            dineInEnabled: true,
            pickupEnabled: true,
            deliveryEnabled: true,
          })),
        );
      }
    }

    const all = await buildAdminMenuItems();
    const full = all.find((x) => x.id === created.id);
    res.status(201).json(full);
  } catch (err) {
    req.log.error({ err }, "Failed to create menu item");
    res.status(500).json({ error: "Failed to create menu item" });
  }
});

router.patch("/menu/items/:id", async (req: Request, res: Response) => {
  try {
    const params = UpdateMenuItemParams.safeParse({ id: Number(req.params.id) });
    if (!params.success) {
      res.status(400).json({ error: "Invalid menu item ID" });
      return;
    }
    const parsed = UpdateMenuItemBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid menu item update" });
      return;
    }
    const d = parsed.data;
    const itemId = params.data.id;

    const itemUpdates: Record<string, unknown> = {};
    if (d.categoryId !== undefined) itemUpdates.categoryId = d.categoryId;
    if (d.name !== undefined) itemUpdates.name = d.name;
    if (d.slug !== undefined) itemUpdates.slug = d.slug;
    if (d.sku !== undefined) itemUpdates.sku = d.sku;
    if (d.description !== undefined) itemUpdates.description = d.description;
    if (d.imageUrl !== undefined) itemUpdates.imageUrl = d.imageUrl;
    if (d.basePrice !== undefined) itemUpdates.basePrice = d.basePrice;
    if (d.compareAtPrice !== undefined) itemUpdates.compareAtPrice = d.compareAtPrice;
    if (d.isPublished !== undefined) itemUpdates.isPublished = d.isPublished;
    if (d.isFeatured !== undefined) itemUpdates.isFeatured = d.isFeatured;
    if (d.isPopular !== undefined) itemUpdates.isPopular = d.isPopular;
    if (d.isNew !== undefined) itemUpdates.isNew = d.isNew;
    if (d.prepTimeMinutes !== undefined) itemUpdates.prepTimeMinutes = d.prepTimeMinutes;
    if (d.kitchenStation !== undefined) itemUpdates.kitchenStation = d.kitchenStation;
    if (d.dietaryTags !== undefined) itemUpdates.dietaryTags = d.dietaryTags;
    if (d.allergens !== undefined) itemUpdates.allergens = d.allergens;
    if (d.sortOrder !== undefined) itemUpdates.sortOrder = d.sortOrder;
    if (req.body.subcategoryId !== undefined) {
      itemUpdates.subcategoryId = req.body.subcategoryId ? Number(req.body.subcategoryId) : null;
    }

    if (Object.keys(itemUpdates).length > 0) {
      const [updated] = await db
        .update(menuItemsTable)
        .set(itemUpdates)
        .where(eq(menuItemsTable.id, itemId))
        .returning();
      if (!updated) {
        res.status(404).json({ error: "Menu item not found" });
        return;
      }
    }

    if (d.variants !== undefined) {
      await db.delete(menuVariantsTable).where(eq(menuVariantsTable.menuItemId, itemId));
      if (d.variants.length > 0) {
        await db.insert(menuVariantsTable).values(
          d.variants.map((v, idx) => ({
            menuItemId: itemId,
            name: v.name,
            price: v.price,
            isAvailable: v.isAvailable ?? true,
            sortOrder: v.sortOrder ?? idx,
          })),
        );
      }
    }

    if (d.addonGroupIds !== undefined) {
      await db.delete(menuItemAddonGroupsTable).where(eq(menuItemAddonGroupsTable.menuItemId, itemId));
      if (d.addonGroupIds.length > 0) {
        await db.insert(menuItemAddonGroupsTable).values(
          d.addonGroupIds.map((gid) => ({
            menuItemId: itemId,
            addonGroupId: gid,
          })),
        );
      }
    }

    if (d.branchSettings !== undefined) {
      await db.delete(branchMenuItemsTable).where(eq(branchMenuItemsTable.menuItemId, itemId));
      if (d.branchSettings.length > 0) {
        await db.insert(branchMenuItemsTable).values(
          d.branchSettings.map((bs) => ({
            branchId: bs.branchId,
            menuItemId: itemId,
            isAvailable: bs.isAvailable,
            priceOverride: bs.priceOverride ?? null,
            dineInEnabled: bs.dineInEnabled,
            pickupEnabled: bs.pickupEnabled,
            deliveryEnabled: bs.deliveryEnabled,
          })),
        );
      }
    }

    const all = await buildAdminMenuItems();
    const full = all.find((x) => x.id === itemId);
    res.json(full);
  } catch (err) {
    req.log.error({ err }, "Failed to update menu item");
    res.status(500).json({ error: "Failed to update menu item" });
  }
});

router.delete("/menu/items/:id", async (req: Request, res: Response) => {
  try {
    const params = DeleteMenuItemParams.safeParse({ id: Number(req.params.id) });
    if (!params.success) {
      res.status(400).json({ error: "Invalid menu item ID" });
      return;
    }
    await db.delete(menuItemsTable).where(eq(menuItemsTable.id, params.data.id));
    res.json({ deleted: true });
  } catch (err) {
    req.log.error({ err }, "Failed to delete menu item");
    res.status(500).json({ error: "Failed to delete menu item" });
  }
});

// ── Add-on Groups CRUD ──────────────────────────────────────────────────────
router.get("/menu/addon-groups", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const [groups, options] = await Promise.all([
      db.select().from(addonGroupsTable).orderBy(asc(addonGroupsTable.id)),
      db.select().from(addonOptionsTable).orderBy(asc(addonOptionsTable.sortOrder), asc(addonOptionsTable.id)),
    ]);
    const optsByGroup = new Map<number, typeof options>();
    for (const o of options) {
      const arr = optsByGroup.get(o.addonGroupId) ?? [];
      arr.push(o);
      optsByGroup.set(o.addonGroupId, arr);
    }
    res.json(
      groups.map((g) => ({
        ...g,
        options: (optsByGroup.get(g.id) ?? []).map((o) => ({
          id: o.id,
          name: o.name,
          price: o.price,
          isAvailable: o.isAvailable,
          sortOrder: o.sortOrder,
        })),
      })),
    );
  } catch (err) {
    req.log.error({ err }, "Failed to list addon groups");
    res.status(500).json({ error: "Failed to list add-on groups" });
  }
});

router.post("/menu/addon-groups", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const parsed = CreateAddonGroupBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid add-on group" });
      return;
    }
    const d = parsed.data;
    const [group] = await db
      .insert(addonGroupsTable)
      .values({
        name: d.name,
        groupType: req.body.groupType === "modifier" ? "modifier" : "addon",
        description: d.description ?? null,
        isRequired: d.isRequired,
        minSelect: d.minSelect,
        maxSelect: d.maxSelect,
      })
      .returning();

    const options =
      d.options.length > 0
        ? await db
            .insert(addonOptionsTable)
            .values(
              d.options.map((o, idx) => ({
                addonGroupId: group.id,
                name: o.name,
                price: o.price,
                isAvailable: o.isAvailable ?? true,
                sortOrder: o.sortOrder ?? idx,
              })),
            )
            .returning()
        : [];

    res.status(201).json({ ...group, options });
  } catch (err) {
    req.log.error({ err }, "Failed to create addon group");
    res.status(500).json({ error: "Failed to create add-on group" });
  }
});

router.patch("/menu/addon-groups/:id", async (req: Request, res: Response) => {
  try {
    const params = UpdateAddonGroupParams.safeParse({ id: Number(req.params.id) });
    if (!params.success) {
      res.status(400).json({ error: "Invalid add-on group ID" });
      return;
    }
    const parsed = UpdateAddonGroupBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid add-on group update" });
      return;
    }
    const d = parsed.data;
    const updates: Record<string, unknown> = {};
    if (d.name !== undefined) updates.name = d.name;
    if (d.description !== undefined) updates.description = d.description;
    if (d.isRequired !== undefined) updates.isRequired = d.isRequired;
    if (d.minSelect !== undefined) updates.minSelect = d.minSelect;
    if (d.maxSelect !== undefined) updates.maxSelect = d.maxSelect;
    if (req.body.groupType !== undefined) updates.groupType = req.body.groupType === "modifier" ? "modifier" : "addon";

    let group;
    if (Object.keys(updates).length > 0) {
      [group] = await db
        .update(addonGroupsTable)
        .set(updates)
        .where(eq(addonGroupsTable.id, params.data.id))
        .returning();
    } else {
      [group] = await db
        .select()
        .from(addonGroupsTable)
        .where(eq(addonGroupsTable.id, params.data.id));
    }

    if (!group) {
      res.status(404).json({ error: "Add-on group not found" });
      return;
    }

    if (d.options !== undefined) {
      await db.delete(addonOptionsTable).where(eq(addonOptionsTable.addonGroupId, group.id));
      if (d.options.length > 0) {
        await db.insert(addonOptionsTable).values(
          d.options.map((o, idx) => ({
            addonGroupId: group.id,
            name: o.name,
            price: o.price,
            isAvailable: o.isAvailable ?? true,
            sortOrder: o.sortOrder ?? idx,
          })),
        );
      }
    }

    const options = await db
      .select()
      .from(addonOptionsTable)
      .where(inArray(addonOptionsTable.addonGroupId, [group.id]))
      .orderBy(asc(addonOptionsTable.sortOrder));

    res.json({ ...group, options });
  } catch (err) {
    req.log.error({ err }, "Failed to update addon group");
    res.status(500).json({ error: "Failed to update add-on group" });
  }
});

router.delete("/menu/addon-groups/:id", async (req: Request, res: Response) => {
  try {
    const params = DeleteAddonGroupParams.safeParse({ id: Number(req.params.id) });
    if (!params.success) {
      res.status(400).json({ error: "Invalid add-on group ID" });
      return;
    }
    await db.delete(addonGroupsTable).where(eq(addonGroupsTable.id, params.data.id));
    res.json({ deleted: true });
  } catch (err) {
    req.log.error({ err }, "Failed to delete addon group");
    res.status(500).json({ error: "Failed to delete add-on group" });
  }
});

export default router;
