# Feature Checklist

> Written before the fixes of 19 December 2026. What has changed since: [PROGRESS.md](PROGRESS.md).

Audit date: 19 December 2026, commit `2293375` plus the 22 uncommitted changes already in the working tree.

**Sources:** M = `project (1).md`. W = `moon-grill-website-project.md`. The § numbers point to the sections each group comes from. Closely related fields are grouped in one row.

| Status | Meaning |
|---|---|
| COMPLETE | The behaviour in that row works |
| PARTIAL | Some of it works, part is missing |
| BUGGY | It exists but gives wrong or unsafe results |
| NOT IMPLEMENTED | No working feature |
| BLOCKED | Cannot run here without something external |

| Evidence | Meaning |
|---|---|
| Tested | Run against an isolated copy of the app with a temporary PostgreSQL database |
| Code | Read in the source, not run |
| Absent | Searched for and not found |

**A COMPLETE row does not make its module complete.** Both specs also require server permissions, audit history and automated tests. Those fail across the whole system, so **0 of 24 groups meet the definition of done.**

## Totals

| Status | Rows | Share |
|---|---:|---:|
| COMPLETE | 42 | 12% |
| PARTIAL | 94 | 27% |
| BUGGY | 52 | 15% |
| NOT IMPLEMENTED | 157 | 45% |
| BLOCKED | 2 | 1% |
| **Total** | **347** | |

**Weighted progress: 29%.** Formula: COMPLETE 1, PARTIAL 0.5, BUGGY 0.25, others 0, every row equal. It is a guide, not a measure of remaining effort.

## By group

| Group | Complete | Partial | Buggy | Missing | Blocked | Progress |
|---|---:|---:|---:|---:|---:|---:|
| A. Foundation, setup and engineering | 2 | 11 | 3 | 13 | 0 | 28% |
| B. Authentication, roles, security and audit | 2 | 3 | 9 | 9 | 0 | 25% |
| C. Public website | 7 | 9 | 0 | 4 | 0 | 58% |
| D. Website CMS and SEO | 1 | 2 | 2 | 8 | 1 | 18% |
| E. Menu management | 4 | 7 | 5 | 8 | 0 | 36% |
| F. Menu browsing, cart and checkout | 7 | 6 | 2 | 3 | 0 | 58% |
| G. Customer accounts and CRM | 0 | 1 | 0 | 8 | 0 | 6% |
| H. Service settings and hours | 3 | 2 | 0 | 3 | 0 | 50% |
| I. Tables and floor plan | 1 | 5 | 4 | 5 | 0 | 30% |
| J. Table-to-order and takeaway from a table | 0 | 5 | 0 | 6 | 0 | 23% |
| K. Reservations | 2 | 2 | 3 | 11 | 0 | 21% |
| L. Orders | 1 | 5 | 3 | 3 | 0 | 35% |
| M. POS, payments and cash | 2 | 3 | 4 | 8 | 0 | 26% |
| N. Kitchen | 1 | 2 | 2 | 5 | 0 | 25% |
| O. Delivery | 0 | 9 | 4 | 6 | 0 | 29% |
| P. Inventory and stores | 3 | 6 | 3 | 9 | 0 | 32% |
| Q. Recipes and food cost | 0 | 4 | 0 | 5 | 0 | 22% |
| R. Purchasing and vendors | 2 | 5 | 2 | 7 | 0 | 31% |
| S. Employees and payroll | 3 | 2 | 3 | 5 | 0 | 37% |
| T. Finance | 0 | 3 | 2 | 5 | 0 | 20% |
| U. Promotions | 1 | 0 | 1 | 4 | 0 | 21% |
| V. Dashboard, reports, knowledge base, notifications | 0 | 2 | 0 | 8 | 0 | 10% |
| W. Windows desktop POS | 0 | 0 | 0 | 11 | 1 | 0% |
| X. Mobile apps | 0 | 0 | 0 | 3 | 0 | 0% |

## A. Foundation, setup and engineering

Source: M§3-4, §26, §34, §37; W§2, §9, §11-13

| ID | Requirement | Status | Evidence | Finding |
|---|---|---|---|---|
| A01 | TypeScript strict build and typecheck pass | COMPLETE | Tested | All packages typecheck; API and web build |
| A02 | PostgreSQL is the source of truth with one ORM | COMPLETE | Tested | Drizzle; no localStorage business data (cart only) |
| A03 | Next.js App Router stack | PARTIAL | Code | Repo is React+Vite+Express. Needs a decision, see RISKS D1 |
| A04 | Clean install, create schema, seed, run from documented steps | PARTIAL | Tested | Works by hand; no README steps |
| A05 | README with setup, troubleshooting, demo accounts | NOT IMPLEMENTED | Absent | `replit.md` is an unfilled template |
| A06 | `.env.example` with documented placeholders | NOT IMPLEMENTED | Absent | No env files or docs; API needs `DATABASE_URL` and `PORT` |
| A07 | Versioned SQL migrations | NOT IMPLEMENTED | Absent | `drizzle-kit push` only; run automatically by `scripts/post-merge.sh` |
| A08 | Development seed never runs in production | BUGGY | Code | Seeds on first GET in any environment |
| A09 | Seed data covers roles, menu, stock, HR, reservations, orders | PARTIAL | Code | No customers, waiters or subcategories seeded |
| A10 | Seeders safe to rerun | PARTIAL | Code | Skips if rows exist; no reset command |
| A11 | Database transactions for critical workflows | BUGGY | Tested | Zero uses of `db.transaction`; lost updates reproduced |
| A12 | Idempotency for critical creates | BUGGY | Tested | Sequential order retry works; parallel retry returns 500; absent on add-items, payments, GRN |
| A13 | NUMERIC for money and quantities | NOT IMPLEMENTED | Code | All `double precision` |
| A14 | Indexes on lookups and reports | NOT IMPLEMENTED | Code | Only primary keys and unique constraints |
| A15 | Foreign keys everywhere | PARTIAL | Code | 52 exist; missing on sessions, riders, order-item menu links, bills |
| A16 | Timestamps in UTC with restaurant timezone | NOT IMPLEMENTED | Code | Timestamps without zone; business dates are text; no timezone setting |
| A17 | Pagination on large lists | NOT IMPLEMENTED | Code | Fixed limits or full tables |
| A18 | Domain services separate from handlers | PARTIAL | Code | Pricing and stock logic sit inside route files |
| A19 | Server-side validation | PARTIAL | Code | Zod on most inputs; business rules missing |
| A20 | Versioned API `/api/v1` | NOT IMPLEMENTED | Code | Routes are under `/api` |
| A21 | OpenAPI documentation | PARTIAL | Code | Covers menu, orders, tables, reservations, CMS; not auth, inventory, HR, finance, purchasing, delivery, billing, floors |
| A22 | Consistent responses, request IDs, no stack traces | PARTIAL | Code | Generic errors and request logging exist; no pagination metadata or returned correlation ID |
| A23 | Loading, empty and error states | PARTIAL | Code | Good on public pages; some admin actions have no error handling |
| A24 | Automated tests (unit, integration, API, E2E) | NOT IMPLEMENTED | Absent | No test files |
| A25 | Background jobs | NOT IMPLEMENTED | Absent | None |
| A26 | Realtime (SSE/WebSocket) | NOT IMPLEMENTED | Absent | Polling only |
| A27 | Health check | PARTIAL | Code | `/api/healthz` does not test the database |
| A28 | Backup and restore documentation | NOT IMPLEMENTED | Absent |  |
| A29 | Monitoring and deployment documentation | NOT IMPLEMENTED | Absent |  |

