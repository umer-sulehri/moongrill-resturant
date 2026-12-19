# Implementation Roadmap

Nothing here has started. Each phase needs your approval.

The two specs number their phases differently. This plan follows M§39.10 and adds a safety phase first, because later modules would otherwise be built on an open API and unreliable payments.

**Complexity:** S = small, M = medium, L = large, XL = very large. These compare phases; they are not time estimates.

| Phase | Scope | Complexity | Depends on |
|---:|---|---|---|
| 0 | Safety and baseline | M | Your decisions D1-D5 |
| 1 | Foundation | L | 0 |
| 2 | Website, CMS and menu | L | 1 |
| 3 | Tables and reservations | L | 1 |
| 4 | Orders, POS and payments | XL | 2, 3 |
| 5 | Kitchen | M | 4 |
| 6 | Inventory, recipes and purchasing | XL | 1; 4 for sales deduction |
| 7 | Employees and finance | L | 4, 6 |
| 8 | Delivery, customers and promotions | L | 4, 5 |
| 9 | Reports, notifications and knowledge base | L | 3-8 |
| 10 | Windows desktop POS | XL | 4, 5, 8 and your hardware |
| 11 | Mobile apps | XL | Stable API |
| 12 | Production readiness | M | All live modules |

## Phase 0: Safety and baseline

- Commit the existing uncommitted work.
- Back up `moon_grill` and create a baseline migration. Remove the automatic schema push.
- Require login, permission and branch scope on every non-public route.
- Remove the fallback secret and production seeding. Change default passwords.
- Limit tracking data and protect receipts. Restrict CORS and add login rate limits.
- Fix small confirmed bugs: kitchen item status, POS subcategories, station list, unused CMS settings.
- Add the first automated tests.

**Done when:** a test calls every private route without login and is refused, and no user can raise their own role.

## Phase 1: Foundation

- Migrate money and quantities to `NUMERIC`; add indexes, foreign keys and archive rules.
- Audit log, sessions, idempotency helper, transaction-based services, `/api/v1`.
- Restaurant settings, timezone, service hours, missing roles.
- Local file storage, README, `.env.example`, safe seed command.

**Done when:** a new machine can install, migrate, seed and run from the README.

## Phase 2: Website, CMS and menu

- Theme decision D2, section editor, pages, media library, draft and publish, SEO, sitemap.
- Variant groups, separate modifiers and add-ons, schedules, sold-out state, server validation.
- Subcategories on the website and POS.

**Done when:** M§39.11 criteria 1-3 pass.

## Phase 3: Tables and reservations

- Floors and areas, full floor-plan editor, sessions, live board, transfer, merge and split.
- Booking rules, availability, database-level conflict protection, calendar, waitlist, history.

**Done when:** simultaneous booking tests allow exactly one booking.

## Phase 4: Orders, POS and payments

- Order rules, open tickets, incremental sends, void reasons.
- **Start Order** from a table and separate **Add Takeaway Order** linked to its session.
- Payments, partial and split payment, split bills, discounts, refunds, register shifts, receipts.
- Customer accounts, pickup slots and online payment adapter in test mode.

**Done when:** register totals match payment records and M§39.11 criteria 4-8 pass.

## Phase 5: Kitchen

- Configurable stations including the 8 centers, ticket routing, update and void tickets.
- Late alerts, recall, ready time and history.

**Done when:** adding items sends only the new items, once.

## Phase 6: Inventory, recipes and purchasing

- Units, batches, immutable per-store ledger, transfers, consumption, closing, counts.
- PO lines and approval, GRN, invoices, returns, vendor ledger and price history.
- Recipe versions, variant quantities, deduction setting and variance.

**Done when:** every store balance equals its ledger and M§39.11 criteria 14-19 pass.

## Phase 7: Employees and finance

- Departments, shifts, leave balances, payroll periods and approval.
- Accounts, categories, reversals, cost of goods, receivables and reconciliation.

**Done when:** profit, cash received and receivables are separate and match their sources.

## Phase 8: Delivery, customers and promotions

- One zone source, server checks, assignment history, rider shifts and rider login.
- COD collection, shortage approval and reconciliation.
- Customer history, reviews, coupon dates and limits, loyalty foundation.

**Done when:** M§39.11 criteria 10-13 pass.

## Phase 9: Reports, notifications and knowledge base

- The 28 listed reports with filters and CSV/XLSX export.
- In-app notifications, templates, email and WhatsApp adapters in test mode.
- Knowledge base with access by role.

**Done when:** each report matches its source records.

## Phase 10: Windows desktop POS

- Tauri shell, device registration, SQLite, offline orders, outbox and Sync Center.
- Receipt and kitchen printing, cash drawer, installer and recovery guide.

**Done when:** M§39.11 criteria 20-27 pass on your real printer, drawer and PC.

## Phases 11 and 12

Mobile apps start after the API is stable. Production readiness covers security review, load tests, tested backups, monitoring, hosting and real provider accounts.

## After every phase

Report files changed, migrations, settings, commands, what works, what does not, test results and the next phase. Then wait for approval.
