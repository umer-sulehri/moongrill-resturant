import { Router, type IRouter, type Request, type Response } from "express";
import { and, eq, asc, desc, sql } from "drizzle-orm";
import {
  db,
  branchesTable,
  promotionsTable,
  restaurantTablesTable,
  tableSessionsTable,
  reservationsTable,
  websiteSettingsTable,
  heroSlidesTable,
  testimonialsTable,
  restaurantEventsTable,
  newsletterSubscribersTable,
} from "@workspace/db";
import {
  CreatePromotionBody,
  UpdatePromotionParams,
  UpdatePromotionBody,
  DeletePromotionParams,
  ValidateCouponBody,
  CreateTableBody,
  UpdateTableParams,
  UpdateTableBody,
  CreateReservationBody,
  UpdateReservationParams,
  UpdateReservationBody,
  UpdateWebsiteSettingsBody,
  CreateHeroSlideBody,
  UpdateHeroSlideParams,
  UpdateHeroSlideBody,
  DeleteHeroSlideParams,
  CreateTestimonialBody,
  UpdateTestimonialParams,
  UpdateTestimonialBody,
  SubscribeNewsletterBody,
} from "@workspace/api-zod";
import { ensureSeeded } from "../lib/seed";
import { HttpError } from "../lib/httpError";
import { can } from "../lib/session";
import { couponDiscount, rupees } from "../lib/pricing";
import { bookingProblem, newBookingCode, sameTableTime } from "../lib/bookings";

import { freeJoinedTables, openOrdersOnTable } from "../lib/orderEffects";

const router: IRouter = Router();

// ── Promotions & Coupons ────────────────────────────────────────────────────
router.get("/promotions", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const promos = await db
      .select()
      .from(promotionsTable)
      .orderBy(desc(promotionsTable.id));
    res.json(promos);
  } catch (err) {
    req.log.error({ err }, "Failed to list promotions");
    res.status(500).json({ error: "Failed to list promotions" });
  }
});

router.post("/promotions", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const parsed = CreatePromotionBody.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({
          error: parsed.error.issues[0]?.message ?? "Invalid promotion",
        });
      return;
    }
    const d = parsed.data;
    const [created] = await db
      .insert(promotionsTable)
      .values({
        code: d.code.trim().toUpperCase(),
        title: d.title,
        description: d.description ?? null,
        discountType: d.discountType,
        discountValue: d.discountValue,
        minOrderAmount: d.minOrderAmount ?? 0,
        maxDiscountAmount: d.maxDiscountAmount ?? null,
        branchId: d.branchId ?? null,
        isActive: d.isActive ?? true,
        usageLimit: d.usageLimit ?? null,
      })
      .returning();
    res.status(201).json(created);
  } catch (err) {
    req.log.error({ err }, "Failed to create promotion");
    res.status(500).json({ error: "Failed to create promotion" });
  }
});

router.patch("/promotions/:id", async (req: Request, res: Response) => {
  try {
    const params = UpdatePromotionParams.safeParse({
      id: Number(req.params.id),
    });
    if (!params.success) {
      res.status(400).json({ error: "Invalid promotion ID" });
      return;
    }
    const parsed = UpdatePromotionBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid promotion update" });
      return;
    }
    const [updated] = await db
      .update(promotionsTable)
      .set(parsed.data)
      .where(eq(promotionsTable.id, params.data.id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: "Promotion not found" });
      return;
    }
    res.json(updated);
  } catch (err) {
    req.log.error({ err }, "Failed to update promotion");
    res.status(500).json({ error: "Failed to update promotion" });
  }
});

router.delete("/promotions/:id", async (req: Request, res: Response) => {
  try {
    const params = DeletePromotionParams.safeParse({
      id: Number(req.params.id),
    });
    if (!params.success) {
      res.status(400).json({ error: "Invalid promotion ID" });
      return;
    }
    await db
      .delete(promotionsTable)
      .where(eq(promotionsTable.id, params.data.id));
    res.json({ deleted: true });
  } catch (err) {
    req.log.error({ err }, "Failed to delete promotion");
    res.status(500).json({ error: "Failed to delete promotion" });
  }
});