## B. Authentication, roles, security and audit

Source: M§5, §26; W§8, §11

| ID | Requirement | Status | Evidence | Finding |
|---|---|---|---|---|
| B01 | Staff login and logout with hashed passwords | COMPLETE | Tested | scrypt hashes |
| B02 | Server-side permission checks | BUGGY | Tested | Only `/auth/users` is protected; orders, HR, finance and roles answer without login |
| B03 | Server-side branch scope | BUGGY | Tested | Trusts a `branchId` query parameter |
| B04 | Safe role assignment | BUGGY | Tested | An owner created a super-admin; anyone can edit roles without login |
| B05 | Protected admin screens | BUGGY | Code | UI gate only; orders, POS, kitchen, delivery, menu, branches and dashboard name no permission |
| B06 | Initial roles | PARTIAL | Code | 8 of 13-15 exist; missing Branch Manager, Waiter, Storekeeper, Delivery Staff, Customer; purchase and inventory are combined |
| B07 | Granular permissions | PARTIAL | Code | Coarse keys; none for refund, discount, cancel, publish, GRN, approve or export |
| B08 | Custom roles editor | COMPLETE | Code | Create and edit roles with any permission set |
| B09 | Per-user permission overrides | NOT IMPLEMENTED | Absent |  |
| B10 | Secure session cookies | PARTIAL | Tested | HttpOnly and SameSite=Lax; no `Secure` flag even in production mode |
| B11 | Session expiry and revocation | BUGGY | Code | Token age never checked; logout only clears the cookie; no sessions table |
| B12 | Secrets only in environment | BUGGY | Code | Signing secret has a hardcoded fallback; default staff passwords are in source |
| B13 | Login and public-form rate limiting | NOT IMPLEMENTED | Tested | 25 wrong logins in a row accepted |
| B14 | CSRF protection | NOT IMPLEMENTED | Code | SameSite only |
| B15 | Restricted CORS | BUGGY | Tested | `Access-Control-Allow-Origin: *` |
| B16 | Password reset | NOT IMPLEMENTED | Absent |  |
| B17 | Strong password policy | NOT IMPLEMENTED | Code | Minimum is 4 characters |
| B18 | Audit log of sensitive actions | NOT IMPLEMENTED | Absent | No `audit_logs` table |
| B19 | Login and activity history | NOT IMPLEMENTED | Absent |  |
| B20 | Optional multi-factor authentication | NOT IMPLEMENTED | Absent | Later phase |
| B21 | Customer data protection | BUGGY | Tested | Public tracking returns phone, address and internal notes by order number |
| B22 | Private uploads protected | BUGGY | Code | Stored receipts are served with no access check |
| B23 | Privacy and data-retention controls | NOT IMPLEMENTED | Absent |  |

## C. Public website

Source: M§2, §6.1-6.2; W§4-5

| ID | Requirement | Status | Evidence | Finding |
|---|---|---|---|---|
| C01 | Grilli dark palette (smoky black, gold) | PARTIAL | Tested | Fonts and layout style fit, but the live theme is light cream with terracotta. See RISKS D2 |
| C02 | Forum and DM Sans typography | COMPLETE | Tested |  |
| C03 | Reduced motion, focus states, alt text | PARTIAL | Code | Shared components help; some images have empty alt text; not audited with tools |
| C04 | Top bar with address, phone, hours, branch status | COMPLETE | Tested | From the selected branch; email not shown |
| C05 | Header with logo, navigation, booking CTA, cart, customer login | PARTIAL | Tested | No customer login; "Admin" link is public |
| C06 | Mobile navigation and responsive home page | COMPLETE | Tested | Rendered at 500 px and 1280 px |
| C07 | Footer with contact, hours, links, social, map, copyright | PARTIAL | Code | Contact, hours and links work; no social links or map; text is hardcoded |
| C08 | Hero slider with ordering and active state | COMPLETE | Tested | New slide appeared on the homepage API |
| C09 | Separate mobile hero image and schedule | NOT IMPLEMENTED | Code |  |
| C10 | Category cards linking to filtered menu | COMPLETE | Tested |  |
| C11 | About/story section editable | PARTIAL | Code | Text and image editable; "four culinary pillars" hardcoded |
| C12 | Featured dish linked to a real menu item | PARTIAL | Code | Free text and typed price, can contradict the menu |
| C13 | Menu preview selectable in CMS | PARTIAL | Code | Uses featured/popular flags only |
| C14 | Testimonials shown only when published | COMPLETE | Tested |  |
| C15 | Restaurant strengths editable | NOT IMPLEMENTED | Code | Hardcoded in `home.tsx` |
| C16 | Events/news | PARTIAL | Code | Displayed from the database; no admin screen or write API |
| C17 | Gallery | NOT IMPLEMENTED | Absent | A hardcoded brand showcase exists |
| C18 | Newsletter signup | PARTIAL | Tested | Saves email; no consent text, unsubscribe or admin list |
| C19 | About and contact pages | COMPLETE | Code | Contact has a review form, not an enquiry form |
| C20 | Restaurant facts not hardcoded | NOT IMPLEMENTED | Code | "2 branches", Narowal claims and other copy are in components |

