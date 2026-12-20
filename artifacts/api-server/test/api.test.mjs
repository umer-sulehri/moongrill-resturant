// Runs the real API against a throw-away database:
//   createdb moon_grill_test   (then push the schema and import the menu)
//   TEST_DATABASE_URL=postgres://localhost/moon_grill_test pnpm test
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import pg from "pg";

const url = process.env.TEST_DATABASE_URL;
if (!url || !/test/.test(new URL(url).pathname)) throw new Error("Set TEST_DATABASE_URL to a database with 'test' in its name.");

const PORT = 5987;
const BASE = `http://127.0.0.1:${PORT}/api`;
const PASSWORD = crypto.randomBytes(9).toString("base64url");
const client = new pg.Client({ connectionString: url });
const run = crypto.randomBytes(3).toString("hex");
const cookies = {};
let server, uploads, dish, branches;

const hash = (pw) => {
  const salt = crypto.randomBytes(16).toString("hex");
  return `${salt}:${crypto.scryptSync(pw, salt, 64).toString("hex")}`;
};
async function api(method, route, body, who) {
  const res = await fetch(BASE + route, {
    method,
    headers: { "Content-Type": "application/json", ...(who ? { cookie: cookies[who] } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, body: json, headers: res.headers };
}
const q = async (text, values) => (await client.query(text, values)).rows;
async function login(username, password = PASSWORD) {
  const r = await api("POST", "/auth/login", { username, password });
  return { ...r, cookie: r.headers.get("set-cookie")?.split(";")[0] };
}
const order = (extra = {}) => ({
  branchId: branches[0].id, channel: "website", orderType: "pickup", paymentMethod: "cash_at_restaurant",
  customerName: "Test Guest", customerPhone: "03001234567",
  items: [{ menuItemId: dish.id, variantId: dish.variants[0].id, addonOptionIds: [], quantity: 1 }], ...extra,
});

before(async () => {
  uploads = await mkdtemp(path.join(tmpdir(), "mg-uploads-"));
  await client.connect();
  server = spawn("node", ["dist/index.mjs"], {
    env: { ...process.env, DATABASE_URL: url, API_PORT: String(PORT), UPLOAD_DIR: uploads, DESKTOP_DIR: uploads, MOBILE_DIR: uploads, LOG_LEVEL: "silent", SESSION_SECRET: "t".repeat(40), NODE_ENV: "test" },
    stdio: ["ignore", "ignore", "inherit"],
  });
  for (let i = 0; i < 80; i++) {
    if ((await fetch(`${BASE}/healthz`).catch(() => null))?.ok) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  branches = await q("select id from branches order by id");
  const people = [["super", "super-admin", null], ["owner1", "owner", 0], ["cashier1", "cashier", 0], ["cashier2", "cashier", 1], ["chef1", "chef", 0], ["hr1", "hr-manager", 0], ["stock1", "inventory-manager", 0], ["money1", "accountant", 0]];
  for (const [name, role, b] of people) {
    await q(
      `insert into staff_users (username, full_name, password_hash, role_id, branch_id)
       select $1, $1, $2, id, $3 from roles where slug = $4`,
      [`${name}_${run}`, hash(PASSWORD), b === null ? null : branches[b].id, role],
    );
    cookies[name] = (await login(`${name}_${run}`)).cookie;
    assert.ok(cookies[name], `${name} can sign in`);
  }
  const menu = await api("GET", `/menu/public?branchId=${branches[0].id}`);
  dish = menu.body.items.find((i) => i.name === "Chicken Karahi");
  assert.ok(dish, "run the menu import on the test database first");
});
after(async () => {
  server?.kill();
  await client.end();
  if (uploads) await rm(uploads, { recursive: true, force: true });
});

test("staff screens refuse visitors, public pages stay open", async () => {
  for (const p of ["/orders", "/inventory", "/hr", "/finance", "/roles", "/reservations", "/customers", "/billing", "/purchasing", "/admin/dashboard", "/kitchen/tickets", "/delivery", "/auth/nothing"])
    assert.ok([401, 404].includes((await api("GET", p)).status), p);
  for (const p of ["/branches", "/cms/homepage", `/menu/public?branchId=${branches[0].id}`]) assert.equal((await api("GET", p)).status, 200, p);
  assert.equal((await api("PATCH", "/roles/1", { permissions: [] })).status, 401);
  assert.equal((await api("POST", "/finance/transactions", {})).status, 401);
  assert.equal((await api("POST", "/orders", order({ channel: "pos" }))).status, 401);
  assert.equal((await api("GET", "/not-a-real-route", undefined, "super")).status, 403);
});

test("each role can only open its own work", async () => {
  const expected = {
    cashier1: { "/orders": 200, "/tables": 200, "/hr": 403, "/finance": 403, "/kitchen/tickets": 403, "/purchasing": 403 },
    chef1: { "/kitchen/tickets": 200, "/recipes": 200, "/inventory": 200, "/orders": 403, "/finance": 403, "/admin/dashboard": 403 },
    hr1: { "/hr": 200, "/orders": 403, "/inventory": 403 },
    owner1: { "/orders": 200, "/hr": 200, "/finance": 200, "/kitchen/tickets": 200 },
    super: { "/orders": 200, "/hr": 200, "/finance": 200, "/roles": 200 },
  };
  for (const [who, routes] of Object.entries(expected))
    for (const [route, status] of Object.entries(routes)) assert.equal((await api("GET", route, undefined, who)).status, status, `${who} ${route}`);
});

test("branch staff cannot see or change another branch", async () => {
  const mine = await api("POST", "/orders", order());
  assert.equal(mine.status, 201, JSON.stringify(mine.body));
  const id = mine.body.id;
  assert.equal((await api("GET", `/orders/${id}`, undefined, "cashier1")).status, 200);
  assert.equal((await api("GET", `/orders/${id}`, undefined, "cashier2")).status, 403);
  assert.equal((await api("PATCH", `/orders/${id}/status`, { status: "cancelled" }, "cashier2")).status, 403);
  const list = await api("GET", `/orders?branchId=${branches[0].id}`, undefined, "cashier2");
  assert.ok(list.body.every((o) => o.branchId === branches[1].id));
  assert.notEqual((await api("GET", `/orders/${id}0e-1`, undefined, "cashier2")).status, 200);
});

test("owners cannot make themselves or others super admin", async () => {
  const roles = (await api("GET", "/roles", undefined, "owner1")).body.roles;
  const superRole = roles.find((r) => r.slug === "super-admin").id;
  const cashier = roles.find((r) => r.slug === "cashier").id;
  const add = (roleId, username, password = "long-enough-1") =>
    api("POST", "/auth/users", { username, fullName: "New Person", password, roleId }, "owner1");
  assert.equal((await add(superRole, `bad_${run}`)).status, 403);
  assert.equal((await add(cashier, `weak_${run}`, "1234")).status, 400);
  assert.equal((await add(cashier, `good_${run}`)).status, 201);
  const [me] = await q("select id from staff_users where username=$1", [`owner1_${run}`]);
  assert.equal((await api("PATCH", `/auth/users/${me.id}`, { roleId: superRole }, "owner1")).status, 403);
  const [other] = await q("select id from staff_users where username=$1", [`cashier2_${run}`]);
  assert.equal((await api("PATCH", `/auth/users/${other.id}`, { password: "long-enough-2" }, "owner1")).status, 404);
  assert.equal((await api("PATCH", `/roles/${cashier}`, { permissions: [] }, "owner1")).status, 403);
});

test("a new password signs the person out everywhere; wrong tries are limited", async () => {
  const [u] = await q("select id from staff_users where username=$1", [`hr1_${run}`]);
  await api("PATCH", `/auth/users/${u.id}`, { password: "another-long-one" }, "super");
  assert.equal((await api("GET", "/auth/me", undefined, "hr1")).body.authenticated, false);
  const codes = [];
  for (let i = 0; i < 10; i++) codes.push((await login(`hr1_${run}`, "wrong")).status);
  assert.equal(codes[0], 401);
  assert.equal(codes.at(-1), 429);
});

test("prices come from the database and choices are checked", async () => {
  const [half, full] = dish.variants;
  const ok = await api("POST", "/orders", order({ items: [{ menuItemId: dish.id, variantId: full.id, addonOptionIds: [], quantity: 2, unitPrice: 1 }] }));
  assert.equal(ok.body.subtotal, 1690 * 2);
  assert.equal(half.price, 990);
  const bad = [
    order({ items: [{ menuItemId: dish.id, variantId: null, addonOptionIds: [], quantity: 1 }] }),
    order({ items: [{ menuItemId: dish.id, variantId: half.id, addonOptionIds: [5], quantity: 1 }] }),
    order({ items: [{ menuItemId: dish.id, variantId: half.id, addonOptionIds: [], quantity: 0 }] }),
    order({ couponCode: "NOT-REAL" }),
    order({ orderType: "delivery", paymentMethod: "cod", deliveryAddress: "House 1", deliveryZone: "Mars" }),
    order({ orderType: "delivery", paymentMethod: "cod", deliveryAddress: "House 1", deliveryZone: "Surrounding Chak Areas" }),
    order({ paymentMethod: "cod" }),
  ];
  for (const b of bad) {
    const r = await api("POST", "/orders", b);
    assert.equal(r.status, 400, JSON.stringify(r.body));
    assert.ok(r.body.error);
  }
});

test("sold out and dine-in only dishes cannot be ordered", async () => {
  const set = (field, v) => q(`update branch_menu_items set ${field}=$1 where menu_item_id=$2 and branch_id=$3`, [v, dish.id, branches[0].id]);
  await set("is_available", false);
  const menu = await api("GET", `/menu/public?branchId=${branches[0].id}`);
  assert.equal(menu.body.items.find((i) => i.id === dish.id)?.isAvailable, false, "still listed, marked sold out");
  assert.match((await api("POST", "/orders", order())).body.error, /sold out/);
  await set("is_available", true);
  await set("pickup_enabled", false);
  assert.match((await api("POST", "/orders", order())).body.error, /takeaway/);
  await set("pickup_enabled", true);
});

test("a double tap makes one order, and a one-use coupon works once", async () => {
  const key = crypto.randomUUID();
  const same = await Promise.all(Array.from({ length: 4 }, () => api("POST", "/orders", order({ idempotencyKey: key }))));
  assert.deepEqual(same.map((r) => r.status), [201, 201, 201, 201]);
  assert.equal(new Set(same.map((r) => r.body.orderNumber)).size, 1);

  const code = `ONE${run}`.toUpperCase();
  await q("insert into promotions (code,title,discount_type,discount_value,usage_limit) values ($1,'Test','fixed',100,1)", [code]);
  const many = await Promise.all(Array.from({ length: 5 }, () => api("POST", "/orders", order({ couponCode: code }))));
  assert.equal(many.filter((r) => r.status === 201).length, 1);
});

test("tracking shows progress but no private details", async () => {
  const { body } = await api("POST", "/orders", order({ customerNotes: "secret note" }));
  assert.match(body.orderNumber, /^MG-\d{4}-[A-Z2-9]{6}$/);
  const t = (await api("GET", `/orders/track/${body.orderNumber}`)).body;
  assert.equal(t.customerName, "Test");
  assert.equal(t.customerPhone, "");
  assert.equal(JSON.stringify(t).includes("secret note"), false);
});

test("adding dishes at the same time keeps the bill right, and paid orders ask for the rest", async () => {
  const made = await api("POST", "/orders", order({ channel: "pos" }), "cashier1");
  assert.equal(made.status, 201, JSON.stringify(made.body));
  assert.equal(made.body.paymentStatus, "verified");
  const items = [{ menuItemId: dish.id, variantId: dish.variants[0].id, quantity: 1 }];
  await Promise.all(Array.from({ length: 5 }, () => api("POST", `/orders/${made.body.id}/items`, { items }, "cashier1")));
  const { body } = await api("GET", `/orders/${made.body.id}`, undefined, "cashier1");
  assert.equal(body.subtotal, 990 * 6);
  assert.equal(body.paymentStatus, "unpaid");
});

test("the kitchen sees each dish's progress but cannot complete or cancel", async () => {
  const { body } = await api("POST", "/orders", order());
  const ticket = async () => (await api("GET", "/kitchen/tickets", undefined, "chef1")).body.find((t) => t.orderId === body.id);
  await api("PATCH", `/orders/${body.id}/items/${(await ticket()).items[0].id}/kitchen-status`, { kitchenStatus: "ready" }, "chef1");
  assert.equal((await ticket()).items[0].kitchenStatus, "ready");
  const set = (status, who) => api("PATCH", `/orders/${body.id}/status`, { status }, who).then((r) => r.status);
  assert.equal(await set("preparing", "chef1"), 200);
  assert.equal(await set("cancelled", "chef1"), 403);
  assert.equal(await set("completed", "cashier1"), 409, "pay first");
  assert.equal((await api("PATCH", `/orders/${body.id}/payment`, { paymentStatus: "verified" }, "cashier1")).status, 200);
  assert.equal(await set("completed", "cashier1"), 200);
  assert.equal(await set("pending", "cashier1"), 400);
  const bump = (kitchenStatus) => api("POST", `/orders/${body.id}/items/bump`, { kitchenStatus }, "chef1").then((r) => r.status);
  assert.equal(await bump("anything"), 400);
  assert.equal(await bump("ready"), 409, "a finished order stays finished");
});

test("counter takeaway is paid, table and delivery orders are not paid yet", async () => {
  const pos = (extra) => api("POST", "/orders", order({ channel: "pos", paymentMethod: "cash_at_restaurant", ...extra }), "cashier1").then((r) => r.body.paymentStatus);
  assert.equal(await pos({ orderType: "pickup" }), "verified");
  assert.equal(await pos({ orderType: "dine_in", tableNumber: "T-01" }), "unpaid");
});

const newTable = async () => {
  const name = `X${crypto.randomBytes(3).toString("hex")}`;
  const [t] = await q("insert into restaurant_tables (branch_id, name, section, capacity, status) values ($1, $2, 'Test', 4, 'available') returning id, name", [branches[0].id, name]);
  return { ...t, now: async () => (await q("select status, active_session_id from restaurant_tables where id=$1", [t.id]))[0] };
};
const posOrder = async (extra) => (await api("POST", "/orders", order({ channel: "pos", orderType: "dine_in", ...extra }), "cashier1")).body;

test("a table is busy while its order is open, and free when it is completed", async () => {
  const t = await newTable();
  const [a, b] = await Promise.all([posOrder({ tableNumber: t.name }), posOrder({ tableNumber: t.name })]);
  assert.equal((await t.now()).status, "occupied");
  assert.equal((await q("select count(*)::int n from table_sessions where table_id=$1", [t.id]))[0].n, 1);
  assert.equal((await api("POST", `/tables/${t.id}/close-session`, {}, "cashier1")).status, 409);
  assert.equal((await api("PATCH", `/tables/${t.id}`, { status: "available" }, "cashier1")).status, 409);
  for (const [o, after] of [[a, "occupied"], [b, "available"]]) {
    await api("PATCH", `/orders/${o.id}/payment`, { paymentStatus: "verified" }, "cashier1");
    assert.equal((await api("PATCH", `/orders/${o.id}/status`, { status: "completed" }, "cashier1")).status, 200);
    assert.equal((await t.now()).status, after);
  }
});

test("joined tables share one bill and become free together", async () => {
  const [a, b] = [await newTable(), await newTable()];
  const o = await posOrder({ tableNumber: a.name });
  assert.equal((await api("POST", `/tables/${a.id}/merge`, { targetTableId: a.id }, "cashier1")).status, 400);
  assert.equal((await api("POST", `/tables/${a.id}/merge`, { targetTableId: b.id }, "cashier1")).status, 200);
  assert.equal((await api("GET", `/orders/${o.id}`, undefined, "cashier1")).body.tableNumber, b.name);
  await api("PATCH", `/orders/${o.id}/payment`, { paymentStatus: "verified" }, "cashier1");
  await api("PATCH", `/orders/${o.id}/status`, { status: "completed" }, "cashier1");
  assert.deepEqual([(await a.now()).status, (await b.now()).status], ["available", "available"]);
});

test("one order has one bill, and its total follows the order", async () => {
  const o = await posOrder({ tableNumber: null });
  const bill = (extra = {}) => api("POST", "/billing", { orderId: o.id, paymentStatus: "unpaid", ...extra }, "cashier1");
  const made = await Promise.all([bill(), bill(), bill()]);
  assert.ok(made.every((r) => r.status === 201), JSON.stringify(made[0].body));
  assert.equal(new Set(made.map((r) => r.body.id)).size, 1);
  assert.equal((await bill({ discountAmount: 1e6, notes: "x" })).status, 400);
  assert.equal((await bill({ discountAmount: 50 })).status, 400, "a discount needs a reason");
  assert.equal((await bill({ discountAmount: 50, notes: "late food" })).status, 201);
  const id = made[0].body.id;
  const pay = (amountPaid) => api("PATCH", `/billing/${id}/pay`, amountPaid === undefined ? {} : { amountPaid }, "cashier1").then((r) => r.status);
  assert.equal(await pay(1), 400);
  await api("POST", `/orders/${o.id}/items`, { items: [{ menuItemId: dish.id, variantId: dish.variants[0].id, addonOptionIds: [], quantity: 1 }] }, "cashier1");
  assert.equal(await pay(), 409, "dishes were added after the bill");
  const last = (await bill()).body;
  assert.equal(await pay(), 200);
  assert.equal(await pay(), 409);
  assert.equal((await bill()).status, 409);
  const done = (await api("GET", `/orders/${o.id}`, undefined, "cashier1")).body;
  assert.equal(done.paymentStatus, "verified");
  assert.equal(done.grandTotal, last.grandTotal);
});

const newItem = async (currentStock) => {
  const name = `Test ${crypto.randomBytes(4).toString("hex")}`;
  const r = await api("POST", "/inventory/items", { branchId: branches[0].id, sku: name, name, category: "Poultry", unit: "kg", currentStock, unitCost: 100 }, "stock1");
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const id = r.body.id;
  return {
    id, name,
    // The balance must always equal the sum of its records.
    stock: async () => {
      const [x] = await q("select i.current_stock::float a, coalesce((select sum(quantity) from stock_movements where inventory_item_id=i.id and store_id is null),0)::float b from inventory_items i where id=$1", [id]);
      assert.ok(Math.abs(x.a - x.b) < 1e-6, `stock ${x.a} but records say ${x.b}`);
      return x.a;
    },
  };
};

test("stock never goes below zero and every change is recorded", async () => {
  const item = await newItem(10);
  const out = await Promise.all(Array.from({ length: 5 }, () => api("POST", "/inventory/stock-out", { inventoryItemId: item.id, toStoreName: "BarbiQ", quantity: 4 }, "stock1")));
  assert.equal(out.filter((r) => r.status === 201).length, 2);
  assert.equal(await item.stock(), 2);
  assert.equal((await api("POST", "/inventory/movements", { inventoryItemId: item.id, movementType: "wastage", quantity: 5, reason: "x" }, "stock1")).status, 409);
  assert.equal((await api("PATCH", `/inventory/items/${item.id}`, { currentStock: 7 }, "stock1")).status, 200);
  assert.equal(await item.stock(), 7);
  assert.equal((await api("PATCH", `/inventory/items/${item.id}`, { minStock: 1 }, "stock1")).body.currentStock, 7, "editing one field keeps the rest");
  assert.equal((await api("DELETE", `/inventory/items/${item.id}`, undefined, "stock1")).status, 409);
  await api("POST", "/inventory/movements", { inventoryItemId: item.id, movementType: "wastage", quantity: 7, reason: "spoiled" }, "stock1");
  assert.equal((await api("DELETE", `/inventory/items/${item.id}`, undefined, "stock1")).status, 409, "BarbiQ still has some");
  const { id: bbq } = await centerStock("barbiq", item);
  await api("POST", "/inventory/count", { storeId: bbq, lines: [{ inventoryItemId: item.id, left: 0 }] }, "stock1");
  assert.equal((await api("DELETE", `/inventory/items/${item.id}`, undefined, "stock1")).status, 200);
  assert.ok((await q("select count(*)::int n from stock_movements where inventory_item_id=$1", [item.id]))[0].n >= 5, "history stays");
  assert.ok(!(await api("GET", "/inventory", undefined, "stock1")).body.items.some((i) => i.id === item.id));
});

test("goods are received once, and suppliers are not overpaid", async () => {
  const item = await newItem(0);
  const supplier = (await api("POST", "/purchasing/suppliers", { name: item.name, phone: "03001234567" }, "stock1")).body;
  const po = (await api("POST", "/purchasing/orders", { supplierId: supplier.id, branchId: branches[0].id, items: [{ inventoryItemId: item.id, quantity: 10, unitCost: 100 }] }, "stock1")).body;
  const got = await Promise.all(Array.from({ length: 4 }, () => api("POST", `/purchasing/orders/${po.id}/receive`, {}, "stock1")));
  assert.deepEqual(got.map((r) => r.status).sort(), [200, 409, 409, 409]);
  assert.equal(await item.stock(), 10);
  const pay = await Promise.all([600, 600].map((amount) => api("POST", "/purchasing/payments", { supplierId: supplier.id, purchaseOrderId: po.id, amount }, "stock1")));
  assert.deepEqual(pay.map((r) => r.status).sort(), [201, 409]);
});

test("an order cancelled before cooking gives its ingredients back", async () => {
  const item = await newItem(10);
  const [recipe] = await q("insert into recipes (menu_item_id, menu_item_name, name) values ($1, 'Test', 'Test') returning id", [dish.id]);
  await q("insert into recipe_ingredients (recipe_id, inventory_item_id, inventory_item_name, quantity, unit) values ($1, $2, 'Test', 3, 'kg')", [recipe.id, item.id]);
  await q("update recipes set is_active = (id = $2) where menu_item_id = $1", [dish.id, recipe.id]);
  try {
    const set = (o, status) => api("PATCH", `/orders/${o.id}/status`, { status }, "cashier1");
    const a = await posOrder(), b = await posOrder();
    assert.equal(await item.stock(), 4);
    await set(a, "cancelled");
    assert.equal(await item.stock(), 7);
    await set(b, "preparing");
    await set(b, "cancelled");
    assert.equal(await item.stock(), 7, "cooked food does not come back");
    await Promise.all([posOrder(), posOrder(), posOrder()]);
    assert.equal(await item.stock(), 0);
  } finally {
    await q("update recipes set is_active = (id <> $2) where menu_item_id = $1", [dish.id, recipe.id]);
  }
});

/** Stock of one center, checked against its own records. */
const centerStock = async (code, item) => {
  const [x] = await q(
    `select s.id, coalesce((select quantity from store_stock_balances where store_id=s.id and inventory_item_id=$2),0)::float a,
      coalesce((select sum(quantity) from stock_movements where store_id=s.id and inventory_item_id=$2),0)::float b
     from stores s where s.code=$1 and s.branch_id=$3`, [code, item.id, branches[0].id]);
  assert.ok(Math.abs(x.a - x.b) < 1e-6, `${code} has ${x.a} but records say ${x.b}`);
  return x;
};
const today = () => new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10);
const usageOf = async (storeId, item) =>
  (await api("GET", `/inventory/usage?from=${today()}&to=${today()}`, undefined, "stock1")).body.rows.find((r) => r.storeId === storeId && r.inventoryItemId === item.id);

test("every branch has its own main store and 8 centers", async () => {
  await api("GET", "/inventory", undefined, "super");
  const rows = await q("select branch_id, count(*)::int n, count(*) filter (where store_type='main')::int main from stores where is_active group by 1");
  assert.equal(rows.length, branches.length);
  for (const r of rows) assert.deepEqual([r.n, r.main], [9, 1]);
  const mine = (await api("GET", "/inventory", undefined, "stock1")).body;
  assert.ok(mine.stores.every((s) => s.branchId === branches[0].id));
});

test("a center's stock: given, used, wasted, counted and sent back all add up", async () => {
  const item = await newItem(50);
  const { id: bbq } = await centerStock("barbiq", item);
  const give = (quantity) => api("POST", "/inventory/stock-out", { toStoreId: bbq, lines: [{ inventoryItemId: item.id, quantity }] }, "stock1");
  assert.equal((await give(20)).status, 201);
  assert.equal((await give(31)).status, 409, "more than the store has");
  assert.equal(await item.stock(), 30);
  const move = (movementType, quantity) => api("POST", "/inventory/movements", { inventoryItemId: item.id, storeId: bbq, movementType, quantity, reason: "test" }, "stock1");
  assert.equal((await move("wastage", 2)).status, 201);
  assert.equal((await move("stock_return", 5)).status, 201);
  assert.equal((await move("center_use", 100)).status, 409);
  assert.equal(await item.stock(), 35);
  assert.equal((await api("POST", "/inventory/count", { storeId: bbq, lines: [{ inventoryItemId: item.id, left: 4 }] }, "stock1")).body.changed, 1);
  assert.equal((await centerStock("barbiq", item)).a, 4);
  const u = await usageOf(bbq, item);
  assert.deepEqual([u.opening, u.got, u.used, u.wasted, u.returned, u.corrected, u.closing], [0, 20, 9, 2, 5, 0, 4]);
  const ledger = (await api("GET", `/inventory/ledger?inventoryItemId=${item.id}&place=${bbq}`, undefined, "stock1")).body;
  assert.deepEqual(ledger.map((l) => l.balance), [4, 13, 18, 20]);
  const main = (await api("GET", `/inventory/ledger?inventoryItemId=${item.id}&place=main`, undefined, "stock1")).body;
  assert.deepEqual(main.map((l) => l.balance), [35, 30, 50]);
  assert.equal((await api("DELETE", `/inventory/items/${item.id}`, undefined, "stock1")).status, 409);
  assert.equal((await api("PATCH", `/inventory/items/${item.id}`, { unit: "g" }, "stock1")).status, 409);
});

test("giving a list of items is all or nothing", async () => {
  const a = await newItem(10), b = await newItem(1);
  const { id } = await centerStock("chinese", a);
  const r = await api("POST", "/inventory/stock-out", { toStoreId: id, lines: [{ inventoryItemId: a.id, quantity: 5 }, { inventoryItemId: b.id, quantity: 5 }] }, "stock1");
  assert.equal(r.status, 409);
  assert.equal(await a.stock(), 10);
});

test("a dish uses the stock of its own center first, then the main store", async () => {
  const item = await newItem(10);
  const { id } = await centerStock("pakistani", item);
  await api("POST", "/inventory/stock-out", { toStoreId: id, lines: [{ inventoryItemId: item.id, quantity: 4 }] }, "stock1");
  const [recipe] = await q("insert into recipes (menu_item_id, menu_item_name, name, center_code) values ($1, 'Test', 'Test', 'pakistani') returning id", [dish.id]);
  await q("insert into recipe_ingredients (recipe_id, inventory_item_id, inventory_item_name, quantity, unit) values ($1, $2, 'Test', 3, 'kg')", [recipe.id, item.id]);
  await q("update recipes set is_active = (id = $2) where menu_item_id = $1", [dish.id, recipe.id]);
  try {
    await posOrder();
    const second = await posOrder();
    assert.equal((await centerStock("pakistani", item)).a, 0);
    assert.equal(await item.stock(), 4);
    let u = await usageOf(id, item);
    assert.deepEqual([u.got, u.used, u.closing], [6, 6, 0]);
    await api("PATCH", `/orders/${second.id}/status`, { status: "cancelled" }, "cashier1");
    assert.equal((await centerStock("pakistani", item)).a, 1, "each part goes back where it came from");
    assert.equal(await item.stock(), 6);
    u = await usageOf(id, item);
    assert.deepEqual([u.got, u.used, u.closing], [4, 3, 1]);
  } finally {
    await q("update recipes set is_active = (id <> $2) where menu_item_id = $1", [dish.id, recipe.id]);
  }
});

test("what to buy: centers first, less what is in the store and on order", async () => {
  const item = await newItem(10);
  await api("PATCH", `/inventory/items/${item.id}`, { minStock: 0 }, "stock1");
  const a = (await centerStock("tandoor", item)).id, b = (await centerStock("bar", item)).id;
  const keep = (storeId, n) => api("POST", "/inventory/levels", { storeId, inventoryItemId: item.id, keep: n }, "stock1");
  await keep(a, 30); await keep(b, 10);
  const plan = async () => (await api("GET", "/inventory", undefined, "stock1")).body.toBuy.find((p) => p.inventoryItemId === item.id);
  let p = await plan();
  assert.deepEqual([p.need, p.canGiveNow, p.buy, p.centers.map((c) => c.buy)], [40, 10, 30, [22.5, 7.5]]);
  const supplier = (await api("POST", "/purchasing/suppliers", { name: item.name, phone: "03001234567" }, "stock1")).body;
  const po = (await api("POST", "/purchasing/orders", { supplierId: supplier.id, branchId: branches[0].id, items: [{ inventoryItemId: item.id, quantity: 25, unitCost: 10 }] }, "stock1")).body;
  p = await plan();
  assert.deepEqual([p.onOrder, p.buy], [25, 5]);
  // Only 20 came, at another price.
  const got = await api("POST", `/purchasing/orders/${po.id}/receive`, { lines: [{ quantity: 20, unitCost: 12 }] }, "stock1");
  assert.deepEqual([got.status, got.body.totalAmount, got.body.items[0].quantity, got.body.items[0].receivedQuantity], [200, 240, 25, 20]);
  assert.equal(await item.stock(), 30);
  assert.equal((await plan()).buy, 10);
});

test("buying: already here and paid in one step, a cancelled order adds nothing", async () => {
  const item = await newItem(0);
  const supplier = (await api("POST", "/purchasing/suppliers", { name: item.name, phone: "03001234567" }, "stock1")).body;
  const buy = (extra) => api("POST", "/purchasing/orders", { supplierId: supplier.id, branchId: branches[0].id, items: [{ inventoryItemId: item.id, quantity: 10, unitCost: 100 }], ...extra }, "stock1");
  const now = await buy({ receivedNow: true, paidNow: { amount: 400, paymentMethod: "cash" } });
  assert.deepEqual([now.status, now.body.status, now.body.paidAmount], [201, "received", 400]);
  assert.equal(await item.stock(), 10);
  assert.equal((await buy({ receivedNow: true, paidNow: { amount: 4000, paymentMethod: "cash" } })).status, 409);
  assert.equal(await item.stock(), 10, "nothing is saved when the payment is wrong");
  const later = (await buy({})).body;
  const owed = async () => (await api("GET", "/purchasing", undefined, "stock1")).body.suppliers.find((s) => s.id === supplier.id)?.outstandingBalance;
  assert.equal(await owed(), 600, "goods that did not come are not owed");
  assert.equal((await api("DELETE", `/purchasing/suppliers/${supplier.id}`, undefined, "stock1")).status, 409);
  assert.equal((await api("POST", `/purchasing/orders/${later.id}/cancel`, {}, "stock1")).status, 200);
  assert.equal((await api("POST", `/purchasing/orders/${later.id}/receive`, {}, "stock1")).status, 409);
  assert.equal((await api("POST", "/purchasing/payments", { supplierId: supplier.id, amount: 601 }, "stock1")).status, 409);
  assert.equal((await api("POST", "/purchasing/payments", { supplierId: supplier.id, amount: 600 }, "stock1")).status, 201);
  assert.equal(await owed(), 0);
  assert.equal((await api("DELETE", `/purchasing/suppliers/${supplier.id}`, undefined, "stock1")).status, 200);
  assert.equal((await q("select count(*)::int n from supplier_payments where supplier_id=$1", [supplier.id]))[0].n, 2, "payments stay");
});

test("the photo of a supplier's bill is private, and only an uploaded file is accepted", async () => {
  const item = await newItem(0);
  const supplier = (await api("POST", "/purchasing/suppliers", { name: item.name, phone: "03001234567" }, "stock1")).body;
  const po = (await api("POST", "/purchasing/orders", { supplierId: supplier.id, branchId: branches[0].id, collectorName: "Ali", items: [{ inventoryItemId: item.id, quantity: 1, unitCost: 10 }] }, "stock1")).body;
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const link = (await api("POST", "/storage/uploads/request-url", { name: "bill.png", size: png.length, contentType: "image/png" }, "stock1")).body;
  assert.ok((await fetch(new URL(link.uploadURL, BASE), { method: "PUT", body: png, headers: { "Content-Type": "image/png" } })).ok);
  const add = (receiptUrl, who) => api("POST", `/purchasing/orders/${po.id}/bill-photo`, { receiptUrl }, who);
  assert.equal((await add("https://example.com/x.png", "stock1")).status, 400);
  assert.equal((await add(link.objectPath, "cashier1")).status, 403);
  assert.equal((await add(link.objectPath, "stock1")).status, 200);
  const see = (who) => fetch(`${BASE}/storage${link.objectPath}`, { headers: who ? { cookie: cookies[who] } : {} }).then((r) => r.status);
  assert.deepEqual([await see(), await see("cashier1"), await see("stock1")], [403, 403, 200]);
  const saved = (await api("GET", "/purchasing", undefined, "stock1")).body.purchaseOrders.find((p) => p.id === po.id);
  assert.deepEqual([saved.receiptUrl, saved.collectorName], [link.objectPath, "Ali"]);
});

const APP = "Mozilla/5.0 Electron MoonGrillDesktop/1.0.0";
const call = async (method, route, { body, cookie, agent = "browser" } = {}) => {
  const res = await fetch(BASE + route, { method, headers: { "Content-Type": "application/json", "User-Agent": agent, ...(cookie ? { cookie } : {}) }, body: body && JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => null), cookie: res.headers.get("set-cookie")?.split(";")[0] };
};
const roleId = async (slug) => (await q("select id from roles where slug = $1", [slug]))[0].id;

test("the Home page shows branch staff only their own branch's sales", async () => {
  const seen = async (who) => (await api("GET", "/admin/dashboard", undefined, who)).body.revenueByBranch.map((b) => b.branchId);
  assert.deepEqual(await seen("owner1"), [branches[0].id]);
  assert.deepEqual((await seen("super")).sort(), branches.map((b) => b.id).sort());
});

test("desktop logins are separate, and only the Super Admin controls them", async () => {
  const person = { username: `till_${run}`, fullName: "Till", password: PASSWORD, roleId: await roleId("cashier"), branchId: branches[0].id, app: "desktop" };
  assert.equal((await api("POST", "/auth/users", person, "owner1")).status, 403);
  assert.equal((await api("GET", "/auth/users?app=desktop", undefined, "owner1")).status, 403);
  assert.equal((await api("POST", "/auth/users", { ...person, roleId: await roleId("super-admin") }, "super")).status, 403);
  assert.equal((await api("POST", "/auth/users", { ...person, branchId: null }, "super")).status, 400);
  const made = await api("POST", "/auth/users", person, "super");
  assert.equal(made.status, 201, JSON.stringify(made.body));
  assert.equal((await api("POST", "/auth/users", person, "super")).status, 409);
  assert.equal((await api("PATCH", `/auth/users/${made.body.id}`, { password: "another-one-9" }, "owner1")).status, 403);
  const names = async (route) => (await api("GET", route, undefined, "super")).body.map((u) => u.username);
  assert.ok(!(await names("/auth/users")).includes(person.username));
  assert.ok((await names("/auth/users?app=desktop")).includes(person.username));

  const signIn = (username, agent) => call("POST", "/auth/login", { body: { username, password: PASSWORD }, agent });
  assert.equal((await signIn(person.username)).status, 403);
  assert.equal((await signIn(`cashier1_${run}`, APP)).status, 403);
  const { cookie, status } = await signIn(person.username, APP);
  assert.equal(status, 200);
  assert.equal((await call("GET", "/orders", { cookie, agent: APP })).status, 200);
  assert.equal((await call("GET", "/finance", { cookie, agent: APP })).status, 403);
  assert.equal((await call("GET", "/orders", { cookie })).status, 401, "a desktop login does not work in a browser");
  assert.equal((await call("GET", "/orders", { cookie: cookies.cashier1, agent: APP })).status, 401, "a website login does not work in the app");
  assert.ok((await api("GET", "/auth/users?app=desktop", undefined, "super")).body.find((u) => u.username === person.username).lastLoginAt);

  assert.equal((await api("PATCH", `/auth/users/${made.body.id}`, { isActive: false }, "super")).status, 200);
  assert.equal((await call("GET", "/orders", { cookie, agent: APP })).status, 401, "switched off means signed out");
  assert.equal((await signIn(person.username, APP)).status, 401);
});

test("only the Super Admin deletes logins, and a job in use stays", async () => {
  const job = (await api("POST", "/roles", { name: `Helper ${run}`, permissions: ["orders.view"] }, "super")).body;
  const username = `helper_${run}`;
  const made = await api("POST", "/auth/users", { username, fullName: "Helper", password: PASSWORD, roleId: job.id, branchId: branches[0].id }, "super");
  assert.equal(made.status, 201);
  cookies.helper = (await login(username)).cookie;
  assert.equal((await api("GET", "/orders", undefined, "helper")).status, 200);
  const del = (id, who) => api("DELETE", `/auth/users/${id}`, undefined, who);
  assert.equal((await del(made.body.id)).status, 401);
  for (const who of ["owner1", "cashier1", "helper"]) assert.equal((await del(made.body.id, who)).status, 403, who);
  const me = (await api("GET", "/auth/me", undefined, "super")).body.user.id;
  assert.equal((await del(me, "super")).status, 400, "not yourself");
  const used = await api("DELETE", `/roles/${job.id}`, undefined, "super");
  assert.ok(used.status === 409 && used.body.error.includes(username), JSON.stringify(used.body));
  assert.equal((await del(made.body.id, "super")).status, 200);
  assert.equal((await del(made.body.id, "super")).status, 404);
  assert.equal((await api("GET", "/orders", undefined, "helper")).status, 401, "signed out at once");
  assert.ok(!(await login(username)).cookie);
  assert.equal((await api("DELETE", `/roles/${job.id}`, undefined, "super")).status, 200);
});

test("the Super Admin edits every part of a login", async () => {
  const username = `edit_${run}`, renamed = `edited_${run}`;
  const { id } = (await api("POST", "/auth/users", { username, fullName: "Before", password: PASSWORD, roleId: await roleId("cashier"), branchId: branches[0].id }, "super")).body;
  const edit = (body, who = "super", target = id) => api("PATCH", `/auth/users/${target}`, body, who);
  cookies.edited = (await login(username)).cookie;
  const change = { username: ` ${renamed.toUpperCase()} `, fullName: "After", roleId: await roleId("chef"), branchId: branches[1].id };
  for (const body of [{ username: renamed }, { fullName: "After" }, { branchId: branches[1].id }]) assert.equal((await edit(body, "owner1")).status, 403, JSON.stringify(body));
  assert.equal((await edit(change, "cashier1")).status, 403);
  assert.equal((await edit(change)).status, 200);
  const row = (await api("GET", "/auth/users", undefined, "super")).body.find((u) => u.id === id);
  assert.deepEqual([row.username, row.fullName, row.roleSlug, row.branchId], [renamed, "After", "chef", branches[1].id]);
  const me = (await api("GET", "/auth/me", undefined, "edited")).body.user;
  assert.deepEqual([me.roleSlug, me.branchId], ["chef", branches[1].id], "works at once, still signed in");
  assert.ok(!(await login(username)).cookie, "the old username stops working");
  assert.ok((await login(renamed)).cookie);
  assert.equal((await edit({ branchId: null })).status, 400, "a branch is needed");
  assert.equal((await edit({ branchId: 999999 })).status, 400);
  assert.equal((await edit({ username: "x" })).status, 400);
  assert.equal((await edit({})).status, 400);
  const own = (await api("GET", "/auth/me", undefined, "super")).body.user;
  assert.equal((await edit({ username: own.username })).status, 409);
  assert.equal((await edit({ isActive: false }, "super", own.id)).status, 400, "not yourself");
  assert.equal((await edit({ fullName: own.fullName, username: own.username, branchId: null }, "super", own.id)).status, 200);
  assert.equal((await edit({ isActive: false })).status, 200);
  assert.equal((await api("GET", "/auth/me", undefined, "edited")).body.authenticated, false, "switched off means signed out");
});

test("an advance is money out today and comes off the next salary slips, once", async () => {
  const name = `Adv ${run}`, month = "2026-12", date = "2026-12-05";
  const emp = (await api("POST", "/hr/employees", { name, phone: "03001234567", department: "Kitchen", designation: "Cook", joiningDate: date, baseSalary: 10000 }, "owner1")).body;
  const give = (amount, who = "owner1", extra = {}) => api("POST", "/hr/advances", { employeeId: emp.id, amount, date, paymentMethod: "cash", note: "Medicine", ...extra }, who);
  const slip = (body) => api("POST", "/hr/payroll", { employeeId: emp.id, month, ...body }, "owner1");
  const list = async () => (await api("GET", "/hr", undefined, "owner1")).body.advances.filter((a) => a.employeeId === emp.id);
  const money = () => q("select amount, account, category, branch_id from finance_transactions where description like $1 order by id", [`%${name}%`]);
  assert.equal((await give(100)).status, 201);
  assert.equal((await api("POST", "/hr/advances", { employeeId: emp.id, amount: 5, date })).status, 401);
  for (const who of ["cashier1", "chef1", "stock1"]) assert.equal((await give(5, who)).status, 403, who);
  for (const bad of [0, -5]) assert.equal((await give(bad)).status, 400);
  assert.equal((await give(5, "owner1", { date: "soon" })).status, 400);
  const second = await give(12000);
  assert.deepEqual([second.status, (await money()).map((m) => m.amount)], [201, [100, 12000]]);
  assert.deepEqual((await money())[0], { amount: 100, account: "cash", category: "Salaries", branch_id: branches[0].id });

  // A mistake can be deleted, with its money record
  const oops = (await give(777)).body;
  assert.equal((await api("DELETE", `/hr/advances/${oops.id}`, undefined, "cashier1")).status, 403);
  assert.equal((await api("DELETE", `/hr/advances/${oops.id}`, undefined, "owner1")).status, 200);
  assert.equal((await api("DELETE", `/hr/advances/${oops.id}`, undefined, "owner1")).status, 409);
  assert.equal((await money()).length, 2);

  // Never more than the salary or the advance, and the rest waits
  assert.equal((await slip({ advances: 12100 })).status, 400);
  assert.equal((await slip({ advances: 9500, deductions: 1000 })).status, 400);
  const first = await slip({ advances: 10000 });
  assert.deepEqual([first.status, first.body.netPayable], [201, 0]);
  assert.deepEqual((await list()).map((a) => a.takenOff).sort((a, b) => a - b), [100, 9900]);
  assert.equal((await api("PATCH", `/hr/payroll/${first.body.id}/pay`, {}, "owner1")).status, 200);
  assert.equal((await money()).length, 2, "nothing left to pay, so no money record");
  assert.equal((await api("DELETE", `/hr/advances/${second.body.id}`, undefined, "owner1")).status, 409, "already used");
  const both = await Promise.all([slip({ advances: 2100 }), slip({ advances: 2100 })]);
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 400], "the same advance is not taken off twice");
  assert.match((await slip({ advances: 1 })).body.error, /no advance/);
  const paid = both.find((r) => r.status === 201).body;
  assert.equal(paid.netPayable, 7900);
  await api("PATCH", `/hr/payroll/${paid.id}/pay`, {}, "owner1");
  assert.equal((await money()).reduce((s, m) => s + m.amount, 0), 20000, "two salaries, however they were paid");

  // Another branch
  const [far] = await q("insert into employees (employee_code, branch_id, name, phone, department, designation, joining_date) values ($1, $2, 'Far', '0300', 'Kitchen', 'Cook', $3) returning id", [`FAR-${run}`, branches[1].id, date]);
  assert.equal((await api("POST", "/hr/advances", { employeeId: far.id, amount: 5, date }, "owner1")).status, 403);
  const farAdvance = (await api("POST", "/hr/advances", { employeeId: far.id, amount: 5, date }, "super")).body;
  assert.equal((await api("DELETE", `/hr/advances/${farAdvance.id}`, undefined, "owner1")).status, 403);
});

test("the Super Admin can sign in as any job, with only that job's rights, and go back", async () => {
  const asCashier = { roleId: await roleId("cashier"), branchId: branches[0].id };
  for (const who of ["owner1", "cashier1", undefined]) assert.equal((await api("POST", "/auth/act-as", asCashier, who)).status, 403);
  assert.equal((await api("POST", "/auth/act-as", { roleId: asCashier.roleId }, "super")).status, 400);
  assert.equal((await api("POST", "/auth/act-as", { ...asCashier, roleId: await roleId("super-admin") }, "super")).status, 400);
  for (const { id, slug } of (await q("select id, slug from roles where slug <> 'super-admin'"))) {
    const { cookie } = await call("POST", "/auth/act-as", { body: { roleId: id, branchId: branches[1].id }, cookie: cookies.super });
    const { user } = (await call("GET", "/auth/me", { cookie })).body;
    assert.deepEqual([user.roleSlug, user.branchId, user.actingAs, user.canAccessAllBranches], [slug, branches[1].id, true, false]);
  }
  const { cookie } = await call("POST", "/auth/act-as", { body: asCashier, cookie: cookies.super });
  const status = async (route, c = cookie) => (await call("GET", route, { cookie: c })).status;
  assert.deepEqual([await status("/orders"), await status("/finance"), await status("/desktop"), await status("/auth/users")], [200, 403, 403, 403]);
  assert.match((await call("GET", "/auth/me", { cookie })).body.user.fullName, /\(as Cashier\)$/);
  const back = await call("POST", "/auth/act-as", { body: { roleId: null }, cookie });
  assert.deepEqual([await status("/finance", back.cookie), (await call("GET", "/auth/me", { cookie: back.cookie })).body.user.actingAs], [200, false]);
});

test("anyone can get the phone app, and a missing file is explained", async () => {
  const guest = async (p) => (await fetch(BASE + p)).status;
  assert.equal(await guest("/mobile"), 200);
  assert.equal(await guest("/mobile/download"), 404);
  await writeFile(path.join(uploads, "Moon-Grill.apk"), "app");
  assert.equal((await fetch(`${BASE}/mobile/download`, { method: "HEAD" })).status, 200, "some phone browsers ask about the file first");
  const file = await fetch(`${BASE}/mobile/download`);
  assert.equal(file.status, 200);
  assert.equal(file.headers.get("content-type"), "application/vnd.android.package-archive");
  assert.match(file.headers.get("content-disposition"), /Moon-Grill\.apk/);
});

test("only the Super Admin can download the desktop app", async () => {
  for (const p of ["/desktop", "/desktop/download/windows"]) {
    assert.equal((await api("GET", p)).status, 401);
    assert.equal((await api("GET", p, undefined, "owner1")).status, 403);
  }
  const info = await api("GET", "/desktop", undefined, "super");
  assert.deepEqual(info.body.files.map((f) => f.platform), ["windows", "mac"]);
  assert.equal((await api("GET", "/desktop/download/linux", undefined, "super")).status, 403);
});

test("stores and categories: same names refused, full ones not removed, other branches closed", async () => {
  const name = `Cold ${run}`;
  const add = () => api("POST", "/inventory/categories", { name, icon: "🧊" }, "stock1");
  const cat = await add();
  assert.equal(cat.status, 201);
  assert.equal((await add()).status, 409);
  const item = await newItem(0);
  await api("PATCH", `/inventory/items/${item.id}`, { category: name }, "stock1");
  assert.equal((await api("DELETE", `/inventory/categories/${cat.body.id}`, undefined, "stock1")).status, 409);
  await api("PATCH", `/inventory/categories/${cat.body.id}`, { name: `${name} room` }, "stock1");
  assert.equal((await q("select category from inventory_items where id=$1", [item.id]))[0].category, `${name} room`);
  const store = await api("POST", "/inventory/stores", { branchId: branches[0].id, name, storeType: "store" }, "stock1");
  assert.equal(store.status, 201);
  assert.equal((await api("PATCH", `/inventory/stores/${store.body.id}`, { isActive: false }, "stock1")).status, 200);
  const [other] = await q("select id from stores where branch_id=$1 and code='bar'", [branches[1].id]);
  assert.equal((await api("POST", "/inventory/stock-out", { toStoreId: other.id, lines: [{ inventoryItemId: item.id, quantity: 1 }] }, "stock1")).status, 403);
  assert.equal((await api("PATCH", `/inventory/stores/${other.id}`, { name: "x" }, "stock1")).status, 403);
  assert.equal((await api("POST", "/inventory/count", { storeId: store.body.id, lines: [{ inventoryItemId: item.id, left: 1 }] }, "chef1")).status, 403);
  assert.equal((await api("GET", "/inventory/ledger", undefined, "cashier1")).status, 403);
});

test("rider cash: the server counts it, and a difference needs a reason", async () => {
  const [zone] = (await api("GET", "/branches")).body[0].deliveryZones;
  assert.ok((await api("GET", "/delivery", undefined, "cashier1")).body.zones.some((z) => z.name === zone.name), "same areas as checkout");
  const rider = (await api("POST", "/delivery/riders", { name: "Test rider", phone: "0300" }, "cashier1")).body;
  const o = (await api("POST", "/orders", order({ orderType: "delivery", paymentMethod: "cod", deliveryAddress: "Street 1", deliveryZone: zone.name, items: [{ menuItemId: dish.id, variantId: dish.variants[0].id, addonOptionIds: [], quantity: 5 }] }))).body;
  const step = (body) => api("PATCH", `/delivery/orders/${o.id}`, body, "cashier1").then((r) => r.status);
  const give = (handedOverAmount, notes) => api("POST", "/delivery/handovers", { riderId: rider.id, orderIds: [o.id], expectedAmount: 1, handedOverAmount, notes }, "cashier1");
  assert.equal(await step({ deliveryStatus: "out_for_delivery" }), 409, "needs a rider");
  assert.equal(await step({ deliveryRiderId: rider.id, deliveryStatus: "out_for_delivery" }), 200);
  assert.equal((await give(o.grandTotal)).status, 409, "not delivered yet");
  assert.equal(await step({ deliveryStatus: "delivered", codCollected: true }), 200);
  assert.equal((await give(1)).status, 409);
  const short = await give(o.grandTotal - 100, "lost a note");
  assert.equal(short.status, 201, JSON.stringify(short.body));
  assert.equal(short.body.variance, -100);
  assert.equal((await give(o.grandTotal)).status, 409, "only once");
});

test("finance counts only money that was received", async () => {
  const pnl = async () => (await api("GET", "/finance", undefined, "money1")).body;
  const before = await pnl();
  const o = await posOrder();
  const unpaid = await pnl();
  assert.equal(unpaid.pnl.orderRevenue, before.pnl.orderRevenue);
  assert.equal(unpaid.pnl.unpaidOrders, before.pnl.unpaidOrders + o.grandTotal);
  await api("POST", "/billing", { orderId: o.id, paymentMethod: "card" }, "cashier1");
  const paid = await pnl();
  assert.equal(paid.pnl.orderRevenue, before.pnl.orderRevenue + o.grandTotal);
  assert.equal(paid.accounts.bank, before.accounts.bank + o.grandTotal);
});

test("pickups and deliveries get their own numbers, never the same one twice", async () => {
  const made = await Promise.all(Array.from({ length: 6 }, () => posOrder({ orderType: "pickup" })));
  const numbers = made.map((o) => o.dailyNumber).sort((a, b) => a - b);
  assert.deepEqual(numbers, numbers.map((_, i) => numbers[0] + i));
  const [zone] = (await api("GET", "/branches")).body[0].deliveryZones;
  const d = await posOrder({ orderType: "delivery", paymentMethod: "cod", deliveryAddress: "Street 1", deliveryZone: zone.name });
  assert.ok(d.dailyNumber >= 1);
  assert.equal((await posOrder({ tableNumber: (await newTable()).name })).dailyNumber, null, "a table has its own name");
  assert.ok(Math.abs(Date.now() - new Date(d.createdAt)) < 60_000, "the time of an order is right");
  // An old order that is still open keeps its number.
  await q("update orders set daily_number = 900, created_at = now() - interval '3 days' where id = $1", [made[0].id]);
  assert.equal((await posOrder({ orderType: "pickup" })).dailyNumber, 901);
  await q("update orders set status = 'cancelled' where daily_number >= 900");
});

test("staff choose the rider while taking a delivery", async () => {
  const [zone] = (await api("GET", "/branches")).body[0].deliveryZones;
  const rider = (await api("POST", "/delivery/riders", { name: "Rider One", phone: "0300" }, "cashier1")).body;
  const delivery = { orderType: "delivery", paymentMethod: "cod", deliveryAddress: "Street 1", deliveryZone: zone.name };
  const o = await posOrder({ ...delivery, deliveryRiderId: rider.id });
  assert.equal(o.deliveryRiderId, rider.id);
  assert.equal(o.deliveryRiderName, "Rider One");
  assert.equal((await posOrder(delivery)).deliveryRiderId, null, "a rider can be chosen later");
  assert.equal((await posOrder({ orderType: "pickup", deliveryRiderId: rider.id })).deliveryRiderId, null);
  assert.equal((await api("POST", "/orders", order({ ...delivery, channel: "pos", deliveryRiderId: 999999 }), "cashier1")).status, 400);
  // A guest on the website cannot choose a rider.
  const web = (await api("POST", "/orders", order({ ...delivery, deliveryRiderId: rider.id, items: [{ menuItemId: dish.id, variantId: dish.variants[0].id, addonOptionIds: [], quantity: 5 }] }))).body;
  assert.ok(web.id, JSON.stringify(web));
  assert.deepEqual(await q("select delivery_rider_id from orders where id = $1", [web.id]), [{ delivery_rider_id: null }]);
  // The rider is already known, so the order can leave.
  assert.equal((await api("PATCH", `/delivery/orders/${o.id}`, { deliveryStatus: "out_for_delivery" }, "cashier1")).status, 200);
});

test("an advance on a delivery: the rider brings only the rest, and finance counts each part once", async () => {
  const money = async () => (await api("GET", "/finance", undefined, "money1")).body;
  const [zone] = (await api("GET", "/branches")).body[0].deliveryZones;
  const rider = (await api("POST", "/delivery/riders", { name: "Rider Two", phone: "0300" }, "cashier1")).body;
  const delivery = { orderType: "delivery", paymentMethod: "cod", deliveryAddress: "Street 1", deliveryZone: zone.name, deliveryRiderId: rider.id };
  const before = await money();
  const o = await posOrder({ ...delivery, advance: { amount: 100, method: "bank_transfer" } });
  const total = o.grandTotal;
  assert.deepEqual([o.paymentStatus, o.paymentMethod, o.payments.length, o.payments[0].amount], ["unpaid", "cod", 1, 100]);
  let now = await money();
  assert.equal(now.accounts.bank, before.accounts.bank + 100);
  assert.equal(now.pnl.orderRevenue, before.pnl.orderRevenue + 100);
  assert.equal(now.pnl.unpaidOrders, before.pnl.unpaidOrders + total - 100);

  const pay = (amount, left, method = "qr_payment", as = "cashier1") => api("POST", `/orders/${o.id}/payments`, { amount, method, left }, as);
  assert.equal((await pay(50, total - 100, "qr_payment", "chef1")).status, 403);
  for (const bad of [0, -5, 1.5, total]) assert.equal((await pay(bad, total - 100)).status, 400, String(bad));
  assert.equal((await pay(50, total - 100, "gold")).status, 400);
  const twice = await Promise.all([pay(50, total - 100), pay(50, total - 100)]);
  assert.deepEqual(twice.map((r) => r.status).sort(), [200, 409], "pressed twice, counted once");
  // A wrong one can be removed.
  const extra = (await pay(20, total - 150, "card")).body.payments.find((p) => p.amount === 20);
  assert.equal((await api("DELETE", `/orders/${o.id}/payments/${extra.id}`, undefined, "cashier1")).status, 200);

  const step = (body) => api("PATCH", `/delivery/orders/${o.id}`, body, "cashier1").then((r) => r.status);
  assert.equal(await step({ deliveryStatus: "out_for_delivery" }), 200);
  assert.equal(await step({ deliveryStatus: "delivered", codCollected: true }), 200);
  const given = await api("POST", "/delivery/handovers", { riderId: rider.id, orderIds: [o.id], handedOverAmount: total - 150 }, "cashier1");
  assert.equal(given.status, 201, JSON.stringify(given.body));
  assert.equal(given.body.variance, 0);
  now = await money();
  assert.equal(now.pnl.orderRevenue, before.pnl.orderRevenue + total);
  assert.equal(now.pnl.unpaidOrders, before.pnl.unpaidOrders);
  assert.deepEqual(now.accounts, { cash: before.accounts.cash + total - 150, bank: before.accounts.bank + 100, mobile_wallet: before.accounts.mobile_wallet + 50 });

  // The whole amount in advance: simply paid, and the rider brings nothing.
  const full = await posOrder({ ...delivery, advance: { amount: total, method: "card" } });
  assert.deepEqual([full.paymentStatus, full.paymentMethod, full.payments.length], ["verified", "card", 0]);
  assert.equal((await api("POST", "/orders", order({ ...delivery, channel: "pos", advance: { amount: total + 1, method: "cash" } }), "cashier1")).status, 400);
  // More dishes later: what was paid stays, and only the rest is collected.
  const more = (await api("POST", `/orders/${full.id}/charges`, { name: "Cake", amount: 300 }, "cashier1")).body;
  assert.deepEqual([more.paymentStatus, more.paymentMethod, more.payments[0].amount, more.payments[0].method], ["unpaid", "cod", total, "card"]);
  assert.equal((await api("POST", "/billing", { orderId: full.id, amountPaid: 299 }, "cashier1")).status, 400);
  const bill = (await api("POST", "/billing", { orderId: full.id, amountPaid: 500 }, "cashier1")).body;
  assert.deepEqual([bill.grandTotal, bill.advanceAmount, bill.changeDue], [total + 300, total, 200]);
  // A guest on the website cannot say they already paid.
  const web = (await api("POST", "/orders", order({ ...delivery, advance: { amount: 100, method: "cash" }, items: [{ menuItemId: dish.id, variantId: dish.variants[0].id, addonOptionIds: [], quantity: 5 }] }))).body;
  assert.deepEqual(await q("select payments, payment_status from orders where id = $1", [web.id]), [{ payments: [], payment_status: "unpaid" }]);
});

test("an order is ready with its last dish, and leaves the kitchen when it is served", async () => {
  const line = { menuItemId: dish.id, variantId: dish.variants[0].id, addonOptionIds: [], quantity: 1 };
  const o = await posOrder({ tableNumber: (await newTable()).name, items: [line, { ...line, specialInstructions: "No onions" }] });
  const status = async () => (await api("GET", `/orders/${o.id}`, undefined, "cashier1")).body.status;
  const mark = (i, kitchenStatus) => api("PATCH", `/orders/${o.id}/items/${o.items[i].id}/kitchen-status`, { kitchenStatus }, "chef1").then((r) => r.status);
  const serve = () => api("POST", `/orders/${o.id}/items/bump`, { kitchenStatus: "served" }, "cashier1").then((r) => r.status);
  const inKitchen = async () => (await api("GET", "/kitchen/tickets", undefined, "chef1")).body.some((t) => t.orderId === o.id);
  await mark(0, "preparing");
  assert.equal(await status(), "preparing");
  await mark(0, "ready");
  assert.equal(await status(), "preparing", "one dish is still missing");
  assert.equal(await serve(), 409);
  await mark(1, "ready");
  assert.equal(await status(), "ready");
  await mark(1, "preparing");
  assert.equal(await status(), "preparing");
  await mark(1, "ready");
  assert.equal(await inKitchen(), true);
  assert.equal(await serve(), 200);
  assert.equal(await inKitchen(), false);
  assert.equal(await status(), "ready", "served, and still open until it is paid");
  await api("POST", `/orders/${o.id}/items`, { items: [line] }, "cashier1");
  assert.equal(await status(), "preparing");
  assert.equal(await inKitchen(), true, "a dish added later goes to the kitchen");
});

test("takeaway can be paid when it is collected", async () => {
  const o = await posOrder({ orderType: "pickup", payLater: true });
  assert.equal(o.paymentStatus, "unpaid");
  const done = () => api("PATCH", `/orders/${o.id}/status`, { status: "completed" }, "cashier1").then((r) => r.status);
  assert.equal(await done(), 409);
  assert.equal((await api("POST", "/billing", { orderId: o.id, amountPaid: o.grandTotal }, "cashier1")).status, 201);
  assert.equal(await done(), 200);
});

test("extra charges reach the order, the bill and later additions", async () => {
  const o = await posOrder({ tableNumber: (await newTable()).name });
  const add = (name, amount, as = "cashier1") => api("POST", `/orders/${o.id}/charges`, { name, amount }, as);
  assert.equal((await add("", 100)).status, 400);
  assert.equal((await add("Discount", -100)).status, 400);
  assert.equal((await add("Cake", 100, "chef1")).status, 403);
  const both = await Promise.all([add("Cake cutting", 300), add("Decoration", 200)]);
  assert.ok(both.every((r) => r.status === 200), JSON.stringify(both[0].body));
  let now = (await api("GET", `/orders/${o.id}`, undefined, "cashier1")).body;
  assert.equal(now.grandTotal, o.grandTotal + 500);
  now = (await api("DELETE", `/orders/${o.id}/charges/${now.extraCharges[0].id}`, undefined, "cashier1")).body;
  assert.equal(now.extraCharges.length, 1);
  const left = now.extraCharges[0].amount;
  now = (await api("POST", `/orders/${o.id}/items`, { items: [{ menuItemId: dish.id, variantId: dish.variants[0].id, addonOptionIds: [], quantity: 1 }] }, "cashier1")).body;
  assert.equal(now.grandTotal, now.subtotal + now.taxAmount + now.serviceChargeAmount + left, "dishes added later keep the charge");
  assert.equal((await api("POST", "/billing", { orderId: o.id, amountPaid: now.grandTotal - 1 }, "cashier1")).status, 400);
  const bill = (await api("POST", "/billing", { orderId: o.id, amountPaid: now.grandTotal }, "cashier1")).body;
  assert.equal(bill.grandTotal, now.grandTotal);
  assert.equal(bill.extraCharges.length, 1);
  const after = (await add("Late charge", 50)).body;
  assert.equal(after.paymentStatus, "unpaid", "the rest must be collected");
  assert.equal((await api("DELETE", `/orders/${o.id}/charges/99`, undefined, "cashier1")).status, 404);
  assert.equal((await api("PATCH", `/orders/${o.id}/guest`, { customerName: "Ali", customerPhone: "" }, "cashier1")).body.customerName, "Ali");
});

test("bookings: no past dates, no overbooking", async () => {
  const day = new Date(Date.now() + (20 + Math.floor(Math.random() * 60)) * 864e5).toISOString().slice(0, 10);
  const book = (n, extra = {}) => api("POST", "/reservations", { branchId: branches[0].id, customerName: "Guest", customerPhone: `0300${String(1000000 + n)}`, reservationDate: day, timeSlot: "19:30", guestCount: 30, ...extra });
  assert.equal((await book(1, { reservationDate: "2020-01-01" })).status, 400);
  assert.equal((await book(1, { guestCount: 500 })).status, 400);
  const [{ seats }] = await q("select sum(capacity)::int seats from restaurant_tables where branch_id=$1", [branches[0].id]);
  const results = await Promise.all(Array.from({ length: 12 }, (_, i) => book(i)));
  assert.equal(results.filter((r) => r.status === 201).length, Math.min(12, Math.floor(seats / 30)));
});

test("reviews wait for approval", async () => {
  const r = await api("POST", "/cms/testimonials", { customerName: "X", reviewText: "Great", rating: 5, isPublished: true });
  assert.equal(r.status, 201);
  assert.equal(r.body.isPublished, false);
});

test("uploads work, and receipts are private", async () => {
  const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
  const ask = () => api("POST", "/storage/uploads/request-url", { name: "r.png", size: png.length, contentType: "image/png" });
  const put = (u, data) => fetch(`http://127.0.0.1:${PORT}${u}`, { method: "PUT", body: data });
  const bad = await ask();
  assert.equal((await put(bad.body.uploadURL, "<script>")).status, 400);
  const { body } = await ask();
  assert.equal((await put(body.uploadURL, png)).status, 200);
  assert.equal((await put(body.uploadURL, png)).status, 403, "link works once");
  const file = `/storage${body.objectPath}`;
  assert.equal((await api("GET", file)).status, 200);
  const o = await api("POST", "/orders", order({ paymentMethod: "bank_transfer", receiptUrl: body.objectPath }));
  assert.equal(o.status, 201, JSON.stringify(o.body));
  assert.equal((await api("GET", file)).status, 403);
  assert.equal((await api("GET", file, undefined, "cashier1")).status, 200);
  assert.equal((await api("GET", file, undefined, "cashier2")).status, 403);
});

test("a General Manager can do more than the manager, but not staff logins or the other branch", async () => {
  const role = (await q("select permissions from roles where slug = 'general-manager'"))[0].permissions;
  const manager = (await q("select permissions from roles where slug = 'restaurant-manager'"))[0].permissions;
  assert.ok(manager.every((p) => role.includes(p)) && role.length > manager.length);
  const person = { username: `gm_${run}`, fullName: "GM", password: PASSWORD, roleId: await roleId("general-manager"), branchId: branches[0].id };
  assert.equal((await api("POST", "/auth/users", person, "super")).status, 201);
  cookies.gm = (await login(person.username)).cookie;
  const status = async (p) => (await api("GET", p, undefined, "gm")).status;
  assert.deepEqual([await status("/orders"), await status("/finance"), await status("/hr"), await status("/auth/users"), await status("/desktop")], [200, 200, 200, 403, 403]);
  assert.equal((await api("PATCH", `/branches/${branches[0].id}`, {}, "gm")).status !== 403, true);
  assert.equal((await api("PATCH", `/branches/${branches[1].id}`, { isOpen: true }, "gm")).status, 403);
  assert.equal((await api("POST", "/roles", { name: "Sneaky" }, "gm")).status, 403);
});

test("only the Owner, General Manager and Super Admin delete an order, and a copy is kept", async () => {
  cookies.gm ??= (await login(`gm_${run}`)).cookie;
  const person = { username: `rm_${run}`, fullName: "RM", password: PASSWORD, roleId: await roleId("restaurant-manager"), branchId: branches[0].id };
  assert.equal((await api("POST", "/auth/users", person, "super")).status, 201);
  cookies.rm = (await login(person.username)).cookie;
  const del = (o, who = "gm", body = {}) => api("DELETE", `/orders/${o.id}`, { reason: "Wrong order", received: 0, ...body }, who);
  const pnl = async () => (await api("GET", "/finance", undefined, "gm")).body.pnl;

  // Who may do it, and what must be said
  const t = await newTable();
  const before = await pnl();
  const [a, b] = [await posOrder({ tableNumber: t.name }), await posOrder({ tableNumber: t.name })];
  for (const who of ["cashier1", "chef1", "rm", "cashier2"]) assert.equal((await del(a, who)).status, 403, who);
  assert.equal((await del(a)).status, 200);
  assert.equal((await api("DELETE", `/orders/${b.id}`, { reason: "x", received: 0 })).status, 401);
  assert.equal((await del(b, "gm", { reason: "  " })).status, 400);
  assert.equal((await t.now()).status, "occupied", "the other order is still open");

  // A paid and billed order leaves the bills, the money and the table
  assert.equal((await api("POST", "/billing", { orderId: b.id, paymentMethod: "cash" }, "cashier1")).status, 201);
  assert.equal((await pnl()).orderRevenue, before.orderRevenue + b.grandTotal);
  assert.equal((await del(b)).status, 409, "the screen did not show the payment yet");
  const both = await Promise.all([del(b, "gm", { received: b.grandTotal }), del(b, "owner1", { received: b.grandTotal })]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 404], "only once");
  assert.equal((await t.now()).status, "available");
  const after = await pnl();
  assert.deepEqual([after.orderRevenue, after.unpaidOrders], [before.orderRevenue, before.unpaidOrders]);
  assert.equal((await api("GET", `/orders/${b.id}`, undefined, "gm")).status, 404);
  assert.equal((await api("GET", `/orders/track/${b.orderNumber}`)).status, 404);
  assert.ok(!(await api("GET", "/orders", undefined, "gm")).body.some((o) => o.id === b.id));
  assert.ok(!JSON.stringify((await api("GET", "/billing", undefined, "gm")).body).includes(b.orderNumber));
  assert.ok(!JSON.stringify((await api("GET", "/kitchen/tickets", undefined, "gm")).body).includes(b.orderNumber));
  const [kept] = await q("select * from deleted_orders where order_id = $1", [b.id]);
  assert.deepEqual([kept.reason, kept.amount_received, kept.snapshot.items.length, kept.snapshot.bills.length], ["Wrong order", b.grandTotal, 1, 1]);

  // The list is for the same people, one branch each
  const list = await api("GET", "/orders/deleted", undefined, "gm");
  assert.ok(list.body.some((o) => o.orderNumber === b.orderNumber) && !("snapshot" in list.body[0]));
  assert.equal((await api("GET", "/orders/deleted", undefined, "rm")).status, 403);
  const far = (await api("POST", "/orders", order({ branchId: branches[1].id }))).body;
  if (far.id) {
    assert.equal((await del(far)).status, 403, "another branch");
    assert.equal((await del(far, "super")).status, 200);
    assert.ok(!(await api("GET", "/orders/deleted", undefined, "gm")).body.some((o) => o.orderNumber === far.orderNumber));
  }

  // New guests on the table are not sent away when an old order is deleted
  const old = await posOrder({ tableNumber: t.name });
  await api("PATCH", `/orders/${old.id}/payment`, { paymentStatus: "verified" }, "cashier1");
  assert.equal((await api("PATCH", `/orders/${old.id}/status`, { status: "completed" }, "cashier1")).status, 200);
  assert.equal((await api("POST", `/tables/${t.id}/session`, { guestName: "New", guestCount: 2 }, "cashier1")).status < 300, true);
  assert.equal((await del(old, "gm", { received: old.grandTotal })).status, 200);
  assert.equal((await t.now()).status, "occupied");

  // The number of a deleted order is not given to the next guest
  const p1 = await posOrder({ orderType: "pickup" });
  assert.equal((await del(p1, "gm", { received: p1.grandTotal })).status, 200);
  assert.equal((await posOrder({ orderType: "pickup" })).dailyNumber, p1.dailyNumber + 1);
});