router.post("/promotions/validate", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const parsed = ValidateCouponBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid coupon request" });
      return;
    }
    const { code, branchId, subtotal } = parsed.data;
    const codeUpper = code.trim().toUpperCase();
    const [promo] = await db
      .select()
      .from(promotionsTable)
      .where(eq(promotionsTable.code, codeUpper));

    let discountAmount: number;
    try {
      discountAmount = couponDiscount(promo, branchId, subtotal);
    } catch (problem) {
      res.json({
        valid: false,
        code: null,
        discountAmount: 0,
        message: (problem as Error).message,
      });
      return;
    }

    res.json({
      valid: true,
      code: promo.code,
      discountAmount,
      message: `${promo.title} applied. You save ${rupees(discountAmount)}.`,
    });
  } catch (err) {
    req.log.error({ err }, "Failed to validate coupon");
    res.status(500).json({ error: "Failed to validate coupon" });
  }
});

// ── Tables ──────────────────────────────────────────────────────────────────
router.get("/tables", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const branchId = req.query.branchId
      ? Number(req.query.branchId)
      : undefined;
    let tables = await db
      .select()
      .from(restaurantTablesTable)
      .orderBy(asc(restaurantTablesTable.id));
    if (branchId && !Number.isNaN(branchId)) {
      tables = tables.filter((t) => t.branchId === branchId);
    }
    res.json(tables);
  } catch (err) {
    req.log.error({ err }, "Failed to list tables");
    res.status(500).json({ error: "Failed to list tables" });
  }
});

router.post("/tables", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const parsed = CreateTableBody.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ error: parsed.error.issues[0]?.message ?? "Invalid table" });
      return;
    }
    const trimmedName = parsed.data.name.trim();
    const existingTables = await db
      .select()
      .from(restaurantTablesTable)
      .where(eq(restaurantTablesTable.branchId, parsed.data.branchId));
    if (
      existingTables.some(
        (t) => t.name.trim().toLowerCase() === trimmedName.toLowerCase(),
      )
    ) {
      res
        .status(409)
        .json({
          error: `Table "${trimmedName}" already exists in this branch. Duplicate entries are not allowed.`,
        });
      return;
    }

    const [created] = await db
      .insert(restaurantTablesTable)
      .values({
        branchId: parsed.data.branchId,
        name: trimmedName,
        section: parsed.data.section.trim(),
        capacity: parsed.data.capacity,
        shape: parsed.data.shape ?? "rectangle",
        status: "available",
        waiterName: parsed.data.waiterName ?? null,
      })
      .returning();
    res.status(201).json(created);
  } catch (err) {
    req.log.error({ err }, "Failed to create table");
    res.status(500).json({ error: "Failed to create table" });
  }
});

router.patch("/tables/:id", async (req: Request, res: Response) => {
  try {
    const params = UpdateTableParams.safeParse({ id: Number(req.params.id) });
    if (!params.success) {
      res.status(400).json({ error: "Invalid table ID" });
      return;
    }
    const parsed = UpdateTableBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid table update" });
      return;
    }
    const [current] = await db
      .select()
      .from(restaurantTablesTable)
      .where(eq(restaurantTablesTable.id, params.data.id));
    if (!current) {
      res.status(404).json({ error: "Table not found" });
      return;
    }
    if (
      parsed.data.name &&
      parsed.data.name.trim().toLowerCase() !==
        current.name.trim().toLowerCase()
    ) {
      const siblings = await db
        .select()
        .from(restaurantTablesTable)
        .where(eq(restaurantTablesTable.branchId, current.branchId));
      if (
        siblings.some(
          (t) =>
            t.id !== current.id &&
            t.name.trim().toLowerCase() ===
              parsed.data.name!.trim().toLowerCase(),
        )
      ) {
        res
          .status(409)
          .json({
            error: `Table "${parsed.data.name.trim()}" already exists in this branch.`,
          });
        return;
      }
    }
    const { status } = parsed.data;
    const updated = await db.transaction(async (tx) => {
      const [table] = await tx
        .select()
        .from(restaurantTablesTable)
        .where(eq(restaurantTablesTable.id, current.id))
        .for("update");
      const renamed = parsed.data.name && parsed.data.name !== table.name;
      const emptied = status && status !== "occupied" && status !== table.status;
      if (renamed || emptied) {
        const [open] = await openOrdersOnTable(tx, table.branchId, table.name);
        if (open)
          throw new HttpError(
            409,
            `${table.name} still has an open order (${open.orderNumber}). Complete or cancel it first.`,
          );
      }
      if (emptied && table.activeSessionId)
        await tx
          .update(tableSessionsTable)
          .set({ status: "closed", closedAt: new Date() })
          .where(eq(tableSessionsTable.id, table.activeSessionId));
      if (emptied) await freeJoinedTables(tx, table.id);
      const [row] = await tx
        .update(restaurantTablesTable)
        .set({ ...parsed.data, ...(emptied ? { activeSessionId: null, mergedIntoTableId: null } : {}) })
        .where(eq(restaurantTablesTable.id, table.id))
        .returning();
      return row;
    });
    res.json(updated);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    req.log.error({ err }, "Failed to update table");
    res.status(500).json({ error: "Failed to update table" });
  }
});