## D. Website CMS and SEO

Source: M§7; W§6

| ID | Requirement | Status | Evidence | Finding |
|---|---|---|---|---|
| D01 | Branding settings reach the website | BUGGY | Code | Name, social links, WhatsApp, footer text and copyright are saved but never shown; no logo, favicon, colours or map setting |
| D02 | Enable, disable and reorder homepage sections | NOT IMPLEMENTED | Absent |  |
| D03 | Page management, policies and custom pages | NOT IMPLEMENTED | Absent |  |
| D04 | Draft, preview, publish, schedule, archive | NOT IMPLEMENTED | Absent | Edits go live at once |
| D05 | Publish history (who and when) | NOT IMPLEMENTED | Absent |  |
| D06 | Image upload | BLOCKED | Tested | Returns 500 locally: depends on Replit storage |
| D07 | Media library with metadata and alt text | NOT IMPLEMENTED | Absent |  |
| D08 | Moderated reviews | BUGGY | Tested | Visitor can publish their own review by sending `isPublished: true` |
| D09 | Approve and unpublish reviews in admin | COMPLETE | Code |  |
| D10 | Editable SEO titles and descriptions | NOT IMPLEMENTED | Code | All pages share "Moon Grill RMS — built on Replit" |
| D11 | Sitemap | NOT IMPLEMENTED | Absent |  |
| D12 | Robots rules | PARTIAL | Code | Allows everything, including `/admin` and checkout |
| D13 | Canonical URLs and structured data | NOT IMPLEMENTED | Absent |  |
| D14 | Open Graph metadata | PARTIAL | Code | Static placeholder text, no image |

## E. Menu management

Source: M§8, §39.2; W§7.3

| ID | Requirement | Status | Evidence | Finding |
|---|---|---|---|---|
| E01 | Categories: create, edit, order, publish | COMPLETE | Tested |  |
| E02 | Subcategories | PARTIAL | Tested | Create and delete work; no image or status UI; not exposed to POS or website |
| E03 | Items: create, edit, price, publish, featured/popular/new | COMPLETE | Tested |  |
| E04 | Price change appears on the public menu | COMPLETE | Tested |  |
| E05 | Old orders keep their original names and prices | COMPLETE | Tested |  |
| E06 | Multiple images per item | PARTIAL | Code | One image URL |
| E07 | Tax class per item | NOT IMPLEMENTED | Absent | One rate per branch |
| E08 | Variants | PARTIAL | Code | Flat list per item; no variant groups, min/max or price adjustment type |
| E09 | Modifier groups | PARTIAL | Code | Required, min, max and options exist; share a table with add-ons |
| E10 | Modifiers distinct from add-ons | BUGGY | Code | `groupType` is stored but left out of the public menu |
| E11 | Add-ons linked to real sellable items | NOT IMPLEMENTED | Code | Names and prices are duplicated text options |
| E12 | Quantity per add-on | NOT IMPLEMENTED | Code |  |
| E13 | Server enforces required, min and max selections | BUGGY | Tested | Missing required choice and 10x of a max-limited option accepted |
| E14 | Server rejects options from other items | BUGGY | Tested | Accepted and charged |
| E15 | Branch availability and price override | PARTIAL | Code | Works; edited per item |
| E16 | Service availability (dine-in, pickup, delivery) | BUGGY | Tested | Pickup-disabled dish accepted for pickup |
| E17 | Availability by day and time | NOT IMPLEMENTED | Absent |  |
| E18 | Sold-out shown separately from unpublished | BUGGY | Tested | Order is refused correctly, but the dish disappears from the menu |
| E19 | Service-specific prices | NOT IMPLEMENTED | Code |  |
| E20 | Archive instead of delete | NOT IMPLEMENTED | Code | Hard deletes; deleting a category cascades to its dishes |
| E21 | Allergen and dietary data | PARTIAL | Code | Comma-separated text |
| E22 | Ingredients shown to customers | NOT IMPLEMENTED | Absent |  |
| E23 | Preview as website/POS, bulk actions, import/export | NOT IMPLEMENTED | Absent |  |
| E24 | Kitchen station per item | PARTIAL | Code | Free text from a fixed list |

## F. Menu browsing, cart and checkout

Source: M§6.3-6.4, §29.1; W§5.3-5.6

