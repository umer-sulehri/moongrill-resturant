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

export interface DeliveryZoneData {
  name: string;
  fee: number;
  minOrder: number;
  estimatedMinutes: number;
}

export interface BranchPaymentConfigData {
  codEnabled: boolean;
  cashAtRestaurantEnabled: boolean;
  bankTransferEnabled: boolean;
  bankName: string | null;
  bankAccountTitle: string | null;
  bankAccountNumber: string | null;
  bankIban: string | null;
  qrPaymentEnabled: boolean;
  qrCodeLabel: string | null;
  qrCodeValue: string | null;
  qrInstructions: string | null;
  qrImageUrl?: string | null;
}

export interface OrderAddonSnapshotData {
  addonOptionId: number;
  groupName: string;
  optionName: string;
  price: number;
}

export const branchesTable = pgTable("branches", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  tagline: text("tagline"),
  city: text("city").notNull(),
  address: text("address").notNull(),
  phone: text("phone").notNull(),
  email: text("email").notNull(),
  openingHours: text("opening_hours").notNull(),
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
  isOpen: boolean("is_open").notNull().default(true),
  acceptingOrders: boolean("accepting_orders").notNull().default(true),
  statusMessage: text("status_message"),
  dineInEnabled: boolean("dine_in_enabled").notNull().default(true),
  pickupEnabled: boolean("pickup_enabled").notNull().default(true),
  deliveryEnabled: boolean("delivery_enabled").notNull().default(true),
  estimatedPrepMinutes: integer("estimated_prep_minutes").notNull().default(25),
  estimatedDeliveryMinutes: integer("estimated_delivery_minutes").notNull().default(40),
  taxRatePercent: doublePrecision("tax_rate_percent").notNull().default(0),
  serviceChargePercent: doublePrecision("service_charge_percent").notNull().default(0),
  deliveryZones: jsonb("delivery_zones").$type<DeliveryZoneData[]>().notNull().default([]),
  paymentConfig: jsonb("payment_config").$type<BranchPaymentConfigData>().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const menuCategoriesTable = pgTable("menu_categories", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  description: text("description"),
  imageUrl: text("image_url"),
  sortOrder: integer("sort_order").notNull().default(0),
  isPublished: boolean("is_published").notNull().default(true),
  /** The center (stores.code) that cooks this part of the menu. */
  centerCode: text("center_code"),
});