router.delete("/tables/:id", async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!id || Number.isNaN(id)) {
      res.status(400).json({ error: "Invalid table ID" });
      return;
    }
    await db
      .delete(restaurantTablesTable)
      .where(eq(restaurantTablesTable.id, id));
    res.json({ deleted: true });
  } catch (err) {
    req.log.error({ err }, "Failed to delete table");
    res.status(500).json({ error: "Failed to delete table" });
  }
});

// ── Reservations ────────────────────────────────────────────────────────────
router.get("/reservations", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const branchId = req.query.branchId
      ? Number(req.query.branchId)
      : undefined;
    const date =
      typeof req.query.date === "string" ? req.query.date : undefined;
    const status =
      typeof req.query.status === "string" ? req.query.status : undefined;

    let list = await db
      .select()
      .from(reservationsTable)
      .orderBy(desc(reservationsTable.createdAt));
    if (branchId && !Number.isNaN(branchId)) {
      list = list.filter((r) => r.branchId === branchId);
    }
    if (date) {
      list = list.filter((r) => r.reservationDate === date);
    }
    if (status && status !== "all") {
      list = list.filter((r) => r.status === status);
    }
    res.json(list.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })));
  } catch (err) {
    req.log.error({ err }, "Failed to list reservations");
    res.status(500).json({ error: "Failed to list reservations" });
  }
});