| ID | Requirement | Status | Evidence | Finding |
|---|---|---|---|---|
| F01 | Browse by category and search | COMPLETE | Tested |  |
| F02 | Browse by subcategory | NOT IMPLEMENTED | Code |  |
| F03 | Filter by service, dietary, price | PARTIAL | Code | Service filter; dietary only through search |
| F04 | Choose variants, modifiers, notes, quantity | COMPLETE | Code | Browser enforces limits |
| F05 | Branch selection before ordering | COMPLETE | Code | Two branches seeded |
| F06 | Cart cannot mix branches | COMPLETE | Code | Changing branch drops the other branch's items |
| F07 | Server recalculates totals | COMPLETE | Tested | Client totals ignored |
| F08 | Coupon at checkout | PARTIAL | Code | Works; invalid code on the order is silently ignored |
| F09 | Transparent totals shown | COMPLETE | Code |  |
| F10 | Delivery zone validated | BUGGY | Tested | Unknown zone accepted with a default fee |
| F11 | Minimum order validated | BUGGY | Tested | Checked in the browser only |
| F12 | Service hours validated | NOT IMPLEMENTED | Code | Hours are display text |
| F13 | Pickup time | PARTIAL | Code | Free time field; no slots or capacity |
| F14 | Dine-in needs table or reservation context | PARTIAL | Code | Free-text table number |
| F15 | Guest checkout, confirmation and order reference | COMPLETE | Tested |  |
| F16 | Bank transfer and QR with receipt verification | PARTIAL | Code | Upload blocked locally; QR graphic is decorative and does not encode payment data |
| F17 | Online payment gateway adapter and webhooks | NOT IMPLEMENTED | Absent |  |
| F18 | Order tracking | PARTIAL | Tested | Works by polling; privacy problem, see section B |

## G. Customer accounts and CRM

Source: M§6.5, §20; W§5.7, §7.14

| ID | Requirement | Status | Evidence | Finding |
|---|---|---|---|---|
| G01 | Register, login, reset password | NOT IMPLEMENTED | Absent |  |
| G02 | Profile and saved addresses | NOT IMPLEMENTED | Absent |  |
| G03 | Order and reservation history | NOT IMPLEMENTED | Absent |  |
| G04 | Reorder and favourites | NOT IMPLEMENTED | Absent |  |
| G05 | Notification preferences and data controls | NOT IMPLEMENTED | Absent |  |
| G06 | Staff customer profiles | PARTIAL | Code | Add and list only |
| G07 | Customers linked to orders and reservations | NOT IMPLEMENTED | Code | Visit and order counts never change |
| G08 | Review linked to order, admin reply | NOT IMPLEMENTED | Absent |  |
| G09 | Loyalty | NOT IMPLEMENTED | Absent | Later phase |

## H. Service settings and hours

Source: M§9; W§7.2

| ID | Requirement | Status | Evidence | Finding |
|---|---|---|---|---|
| H01 | Enable dine-in, pickup and delivery per branch | COMPLETE | Code |  |
| H02 | Pause orders and status message | COMPLETE | Code |  |
| H03 | Weekly, service, break and holiday hours | NOT IMPLEMENTED | Code | One text field |
| H04 | Tax and service charge | PARTIAL | Code | One percentage each; no tax classes |
| H05 | Payment method settings per branch | COMPLETE | Code |  |
| H06 | Order numbering, receipt, currency and timezone settings | NOT IMPLEMENTED | Absent |  |
| H07 | QR table ordering | NOT IMPLEMENTED | Absent | Optional |
| H08 | Branch management | PARTIAL | Code | Create and edit; branch-scoped access missing |

## I. Tables and floor plan

Source: M§10, §39.3; W§7.5

| ID | Requirement | Status | Evidence | Finding |
|---|---|---|---|---|
| I01 | Floors | BUGGY | Code | "Add Floor" changes the screen only and is lost on refresh; API exists |
| I02 | Areas | PARTIAL | Code | API exists; no screen |
| I03 | Tables: number, capacity, shape, default waiter | COMPLETE | Code | Waiter is typed text |
| I04 | Drag-and-drop floor plan saved | PARTIAL | Code | Position saves; every new table starts at the same spot |
| I05 | Zoom, pan, resize, rotate, overlap warning | NOT IMPLEMENTED | Code | Columns exist for size and rotation only |
| I06 | Table states | PARTIAL | Code | Set by hand; not tied to orders |
| I07 | Table becomes occupied when an order starts | BUGGY | Tested | Stays available after a POS dine-in order |
| I08 | Table sessions | BUGGY | Tested | API exists with no screen; same table can have two open sessions |
| I09 | Waiter assignment linked to staff | NOT IMPLEMENTED | Code |  |
| I10 | Transfer table | BUGGY | Tested | Also changed a completed order and another branch's order |
| I11 | Merge and split tables | PARTIAL | Code | Sets flags; bills and sessions untouched |
| I12 | Request bill, settle, cleaning, available cycle | NOT IMPLEMENTED | Code |  |
| I13 | Table history | PARTIAL | Code | Some actions, no real actor |
| I14 | Live board: duration, waiter, bill amount | NOT IMPLEMENTED | Code |  |
| I15 | Table reports (turn time, occupancy, sales per table) | NOT IMPLEMENTED | Absent |  |

## J. Table-to-order and takeaway from a table

Source: M§39.3.5-39.3.6; W§7.5

| ID | Requirement | Status | Evidence | Finding |
|---|---|---|---|---|
| J01 | Start an order from a table | PARTIAL | Code | Opens POS with the table name filled in; no session |
| J02 | Session linked to order, customer, reservation and waiter | NOT IMPLEMENTED | Code | Columns exist, POS does not send them |
| J03 | Save an open ticket without payment | NOT IMPLEMENTED | Code | Button is "Charge & Send to Kitchen" |
| J04 | Add more items to the same order | PARTIAL | Tested | Works; parallel adds lost money (bill 9,800, items 19,600) |
| J05 | Send only new items to the kitchen | NOT IMPLEMENTED | Code | Batch number never changes |
| J06 | Separate takeaway order from a table | PARTIAL | Code | Creates a separate pickup order |
| J07 | Takeaway linked to the table session | NOT IMPLEMENTED | Code | Link is text such as "T-01 (Take Away)" |
| J08 | Kitchen ticket labelled TAKEAWAY | PARTIAL | Code | Label is inserted into the item note |
| J09 | Combined payment by explicit allocation | NOT IMPLEMENTED | Code |  |
| J10 | Completing takeaway leaves dine-in untouched | PARTIAL | Code | Separate orders, but transfers match by table text |
| J11 | Dine-in and takeaway from one table reported separately | NOT IMPLEMENTED | Code |  |