export const menuSubcategoriesTable = pgTable("menu_subcategories", {
  id: serial("id").primaryKey(),
  categoryId: integer("category_id")
    .notNull()
    .references(() => menuCategoriesTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  description: text("description"),
  sortOrder: integer("sort_order").notNull().default(0),
  isPublished: boolean("is_published").notNull().default(true),
});

export const menuItemsTable = pgTable("menu_items", {
  id: serial("id").primaryKey(),
  categoryId: integer("category_id")
    .notNull()
    .references(() => menuCategoriesTable.id, { onDelete: "cascade" }),
  subcategoryId: integer("subcategory_id").references(() => menuSubcategoriesTable.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  sku: text("sku"),
  description: text("description"),
  imageUrl: text("image_url"),
  basePrice: doublePrecision("base_price").notNull(),
  compareAtPrice: doublePrecision("compare_at_price"),
  isPublished: boolean("is_published").notNull().default(true),
  isFeatured: boolean("is_featured").notNull().default(false),
  isPopular: boolean("is_popular").notNull().default(false),
  isNew: boolean("is_new").notNull().default(false),
  prepTimeMinutes: integer("prep_time_minutes").notNull().default(20),
  kitchenStation: text("kitchen_station").notNull().default("Main Kitchen"),
  dietaryTags: jsonb("dietary_tags").$type<string[]>().notNull().default([]),
  allergens: jsonb("allergens").$type<string[]>().notNull().default([]),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const menuVariantsTable = pgTable("menu_variants", {
  id: serial("id").primaryKey(),
  menuItemId: integer("menu_item_id")
    .notNull()
    .references(() => menuItemsTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  price: doublePrecision("price").notNull(),
  isAvailable: boolean("is_available").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const addonGroupsTable = pgTable("addon_groups", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  groupType: text("group_type").notNull().default("addon"), // modifier | addon
  description: text("description"),
  isRequired: boolean("is_required").notNull().default(false),
  minSelect: integer("min_select").notNull().default(0),
  maxSelect: integer("max_select").notNull().default(3),
});

export const addonOptionsTable = pgTable("addon_options", {
  id: serial("id").primaryKey(),
  addonGroupId: integer("addon_group_id")
    .notNull()
    .references(() => addonGroupsTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  price: doublePrecision("price").notNull().default(0),
  isAvailable: boolean("is_available").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const menuItemAddonGroupsTable = pgTable("menu_item_addon_groups", {
  id: serial("id").primaryKey(),
  menuItemId: integer("menu_item_id")
    .notNull()
    .references(() => menuItemsTable.id, { onDelete: "cascade" }),
  addonGroupId: integer("addon_group_id")
    .notNull()
    .references(() => addonGroupsTable.id, { onDelete: "cascade" }),
});

export const branchMenuItemsTable = pgTable("branch_menu_items", {
  id: serial("id").primaryKey(),
  branchId: integer("branch_id")
    .notNull()
    .references(() => branchesTable.id, { onDelete: "cascade" }),
  menuItemId: integer("menu_item_id")
    .notNull()
    .references(() => menuItemsTable.id, { onDelete: "cascade" }),
  isAvailable: boolean("is_available").notNull().default(true),
  priceOverride: doublePrecision("price_override"),
  dineInEnabled: boolean("dine_in_enabled").notNull().default(true),
  pickupEnabled: boolean("pickup_enabled").notNull().default(true),
  deliveryEnabled: boolean("delivery_enabled").notNull().default(true),
});

export const promotionsTable = pgTable("promotions", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  title: text("title").notNull(),
  description: text("description"),
  discountType: text("discount_type").notNull(), // percentage | fixed
  discountValue: doublePrecision("discount_value").notNull(),
  minOrderAmount: doublePrecision("min_order_amount").notNull().default(0),
  maxDiscountAmount: doublePrecision("max_discount_amount"),
  branchId: integer("branch_id").references(() => branchesTable.id, { onDelete: "set null" }),
  isActive: boolean("is_active").notNull().default(true),
  usedCount: integer("used_count").notNull().default(0),
  usageLimit: integer("usage_limit"),
});

export interface ExtraCharge {
  id: number;
  name: string;
  amount: number;
  by: string;
}

/** Money received before the final payment, such as an advance for a delivery. */
export interface OrderPayment {
  id: number;
  amount: number;
  method: string; // cash | card | bank_transfer | qr_payment
  by: string;
  at: string;
}

export const ordersTable = pgTable("orders", {
  id: serial("id").primaryKey(),
  orderNumber: text("order_number").notNull().unique(),
  /** The short number staff call out: Pickup-1, D-1. Starts again each day. */
  dailyNumber: integer("daily_number"),
  idempotencyKey: text("idempotency_key").unique(),
  branchId: integer("branch_id")
    .notNull()
    .references(() => branchesTable.id),
  branchName: text("branch_name").notNull(),
  channel: text("channel").notNull().default("website"), // website | pos
  orderType: text("order_type").notNull(), // delivery | pickup | dine_in
  status: text("status").notNull().default("pending"), // pending | accepted | preparing | ready | dispatched | completed | cancelled
  paymentMethod: text("payment_method").notNull(), // cod | cash_at_restaurant | bank_transfer | qr_payment
  paymentStatus: text("payment_status").notNull().default("unpaid"), // unpaid | receipt_submitted | pending_verification | verified | rejected | refunded
  customerName: text("customer_name").notNull(),
  customerPhone: text("customer_phone").notNull(),
  customerEmail: text("customer_email"),
  deliveryAddress: text("delivery_address"),
  deliveryZone: text("delivery_zone"),
  tableNumber: text("table_number"),
  tableSessionId: integer("table_session_id"),
  linkedTableName: text("linked_table_name"),
  pickupTime: text("pickup_time"),
  customerNotes: text("customer_notes"),
  internalNotes: text("internal_notes"),
  assignedStaff: text("assigned_staff"),
  deliveryRiderId: integer("delivery_rider_id"),
  deliveryRiderName: text("delivery_rider_name"),
  deliveryStatus: text("delivery_status"),
  codCollected: boolean("cod_collected").notNull().default(false),
  codHandedOver: boolean("cod_handed_over").notNull().default(false),
  dispatchedAt: timestamp("dispatched_at"),
  deliveredAt: timestamp("delivered_at"),
  deliveryFailureReason: text("delivery_failure_reason"),
  couponCode: text("coupon_code"),
  receiptUrl: text("receipt_url"),
  transactionRef: text("transaction_ref"),
  paymentVerificationNote: text("payment_verification_note"),
  estimatedMinutes: integer("estimated_minutes"),
  subtotal: doublePrecision("subtotal").notNull(),
  discountAmount: doublePrecision("discount_amount").notNull().default(0),
  taxAmount: doublePrecision("tax_amount").notNull().default(0),
  serviceChargeAmount: doublePrecision("service_charge_amount").notNull().default(0),
  deliveryFee: doublePrecision("delivery_fee").notNull().default(0),
  /** Anything else the guest pays for, added by staff. */
  extraCharges: jsonb("extra_charges").$type<ExtraCharge[]>().notNull().default([]),
  payments: jsonb("payments").$type<OrderPayment[]>().notNull().default([]),
  grandTotal: doublePrecision("grand_total").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const orderItemsTable = pgTable("order_items", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id")
    .notNull()
    .references(() => ordersTable.id, { onDelete: "cascade" }),
  menuItemId: integer("menu_item_id").notNull(),
  itemName: text("item_name").notNull(),
  variantName: text("variant_name"),
  quantity: integer("quantity").notNull(),
  unitPrice: doublePrecision("unit_price").notNull(),
  lineTotal: doublePrecision("line_total").notNull(),
  specialInstructions: text("special_instructions"),
  kitchenStation: text("kitchen_station").notNull().default("Main Kitchen"),
  kitchenStatus: text("kitchen_status").notNull().default("queued"), // queued | preparing | ready | served | voided
  batchNumber: integer("batch_number").notNull().default(1),
  addons: jsonb("addons").$type<OrderAddonSnapshotData[]>().notNull().default([]),
});

export const restaurantFloorsTable = pgTable("restaurant_floors", {
  id: serial("id").primaryKey(),
  branchId: integer("branch_id")
    .notNull()
    .references(() => branchesTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const restaurantAreasTable = pgTable("restaurant_areas", {
  id: serial("id").primaryKey(),
  branchId: integer("branch_id")
    .notNull()
    .references(() => branchesTable.id, { onDelete: "cascade" }),
  floorId: integer("floor_id").references(() => restaurantFloorsTable.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const restaurantTablesTable = pgTable("restaurant_tables", {
  id: serial("id").primaryKey(),
  branchId: integer("branch_id")
    .notNull()
    .references(() => branchesTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  floorName: text("floor_name").notNull().default("Ground Floor"),
  section: text("section").notNull(),
  capacity: integer("capacity").notNull(),
  shape: text("shape").notNull().default("rectangle"),
  status: text("status").notNull().default("available"),
  waiterName: text("waiter_name"),
  posX: integer("pos_x").notNull().default(40),
  posY: integer("pos_y").notNull().default(40),
  width: integer("width").notNull().default(116),
  height: integer("height").notNull().default(84),
  rotation: integer("rotation").notNull().default(0),
  mergedIntoTableId: integer("merged_into_table_id"),
  activeSessionId: integer("active_session_id"),
});

export const tableSessionsTable = pgTable("table_sessions", {
  id: serial("id").primaryKey(),
  branchId: integer("branch_id")
    .notNull()
    .references(() => branchesTable.id, { onDelete: "cascade" }),
  tableId: integer("table_id")
    .notNull()
    .references(() => restaurantTablesTable.id, { onDelete: "cascade" }),
  tableName: text("table_name").notNull(),
  waiterName: text("waiter_name"),
  guestName: text("guest_name").default("Walk-in Guest"),
  guestCount: integer("guest_count").notNull().default(2),
  status: text("status").notNull().default("active"), // active | bill_requested | cleaning | closed
  dineInOrderId: integer("dine_in_order_id"),
  notes: text("notes"),
  openedAt: timestamp("opened_at").defaultNow().notNull(),
  closedAt: timestamp("closed_at"),
});

export const tableHistoryTable = pgTable("table_history", {
  id: serial("id").primaryKey(),
  branchId: integer("branch_id")
    .notNull()
    .references(() => branchesTable.id, { onDelete: "cascade" }),
  tableId: integer("table_id")
    .notNull()
    .references(() => restaurantTablesTable.id, { onDelete: "cascade" }),
  tableName: text("table_name").notNull(),
  action: text("action").notNull(),
  details: text("details"),
  actor: text("actor").default("Staff"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const reservationsTable = pgTable("reservations", {
  id: serial("id").primaryKey(),
  reservationCode: text("reservation_code").notNull().unique(),
  branchId: integer("branch_id")
    .notNull()
    .references(() => branchesTable.id),
  branchName: text("branch_name").notNull(),
  tableId: integer("table_id").references(() => restaurantTablesTable.id, { onDelete: "set null" }),
  tableName: text("table_name"),
  customerName: text("customer_name").notNull(),
  customerPhone: text("customer_phone").notNull(),
  customerEmail: text("customer_email"),
  reservationDate: text("reservation_date").notNull(),
  timeSlot: text("time_slot").notNull(),
  guestCount: integer("guest_count").notNull(),
  seatingPreference: text("seating_preference"),
  specialRequest: text("special_request"),
  status: text("status").notNull().default("confirmed"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const websiteSettingsTable = pgTable("website_settings", {
  id: serial("id").primaryKey(),
  restaurantName: text("restaurant_name").notNull(),
  tagline: text("tagline").notNull(),
  storyTitle: text("story_title").notNull(),
  storySubtitle: text("story_subtitle").notNull(),
  storyBody: text("story_body").notNull(),
  storyImageUrl: text("story_image_url"),
  specialDishTitle: text("special_dish_title").notNull(),
  specialDishSubtitle: text("special_dish_subtitle").notNull(),
  specialDishDescription: text("special_dish_description").notNull(),
  specialDishImageUrl: text("special_dish_image_url"),
  specialDishPrice: doublePrecision("special_dish_price"),
  specialDishOriginalPrice: doublePrecision("special_dish_original_price"),
  instagramUrl: text("instagram_url"),
  facebookUrl: text("facebook_url"),
  whatsappNumber: text("whatsapp_number"),
  footerAbout: text("footer_about").notNull(),
  copyrightText: text("copyright_text").notNull(),
});

export const heroSlidesTable = pgTable("hero_slides", {
  id: serial("id").primaryKey(),
  eyebrow: text("eyebrow").notNull(),
  title: text("title").notNull(),
  subtitle: text("subtitle").notNull(),
  ctaLabel: text("cta_label").notNull(),
  ctaHref: text("cta_href").notNull(),
  imageUrl: text("image_url").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
});

export const testimonialsTable = pgTable("testimonials", {
  id: serial("id").primaryKey(),
  customerName: text("customer_name").notNull(),
  roleOrBranch: text("role_or_branch"),
  reviewText: text("review_text").notNull(),
  rating: integer("rating").notNull().default(5),
  isPublished: boolean("is_published").notNull().default(true),
});

export const restaurantEventsTable = pgTable("restaurant_events", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  categoryLabel: text("category_label").notNull(),
  eventDate: text("event_date").notNull(),
  description: text("description").notNull(),
  imageUrl: text("image_url").notNull(),
});

export const newsletterSubscribersTable = pgTable("newsletter_subscribers", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