router.post("/reservations", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const raw = req.body ?? {};
    const branchId = Number(raw.branchId);
    const customerName =
      typeof raw.customerName === "string" ? raw.customerName.trim() : "";
    const customerPhone =
      typeof raw.customerPhone === "string" ? raw.customerPhone.trim() : "";
    const customerEmail =
      typeof raw.customerEmail === "string" && raw.customerEmail.trim()
        ? raw.customerEmail.trim()
        : null;
    const reservationDate =
      typeof raw.reservationDate === "string" ? raw.reservationDate.trim() : "";
    const timeSlot =
      typeof raw.timeSlot === "string" ? raw.timeSlot.trim() : "";
    const guestCount = Number(raw.guestCount ?? 2);
    const bookingType =
      typeof raw.bookingType === "string" && raw.bookingType.trim()
        ? raw.bookingType.trim()
        : null;
    const seatingPreference =
      bookingType ??
      (typeof raw.seatingPreference === "string" && raw.seatingPreference.trim()
        ? raw.seatingPreference.trim()
        : "Advance Booking");
    const specialRequest =
      typeof raw.specialRequest === "string" && raw.specialRequest.trim()
        ? raw.specialRequest.trim()
        : null;

    if (
      !branchId ||
      Number.isNaN(branchId) ||
      !customerName ||
      !reservationDate ||
      !timeSlot
    ) {
      res
        .status(400)
        .json({
          error: "Branch, guest name, date, and time slot are required.",
        });
      return;
    }

    const [branch] = await db
      .select()
      .from(branchesTable)
      .where(eq(branchesTable.id, branchId));
    if (!branch) {
      res.status(400).json({ error: "Selected branch not found" });
      return;
    }

    const isStaff = can(req.staff, "reservations.manage", "pos.use");
    const invalid = bookingProblem({
      reservationDate,
      timeSlot,
      guestCount,
      customerPhone,
      isStaff,
    });
    if (invalid) {
      res.status(400).json({ error: invalid });
      return;
    }

    const activeStatuses = new Set(["pending", "confirmed", "seated"]);
    const result = await db.transaction(async (tx) => {
      // One booking at a time per branch, so two guests cannot take the last table together.
      await tx.execute(sql`select pg_advisory_xact_lock(7001, ${branch.id})`);
      const sameDayRes = (
        await tx
          .select()
          .from(reservationsTable)
          .where(eq(reservationsTable.branchId, branch.id))
      ).filter(
        (r) =>
          r.reservationDate === reservationDate && activeStatuses.has(r.status),
      );

      if (customerPhone) {
        const phone = customerPhone.replace(/\D/g, "");
        if (
          sameDayRes.some(
            (r) =>
              r.timeSlot === timeSlot &&
              r.customerPhone.replace(/\D/g, "") === phone,
          )
        )
          throw new HttpError(
            409,
            `There is already a booking for this phone on ${reservationDate} at ${timeSlot}.`,
          );
      }
      if (!isStaff) {
        const tables = await tx
          .select()
          .from(restaurantTablesTable)
          .where(eq(restaurantTablesTable.branchId, branch.id));
        const seats = tables.reduce((sum, t) => sum + t.capacity, 0);
        const booked = sameDayRes
          .filter((r) => sameTableTime(r.timeSlot, timeSlot))
          .reduce((sum, r) => sum + r.guestCount, 0);
        if (seats > 0 && booked + guestCount > seats)
          throw new HttpError(
            409,
            "We are full at this time. Please pick another time, or call us.",
          );
      }

      // Optional tableId passed during admin manual booking — block if already booked!
      const requestedTableId =
        typeof raw.tableId === "number" ? raw.tableId : null;
      let assignedTableName: string | null = null;
      if (requestedTableId) {
        const [tbl] = await tx
          .select()
          .from(restaurantTablesTable)
          .where(
            and(
              eq(restaurantTablesTable.id, requestedTableId),
              eq(restaurantTablesTable.branchId, branch.id),
            ),
          );
        if (!tbl) throw new HttpError(404, "Selected table not found");
        if (
          sameDayRes.some(
            (r) =>
              r.tableId === requestedTableId &&
              sameTableTime(r.timeSlot, timeSlot),
          )
        )
          throw new HttpError(
            409,
            `Table ${tbl.name} is already booked around ${timeSlot}. Choose another table.`,
          );
        assignedTableName = tbl.name;
      }

      const [created] = await tx
        .insert(reservationsTable)
        .values({
          reservationCode: newBookingCode(),
          branchId: branch.id,
          branchName: branch.name,
          customerName,
          customerPhone,
          customerEmail,
          reservationDate,
          timeSlot,
          guestCount,
          seatingPreference,
          specialRequest,
          tableId: requestedTableId,
          tableName: assignedTableName,
          status: "confirmed",
        })
        .returning();
      return created;
    });

    res
      .status(201)
      .json({ ...result, createdAt: result.createdAt.toISOString() });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    req.log.error({ err }, "Failed to create reservation");
    res.status(500).json({ error: "Failed to book reservation" });
  }
});

