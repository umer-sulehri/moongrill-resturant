# Progress

Updated 19 December 2026. The other files in this folder are the audit made before this work, so their findings describe the old code.

## Done

**Phase 0, safety.** Every staff route needs a login, the right job and the right branch (S1, S2, S3). Tracking hides phone, address and notes, and order numbers cannot be guessed (S4). No passwords or secrets in the code (S5, S6). Wrong logins are limited and other websites cannot call the API (S7). Payment receipts are private (S8).

**Money.** Table and delivery orders are no longer marked paid when taken (M1). A paid order asks for the rest when dishes are added (M2). Dishes added at the same moment are all billed (M3). Sizes, options and limits are checked (M7). A one-use coupon works once (M8).

**Tables and kitchen.** No double, past or oversized bookings (T1, T2). Moving a table moves only its open orders (T3). The kitchen shows each dish's progress and has a Main Kitchen tab (T5, T6).

**Website.** Full menu of 268 dishes in 12 categories, with search, sizes and sold-out state. Simple checkout, booking and tracking. Restaurant name, social links and footer come from the Website page. Fonts are bundled, so pages open without Google. The invented QR code is gone: QR payment appears after a real one is uploaded.

**Staff screens.** Plain names, steps at the top of each page, job buttons on Home, one-tap kitchen buttons. Each person lands on their own work.

**Tables.** A dine-in order taken by staff marks its table busy, and completing the last order frees it (T4). A table with an open order cannot be closed or renamed by mistake. Joined tables share their orders and become free together.

**Bills.** One order has one bill, and making it again refreshes the same bill (M4). An extra discount needs a written reason. An order is completed only after payment, except cash on delivery.

**Stock.** Stock never goes below zero (K1). Goods are received once, and a supplier is never overpaid (K2). Every change has a record (K3). Deleted ingredients are hidden and keep their history (K4). Orders cancelled before cooking give ingredients back (K5).

**Rider cash and finance.** The server adds up what a rider owes, and a short or extra amount needs a reason and appears in Finance (M5). Income counts only money received (M6). Delivery areas have one list, on the Branches page, used by checkout too (T7).

Every finding marked S, M, K or T in the audit is now fixed and covered by automated tests or a browser check.

## Still open

- Payroll needs the same protection against double payment, and leave and attendance rules.
- Baseline migration, audit log and `NUMERIC` money columns.
- Reports, notifications, customer history and the desktop POS.
- Transactions in Finance can still be deleted without a trace.
- Sample stock, suppliers, staff and finance records must be cleared before real accounts are kept.

See [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md).
