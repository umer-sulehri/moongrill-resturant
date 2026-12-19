# System Architecture

## Today

```text
Browser (public site + admin, React/Vite)
        |  /api, no login check on most routes
Express API (route files hold the business logic)
        |  Drizzle, no transactions
PostgreSQL (46 tables)        Replit object storage (uploads)
```

| Layer | Technology | State |
|---|---|---|
| Web | React 19, Vite 7, wouter, TanStack Query, Tailwind 4, shadcn/ui | Good base |
| API | Express 5, Zod, pino logging | Needs auth, services and transactions |
| Contract | OpenAPI with Orval | About half the modules; the rest use hand-written clients |
| Database | PostgreSQL, Drizzle | Needs migrations and stronger types |
| Files | Replit storage | Does not work on a local machine |
| Realtime | Polling | Enough for now |
| Desktop, mobile | None | Not started |

## Main weaknesses

1. **Security is only in the browser.** The API trusts every caller.
2. **Business rules sit in route files**, so a desktop app could not reuse them safely.
3. **Related writes are separate.** A crash or two clicks can leave half an order.
4. **Two client styles** (generated and hand-written) allow mismatches, such as the missing kitchen status.

## Framework decision

Both specs name Next.js, but M§39.10 says not to replace working technology without a documented reason.

**Recommendation: keep Vite, Express and Drizzle.** A separate API already suits the desktop and mobile apps, and a move to Next.js would rebuild every page without adding a missing feature. The cost is weaker SEO, which can be handled by pre-rendering the public pages and serving correct page titles, sitemap and structured data.

## Target

```text
Public site   Admin/Web POS   Windows POS (Tauri + SQLite)   Mobile (later)
      \             |                 |  outbox sync            /
       \____________|_________________|_______________________/
                    /api/v1  (OpenAPI, one generated client)
      login -> permission -> branch scope -> validation -> idempotency
                    Domain services (shared rules)
   pricing | orders | payments | tables | kitchen | delivery | stock | finance
                    Transactions + audit log
                    PostgreSQL
         Adapters: storage, email/WhatsApp, payment gateway
```

### API rules

- Every route needs a login and permission unless it is on a short public list: menu, branches, website content, checkout, booking, tracking, newsletter, reviews.
- Branch comes from the user's session. Only all-branch roles may choose one.
- Order tracking needs the order number plus the phone number or a secret link, and returns limited fields.
- Creating orders, payments, GRNs, transfers and handovers needs an idempotency key.
- Keep the current `/api` paths working until the web app has moved to `/api/v1`.

### Separate states

| State | Values |
|---|---|
| Order | draft, pending, confirmed, completed, cancelled, rejected |
| Kitchen item | queued, preparing, ready, served, voided |
| Dispatch | unassigned, assigned, out for delivery, delivered, failed, returned |
| Payment | unpaid, partly paid, paid, partly refunded, refunded |
| Table | available, reserved, occupied, ordering, serving, bill requested, payment pending, cleaning, unavailable |

### Table and takeaway flow

1. Starting an order opens a table session and a dine-in order in one transaction.
2. Each "send" creates a kitchen submission with only the new items.
3. "Add Takeaway Order" creates a separate pickup order linked by `originating_table_session_id`.
4. Payments are allocated per order, even if the guest pays once.
5. Closing the session needs all its dine-in bills settled. The table then goes to cleaning.

### Stock flow

1. Purchase order: no stock change.
2. Approved GRN: accepted quantity enters a store.
3. Transfer: leaves the source at dispatch, stays in transit, enters the destination at receipt.
4. Consumption, wastage and returns are separate ledger types.
5. Department closing compares expected with counted stock.

### Windows desktop POS

- Tauri 2, React and TypeScript, with SQLite for offline data. PostgreSQL stays the main record.
- An order and its outbox event are saved together. Each has a UUID and idempotency key.
- Sync sends events in order, retries with delays and shows conflicts in a Sync Center.
- Printing (80 mm and 58 mm ESC/POS) and the cash drawer sit behind one hardware adapter.
- Devices are registered to a branch and can be revoked.
- Online payments are never shown as successful while offline.

It depends on stable order, payment and permission APIs, so it must come after those phases.

## Admin screens missing from the required navigation

Live operations, notifications, pages and homepage sections, open tickets, payments and refunds, registers and shifts, floors and areas, booking calendar, waitlist, kitchen stations, ticket history, rider shifts, GRN, stock transfers, department consumption and closing, stock counts, vendor categories, departments, shifts, loyalty, newsletter list, reports, knowledge base, devices, printers, integrations, audit logs, backup status.