router.patch("/reservations/:id", async (req: Request, res: Response) => {
  try {
    const params = UpdateReservationParams.safeParse({
      id: Number(req.params.id),
    });
    if (!params.success) {
      res.status(400).json({ error: "Invalid reservation ID" });
      return;
    }
    const parsed = UpdateReservationBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid reservation update" });
      return;
    }

    const [current] = await db
      .select()
      .from(reservationsTable)
      .where(eq(reservationsTable.id, params.data.id));
    if (!current) {
      res.status(404).json({ error: "Reservation not found" });
      return;
    }

    const updates: Record<string, unknown> = {};
    if (parsed.data.status !== undefined) updates.status = parsed.data.status;
    if (parsed.data.specialRequest !== undefined)
      updates.specialRequest = parsed.data.specialRequest;
    if (parsed.data.tableId !== undefined) {
      updates.tableId = parsed.data.tableId;
      if (parsed.data.tableId) {
        const [tbl] = await db
          .select()
          .from(restaurantTablesTable)
          .where(eq(restaurantTablesTable.id, parsed.data.tableId));
        if (!tbl) {
          res.status(404).json({ error: "Selected table not found" });
          return;
        }
        // Prevent double-booking the same table on the same date + time slot!
        const activeStatuses = new Set(["pending", "confirmed", "seated"]);
        const branchBookings = await db
          .select()
          .from(reservationsTable)
          .where(eq(reservationsTable.branchId, current.branchId));
        const conflict = branchBookings.find(
          (r) =>
            r.id !== current.id &&
            activeStatuses.has(r.status) &&
            r.reservationDate === current.reservationDate &&
            sameTableTime(r.timeSlot, current.timeSlot) &&
            r.tableId === parsed.data.tableId,
        );
        if (conflict) {
          res.status(409).json({
            error: `Table ${tbl.name} is already booked by ${conflict.customerName} on ${current.reservationDate} at ${current.timeSlot}.`,
          });
          return;
        }
        updates.tableName = tbl.name;
      } else {
        updates.tableName = null;
      }
    }

    const [updated] = await db
      .update(reservationsTable)
      .set(updates)
      .where(eq(reservationsTable.id, params.data.id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: "Reservation not found" });
      return;
    }
    res.json({ ...updated, createdAt: updated.createdAt.toISOString() });
  } catch (err) {
    req.log.error({ err }, "Failed to update reservation");
    res.status(500).json({ error: "Failed to update reservation" });
  }
});

router.delete("/reservations/:id", async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    await db.delete(reservationsTable).where(eq(reservationsTable.id, id));
    res.json({ deleted: true });
  } catch (err) {
    req.log.error({ err }, "Failed to delete reservation");
    res.status(500).json({ error: "Failed to delete reservation" });
  }
});

// ── Website CMS ─────────────────────────────────────────────────────────────
router.get("/cms/homepage", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const [settingsList, heroSlides, testimonials, events] = await Promise.all([
      db.select().from(websiteSettingsTable).limit(1),
      db
        .select()
        .from(heroSlidesTable)
        .where(eq(heroSlidesTable.isActive, true))
        .orderBy(asc(heroSlidesTable.sortOrder), asc(heroSlidesTable.id)),
      db
        .select()
        .from(testimonialsTable)
        .where(eq(testimonialsTable.isPublished, true))
        .orderBy(desc(testimonialsTable.id)),
      db
        .select()
        .from(restaurantEventsTable)
        .orderBy(asc(restaurantEventsTable.id)),
    ]);

    res.json({
      settings: settingsList[0],
      heroSlides,
      testimonials,
      events,
    });
  } catch (err) {
    req.log.error({ err }, "Failed to load homepage CMS");
    res.status(500).json({ error: "Failed to load homepage content" });
  }
});

router.patch("/cms/settings", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const parsed = UpdateWebsiteSettingsBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid settings update" });
      return;
    }
    const [existing] = await db.select().from(websiteSettingsTable).limit(1);
    if (!existing) {
      res.status(404).json({ error: "Settings not found" });
      return;
    }
    const [updated] = await db
      .update(websiteSettingsTable)
      .set(parsed.data)
      .where(eq(websiteSettingsTable.id, existing.id))
      .returning();
    res.json(updated);
  } catch (err) {
    req.log.error({ err }, "Failed to update website settings");
    res.status(500).json({ error: "Failed to update website settings" });
  }
});

router.get("/cms/hero-slides", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const slides = await db
      .select()
      .from(heroSlidesTable)
      .orderBy(asc(heroSlidesTable.sortOrder), asc(heroSlidesTable.id));
    res.json(slides);
  } catch (err) {
    req.log.error({ err }, "Failed to list hero slides");
    res.status(500).json({ error: "Failed to list hero slides" });
  }
});

