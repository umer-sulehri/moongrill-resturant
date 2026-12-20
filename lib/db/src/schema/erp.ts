import {
  pgTable,
  serial,
  text,
  integer,
  doublePrecision,
  boolean,
  timestamp,
  jsonb,
} from "drizzle-orm/pg-core";
import { branchesTable, menuItemsTable } from "./moonGrill";

export interface PurchaseOrderItemData {
  inventoryItemId: number;
  inventoryItemName: string;
  quantity: number;
  unit: string;
  unitCost: number;
  lineTotal: number;
  expiryDate?: string | null;
  /** What really arrived. Empty until the goods are received. */
  receivedQuantity?: number;
}

// ── 1. Dynamic Roles & Permissions (RBAC) ───────────────────────────────────
export const rolesTable = pgTable("roles", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  slug: text("slug").notNull().unique(),
  description: text("description"),
  isSystem: boolean("is_system").notNull().default(false),
  permissions: jsonb("permissions").$type<string[]>().notNull().default([]),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// ── 2. Suppliers & Purchasing ───────────────────────────────────────────────
export const vendorCategoriesTable = pgTable("vendor_categories", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  description: text("description"),
});

export const suppliersTable = pgTable("suppliers", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  category: text("category").notNull().default("General"),
  contactPerson: text("contact_person"),
  phone: text("phone").notNull(),
  email: text("email"),
  address: text("address"),
  paymentTerms: text("payment_terms").default("Net 15"),
  notes: text("notes"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// ── 3. Inventory & Stock Management ─────────────────────────────────────────
export const storesTable = pgTable("stores", {
  id: serial("id").primaryKey(),
  branchId: integer("branch_id").references(() => branchesTable.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  /** Stays the same when the name changes. The same center has the same code in every branch. */
  code: text("code"),
  icon: text("icon"),
  imageUrl: text("image_url"),
  /** main: the branch's own store, its stock is inventory_items.current_stock. Others use store_stock_balances. */
  storeType: text("store_type").notNull().default("kitchen_center"), // main | store | kitchen_center
  isActive: boolean("is_active").notNull().default(true),
});

export const rawMaterialCategoriesTable = pgTable("raw_material_categories", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  description: text("description"),
  icon: text("icon"),
  imageUrl: text("image_url"),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const storeStockBalancesTable = pgTable("store_stock_balances", {
  id: serial("id").primaryKey(),
  storeId: integer("store_id")
    .notNull()
    .references(() => storesTable.id, { onDelete: "cascade" }),
  storeName: text("store_name").notNull(),
  inventoryItemId: integer("inventory_item_id")
    .notNull()
    .references(() => inventoryItemsTable.id, { onDelete: "cascade" }),
  inventoryItemName: text("inventory_item_name").notNull(),
  quantity: doublePrecision("quantity").notNull().default(0),
  /** How much this place should always have. 0 means not set. */
  keepQuantity: doublePrecision("keep_quantity").notNull().default(0),
  unit: text("unit").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const inventoryItemsTable = pgTable("inventory_items", {
  id: serial("id").primaryKey(),
  branchId: integer("branch_id").references(() => branchesTable.id, { onDelete: "set null" }),
  sku: text("sku").notNull(),
  name: text("name").notNull(),
  category: text("category").notNull(), // a name from raw_material_categories
  icon: text("icon"),
  imageUrl: text("image_url"),
  unit: text("unit").notNull(), // kg | g | litre | ml | piece | pack
  currentStock: doublePrecision("current_stock").notNull().default(0),
  minStock: doublePrecision("min_stock").notNull().default(5),
  reorderQty: doublePrecision("reorder_qty").notNull().default(20),
  unitCost: doublePrecision("unit_cost").notNull().default(0),
  supplierId: integer("supplier_id").references(() => suppliersTable.id, { onDelete: "set null" }),
  expiryDate: text("expiry_date"), // YYYY-MM-DD
  isActive: boolean("is_active").notNull().default(true),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const stockMovementsTable = pgTable("stock_movements", {
  id: serial("id").primaryKey(),
  inventoryItemId: integer("inventory_item_id")
    .notNull()
    .references(() => inventoryItemsTable.id, { onDelete: "cascade" }),
  inventoryItemName: text("inventory_item_name").notNull(),
  branchId: integer("branch_id").references(() => branchesTable.id, { onDelete: "set null" }),
  movementType: text("movement_type").notNull(), // purchase_receipt | stock_out | stock_in | stock_return | sale_consumption | sale_return | center_use | wastage | damage | manual_adjustment
  quantity: doublePrecision("quantity").notNull(), // positive = in, negative = out
  unit: text("unit").notNull(),
  unitCost: doublePrecision("unit_cost").notNull().default(0),
  totalCost: doublePrecision("total_cost").notNull().default(0),
  reference: text("reference"),
  reason: text("reason"),
  fromStoreName: text("from_store_name"),
  toStoreName: text("to_store_name"),
  /** Whose balance changed. Empty means the main store. */
  storeId: integer("store_id").references(() => storesTable.id, { onDelete: "set null" }),
  /** Which center used it, when a dish took it from the main store. */
  centerId: integer("center_id").references(() => storesTable.id, { onDelete: "set null" }),
  actor: text("actor").default("Admin"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// ── 4. Recipes & Food Costing ───────────────────────────────────────────────
export const recipesTable = pgTable("recipes", {
  id: serial("id").primaryKey(),
  menuItemId: integer("menu_item_id")
    .notNull()
    .references(() => menuItemsTable.id, { onDelete: "cascade" }),
  menuItemName: text("menu_item_name").notNull(),
  name: text("name").notNull(),
  yieldServings: integer("yield_servings").notNull().default(1),
  prepTimeMinutes: integer("prep_time_minutes").notNull().default(20),
  instructions: text("instructions"),
  /** The center that cooks it, when it is not the center of its menu category. */
  centerCode: text("center_code"),
  isActive: boolean("is_active").notNull().default(true),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const recipeIngredientsTable = pgTable("recipe_ingredients", {
  id: serial("id").primaryKey(),
  recipeId: integer("recipe_id")
    .notNull()
    .references(() => recipesTable.id, { onDelete: "cascade" }),
  inventoryItemId: integer("inventory_item_id")
    .notNull()
    .references(() => inventoryItemsTable.id, { onDelete: "cascade" }),
  inventoryItemName: text("inventory_item_name").notNull(),
  quantity: doublePrecision("quantity").notNull(),
  unit: text("unit").notNull(),
});

// ── 5. Purchase Orders & Supplier Payments ──────────────────────────────────
export const purchaseOrdersTable = pgTable("purchase_orders", {
  id: serial("id").primaryKey(),
  poNumber: text("po_number").notNull().unique(),
  supplierId: integer("supplier_id")
    .notNull()
    .references(() => suppliersTable.id),
  supplierName: text("supplier_name").notNull(),
  branchId: integer("branch_id").references(() => branchesTable.id, { onDelete: "set null" }),
  status: text("status").notNull().default("sent"), // draft | sent | received | cancelled
  expectedDate: text("expected_date"),
  purchaseDate: text("purchase_date"),
  collectorName: text("collector_name"),
  collectorPhone: text("collector_phone"),
  receivingStore: text("receiving_store").default("Main Store"),
  receivingStoreId: integer("receiving_store_id").references(() => storesTable.id, { onDelete: "set null" }),
  receivedBy: text("received_by"),
  /** Photo or PDF of the supplier's own bill. */
  receiptUrl: text("receipt_url"),
  invoiceNumber: text("invoice_number"),
  totalAmount: doublePrecision("total_amount").notNull().default(0),
  paidAmount: doublePrecision("paid_amount").notNull().default(0),
  notes: text("notes"),
  items: jsonb("items").$type<PurchaseOrderItemData[]>().notNull().default([]),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  receivedAt: timestamp("received_at"),
});

export const supplierPaymentsTable = pgTable("supplier_payments", {
  id: serial("id").primaryKey(),
  supplierId: integer("supplier_id")
    .notNull()
    .references(() => suppliersTable.id, { onDelete: "cascade" }),
  purchaseOrderId: integer("purchase_order_id").references(() => purchaseOrdersTable.id, { onDelete: "set null" }),
  amount: doublePrecision("amount").notNull(),
  paymentMethod: text("payment_method").notNull().default("bank"), // cash | bank | mobile_wallet
  reference: text("reference"),
  notes: text("notes"),
  paidAt: timestamp("paid_at").defaultNow().notNull(),
});

// ── 6. Employees, Attendance, Leaves & Payroll ──────────────────────────────
export const employeesTable = pgTable("employees", {
  id: serial("id").primaryKey(),
  employeeCode: text("employee_code").notNull().unique(),
  branchId: integer("branch_id").references(() => branchesTable.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  email: text("email"),
  department: text("department").notNull(), // Management | Front of House | Kitchen | Inventory | Delivery | Finance | HR
  designation: text("designation").notNull(),
  joiningDate: text("joining_date").notNull(),
  status: text("status").notNull().default("active"), // active | on_leave | terminated
  baseSalary: doublePrecision("base_salary").notNull().default(0),
  roleId: integer("role_id").references(() => rolesTable.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const attendanceTable = pgTable("attendance", {
  id: serial("id").primaryKey(),
  employeeId: integer("employee_id")
    .notNull()
    .references(() => employeesTable.id, { onDelete: "cascade" }),
  employeeName: text("employee_name").notNull(),
  branchId: integer("branch_id").references(() => branchesTable.id, { onDelete: "set null" }),
  date: text("date").notNull(), // YYYY-MM-DD
  checkIn: text("check_in"),
  checkOut: text("check_out"),
  status: text("status").notNull().default("present"), // present | late | absent | half_day
  workingHours: doublePrecision("working_hours").notNull().default(8),
  overtimeHours: doublePrecision("overtime_hours").notNull().default(0),
  notes: text("notes"),
});

export const leaveRequestsTable = pgTable("leave_requests", {
  id: serial("id").primaryKey(),
  employeeId: integer("employee_id")
    .notNull()
    .references(() => employeesTable.id, { onDelete: "cascade" }),
  employeeName: text("employee_name").notNull(),
  leaveType: text("leave_type").notNull(), // annual | sick | casual | unpaid
  startDate: text("start_date").notNull(),
  endDate: text("end_date").notNull(),
  days: integer("days").notNull().default(1),
  reason: text("reason"),
  status: text("status").notNull().default("pending"), // pending | approved | rejected
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const payrollRecordsTable = pgTable("payroll_records", {
  id: serial("id").primaryKey(),
  employeeId: integer("employee_id")
    .notNull()
    .references(() => employeesTable.id, { onDelete: "cascade" }),
  employeeName: text("employee_name").notNull(),
  department: text("department").notNull(),
  branchId: integer("branch_id").references(() => branchesTable.id, { onDelete: "set null" }),
  month: text("month").notNull(), // YYYY-MM
  baseSalary: doublePrecision("base_salary").notNull(),
  allowances: doublePrecision("allowances").notNull().default(0),
  overtimeHours: doublePrecision("overtime_hours").notNull().default(0),
  overtimePay: doublePrecision("overtime_pay").notNull().default(0),
  bonuses: doublePrecision("bonuses").notNull().default(0),
  advances: doublePrecision("advances").notNull().default(0),
  deductions: doublePrecision("deductions").notNull().default(0),
  unpaidLeaveDeduction: doublePrecision("unpaid_leave_deduction").notNull().default(0),
  netPayable: doublePrecision("net_payable").notNull(),
  status: text("status").notNull().default("draft"), // draft | approved | paid
  paymentMethod: text("payment_method").default("bank"),
  paidAt: timestamp("paid_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

/** Money an employee takes before payday. Salary slips take it off, oldest first. */
export const salaryAdvancesTable = pgTable("salary_advances", {
  id: serial("id").primaryKey(),
  employeeId: integer("employee_id")
    .notNull()
    .references(() => employeesTable.id, { onDelete: "cascade" }),
  employeeName: text("employee_name").notNull(),
  branchId: integer("branch_id").references(() => branchesTable.id, { onDelete: "set null" }),
  amount: doublePrecision("amount").notNull(),
  /** How much of it salary slips have already taken off. */
  takenOff: doublePrecision("taken_off").notNull().default(0),
  date: text("date").notNull(), // YYYY-MM-DD
  paymentMethod: text("payment_method").notNull().default("cash"), // cash | bank | mobile_wallet
  note: text("note"),
  givenBy: text("given_by").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// ── 7. Finance & Accounting ─────────────────────────────────────────────────
export const financeTransactionsTable = pgTable("finance_transactions", {
  id: serial("id").primaryKey(),
  branchId: integer("branch_id").references(() => branchesTable.id, { onDelete: "set null" }),
  type: text("type").notNull(), // income | expense
  category: text("category").notNull(), // Sales | Rent | Utilities | Salaries | Purchases | Maintenance | Marketing | Delivery | Wastage | Other
  account: text("account").notNull().default("cash"), // cash | bank | mobile_wallet
  amount: doublePrecision("amount").notNull(),
  description: text("description").notNull(),
  reference: text("reference"),
  transactionDate: text("transaction_date").notNull(), // YYYY-MM-DD
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// ── 8. Staff Users (Role-Based Login Accounts) ─────────────────────────────
export const staffUsersTable = pgTable("staff_users", {
  id: serial("id").primaryKey(),
  username: text("username").notNull().unique(),
  fullName: text("full_name").notNull(),
  email: text("email"),
  passwordHash: text("password_hash").notNull(),
  roleId: integer("role_id")
    .notNull()
    .references(() => rolesTable.id, { onDelete: "restrict" }),
  branchId: integer("branch_id").references(() => branchesTable.id, { onDelete: "set null" }),
  isActive: boolean("is_active").notNull().default(true),
  /** Where this login works: "web" (browser) or "desktop" (desktop app). Never both. */
  app: text("app").notNull().default("web"),
  lastLoginAt: timestamp("last_login_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// ── 9. Order Billing & Invoices ─────────────────────────────────────────────
export interface BillItemSnapshot {
  name: string;
  variantName?: string | null;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export const orderBillsTable = pgTable("order_bills", {
  id: serial("id").primaryKey(),
  billNumber: text("bill_number").notNull().unique(),
  orderId: integer("order_id").notNull(),
  orderNumber: text("order_number").notNull(),
  branchId: integer("branch_id")
    .notNull()
    .references(() => branchesTable.id, { onDelete: "cascade" }),
  customerName: text("customer_name").notNull(),
  customerPhone: text("customer_phone"),
  orderType: text("order_type").notNull(),
  tableLabel: text("table_label"),
  items: jsonb("items").$type<BillItemSnapshot[]>().notNull().default([]),
  subtotal: doublePrecision("subtotal").notNull(),
  discountAmount: doublePrecision("discount_amount").notNull().default(0),
  taxPercent: doublePrecision("tax_percent").notNull().default(0),
  taxAmount: doublePrecision("tax_amount").notNull().default(0),
  serviceCharge: doublePrecision("service_charge").notNull().default(0),
  deliveryFee: doublePrecision("delivery_fee").notNull().default(0),
  extraCharges: jsonb("extra_charges").$type<Array<{ name: string; amount: number }>>().notNull().default([]),
  dailyNumber: integer("daily_number"),
  advanceAmount: doublePrecision("advance_amount").notNull().default(0),
  grandTotal: doublePrecision("grand_total").notNull(),
  paymentMethod: text("payment_method").notNull().default("cash"),
  paymentStatus: text("payment_status").notNull().default("unpaid"), // unpaid | paid
  amountPaid: doublePrecision("amount_paid").notNull().default(0),
  changeDue: doublePrecision("change_due").notNull().default(0),
  notes: text("notes"),
  generatedBy: text("generated_by"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

/** Orders removed by a manager. The full order is kept here, outside sales and every list. */
export const deletedOrdersTable = pgTable("deleted_orders", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").notNull().unique(),
  orderNumber: text("order_number").notNull(),
  dailyNumber: integer("daily_number"),
  branchId: integer("branch_id")
    .notNull()
    .references(() => branchesTable.id),
  orderType: text("order_type").notNull(),
  customerName: text("customer_name").notNull(),
  grandTotal: doublePrecision("grand_total").notNull(),
  amountReceived: doublePrecision("amount_received").notNull().default(0),
  reason: text("reason").notNull(),
  deletedBy: text("deleted_by").notNull(),
  orderedAt: timestamp("ordered_at").notNull(),
  deletedAt: timestamp("deleted_at").defaultNow().notNull(),
  snapshot: jsonb("snapshot").$type<Record<string, unknown>>().notNull(),
});

// ── 10. Delivery Management & Customers ─────────────────────────────────────
export const deliveryRidersTable = pgTable("delivery_riders", {
  id: serial("id").primaryKey(),
  branchId: integer("branch_id").references(() => branchesTable.id, { onDelete: "set null" }),
  employeeId: integer("employee_id"),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  vehicleType: text("vehicle_type").notNull().default("Bike"),
  vehicleNumber: text("vehicle_number"),
  status: text("status").notNull().default("available"), // available | on_delivery | off_duty
  shiftStart: text("shift_start").default("12:00 PM"),
  shiftEnd: text("shift_end").default("11:00 PM"),
  zoneNames: jsonb("zone_names").$type<string[]>().notNull().default([]),
  earningsPerDelivery: doublePrecision("earnings_per_delivery").notNull().default(150),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const deliveryZonesTable = pgTable("delivery_zones", {
  id: serial("id").primaryKey(),
  branchId: integer("branch_id").references(() => branchesTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  areas: text("areas").notNull(),
  deliveryFee: doublePrecision("delivery_fee").notNull().default(150),
  minOrderAmount: doublePrecision("min_order_amount").notNull().default(500),
  estimatedMinutes: integer("estimated_minutes").notNull().default(35),
  isActive: boolean("is_active").notNull().default(true),
});

export const riderCashHandoversTable = pgTable("rider_cash_handovers", {
  id: serial("id").primaryKey(),
  branchId: integer("branch_id").references(() => branchesTable.id, { onDelete: "set null" }),
  riderId: integer("rider_id")
    .notNull()
    .references(() => deliveryRidersTable.id, { onDelete: "cascade" }),
  riderName: text("rider_name").notNull(),
  orderIds: jsonb("order_ids").$type<number[]>().notNull().default([]),
  expectedAmount: doublePrecision("expected_amount").notNull().default(0),
  handedOverAmount: doublePrecision("handed_over_amount").notNull().default(0),
  variance: doublePrecision("variance").notNull().default(0),
  receivedBy: text("received_by").default("Cashier"),
  notes: text("notes"),
  handedOverAt: timestamp("handed_over_at").defaultNow().notNull(),
});

export const customersTable = pgTable("customers", {
  id: serial("id").primaryKey(),
  branchId: integer("branch_id").references(() => branchesTable.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  email: text("email"),
  address: text("address"),
  preferences: text("preferences"),
  notes: text("notes"),
  totalVisits: integer("total_visits").notNull().default(0),
  totalOrders: integer("total_orders").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
