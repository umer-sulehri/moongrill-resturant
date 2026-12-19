# Risks and Recommendations

> Written before the fixes of 19 December 2026. What has changed since: [PROGRESS.md](PROGRESS.md).

## Decisions needed from you

| # | Question | Recommendation |
|---:|---|---|
| D1 | Both specs say Next.js; the project uses Vite and Express. Keep or move? | **Keep.** Moving rebuilds every page and adds no missing feature |
| D2 | The spec palette is dark with gold. The live site is light cream with terracotta. Which is right? | **Keep the current look** unless you want the original dark Grilli theme; you asked not to break the design |
| D3 | The spec says one branch first; the project has Zafarwal and Jassar/Narowal. Are both live? | Keep both in the data, launch one first |
| D4 | Is the desktop POS part of this repository or a separate project? The specs disagree | Separate app, same API |
| D5 | When should ingredients be deducted? | When the kitchen starts preparing |

## Technical risks

| Risk | Level | Action |
|---|---|---|
| Open API exposes payroll, customers and finance | Critical | Phase 0. **Do not put this version online** |
| Role changes without login | Critical | Phase 0 |
| Known default passwords and signing secret | Critical | Phase 0. If it has ever been online, change every password and the secret |
| Schema pushed automatically after a merge | Critical | Remove before any schema change |
| Wrong payment status and lost item totals | Critical | Payment table and transactions |
| Double bookings | High | Database constraint and transaction |
| Stock created by over-issue and repeated receiving | High | Immutable ledger and idempotent GRN |
| Deletes remove payroll, ledger and payment history | High | Archive and restrict |
| 22 uncommitted changes, including whole modules | High | Commit first |
| Floating-point money | High | Migrate with a backup |
| No automated tests | High | Start in Phase 0 |
| Uploads only work on Replit | Medium | Storage adapter |
| One 1.22 MB web JavaScript file; admin loads with public site | Medium | Split by page |
| Public pages have Replit placeholder titles | Medium | Phase 2 |
| Node 25 is installed; the project states Node 24 | Low | Use Node 24 LTS |
| Printer and cash drawer differences | Medium | Choose the models before Phase 10 |
| Offline terminals can conflict | Medium | Provisional numbers, conflict screen |

## Conflicts between the specs

| Topic | Master spec | Web spec | Handling |
|---|---|---|---|
| ORM | Prisma or similar | Drizzle | Keep Drizzle |
| Desktop POS | Phase 10 | Separate project | Decision D4 |
| Printer hardware | Excluded in §35, required in §39.7 | Desktop only | §39 takes priority |
| Phase order | Delivery after finance | Kitchen with delivery | Follow M§39.10 |
| Storekeeper role | Not listed | Listed | Add it |

## Requirements the specs leave open

1. Tax and service-charge rules, and whether prices include tax.
2. Who may discount, refund or void, and up to what amount.
3. Opening hours for each service and day.
4. Booking length, cleaning time, largest party and cancellation rule.
5. Delivery zones, fees and minimum orders that are correct today.
6. Approval limits for purchases, wastage, cash differences and stock counts.
7. Printer, drawer and PC models, and kitchen printer locations.
8. Payment gateway, and email and WhatsApp providers.
9. How long customer data is kept.
10. Which days count as a business day when closing after midnight.

## Recommendations

1. Keep the current stack and extend the existing tables.
2. Do Phase 0 before any new feature.
3. Finish one workflow end to end before starting the next. Start with table, order, kitchen, payment and receipt.
4. Use one delivery zone source, one stock ledger and one payment record.
5. Treat the figures now in finance, stock and delivery screens as test data.
6. Replace sample bank, QR, phone and review content before launch.