## K. Reservations

Source: M§11, §39.3.4; W§7.6

| ID | Requirement | Status | Evidence | Finding |
|---|---|---|---|---|
| K01 | Customer books online and gets a code | COMPLETE | Tested |  |
| K02 | Staff creates, confirms, seats, completes, cancels | COMPLETE | Code |  |
| K03 | No double booking | BUGGY | Tested | 5 of 8 simultaneous requests got the same table and slot |
| K04 | Duration, buffer and overlap | BUGGY | Tested | 19:30 and 19:45 on one table both accepted |
| K05 | Hours, capacity and past-date checks | BUGGY | Tested | Accepted a 2020 booking at 04:00 for 500 guests |
| K06 | Live availability for customers | NOT IMPLEMENTED | Code | Fixed list of times |
| K07 | Automatic table assignment | NOT IMPLEMENTED | Code |  |
| K08 | Booking rules settings | NOT IMPLEMENTED | Absent |  |
| K09 | Pending approval mode | NOT IMPLEMENTED | Code | Always confirmed |
| K10 | Day, week and month calendar | NOT IMPLEMENTED | Code | One-day list |
| K11 | Statuses | PARTIAL | Code | No arrived or rejected; no reason field |
| K12 | Status history with actor and reason | NOT IMPLEMENTED | Code |  |
| K13 | Reschedule by staff | NOT IMPLEMENTED | Code | No date/time edit screen |
| K14 | Customer view, change or cancel | NOT IMPLEMENTED | Absent |  |
| K15 | Waitlist | NOT IMPLEMENTED | Absent |  |
| K16 | Confirmations and reminders | NOT IMPLEMENTED | Absent |  |
| K17 | Deposits and no-show policy | NOT IMPLEMENTED | Absent |  |
| K18 | Booking reports | PARTIAL | Code | Counts for the loaded day only |

## L. Orders

Source: M§12; W§7.4

| ID | Requirement | Status | Evidence | Finding |
|---|---|---|---|---|
| L01 | One order system for website and POS | COMPLETE | Tested |  |
| L02 | Order data | PARTIAL | Code | Table, reservation, customer and staff stored as text |
| L03 | Controlled status transitions | BUGGY | Tested | Cancelled order moved back to pending |
| L04 | Status history | NOT IMPLEMENTED | Code |  |
| L05 | Cancel or void reason | NOT IMPLEMENTED | Code |  |
| L06 | Filter and search orders | PARTIAL | Code | Status, type and search; no server pagination |
| L07 | Edit or remove items before preparation | PARTIAL | Code | Add only |
| L08 | Void item updates the bill | BUGGY | Tested | Total unchanged |
| L09 | Public order creation locked down | BUGGY | Tested | Anyone can send `channel: pos` and get a "verified" cash order |
| L10 | Order numbers | PARTIAL | Code | Random 4 digits per month; can collide and be guessed |
| L11 | Print order | PARTIAL | Code | Browser print |
| L12 | Export orders | NOT IMPLEMENTED | Absent |  |

## M. POS, payments and cash

Source: M§13, §39.4; W§7.4

| ID | Requirement | Status | Evidence | Finding |
|---|---|---|---|---|
| M01 | Fast menu navigation and search | PARTIAL | Code | Works by category and search |
| M02 | POS subcategory filter | BUGGY | Code | Shows "No dishes found" |
| M03 | Variants, modifiers, notes and quantities in POS | COMPLETE | Code |  |
| M04 | Service selection (dine-in, takeaway, delivery) | COMPLETE | Code |  |
| M05 | Delivery details in POS | PARTIAL | Code | Address and zone; no minimum order or rider |
| M06 | Discount control with permission | NOT IMPLEMENTED | Code | No discount or coupon in POS |
| M07 | Payment status is true | BUGGY | Tested | POS cash and COD orders marked verified at creation |
| M08 | Payments table (amount, method, cashier, reference) | NOT IMPLEMENTED | Code |  |
| M09 | Partial payment and split tender | NOT IMPLEMENTED | Code |  |
| M10 | Split or combine bills | NOT IMPLEMENTED | Code |  |
| M11 | Add items to a paid order | BUGGY | Tested | Total rose from 2,450 to 7,350, still "verified" |
| M12 | Refund workflow | NOT IMPLEMENTED | Code | "Refund" only changes a label |
| M13 | Customer bill, thermal and A4 browser print | PARTIAL | Code | Screen exists; change due shown |
| M14 | One correct bill per order | BUGGY | Tested | Two bills accepted; 999,999 discount gave a zero bill |
| M15 | Reprint history | NOT IMPLEMENTED | Code |  |
| M16 | Open and close register, cash in/out, variance, approval | NOT IMPLEMENTED | Absent |  |
| M17 | Card terminal reference | NOT IMPLEMENTED | Code |  |

## N. Kitchen

Source: M§14; W§7.7

| ID | Requirement | Status | Evidence | Finding |
|---|---|---|---|---|
| N01 | Tickets with number, type, table, notes and elapsed time | COMPLETE | Code |  |
| N02 | Item-level status | BUGGY | Tested | Saved, but left out of the response, so the screen always shows queued |
| N03 | Ticket status | PARTIAL | Code | Changes whole-order status |
| N04 | Manage kitchen stations | NOT IMPLEMENTED | Code | Fixed list in code |
| N05 | Route items to all stations | BUGGY | Code | "Main Kitchen" dishes have no tab; none of the 8 centers are stations |
| N06 | Duplicate and update-ticket protection | NOT IMPLEMENTED | Code |  |
| N07 | Late ticket highlight | PARTIAL | Code | Elapsed time shown; no configured target |
| N08 | Ready time and status history | NOT IMPLEMENTED | Code |  |
| N09 | Notify waiter or customer when ready | NOT IMPLEMENTED | Absent |  |
| N10 | Ticket history, recall, priority | NOT IMPLEMENTED | Absent |  |

