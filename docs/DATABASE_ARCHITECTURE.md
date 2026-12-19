# Database Architecture

PostgreSQL through Drizzle ORM. Schema files: `lib/db/src/schema/moonGrill.ts` and `erp.ts`. The existing `moon_grill` database has the same 46 tables and columns as the code.

## Existing tables

| Area | Tables |
|---|---|
| Branch and access | `branches`, `roles`, `staff_users` |
| Website | `website_settings`, `hero_slides`, `testimonials`, `restaurant_events`, `newsletter_subscribers` |
| Menu | `menu_categories`, `menu_subcategories`, `menu_items`, `menu_variants`, `addon_groups`, `addon_options`, `menu_item_addon_groups`, `branch_menu_items`, `promotions` |
| Orders | `orders`, `order_items`, `order_bills`, `customers` |
| Tables | `restaurant_floors`, `restaurant_areas`, `restaurant_tables`, `table_sessions`, `table_history`, `reservations` |
| Delivery | `delivery_riders`, `delivery_zones`, `rider_cash_handovers` |
| Inventory | `stores`, `store_stock_balances`, `raw_material_categories`, `inventory_items`, `stock_movements`, `recipes`, `recipe_ingredients` |
| Purchasing | `vendor_categories`, `suppliers`, `purchase_orders`, `supplier_payments` |
| People and finance | `employees`, `attendance`, `leave_requests`, `payroll_records`, `finance_transactions` |

## Problems to fix first

| # | Problem | Risk | Fix |
|---:|---|---|---|
| 1 | No migrations; schema is pushed automatically after a merge | Data loss with no review | Create a baseline migration, remove the automatic push |
| 2 | Money and quantities use floating point | Rounding errors | Convert to `NUMERIC(14,2)` for money and `NUMERIC(14,3)` for quantities |
| 3 | No indexes beyond keys and unique constraints | Slow lists and reports | Index branch, status, date, phone and foreign keys |
| 4 | Deleting parents deletes history | Lost payroll, ledger and payments | Archive instead; use `RESTRICT` |
| 5 | Missing foreign keys (below) | Orphaned records | Clean data, then add them |
| 6 | Dates stored as text; timestamps without timezone | Wrong day totals | Use `date` and `timestamptz` |
| 7 | Lists stored as JSON | Cannot report or check them | Create line tables |
| 8 | Status columns accept any text | Invalid states | Add check constraints |
| 9 | Nothing prevents overlapping bookings | Double booking | Add an exclusion constraint on table and time range |

**Columns that need foreign keys:** `orders.table_session_id`, `orders.delivery_rider_id`, `order_items.menu_item_id`, `order_bills.order_id`, `restaurant_tables.active_session_id`, `restaurant_tables.merged_into_table_id`, `table_sessions.dine_in_order_id`, `delivery_riders.employee_id`.

**Deletes that destroy history today:**

| Delete | Also removes |
|---|---|
| Employee | Attendance, leave, payroll |
| Inventory item | Stock movements, balances, recipe lines |
| Supplier | Supplier payments |
| Rider | Cash handovers |
| Table | Sessions and history |
| Category | Its dishes, variants and recipes |

**Duplicate sources of truth:** delivery zones (`branches.delivery_zones` and `delivery_zones`), floor names (text on the table and `restaurant_floors`), stock (`inventory_items.current_stock` and store balances), payment status (`orders` and `order_bills`).

## Required structure

"Extend" means change the existing table. Do not create a second one.

| Area | Extend | Add |
|---|---|---|
| Access | `roles`, `staff_users` | `sessions`, `user_permission_overrides`, `audit_logs`, `idempotency_records` |
| Settings | `branches` | `restaurant_settings`, `service_settings`, `service_hours`, `special_hours`, `tax_rules` |
| Website | `website_settings`, `hero_slides`, `restaurant_events` | `pages`, `page_sections`, `media_assets`, `gallery_items`, `navigation_items` |
| Menu | `menu_items`, `menu_variants`, `addon_groups` | `menu_item_images`, `menu_item_variant_groups`, `menu_item_schedules`, `modifier_groups`, `modifier_options`, `addon_items` linked to dishes, allergen and dietary tables |
| Customers | `customers` | `customer_accounts`, `customer_addresses`, `customer_favourites` |
| Orders | `orders` (customer, reservation, `originating_table_session_id`), `order_items` | `order_item_options`, `order_status_history`, `order_kitchen_submissions`, `coupon_redemptions` |
| Payments | `order_bills` | `payments`, `payment_allocations`, `refunds`, `registers`, `register_shifts`, `cash_movements`, `receipt_prints` |
| Kitchen | `menu_items.kitchen_station` | `kitchen_stations`, `menu_item_stations`, `kitchen_tickets`, `kitchen_ticket_items` |
| Tables | `table_sessions`, `reservations` | `table_session_tables`, `reservation_tables`, `reservation_status_history`, `reservation_settings`, `waitlist_entries` |
| Delivery | `delivery_zones`, `delivery_riders`, `rider_cash_handovers` | `delivery_assignments`, `delivery_status_history`, `rider_shifts`, `rider_cash_collections` |
| Inventory | `stock_movements` (store, batch, actor, reversal link), `store_stock_balances` | `units`, `unit_conversions`, `inventory_batches`, `stock_transfers`, `stock_transfer_items`, `department_consumption`, `department_closings`, `stock_counts`, `store_users` |
| Purchasing | `purchase_orders`, `suppliers` | `purchase_order_items`, `goods_receipts`, `goods_receipt_items`, `supplier_invoices`, `supplier_returns`, `vendor_materials`, `vendor_price_history` |
| Recipes | `recipes`, `recipe_ingredients` | `recipe_versions`, option and variant quantities, sale cost snapshot |
| People | `employees`, `attendance`, `payroll_records` | `departments`, `shifts`, `leave_types`, `leave_balances`, `holidays`, `payroll_periods`, `employee_documents` |
| Finance | `finance_transactions` | `accounts`, `expense_categories`, reversal links |
| Communication | | `notifications`, `notification_templates`, `notification_logs`, `knowledge_categories`, `knowledge_articles`, `knowledge_attachments` |
| Desktop | | `devices`, `device_sessions`, `sync_events`; local SQLite tables live only in the desktop app |

## Rules for later work

1. Back up before each migration and test it on a copy of `moon_grill`.
2. Every stock change is a ledger row. Balances are a cache that must match it.
3. Payment status is calculated from payment rows, never typed in.
4. Posted money and stock rows are never edited or deleted. Use reversals.
5. Sensitive tables record branch, actor and time.
