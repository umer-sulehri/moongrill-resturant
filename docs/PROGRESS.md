# Progress

Updated 19 December 2026. The other files in this folder are the audit made before this work, so their findings describe the old code.

## Done

**Phase 0, safety.** Every staff route needs a login, the right job and the right branch (S1, S2, S3). Tracking hides phone, address and notes, and order numbers cannot be guessed (S4). No passwords or secrets in the code (S5, S6). Wrong logins are limited and other websites cannot call the API (S7). Payment receipts are private (S8).

**Money.** Table and delivery orders are no longer marked paid when taken (M1). A paid order asks for the rest when dishes are added (M2). Dishes added at the same moment are all billed (M3). Sizes, options and limits are checked (M7). A one-use coupon works once (M8).

**Tables and kitchen.** No double, past or oversized bookings (T1, T2). Moving a table moves only its open orders (T3). The kitchen shows each dish's progress and has a Main Kitchen tab (T5, T6).

**Website.** Full menu of 268 dishes in 12 categories, with search, sizes and sold-out state. Simple checkout, booking and tracking. Restaurant name, social links and footer come from the Website page. Fonts are bundled, so pages open without Google. The invented QR code is gone: QR payment appears after a real one is uploaded.

**Staff screens.** Plain names, steps at the top of each page, job buttons on Home, one-tap kitchen buttons. Each person lands on their own work.

## Still open

| Finding | What is wrong today | Phase |
|---|---|---|
| M4 | One order can have several bills | 4 |
| M5 | Rider cash can be closed even when short | 8 |
| M6 | Finance counts unpaid orders as income | 7 |
| K1, K2 | More stock can be issued than exists; a purchase can be received twice | 6 |
| K3, K4, K5 | Stock edits without a record; deleting an item deletes its history; cancelled orders do not return ingredients | 6 |
| T4 | A POS dine-in order does not mark its table busy | 3 |
| T7 | Areas edited on the Delivery page do not change checkout. Edit them on the Branches page | 8 |

Also open: baseline migration, audit log, `NUMERIC` money columns, reports, notifications and the desktop POS. See [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md).

**Until phase 6 and 7 are done, do not rely on the Stock and Finance totals for real accounts.**