router.post("/cms/hero-slides", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const parsed = CreateHeroSlideBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid hero slide" });
      return;
    }
    const [created] = await db
      .insert(heroSlidesTable)
      .values({
        ...parsed.data,
        sortOrder: parsed.data.sortOrder ?? 0,
        isActive: parsed.data.isActive ?? true,
      })
      .returning();
    res.status(201).json(created);
  } catch (err) {
    req.log.error({ err }, "Failed to create hero slide");
    res.status(500).json({ error: "Failed to create hero slide" });
  }
});

router.patch("/cms/hero-slides/:id", async (req: Request, res: Response) => {
  try {
    const params = UpdateHeroSlideParams.safeParse({
      id: Number(req.params.id),
    });
    if (!params.success) {
      res.status(400).json({ error: "Invalid hero slide ID" });
      return;
    }
    const parsed = UpdateHeroSlideBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid hero slide update" });
      return;
    }
    const [updated] = await db
      .update(heroSlidesTable)
      .set(parsed.data)
      .where(eq(heroSlidesTable.id, params.data.id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: "Hero slide not found" });
      return;
    }
    res.json(updated);
  } catch (err) {
    req.log.error({ err }, "Failed to update hero slide");
    res.status(500).json({ error: "Failed to update hero slide" });
  }
});

router.delete("/cms/hero-slides/:id", async (req: Request, res: Response) => {
  try {
    const params = DeleteHeroSlideParams.safeParse({
      id: Number(req.params.id),
    });
    if (!params.success) {
      res.status(400).json({ error: "Invalid hero slide ID" });
      return;
    }
    await db
      .delete(heroSlidesTable)
      .where(eq(heroSlidesTable.id, params.data.id));
    res.json({ deleted: true });
  } catch (err) {
    req.log.error({ err }, "Failed to delete hero slide");
    res.status(500).json({ error: "Failed to delete hero slide" });
  }
});

router.get("/cms/testimonials", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const list = await db
      .select()
      .from(testimonialsTable)
      .orderBy(desc(testimonialsTable.id));
    res.json(list);
  } catch (err) {
    req.log.error({ err }, "Failed to list testimonials");
    res.status(500).json({ error: "Failed to list testimonials" });
  }
});

router.post("/cms/testimonials", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const parsed = CreateTestimonialBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid testimonial" });
      return;
    }
    const [created] = await db
      .insert(testimonialsTable)
      .values({
        customerName: parsed.data.customerName,
        roleOrBranch: parsed.data.roleOrBranch ?? null,
        reviewText: parsed.data.reviewText,
        rating: parsed.data.rating,
        // Visitor reviews wait for approval in Website > Reviews.
        isPublished:
          can(req.staff, "cms.manage") && (parsed.data.isPublished ?? true),
      })
      .returning();
    res.status(201).json(created);
  } catch (err) {
    req.log.error({ err }, "Failed to create testimonial");
    res.status(500).json({ error: "Failed to submit review" });
  }
});

router.patch("/cms/testimonials/:id", async (req: Request, res: Response) => {
  try {
    const params = UpdateTestimonialParams.safeParse({
      id: Number(req.params.id),
    });
    if (!params.success) {
      res.status(400).json({ error: "Invalid testimonial ID" });
      return;
    }
    const parsed = UpdateTestimonialBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid testimonial update" });
      return;
    }
    const [updated] = await db
      .update(testimonialsTable)
      .set(parsed.data)
      .where(eq(testimonialsTable.id, params.data.id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: "Testimonial not found" });
      return;
    }
    res.json(updated);
  } catch (err) {
    req.log.error({ err }, "Failed to update testimonial");
    res.status(500).json({ error: "Failed to update testimonial" });
  }
});

router.post("/cms/newsletter", async (req: Request, res: Response) => {
  try {
    await ensureSeeded();
    const parsed = SubscribeNewsletterBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Please enter a valid email address" });
      return;
    }
    const email = parsed.data.email.trim().toLowerCase();
    await db
      .insert(newsletterSubscribersTable)
      .values({ email })
      .onConflictDoNothing({ target: newsletterSubscribersTable.email });

    res.status(201).json({
      subscribed: true,
      message:
        "Welcome to the Moon Grill table! You will receive our seasonal offers and events.",
    });
  } catch (err) {
    req.log.error({ err }, "Failed to subscribe newsletter");
    res.status(500).json({ error: "Failed to subscribe" });
  }
});

export default router;