## O. Delivery

Source: M§21, §39.5; W§7.8

| ID | Requirement | Status | Evidence | Finding |
|---|---|---|---|---|
| O01 | Delivery dashboard | PARTIAL | Code | Real counts; no date, rider or payment filters; cards not linked |
| O02 | Order queue and filters | PARTIAL | Code | No returned or reschedule state |
| O03 | Assign and reassign rider | PARTIAL | Code | No history |
| O04 | Dispatch and delivered times | PARTIAL | Code | Recorded; no delivery proof |
| O05 | Failed delivery reason | PARTIAL | Code | Screen always sends "Customer unreachable"; order becomes cancelled |
| O06 | Separate kitchen, dispatch and payment states | BUGGY | Code | Changing delivery status rewrites order status |
| O07 | Rider profiles | PARTIAL | Code | Add, status, delete; employee and zones not connected |
| O08 | Rider shifts and availability history | NOT IMPLEMENTED | Code |  |
| O09 | Rider login limited to own deliveries | NOT IMPLEMENTED | Code |  |
| O10 | Delivery zones | BUGGY | Tested | Zone screen and checkout use different data; names do not match |
| O11 | Zone edit, hours, pause, distance | NOT IMPLEMENTED | Code | Add and delete only |
| O12 | COD collected and handover | PARTIAL | Code | Records exist |
| O13 | Handover reconciles | BUGGY | Tested | Rs 1 handed over for Rs 6,333 settled the order |
| O14 | COD outstanding is correct | BUGGY | Code | Counts undelivered orders |
| O15 | Shortage reason and manager approval | NOT IMPLEMENTED | Code |  |
| O16 | Rider earnings | PARTIAL | Code | Multiplied on screen; no payout |
| O17 | Delivery reports | PARTIAL | Code | Simple totals; no dates, timing or export |
| O18 | Customer and rider messages | NOT IMPLEMENTED | Absent |  |
| O19 | Dispatch ticket | NOT IMPLEMENTED | Code |  |

## P. Inventory and stores

Source: M§15, §39.6; W§7.9

| ID | Requirement | Status | Evidence | Finding |
|---|---|---|---|---|
| P01 | Main Store and 8 centers, stores configurable | COMPLETE | Tested | Seeded; more can be added |
| P02 | Raw material categories | COMPLETE | Tested | Picture, add, rename, remove when empty |
| P03 | Raw materials | PARTIAL | Code | No purchase unit, maximum, barcode or price history |
| P04 | Units and conversions | NOT IMPLEMENTED | Code | Unit is free text |
| P05 | Stock movement ledger | COMPLETE | Tested | Every place has its own ledger with the balance after each line |
| P06 | Stock never changes without a movement | COMPLETE | Tested | Edits and counts write a ledger row |
| P07 | Ledger cannot be deleted | COMPLETE | Tested | Items are hidden, the ledger stays |
| P08 | Prevents issuing more than available | COMPLETE | Tested | Refused, also when two people press together |
| P09 | Stock issue from Main Store to a center | COMPLETE | Tested | 62 to 60, center shows 2 |
| P10 | Transfers: request, approve, dispatch, in transit, receive | NOT IMPLEMENTED | Code |  |
| P11 | Returns to store and center-to-center transfer | PARTIAL | Tested | Return to store works; no direct center-to-center move |
| P12 | Department consumption | COMPLETE | Tested | Counted use and recipe use per center, per period |
| P13 | Department closing and variance | PARTIAL | Tested | Counting a center saves what was used; no closing report |
| P14 | Wastage and damage reduce stock | COMPLETE | Tested |  |
| P15 | Wastage details | PARTIAL | Tested | Reason, cost and place; no approval or photo |
| P16 | Stock count sessions | PARTIAL | Tested | Count any store or center; no saved count sessions |
| P17 | Low stock and expiry alerts | PARTIAL | Code | One expiry per item |
| P18 | Batches and lots | NOT IMPLEMENTED | Absent |  |
| P19 | Barcode | NOT IMPLEMENTED | Absent |  |
| P20 | Store-level permissions | NOT IMPLEMENTED | Code |  |
| P21 | Inventory reports | PARTIAL | Code | Valuation and wastage totals on screen |

## Q. Recipes and food cost

Source: M§16; W§7.10

| ID | Requirement | Status | Evidence | Finding |
|---|---|---|---|---|
| Q01 | Recipe builder | PARTIAL | Code | Ingredients, yield, instructions; no versions or sub-recipes |
| Q02 | Food cost and margin | PARTIAL | Code | Uses current cost; no packaging |
| Q03 | Sale deducts ingredients | COMPLETE | Tested | Taken from the center that cooks the dish, then the main store |
| Q04 | Variant and modifier quantities | NOT IMPLEMENTED | Code |  |
| Q05 | Choose the deduction point | NOT IMPLEMENTED | Code |  |
| Q06 | Cancel compensation rules | COMPLETE | Tested | Returned when cancelled before cooking |
| Q07 | No duplicate deduction | PARTIAL | Code | Safe only when the order itself is not duplicated |
| Q08 | Actual versus recipe consumption | NOT IMPLEMENTED | Absent |  |
| Q09 | Recipe cost snapshot on sale | NOT IMPLEMENTED | Code |  |

## R. Purchasing and vendors

Source: M§17, §39.6.6; W§7.11

