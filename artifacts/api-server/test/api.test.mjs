// Runs the real API against a throw-away database:
//   createdb moon_grill_test   (then push the schema and import the menu)
//   TEST_DATABASE_URL=postgres://localhost/moon_grill_test pnpm test
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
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
    env: { ...process.env, DATABASE_URL: url, API_PORT: String(PORT), UPLOAD_DIR: uploads, LOG_LEVEL: "silent", SESSION_SECRET: "t".repeat(40), NODE_ENV: "test" },
    stdio: ["ignore", "ignore", "inherit"],
  });
  for (let i = 0; i < 80; i++) {
    if ((await fetch(`${BASE}/healthz`).catch(() => null))?.ok) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  branches = await q("select id from branches order by id");
  const people = [["super", "super-admin", null], ["owner1", "owner", 0], ["cashier1", "cashier", 0], ["cashier2", "cashier", 1], ["chef1", "chef", 0], ["hr1", "hr-manager", 0]];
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
