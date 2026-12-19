import { Router, type IRouter, type Request, type Response } from "express";
import { eq, asc } from "drizzle-orm";
import { db, branchesTable, menuItemsTable, branchMenuItemsTable } from "@workspace/db";
import {
  CreateBranchBody,
  UpdateBranchBody,
  GetBranchParams,
  UpdateBranchParams,
} from "@workspace/api-zod";
import { ensureSeeded } from "../lib/seed";

const router: IRouter = Router();

router.get("/branches", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const branches = await db
      .select()
      .from(branchesTable)
      .orderBy(asc(branchesTable.id));
    res.json(branches);
  } catch (err) {
    req.log.error({ err }, "Failed to list branches");
    res.status(500).json({ error: "Failed to load branches" });
  }
});

router.get("/branches/:id", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const params = GetBranchParams.safeParse({ id: Number(req.params.id) });
    if (!params.success) {
      res.status(400).json({ error: "Invalid branch ID" });
      return;
    }
    const [branch] = await db
      .select()
      .from(branchesTable)
      .where(eq(branchesTable.id, params.data.id));
    if (!branch) {
      res.status(404).json({ error: "Branch not found" });
      return;
    }
    res.json(branch);
  } catch (err) {
    req.log.error({ err }, "Failed to get branch");
    res.status(500).json({ error: "Failed to load branch" });
  }
});

router.post("/branches", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const parsed = CreateBranchBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid branch payload" });
      return;
    }
    const d = parsed.data;
    const [created] = await db
      .insert(branchesTable)
      .values({
        name: d.name,
        slug: d.slug,
        tagline: d.tagline ?? null,
        city: d.city,
        address: d.address,
        phone: d.phone,
        email: d.email,
        openingHours: d.openingHours,
        isOpen: d.isOpen ?? true,
        acceptingOrders: d.acceptingOrders ?? true,
        statusMessage: d.statusMessage ?? null,
        dineInEnabled: d.dineInEnabled ?? true,
        pickupEnabled: d.pickupEnabled ?? true,
        deliveryEnabled: d.deliveryEnabled ?? true,
        estimatedPrepMinutes: d.estimatedPrepMinutes ?? 25,
        estimatedDeliveryMinutes: d.estimatedDeliveryMinutes ?? 40,
        taxRatePercent: d.taxRatePercent ?? 0,
        serviceChargePercent: d.serviceChargePercent ?? 0,
        deliveryZones: d.deliveryZones ?? [],
        paymentConfig: {
          codEnabled: d.paymentConfig?.codEnabled ?? true,
          cashAtRestaurantEnabled: d.paymentConfig?.cashAtRestaurantEnabled ?? true,
          bankTransferEnabled: d.paymentConfig?.bankTransferEnabled ?? false,
          bankName: d.paymentConfig?.bankName ?? null,
          bankAccountTitle: d.paymentConfig?.bankAccountTitle ?? null,
          bankAccountNumber: d.paymentConfig?.bankAccountNumber ?? null,
          bankIban: d.paymentConfig?.bankIban ?? null,
          qrPaymentEnabled: d.paymentConfig?.qrPaymentEnabled ?? false,
          qrCodeLabel: d.paymentConfig?.qrCodeLabel ?? null,
          qrCodeValue: d.paymentConfig?.qrCodeValue ?? null,
          qrInstructions: d.paymentConfig?.qrInstructions ?? null,
          qrImageUrl: d.paymentConfig?.qrImageUrl ?? null,
        },
      })
      .returning();

    // Auto-attach existing menu items as available for the new branch
    const items = await db.select({ id: menuItemsTable.id }).from(menuItemsTable);
    if (items.length > 0) {
      await db.insert(branchMenuItemsTable).values(
        items.map((item) => ({
          branchId: created.id,
          menuItemId: item.id,
          isAvailable: true,
          priceOverride: null,
          dineInEnabled: true,
          pickupEnabled: true,
          deliveryEnabled: true,
        })),
      );
    }

    res.status(201).json(created);
  } catch (err) {
    req.log.error({ err }, "Failed to create branch");
    res.status(500).json({ error: "Failed to create branch" });
  }
});

router.patch("/branches/:id", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const params = UpdateBranchParams.safeParse({ id: Number(req.params.id) });
    if (!params.success) {
      res.status(400).json({ error: "Invalid branch ID" });
      return;
    }
    const parsed = UpdateBranchBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid branch update" });
      return;
    }

    const updates: Record<string, unknown> = {};
    const d = parsed.data;
    if (d.name !== undefined) updates.name = d.name;
    if (d.tagline !== undefined) updates.tagline = d.tagline;
    if (d.city !== undefined) updates.city = d.city;
    if (d.address !== undefined) updates.address = d.address;
    if (d.phone !== undefined) updates.phone = d.phone;
    if (d.email !== undefined) updates.email = d.email;
    if (d.openingHours !== undefined) updates.openingHours = d.openingHours;
    if (d.isOpen !== undefined) updates.isOpen = d.isOpen;
    if (d.acceptingOrders !== undefined) updates.acceptingOrders = d.acceptingOrders;
    if (d.statusMessage !== undefined) updates.statusMessage = d.statusMessage;
    if (d.dineInEnabled !== undefined) updates.dineInEnabled = d.dineInEnabled;
    if (d.pickupEnabled !== undefined) updates.pickupEnabled = d.pickupEnabled;
    if (d.deliveryEnabled !== undefined) updates.deliveryEnabled = d.deliveryEnabled;
    if (d.estimatedPrepMinutes !== undefined) updates.estimatedPrepMinutes = d.estimatedPrepMinutes;
    if (d.estimatedDeliveryMinutes !== undefined) updates.estimatedDeliveryMinutes = d.estimatedDeliveryMinutes;
    if (d.taxRatePercent !== undefined) updates.taxRatePercent = d.taxRatePercent;
    if (d.serviceChargePercent !== undefined) updates.serviceChargePercent = d.serviceChargePercent;
    if (d.deliveryZones !== undefined) updates.deliveryZones = d.deliveryZones;
    if (d.paymentConfig !== undefined) updates.paymentConfig = d.paymentConfig;

    const [updated] = await db
      .update(branchesTable)
      .set(updates)
      .where(eq(branchesTable.id, params.data.id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: "Branch not found" });
      return;
    }
    res.json(updated);
  } catch (err) {
    req.log.error({ err }, "Failed to update branch");
    res.status(500).json({ error: "Failed to update branch" });
  }
});

export default router;