| ID | Requirement | Status | Evidence | Finding |
|---|---|---|---|---|
| R01 | Vendor list with contact and terms | COMPLETE | Code |  |
| R02 | Vendor categories | PARTIAL | Code | Table and API; vendor stores text |
| R03 | Opening balance, supplied materials, price history | NOT IMPLEMENTED | Code |  |
| R04 | Purchase order | PARTIAL | Code | Items stored as JSON; collector name and receiving store as text |
| R05 | Creating a PO does not change stock | COMPLETE | Tested |  |
| R06 | PO approval | NOT IMPLEMENTED | Code |  |
| R07 | GRN with accepted, rejected, damaged, short | PARTIAL | Tested | Asked and really came, with price and expiry; no rejected or damaged lines |
| R08 | Partial receipt | NOT IMPLEMENTED | Code |  |
| R09 | Receiving posts stock once | COMPLETE | Tested | 4 presses at once: received once |
| R10 | Receiving goes to the chosen store | COMPLETE | Tested | Goods go to the chosen store |
| R11 | Batch and expiry on receipt | NOT IMPLEMENTED | Code |  |
| R12 | Invoice | PARTIAL | Code | Number only |
| R13 | Vendor payments and balance | COMPLETE | Tested | Oldest goods are paid first; never more than owed |
| R14 | Returns and credit notes | NOT IMPLEMENTED | Code |  |
| R15 | Purchase reports | PARTIAL | Code | Today and pending filters |
| R16 | Print or export PO | NOT IMPLEMENTED | Code |  |

## S. Employees and payroll

Source: M§19; W§7.12

| ID | Requirement | Status | Evidence | Finding |
|---|---|---|---|---|
| S01 | Employee profiles | PARTIAL | Code | No address, emergency contact, documents or login link |
| S02 | Departments | NOT IMPLEMENTED | Code | Text field |
| S03 | Attendance entry with hours | COMPLETE | Tested |  |
| S04 | Shifts, late, early, breaks, corrections | NOT IMPLEMENTED | Code |  |
| S05 | Leave request and decision | COMPLETE | Tested |  |
| S06 | Leave types, balances, holidays, weekly offs | NOT IMPLEMENTED | Code |  |
| S07 | Payroll calculation | PARTIAL | Code | Allowances, overtime, advances, deductions |
| S08 | One payroll per employee per month | BUGGY | Tested | Duplicate month accepted |
| S09 | Payroll approval and periods | NOT IMPLEMENTED | Code | Created as approved |
| S10 | Salary slip print and mark paid | COMPLETE | Code |  |
| S11 | Payroll history is kept | BUGGY | Code | Deleting an employee deletes attendance, leave and payroll |
| S12 | Payroll is restricted | BUGGY | Tested | Readable without login |
| S13 | Attendance and payroll reports | NOT IMPLEMENTED | Absent |  |

## T. Finance

Source: M§18; W§7.13

| ID | Requirement | Status | Evidence | Finding |
|---|---|---|---|---|
| T01 | Income and expense entries | PARTIAL | Code | Category is free text; no attachments |
| T02 | Cash, bank and wallet balances | PARTIAL | Code | Built from orders, not payments |
| T03 | Transfers and deposits between accounts | NOT IMPLEMENTED | Code |  |
| T04 | Revenue separate from cash received | BUGGY | Tested | Test data: Rs 35,670 of the Rs 63,550 revenue was unpaid |
| T05 | Profit and loss | BUGGY | Code | Gross profit uses supplier payments, not cost of goods; wastage treated as cash paid |
| T06 | Posted entries corrected by reversal | NOT IMPLEMENTED | Code | Hard delete |
| T07 | Date filters | NOT IMPLEMENTED | Code |  |
| T08 | Receivables, tax, discount and refund summaries | NOT IMPLEMENTED | Code |  |
| T09 | Reconciliation | NOT IMPLEMENTED | Absent |  |
| T10 | Supplier payables | PARTIAL | Code | On the purchasing screen |

## U. Promotions

Source: M§22; W§7.15

| ID | Requirement | Status | Evidence | Finding |
|---|---|---|---|---|
| U01 | Percent and fixed codes, minimum, cap, branch | COMPLETE | Tested |  |
| U02 | Usage limit | BUGGY | Tested | 1-use code worked 5 times in parallel |
| U03 | Start and end dates, days and times | NOT IMPLEMENTED | Code |  |
| U04 | Per-customer limit | NOT IMPLEMENTED | Code |  |
| U05 | Item, category and service rules | NOT IMPLEMENTED | Code |  |
| U06 | BOGO and banners | NOT IMPLEMENTED | Code |  |

## V. Dashboard, reports, knowledge base, notifications

Source: M§23-25, §30; W§7.1, §7.16, §10

| ID | Requirement | Status | Evidence | Finding |
|---|---|---|---|---|
| V01 | Dashboard from real data | PARTIAL | Code | Six figures and charts, all-time |
| V02 | Dashboard date, service and channel filters | NOT IMPLEMENTED | Code |  |
| V03 | Expenses, low stock, tables, approvals, register panels | NOT IMPLEMENTED | Code |  |
| V04 | Reports module (28 reports) | NOT IMPLEMENTED | Absent |  |
| V05 | CSV, XLSX or PDF export | NOT IMPLEMENTED | Absent |  |
| V06 | Knowledge base | NOT IMPLEMENTED | Absent |  |
| V07 | In-app notifications | NOT IMPLEMENTED | Absent |  |
| V08 | Email, SMS and WhatsApp adapters | NOT IMPLEMENTED | Absent |  |
| V09 | Templates, retry and delivery log | NOT IMPLEMENTED | Absent |  |
| V10 | Navigation covers required areas | PARTIAL | Code | Core modules only |

## W. Windows desktop POS

Source: M§39.7

