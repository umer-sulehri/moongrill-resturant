import type { NextFunction, Request, Response } from "express";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { can, getStaff, type Staff } from "./session";

declare global {
  namespace Express {
    interface Request {
      staff?: Staff | null;
    }
  }
}

/**
 * Who may call what. One table for the whole API, so nothing is open by accident:
 * a route that is not listed here is refused.
 *
 *  "public"  anyone          "staff"  any signed-in staff member
 *  "super"   Super Admin     [...]    staff with at least one of these permissions
 */
type Access = "public" | "staff" | "super" | string[];
type Rule = [
  methods: string,
  path: RegExp,
  access: Access | ((req: Request) => Access),
];

const FLOOR = ["reservations.manage", "pos.use"];
const STOCK_READ = [
  "inventory.view",
  "inventory.manage",
  "recipes.manage",
  "purchasing.manage",
];

const RULES: Rule[] = [
  ["GET", /^\/healthz$/, "public"],
  ["GET POST PATCH", /^\/auth\//, "public"], // checks its own callers
  ["DELETE", /^\/auth\/users\/\d+$/, "super"],

  // Public website
  ["GET", /^\/branches(\/\d+)?$/, "public"],
  ["GET", /^\/menu\/public$/, "public"],
  ["GET", /^\/cms\/homepage$/, "public"],
  ["POST", /^\/cms\/(newsletter|testimonials)$/, "public"],
  ["POST", /^\/promotions\/validate$/, "public"],
  ["GET", /^\/orders\/track\/[^/]+$/, "public"],
  [
    "POST",
    /^\/orders$/,
    (req) => (req.body?.channel === "pos" ? ["pos.use"] : "public"),
  ],
  ["POST", /^\/reservations$/, (req) => (req.body?.tableId ? FLOOR : "public")],
  ["POST", /^\/storage\/uploads\/request-url$/, "public"],
  ["PUT", /^\/storage\/local\/[^/]+$/, "public"], // needs a signed, short-lived link
  ["GET", /^\/storage\//, "public"], // receipts are checked in the route

  // Phone app, for guests and staff
  ["GET HEAD", /^\/mobile(\/download)?$/, "public"],

  // Desktop app installers
  ["GET", /^\/desktop(\/download\/(windows|mac))?$/, "super"],

  // Branches, roles
  ["POST", /^\/branches$/, "super"],
  ["PATCH", /^\/branches\/\d+$/, ["branches.manage"]],
  ["GET", /^\/roles$/, "staff"],
  ["POST PATCH DELETE", /^\/roles(\/\d+)?$/, "super"],

  // Menu
  ["GET", /^\/menu\/(categories|subcategories)$/, "staff"],
  [
    "GET",
    /^\/menu\/(items|addon-groups)$/,
    ["menu.manage", "recipes.manage", "pos.use"],
  ],
  ["POST PATCH DELETE", /^\/menu\//, ["menu.manage"]],

  // Orders, kitchen, billing
  ["GET", /^\/orders(\/\d+)?$/, ["orders.view", "pos.use"]],
  ["GET", /^\/orders\/deleted$/, ["orders.delete"]],
  ["DELETE", /^\/orders\/\d+$/, ["orders.delete"]],
  ["POST", /^\/orders\/\d+\/(items|charges|payments)$/, ["orders.manage", "pos.use"]],
  ["DELETE", /^\/orders\/\d+\/charges\/\d+$/, ["orders.manage", "pos.use"]],
  ["DELETE", /^\/orders\/\d+\/payments\/\d+$/, ["orders.verify_payment"]],
  ["PATCH", /^\/orders\/\d+\/guest$/, ["orders.manage", "pos.use"]],
  ["PATCH", /^\/orders\/\d+\/status$/, ["orders.manage", "kitchen.view"]],
  ["PATCH", /^\/orders\/\d+\/payment$/, ["orders.verify_payment"]],
  [
    "PATCH",
    /^\/orders\/\d+\/items\/\d+\/kitchen-status$/,
    ["kitchen.view", "orders.manage"],
  ],
  ["POST", /^\/orders\/\d+\/items\/bump$/, ["kitchen.view", "orders.manage"]],
  ["GET", /^\/kitchen\/tickets$/, ["kitchen.view"]],
  ["GET", /^\/admin\/dashboard$/, ["dashboard.view"]],
  ["GET", /^\/billing$/, ["orders.view"]],
  ["POST PATCH", /^\/billing(\/\d+\/pay)?$/, ["orders.manage", "pos.use"]],

  // Delivery
  ["GET", /^\/delivery$/, ["orders.view"]],
  ["POST PATCH DELETE", /^\/delivery\//, ["orders.manage"]],

  // Floor, bookings, customers
  ["GET", /^\/(tables|floors|reservations)$/, FLOOR],
  [
    "POST",
    /^\/tables\/\d+\/(session|transfer|merge|split|close-session)$/,
    FLOOR,
  ],
  [
    "POST PATCH DELETE",
    /^\/(tables|floors|areas|reservations)(\/|$)/,
    ["reservations.manage"],
  ],
  ["GET POST PATCH", /^\/customers(\/\d+)?$/, [...FLOOR, "orders.manage"]],

  // Website content
  ["GET POST PATCH DELETE", /^\/(cms|promotions)(\/|$)/, ["cms.manage"]],

  // Stock and buying
  ["GET", /^\/(inventory(\/(ledger|usage))?|recipes)$/, STOCK_READ],
  ["POST PATCH DELETE", /^\/recipes(\/\d+)?$/, ["recipes.manage"]],
  ["POST PATCH DELETE", /^\/inventory\//, ["inventory.manage"]],
  ["GET", /^\/purchasing$/, ["purchasing.manage", "inventory.manage"]],
  ["POST PATCH DELETE", /^\/purchasing\//, ["purchasing.manage"]],

  // People and money
  ["GET", /^\/hr$/, ["employees.manage", "payroll.manage"]],
  ["POST PATCH", /^\/hr\/payroll/, ["payroll.manage"]],
  ["POST DELETE", /^\/hr\/advances/, ["payroll.manage"]],
  ["POST PATCH DELETE", /^\/hr\//, ["employees.manage"]],
  ["GET", /^\/finance$/, ["finance.view"]],
  ["POST DELETE", /^\/finance\//, ["finance.manage"]],
];

/** Records that belong to a branch, by URL prefix. */
const PATH_TABLES: Array<[RegExp, string]> = [
  [/^\/orders\/(\d+)/, "orders"],
  [/^\/delivery\/orders\/(\d+)/, "orders"],
  [/^\/delivery\/riders\/(\d+)/, "delivery_riders"],
  [/^\/billing\/(\d+)/, "order_bills"],
  [/^\/tables\/(\d+)/, "restaurant_tables"],
  [/^\/floors\/(\d+)/, "restaurant_floors"],
  [/^\/areas\/(\d+)/, "restaurant_areas"],
  [/^\/reservations\/(\d+)/, "reservations"],
  [/^\/customers\/(\d+)/, "customers"],
  [/^\/promotions\/(\d+)/, "promotions"],
  [/^\/inventory\/items\/(\d+)/, "inventory_items"],
  [/^\/inventory\/stores\/(\d+)/, "stores"],
  [/^\/purchasing\/orders\/(\d+)/, "purchase_orders"],
  [/^\/finance\/transactions\/(\d+)/, "finance_transactions"],
  [/^\/hr\/employees\/(\d+)/, "employees"],
  [/^\/hr\/payroll\/(\d+)/, "payroll_records"],
  [/^\/hr\/advances\/(\d+)/, "salary_advances"],
];
/** Records named inside a request body. */
const BODY_TABLES: Record<string, string> = {
  orderId: "orders",
  tableId: "restaurant_tables",
  targetTableId: "restaurant_tables",
  inventoryItemId: "inventory_items",
  itemId: "inventory_items",
  employeeId: "employees",
  riderId: "delivery_riders",
  deliveryRiderId: "delivery_riders",
  purchaseOrderId: "purchase_orders",
  storeId: "stores",
  fromStoreId: "stores",
  toStoreId: "stores",
  receivingStoreId: "stores",
};

async function belongsElsewhere(table: string, id: number, branchId: number) {
  const result = await db.execute<{ branch_id: number | null }>(
    sql`select branch_id from ${sql.identifier(table)} where id = ${id}`,
  );
  const owner = result.rows[0]?.branch_id;
  return owner != null && owner !== branchId;
}

/** Keeps branch staff inside their own branch, whatever branch the request asks for. */
async function checkBranch(
  req: Request,
  branchId: number,
): Promise<string | null> {
  const wrong = "This belongs to another branch.";
  const url = new URL(req.url, "http://local");
  if (req.method === "GET") {
    url.searchParams.set("branchId", String(branchId));
    req.url = url.pathname + url.search;
  }

  const ownBranch = /^\/branches\/(\d+)$/.exec(url.pathname);
  if (ownBranch && Number(ownBranch[1]) !== branchId) return wrong;
  for (const [re, table] of PATH_TABLES) {
    const id = re.exec(url.pathname)?.[1];
    if (id && (await belongsElsewhere(table, Number(id), branchId)))
      return wrong;
  }
  const leave = /^\/hr\/leaves\/(\d+)/.exec(url.pathname)?.[1];
  if (leave) {
    const r = await db.execute<{ employee_id: number }>(
      sql`select employee_id from leave_requests where id = ${Number(leave)}`,
    );
    if (
      r.rows[0] &&
      (await belongsElsewhere("employees", r.rows[0].employee_id, branchId))
    )
      return wrong;
  }

  const body = req.body;
  if (body && typeof body === "object" && !Array.isArray(body)) {
    if (body.branchId != null && Number(body.branchId) !== branchId)
      return wrong;
    if (req.method === "POST" || "branchId" in body) body.branchId = branchId;
    for (const [key, table] of Object.entries(BODY_TABLES)) {
      const id = Number(body[key]);
      if (id && (await belongsElsewhere(table, id, branchId))) return wrong;
    }
  }
  return null;
}

export async function accessGuard(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const rule = RULES.find(
      ([methods, path]) =>
        methods.split(" ").includes(req.method) && path.test(req.path),
    );
    const access = typeof rule?.[2] === "function" ? rule[2](req) : rule?.[2];
    req.staff = await getStaff(req);

    if (access === "public") return next();
    if (!req.staff) {
      res.status(401).json({ error: "Please sign in first." });
      return;
    }
    const allowed =
      access === "staff" ||
      (access === "super" && req.staff.canAccessAllBranches) ||
      (Array.isArray(access) && can(req.staff, ...access));
    if (!allowed) {
      res.status(403).json({ error: "Your role does not allow this." });
      return;
    }

    // Only plain paths, so "/orders/10e-1" cannot slip past the branch check as order 1.
    if (!/^(\/[a-z-]+|\/[1-9]\d{0,9})+$/.test(req.path)) {
      res.status(404).json({ error: "Not found" });
      return;
    }

    if (!req.staff.canAccessAllBranches) {
      if (!req.staff.branchId) {
        res
          .status(403)
          .json({
            error:
              "Your account has no branch yet. Ask the Super Admin to set one.",
          });
        return;
      }
      const problem = await checkBranch(req, req.staff.branchId);
      if (problem) {
        res.status(403).json({ error: problem });
        return;
      }
    }
    next();
  } catch (err) {
    next(err);
  }
}