test("deleting an order before cooking gives its ingredients back, and its rider is free", async () => {
  cookies.gm ??= (await login(`gm_${run}`)).cookie;
  const del = (o) => api("DELETE", `/orders/${o.id}`, { reason: "Made twice", received: 0 }, "gm").then((r) => r.status);
  const item = await newItem(10);
  const [recipe] = await q("insert into recipes (menu_item_id, menu_item_name, name) values ($1, 'Test', 'Test') returning id", [dish.id]);
  await q("insert into recipe_ingredients (recipe_id, inventory_item_id, inventory_item_name, quantity, unit) values ($1, $2, 'Test', 3, 'kg')", [recipe.id, item.id]);
  await q("update recipes set is_active = (id = $2) where menu_item_id = $1", [dish.id, recipe.id]);
  try {
    const [a, b, c] = [await posOrder(), await posOrder(), await posOrder()];
    assert.equal(await item.stock(), 1);
    assert.equal(await del(a), 200);
    assert.equal(await item.stock(), 4);
    await api("PATCH", `/orders/${b.id}/status`, { status: "preparing" }, "cashier1");
    assert.equal(await del(b), 200);
    assert.equal(await item.stock(), 4, "cooked food does not come back");
    await api("PATCH", `/orders/${c.id}/status`, { status: "cancelled" }, "cashier1");
    assert.equal(await del(c), 200);
    assert.equal(await item.stock(), 7, "a cancelled order gives back only once");
  } finally {
    await q("update recipes set is_active = (id <> $2) where menu_item_id = $1", [dish.id, recipe.id]);
  }
  const [zone] = (await api("GET", "/branches")).body[0].deliveryZones;
  const rider = (await api("POST", "/delivery/riders", { name: "Rider Del", phone: "0300" }, "cashier1")).body;
  const o = await posOrder({ orderType: "delivery", paymentMethod: "cod", deliveryAddress: "Street 1", deliveryZone: zone.name, deliveryRiderId: rider.id });
  assert.equal((await api("PATCH", `/delivery/orders/${o.id}`, { deliveryStatus: "out_for_delivery" }, "cashier1")).status, 200);
  assert.equal(await del(o), 200);
  assert.equal((await q("select status from delivery_riders where id = $1", [rider.id]))[0].status, "available");
});
