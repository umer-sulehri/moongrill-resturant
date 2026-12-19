import { and, eq, inArray } from "drizzle-orm";
import {
  db,
  addonGroupsTable,
  addonOptionsTable,
  branchMenuItemsTable,
  menuItemAddonGroupsTable,
  menuItemsTable,
  menuVariantsTable,
  promotionsTable,
  type OrderAddonSnapshotData,
} from "@workspace/db";
import { HttpError } from "./httpError";

export interface RequestedLine {
  menuItemId: number;
  variantId?: number | null;
  addonOptionIds?: number[] | null;
  quantity: number;
  specialInstructions?: string | null;
}

export interface PricedLine {
  menuItemId: number;
  itemName: string;
  variantName: string | null;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  specialInstructions: string | null;
  kitchenStation: string;
  addons: OrderAddonSnapshotData[];
}

export const money = (n: number) => Math.round(n * 100) / 100;
export const rupees = (n: number) =>
  `Rs. ${Math.round(n).toLocaleString("en-PK")}`;

/**
 * Turns what the customer asked for into priced order lines, using only prices and rules
 * from the database. Used by the website, the POS and "add to order", so they always agree.
 */
export async function priceLines(
  branch: { id: number; name: string },
  orderType: string,
  lines: RequestedLine[],
): Promise<PricedLine[]> {
  if (!lines.length)
    throw new HttpError(400, "Please choose at least one dish.");
  if (lines.length > 100)
    throw new HttpError(400, "This order has too many lines. Please split it.");

  const ids = [...new Set(lines.map((l) => Number(l.menuItemId)))];
  if (ids.some((id) => !Number.isInteger(id) || id < 1))
    throw new HttpError(400, "One of the dishes is not valid.");

  const [items, variants, settings, links, groups, options] = await Promise.all(
    [
      db.select().from(menuItemsTable).where(inArray(menuItemsTable.id, ids)),
      db
        .select()
        .from(menuVariantsTable)
        .where(inArray(menuVariantsTable.menuItemId, ids)),
      db
        .select()
        .from(branchMenuItemsTable)
        .where(
          and(
            eq(branchMenuItemsTable.branchId, branch.id),
            inArray(branchMenuItemsTable.menuItemId, ids),
          ),
        ),
      db
        .select()
        .from(menuItemAddonGroupsTable)
        .where(inArray(menuItemAddonGroupsTable.menuItemId, ids)),
      db.select().from(addonGroupsTable),
      db.select().from(addonOptionsTable),
    ],
  );
  const itemById = new Map(items.map((i) => [i.id, i]));
  const settingByItem = new Map(settings.map((s) => [s.menuItemId, s]));
  const optionById = new Map(options.map((o) => [o.id, o]));

  return lines.map((line) => {
    const item = itemById.get(Number(line.menuItemId));
    if (!item?.isPublished)
      throw new HttpError(
        400,
        "A dish in this order is no longer on the menu. Please remove it.",
      );
    const setting = settingByItem.get(item.id);
    if (setting && !setting.isAvailable)
      throw new HttpError(400, `${item.name} is sold out at ${branch.name}.`);
    const serviceOk =
      !setting ||
      (orderType === "delivery"
        ? setting.deliveryEnabled
        : orderType === "pickup"
          ? setting.pickupEnabled
          : setting.dineInEnabled);
    if (!serviceOk) {
      const label =
        { delivery: "delivery", pickup: "takeaway", dine_in: "dine-in" }[
          orderType
        ] ?? orderType;
      throw new HttpError(400, `${item.name} is not available for ${label}.`);
    }

    const quantity = Number(line.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 200)
      throw new HttpError(400, `Please check the quantity of ${item.name}.`);

    let price = setting?.priceOverride ?? item.basePrice;
    let variantName: string | null = null;
    const itemVariants = variants.filter((v) => v.menuItemId === item.id);
    if (line.variantId || itemVariants.length) {
      const variant = itemVariants.find((v) => v.id === Number(line.variantId));
      if (!variant)
        throw new HttpError(400, `Please choose a size for ${item.name}.`);
      if (!variant.isAvailable)
        throw new HttpError(400, `${item.name} (${variant.name}) is sold out.`);
      price = variant.price;
      variantName = variant.name;
    }

    const itemGroups = groups.filter((g) =>
      links.some((l) => l.menuItemId === item.id && l.addonGroupId === g.id),
    );
    const picked = [...new Set((line.addonOptionIds ?? []).map(Number))];
    const addons = picked.map((id): OrderAddonSnapshotData => {
      const option = optionById.get(id);
      const group = itemGroups.find((g) => g.id === option?.addonGroupId);
      if (!option || !group)
        throw new HttpError(
          400,
          `An option chosen for ${item.name} is not valid.`,
        );
      if (!option.isAvailable)
        throw new HttpError(400, `${option.name} is sold out.`);
      return {
        addonOptionId: option.id,
        groupName: group.name,
        optionName: option.name,
        price: option.price,
      };
    });
    for (const group of itemGroups) {
      const n = picked.filter(
        (id) => optionById.get(id)?.addonGroupId === group.id,
      ).length;
      const min = group.isRequired
        ? Math.max(1, group.minSelect)
        : group.minSelect;
      if (n < min)
        throw new HttpError(
          400,
          `${item.name}: please choose ${min} from ${group.name}.`,
        );
      if (group.maxSelect > 0 && n > group.maxSelect)
        throw new HttpError(
          400,
          `${item.name}: choose up to ${group.maxSelect} from ${group.name}.`,
        );
    }

    const unitPrice = money(
      price + addons.reduce((sum, a) => sum + a.price, 0),
    );
    return {
      menuItemId: item.id,
      itemName: item.name,
      variantName,
      quantity,
      unitPrice,
      lineTotal: money(unitPrice * quantity),
      specialInstructions:
        line.specialInstructions?.trim().slice(0, 300) || null,
      kitchenStation: item.kitchenStation,
      addons,
    };
  });
}