| ID | Requirement | Status | Evidence | Finding |
|---|---|---|---|---|
| W01 | Tauri app, Windows installer and updates | NOT IMPLEMENTED | Absent |  |
| W02 | SQLite local store and migrations | NOT IMPLEMENTED | Absent |  |
| W03 | Offline sign-in with policy | NOT IMPLEMENTED | Absent |  |
| W04 | Offline menu, orders and cash payments | NOT IMPLEMENTED | Absent |  |
| W05 | Outbox, sync worker, retry and conflicts | NOT IMPLEMENTED | Absent |  |
| W06 | Server idempotency records and stable sync API | NOT IMPLEMENTED | Absent |  |
| W07 | Sync Center and offline labels | NOT IMPLEMENTED | Absent |  |
| W08 | ESC/POS receipt and kitchen printing | NOT IMPLEMENTED | Absent |  |
| W09 | Cash drawer with audit | NOT IMPLEMENTED | Absent |  |
| W10 | Device registration and revocation | NOT IMPLEMENTED | Absent |  |
| W11 | Local data encryption and recovery | NOT IMPLEMENTED | Absent |  |
| W12 | Tests on the real printer, drawer and Windows PC | BLOCKED | Absent | Needs your hardware |

## X. Mobile apps

Source: M§31 (later phase)

| ID | Requirement | Status | Evidence | Finding |
|---|---|---|---|---|
| X01 | Customer app | NOT IMPLEMENTED | Absent |  |
| X02 | Staff app | NOT IMPLEMENTED | Absent |  |
| X03 | Push notifications | NOT IMPLEMENTED | Absent |  |

# Acceptance criteria from the specs

PASS means the behaviour worked in the sandbox or is clear in code. PARTIAL means some of the criterion works.

## Master spec M§32.2

| # | Scenario | Result | Related rows |
|---:|---|---|---|
| 1 | Customer browses menu and current prices | PASS | F01 |
| 2 | Dish price update reaches the public menu | PASS | E04 |
| 3 | Unavailable item cannot be ordered | PARTIAL: sold-out refused, service flags ignored | E16, E18 |
| 4 | Pickup order | PASS | F07 |
| 5 | Delivery inside an allowed zone | FAIL: unknown zones accepted | F10 |
| 6 | Book an available table | PARTIAL: staff assign the table | K01 |
| 7 | Two requests cannot take the same table | FAIL | K03 |
| 8 | Manual reservation | PASS | K02 |
| 9 | POS dine-in order | PARTIAL: no session, table stays available | I07, J01 |
| 10 | Kitchen receives valid tickets | PASS | N01 |
| 11 | Authorised staff update preparation | FAIL: item status hidden, no authorisation | N02, B02 |
| 12 | Sale consumes ingredients once | PARTIAL | Q03 |
| 13 | Duplicate processing does not deduct twice | PARTIAL | Q07 |
| 14 | Purchase receipt increases stock correctly | FAIL under repeated receipt | R09 |
| 15 | Wastage reduces stock and is reported | PASS | P14 |
| 16 | Payments and refunds reconcile | FAIL | M07, M11 |
| 17 | Unauthorised users are blocked | FAIL | B02 |
| 18 | Payroll only for authorised roles | FAIL | S12 |
| 19 | CMS changes appear after publishing | PARTIAL: no publish step, some fields unused | D01, D04 |
| 20 | Install, migrate, seed and run from documents | FAIL: no documents or migrations | A04-A07 |

## Master spec M§39.11

| # | Criterion | Result |
|---:|---|---|
| 1 | Category, subcategory, item visible on website and POS | PARTIAL: subcategory missing |
| 2 | Variant, modifier and add-on groups with limits | PARTIAL |
| 3 | Server rejects invalid selections | FAIL |
| 4 | Start table order and save open ticket | FAIL |
| 5 | Reopen table order without duplicate tickets | PARTIAL |
| 6 | Separate linked takeaway order | PARTIAL: linked by text only |
| 7 | Takeaway completion leaves dine-in open; separate reports | PARTIAL |
| 8 | Transfer, merge, split with permission and audit | FAIL |
| 9 | Concurrent reservation test | FAIL |
| 10 | Delivery dashboard matches orders | PARTIAL |
| 11 | Delivery states kept separate | FAIL |
| 12 | COD handover reconciles | FAIL |
| 13 | Zone and minimum order validated by server | FAIL |
| 14 | Main Store issues to departments with correct ledgers | PARTIAL: over-issue creates stock |
| 15 | Stock issue is not consumption | PASS |
| 16 | Department closing | FAIL: not built |
| 17 | Only accepted GRN quantities add stock | PARTIAL: PO is safe, no GRN |
| 18 | GRN receiver, partial, rejected, damaged | FAIL: not built |
| 19 | Ledger cannot be edited or deleted | FAIL |
| 20-27 | Desktop offline, sync, printing, drawer, revocation | FAIL: not built |
| 28 | Reports reconcile to source | FAIL: no reports module |

## Web spec W§14

| # | Criterion | Result |
|---:|---|---|
| 1 | Publish homepage content | PARTIAL |
| 2 | Published menu with subcategories | PARTIAL |
| 3 | Variants, modifiers, add-ons with limits | PARTIAL |
| 4 | Server rejects invalid options | FAIL |
| 5 | Totals recalculated by server | PASS |
| 6 | Pickup and delivery within hours and availability | FAIL |
| 7 | Unsupported zone and low minimum rejected | FAIL |
| 8 | Reservations cannot double-book | FAIL |
| 9 | Manual reservation with audit history | PARTIAL |
| 10 | Table order saved as open ticket | FAIL |
| 11 | Add items without duplicate kitchen submissions | PARTIAL |
| 12 | Separate takeaway from table | PARTIAL |
| 13 | KDS station routing and incremental submissions | FAIL |
| 14 | Delivery states distinct | FAIL |
| 15 | COD reconciles | FAIL |
| 16 | PO does not add stock | PASS |
| 17 | Only approved GRN adds stock | FAIL |
| 18 | Issue is not consumption | PASS |
| 19 | Department closing | FAIL |
| 20 | Ledger cannot be silently changed | FAIL |
| 21 | No unauthorised module or branch access | FAIL |
| 22 | Dashboard reconciles with sources and filters | PARTIAL: no filters |
| 23 | Verified, idempotent payment webhooks | FAIL: not built |
| 24 | Metadata, sitemap, responsive pages | PARTIAL |
| 25 | Automated tests and production build | PARTIAL: build passes, no tests |
