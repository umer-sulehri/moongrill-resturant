# Project Audit

> Written before the fixes of 19 December 2026. What has changed since: [PROGRESS.md](PROGRESS.md).

Audit date: 19 December 2026. No application code or existing database was changed.

## Result

Moon Grill RMS is a working prototype. It has a good public website and screens for most admin modules. It is **not safe for real orders, money or staff data yet**.

- **0 of 24 feature groups** meet the specs' definition of done.
- **42 of 347** requirements work as written; 94 are partial, 52 are faulty, 157 are missing and 2 are blocked.
- Weighted progress is **29%**. See `FEATURE_CHECKLIST.md` for the formula and every row.

## How it was checked

| Check | Result |
|---|---|
| Both specs read in full | `project (1).md` v2.0 and `moon-grill-website-project.md` v1.0 |
| Typecheck, all packages | Pass |
| Production build, API and web | Pass; web JavaScript is one 1.22 MB file |
| Schema creation in an empty database | Pass, 46 tables |
| About 70 API checks | Run on a copy of the app with a temporary database, both since shut down |
| Page rendering | Home (desktop and phone) and staff login viewed |
| Existing `moon_grill` database | Read only: same 46 tables and columns as the code, small seed-sized data |

**Not checked:** clicking through each admin screen in a browser, browser printing, uploads on Replit, load testing, accessibility tools. Findings marked "Code" in the checklist were read, not run.

## What is in the repository

| Part | Location | Content |
|---|---|---|
| Website and admin | `artifacts/moon-grill` | React 19, Vite 7; 7 public pages and 16 admin pages |
| API | `artifacts/api-server` | Express 5, about 125 endpoints |
| Database | `lib/db` | Drizzle schema, 46 tables |
| API contract | `lib/api-spec` and generated clients | Covers about half the modules |
| Scripts | `scripts` | Post-merge schema push, PDF guide generator |

The working tree holds 22 uncommitted changes that predate this audit. They include the whole delivery and floor modules. **Commit them before any new work.**

## Critical problems

All were reproduced unless marked "code".

### Security

| # | Problem | Where |
|---:|---|---|
| S1 | Anyone can read and change orders, payroll, finance, stock, customers and roles without logging in | No auth check outside `routes/auth.ts` |
| S2 | Anyone can change what a role is allowed to do | `routes/roles.ts` |
| S3 | A branch owner can create a super-admin | `routes/auth.ts:270` |
| S4 | Public order tracking shows phone, address and internal notes; order numbers can be guessed | `routes/orders.ts:563`, `:333` |
| S5 | Login signing secret has a public fallback value (code) | `routes/auth.ts:13` |
| S6 | Known default staff passwords are created automatically, also in production (code) | `routes/auth.ts`, `scripts/generate-guide-pdf.mjs` |
| S7 | No login rate limit; any website may call the API | `app.ts:28` |
| S8 | Payment receipts are served without an access check (code) | `routes/storage.ts:101` |

### Money

| # | Problem | Evidence |
|---:|---|---|
| M1 | POS cash and COD orders are marked paid at creation | `verified` returned at once |
| M2 | Adding items to a paid order leaves it paid | 2,450 became 7,350, still `verified` |
| M3 | Simultaneous item additions lose money | Bill 9,800; items 19,600 |
| M4 | One order can have several bills, with any discount | Two bills accepted; one reduced to 0 |
| M5 | Rider cash is settled even when short | Rs 1 handed over for Rs 6,333 |
| M6 | Finance counts unpaid orders as revenue and cash | Rs 35,670 of Rs 63,550 in test data |
| M7 | Required choices, option limits and option ownership are not enforced | Invalid orders accepted |
| M8 | A single-use coupon worked 5 times at once | 6 parallel orders |

### Stock

| # | Problem | Evidence |
|---:|---|---|
| K1 | More stock can be issued than exists | 140 in store, 1,140 issued and received |
| K2 | Receiving the same purchase order repeatedly posts it repeatedly | Order of 10 added 20, with 4 ledger rows |
| K3 | Stock can be edited with no ledger entry | Set to 777 directly |
| K4 | Deleting an item deletes its stock history | 16 entries removed |
| K5 | Cancelled orders do not return or write off ingredients | Stock unchanged after cancel |

### Tables, bookings and kitchen

| # | Problem | Evidence |
|---:|---|---|
| T1 | Tables can be double-booked | 5 of 8 simultaneous bookings accepted |
| T2 | Overlapping, past and oversized bookings are accepted | 2020 at 04:00 for 500 guests |
| T3 | Transferring a table changes old orders and another branch's orders | T-01 moved to F-02 in both branches |
| T4 | A POS dine-in order leaves its table "available" | No session created |
| T5 | Kitchen item status never shows | Missing from `GET /kitchen/tickets` |
| T6 | "Main Kitchen" dishes have no kitchen tab (code) | `kitchen.tsx:15` |
| T7 | Delivery zones edited in admin do not change checkout | Two separate zone lists |

## What works and should be kept

- Public pages, responsive layout, Forum and DM Sans fonts, food photography.
- Categories, dishes, prices, branch price overrides and stable old-order prices.
- Server-calculated order totals, guest checkout and tracking screen.
- One order system shared by website and POS.
- Main Store, 8 centers and basic stock issue, wastage, recipes and purchase orders.
- Staff login, role editor, attendance, leave, salary slips and bill printing.

## Modules

**Complete:** none under the specs' definition.

**Closest to complete:** public website 58%, browsing and checkout 58%, service settings 50%.

**Partial or faulty:** menu, tables, reservations, orders, POS, kitchen, delivery, inventory, recipes, purchasing, HR, finance, promotions, CMS, dashboard.

**Missing:** customer accounts, payment records and refunds, cash register shifts, open tickets, split bills, table sessions in the UI, booking calendar, waitlist, GRN, stock transfers, department closing, batches, units, reports and exports, notifications, knowledge base, audit log, tests, migrations, desktop POS, mobile apps.