type Promo = typeof promotionsTable.$inferSelect;

/** Same coupon rules for the "Apply" button and the final order. */
export function couponDiscount(
  promo: Promo | undefined,
  branchId: number,
  subtotal: number,
): number {
  if (!promo?.isActive) throw new HttpError(400, "This coupon is not valid.");
  if (promo.branchId !== null && promo.branchId !== branchId)
    throw new HttpError(400, "This coupon is for another branch.");
  if (subtotal < promo.minOrderAmount)
    throw new HttpError(
      400,
      `This coupon needs an order of at least ${rupees(promo.minOrderAmount)}.`,
    );
  if (promo.usageLimit !== null && promo.usedCount >= promo.usageLimit)
    throw new HttpError(400, "This coupon has been fully used.");
  if (promo.discountType !== "percentage")
    return Math.min(promo.discountValue, subtotal);
  const amount = Math.round((subtotal * promo.discountValue) / 100);
  return Math.min(amount, promo.maxDiscountAmount || amount, subtotal);
}

export const sumCharges = (charges: Array<{ amount: number }> = []) =>
  charges.reduce((sum, c) => sum + c.amount, 0);

export function orderTotals(
  branch: { taxRatePercent: number; serviceChargePercent: number } | undefined,
  order: {
    orderType: string;
    subtotal: number;
    discountAmount: number;
    deliveryFee: number;
    extraCharges?: Array<{ amount: number }>;
  },
) {
  const taxable = Math.max(0, order.subtotal - order.discountAmount);
  const taxAmount = Math.round((taxable * (branch?.taxRatePercent ?? 0)) / 100);
  const serviceChargeAmount =
    order.orderType === "dine_in"
      ? Math.round((taxable * (branch?.serviceChargePercent ?? 0)) / 100)
      : 0;
  return {
    taxAmount,
    serviceChargeAmount,
    grandTotal: money(
      taxable +
        taxAmount +
        serviceChargeAmount +
        order.deliveryFee +
        sumCharges(order.extraCharges),
    ),
  };
}
