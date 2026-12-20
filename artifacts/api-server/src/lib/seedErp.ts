import { db } from "@workspace/db";
import {
  branchesTable,
  menuItemsTable,
  rolesTable,
  suppliersTable,
  inventoryItemsTable,
  stockMovementsTable,
  recipesTable,
  recipeIngredientsTable,
  purchaseOrdersTable,
  supplierPaymentsTable,
  employeesTable,
  attendanceTable,
  leaveRequestsTable,
  payrollRecordsTable,
  financeTransactionsTable,
} from "@workspace/db";
import { ensureSeeded } from "./seed";
import { logger } from "./logger";

export const ALL_PERMISSIONS = [
  { key: "dashboard.view", label: "View Dashboard & KPIs", group: "Core" },
  { key: "orders.view", label: "View Orders", group: "Orders & POS" },
  { key: "orders.manage", label: "Accept, Update & Cancel Orders", group: "Orders & POS" },
  { key: "orders.delete", label: "Delete Orders", group: "Orders & POS" },
  { key: "orders.verify_payment", label: "Verify / Reject Payment Receipts", group: "Orders & POS" },
  { key: "pos.use", label: "Operate Physical POS Terminal", group: "Orders & POS" },
  { key: "kitchen.view", label: "Access Kitchen Display (KDS)", group: "Kitchen & Recipes" },
  { key: "recipes.manage", label: "Manage Recipes & Dish Costing", group: "Kitchen & Recipes" },
  { key: "menu.manage", label: "Manage Menu, Variants & Add-ons", group: "Menu & Website" },
  { key: "cms.manage", label: "Manage Website CMS & Promotions", group: "Menu & Website" },
  { key: "branches.manage", label: "Configure Branches, Zones & Payments", group: "Operations" },
  { key: "reservations.manage", label: "Manage Floor Tables & Reservations", group: "Operations" },
  { key: "inventory.view", label: "View Inventory & Stock Alerts", group: "Inventory & Supply" },
  { key: "inventory.manage", label: "Adjust Stock, Expiry & Wastage", group: "Inventory & Supply" },
  { key: "purchasing.manage", label: "Manage Suppliers, POs & Invoices", group: "Inventory & Supply" },
  { key: "employees.manage", label: "Manage Employees, Attendance & Leaves", group: "HR & Payroll" },
  { key: "payroll.manage", label: "Generate Payroll & Salary Slips", group: "HR & Payroll" },
  { key: "finance.view", label: "View Finance & P&L Reports", group: "Finance" },
  { key: "finance.manage", label: "Record Income & Expenses", group: "Finance" },
  { key: "roles.manage", label: "Create Roles & Assign Any Permission", group: "Administration" },
] as const;

export const ALL_PERMISSION_KEYS = ALL_PERMISSIONS.map((p) => p.key);

let erpSeedPromise: Promise<void> | null = null;

export function ensureErpSeeded(): Promise<void> {
  if (!erpSeedPromise) {
    erpSeedPromise = runErpSeed().catch((err) => {
      erpSeedPromise = null;
      logger.error({ err }, "Failed to seed ERP tables");
      throw err;
    });
  }
  return erpSeedPromise;
}

async function runErpSeed() {
  await ensureSeeded();
  const existingRoles = await db.select().from(rolesTable).limit(1);
  if (existingRoles.length > 0) return;

  logger.info("Seeding Moon Grill RMS ERP modules (Roles, Inventory, Recipes, Suppliers, HR, Finance)...");

  const branches = await db.select().from(branchesTable);
  const zafarwalId = branches[0]?.id ?? null;
  const narowalId = branches[1]?.id ?? zafarwalId;
  const menuItems = await db.select().from(menuItemsTable);
  const itemBySlug = new Map(menuItems.map((m) => [m.slug, m]));

  // 1. Seed Roles
  const roles = await db
    .insert(rolesTable)
    .values([
      {
        name: "Super Admin",
        slug: "super-admin",
        description: "Full unrestricted control over all branches, modules, and role permissions.",
        isSystem: true,
        permissions: [...ALL_PERMISSION_KEYS],
      },
      {
        name: "Owner",
        slug: "owner",
        description: "Restaurant owner with complete operational, financial, and administrative control.",
        isSystem: true,
        permissions: [...ALL_PERMISSION_KEYS],
      },
      {
        name: "General Manager",
        slug: "general-manager",
        description: "Above the Restaurant Manager. Runs the whole branch, including salaries, money, the website and branch settings.",
        isSystem: false,
        permissions: ALL_PERMISSION_KEYS.filter((k) => k !== "roles.manage"),
      },
      {
        name: "Restaurant Manager",
        slug: "restaurant-manager",
        description: "Manages daily branch operations, orders, menu, reservations, staff, and stock.",
        isSystem: false,
        permissions: [
          "dashboard.view",
          "orders.view",
          "orders.manage",
          "orders.verify_payment",
          "pos.use",
          "kitchen.view",
          "recipes.manage",
          "menu.manage",
          "reservations.manage",
          "inventory.view",
          "inventory.manage",
          "purchasing.manage",
          "employees.manage",
          "finance.view",
        ],
      },
      {
        name: "Cashier",
        slug: "cashier",
        description: "Operates POS terminal, takes walk-in/phone orders, and verifies payments.",
        isSystem: false,
        permissions: ["dashboard.view", "orders.view", "orders.manage", "orders.verify_payment", "pos.use", "reservations.manage"],
      },
      {
        name: "Chef / Kitchen Staff",
        slug: "chef",
        description: "Operates Kitchen Display System, views recipes, and tracks ingredient consumption.",
        isSystem: false,
        permissions: ["kitchen.view", "recipes.manage", "inventory.view"],
      },
      {
        name: "Inventory & Purchase Manager",
        slug: "inventory-manager",
        description: "Controls stock levels, expiry alerts, wastage, suppliers, and purchase orders.",
        isSystem: false,
        permissions: ["dashboard.view", "inventory.view", "inventory.manage", "purchasing.manage", "recipes.manage"],
      },
      {
        name: "HR & Payroll Manager",
        slug: "hr-manager",
        description: "Manages employee records, attendance, leaves, advances, and monthly payroll.",
        isSystem: false,
        permissions: ["dashboard.view", "employees.manage", "payroll.manage"],
      },
      {
        name: "Accountant",
        slug: "accountant",
        description: "Manages daily income/expenses, supplier payables, payroll expenses, and P&L.",
        isSystem: false,
        permissions: ["dashboard.view", "orders.view", "orders.verify_payment", "purchasing.manage", "payroll.manage", "finance.view", "finance.manage"],
      },
    ])
    .returning();

  const roleBySlug = new Map(roles.map((r) => [r.slug, r.id]));

  // 2. Seed Suppliers
  const [sMeat, sDairy, sSpice, sPack] = await db
    .insert(suppliersTable)
    .values([
      {
        name: "Sialkot Prime Meats & Poultry",
        contactPerson: "Haji Muhammad Arshad",
        phone: "+92 300 6129901",
        email: "orders@sialkotmeats.pk",
        address: "Pasrur Road Meat Market, Sialkot",
        paymentTerms: "Net 7",
        notes: "Daily fresh halal mutton, desi chicken, and tenderloin beef delivery.",
      },
      {
        name: "Narowal Pure Dairy & Cheese Co.",
        contactPerson: "Rana Kashif",
        phone: "+92 321 7743102",
        email: "sales@narowaldairy.pk",
        address: "Circular Road, Narowal",
        paymentTerms: "Net 15",
        notes: "Pure desi ghee, fresh mozzarella, cream, and kunafa sweet cheese.",
      },
      {
        name: "Lahore Heritage Spices & Dry Goods",
        contactPerson: "Mian Tariq",
        phone: "+92 333 4189020",
        email: "supply@heritagespices.pk",
        address: "Akbari Mandi, Lahore",
        paymentTerms: "Net 30",
        notes: "Whole spices, basmati rice, flour, pistachios, and Turkish kataifi.",
      },
      {
        name: "Punjab Food Packaging Solutions",
        contactPerson: "Adnan Butt",
        phone: "+92 315 9904411",
        email: "billing@punjabpack.pk",
        address: "Industrial Estate, Gujranwala",
        paymentTerms: "Cash on Delivery",
        notes: "Branded Moon Grill karahi boxes, pizza cartons, and foil containers.",
      },
    ])
    .returning();

  // Helper dates for expiry tracking
  const addDays = (days: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  };
  const todayStr = addDays(0);
  const currentMonth = todayStr.slice(0, 7);

  // 3. Seed Inventory Items
  const invItems = await db
    .insert(inventoryItemsTable)
    .values([
      {
        branchId: zafarwalId,
        sku: "ING-MTN-01",
        name: "Fresh Halal Mutton (Bone-in)",
        category: "Meat & Poultry",
        unit: "kg",
        currentStock: 28,
        minStock: 10,
        reorderQty: 30,
        unitCost: 1950,
        supplierId: sMeat.id,
        expiryDate: addDays(3), // Expiring soon!
      },
      {
        branchId: zafarwalId,
        sku: "ING-CHK-02",
        name: "Fresh Farm Chicken",
        category: "Meat & Poultry",
        unit: "kg",
        currentStock: 42,
        minStock: 15,
        reorderQty: 40,
        unitCost: 620,
        supplierId: sMeat.id,
        expiryDate: addDays(4), // Expiring soon!
      },
      {
        branchId: zafarwalId,
        sku: "ING-BEF-03",
        name: "Prime Beef Tenderloin",
        category: "Meat & Poultry",
        unit: "kg",
        currentStock: 6,
        minStock: 8, // Low stock!
        reorderQty: 15,
        unitCost: 2200,
        supplierId: sMeat.id,
        expiryDate: addDays(6),
      },
      {
        branchId: zafarwalId,
        sku: "ING-GHE-04",
        name: "Pure Desi Ghee",
        category: "Dairy & Cheese",
        unit: "kg",
        currentStock: 18,
        minStock: 6,
        reorderQty: 15,
        unitCost: 2100,
        supplierId: sDairy.id,
        expiryDate: addDays(90),
      },
      {
        branchId: zafarwalId,
        sku: "ING-MOZ-05",
        name: "Mozzarella & Kunafa Cheese",
        category: "Dairy & Cheese",
        unit: "kg",
        currentStock: 4.5,
        minStock: 8, // Low stock!
        reorderQty: 15,
        unitCost: 1450,
        supplierId: sDairy.id,
        expiryDate: addDays(14),
      },
      {
        branchId: zafarwalId,
        sku: "ING-KNF-06",
        name: "Turkish Kataifi Pastry & Pistachio Mix",
        category: "Spices & Dry Goods",
        unit: "kg",
        currentStock: 12,
        minStock: 4,
        reorderQty: 10,
        unitCost: 1600,
        supplierId: sSpice.id,
        expiryDate: addDays(60),
      },
      {
        branchId: zafarwalId,
        sku: "ING-SPC-07",
        name: "Moon Grill Signature Karahi Masala",
        category: "Spices & Dry Goods",
        unit: "kg",
        currentStock: 15,
        minStock: 5,
        reorderQty: 12,
        unitCost: 950,
        supplierId: sSpice.id,
        expiryDate: addDays(180),
      },
      {
        branchId: narowalId,
        sku: "ING-PKG-08",
        name: "Branded Thermal Delivery Boxes",
        category: "Packaging",
        unit: "piece",
        currentStock: 140,
        minStock: 200, // Low stock!
        reorderQty: 500,
        unitCost: 45,
        supplierId: sPack.id,
        expiryDate: null,
      },
    ])
    .returning();

  const invBySku = new Map(invItems.map((i) => [i.sku, i]));

  // 4. Seed Stock Movements (including a wastage entry)
  await db.insert(stockMovementsTable).values([
    {
      inventoryItemId: invBySku.get("ING-MTN-01")!.id,
      inventoryItemName: "Fresh Halal Mutton (Bone-in)",
      branchId: zafarwalId,
      movementType: "purchase_receipt",
      quantity: 30,
      unit: "kg",
      unitCost: 1950,
      totalCost: 58500,
      reference: "PO-2026-001",
      reason: "Morning fresh meat delivery",
      actor: "Inventory Manager",
    },
    {
      inventoryItemId: invBySku.get("ING-MTN-01")!.id,
      inventoryItemName: "Fresh Halal Mutton (Bone-in)",
      branchId: zafarwalId,
      movementType: "sale_consumption",
      quantity: -1.0,
      unit: "kg",
      unitCost: 1950,
      totalCost: 1950,
      reference: "MG-2612-1001",
      reason: "Auto-deducted for Mutton Patyala Karahi",
      actor: "System (POS/Web)",
    },
    {
      inventoryItemId: invBySku.get("ING-MOZ-05")!.id,
      inventoryItemName: "Mozzarella & Kunafa Cheese",
      branchId: zafarwalId,
      movementType: "wastage",
      quantity: -0.5,
      unit: "kg",
      unitCost: 1450,
      totalCost: 725,
      reference: "WST-001",
      reason: "Damaged vacuum pack during storage",
      actor: "Kitchen Supervisor",
    },
  ]);

  // 5. Seed Recipes (linked to menu items for automatic food-costing & auto stock deduction!)
  const recipeSeeds = [
    {
      slug: "mutton-patyala-karahi",
      name: "Mutton Patyala Karahi (Standard Portion)",
      prepTime: 30,
      instructions: "Sear bone-in mutton on high flame in pure desi ghee, add vine tomatoes & Moon Grill Karahi Masala, simmer 22 mins until oil separates, garnish with ginger & green chilies.",
      ingredients: [
        { sku: "ING-MTN-01", qty: 0.55 },
        { sku: "ING-GHE-04", qty: 0.08 },
        { sku: "ING-SPC-07", qty: 0.04 },
      ],
    },
    {
      slug: "moon-special-chicken-karahi",
      name: "Moon Special Chicken Karahi (Standard Portion)",
      prepTime: 22,
      instructions: "Toss fresh chicken in wok with ginger-garlic, tomatoes, pure desi ghee, and crushed coriander-pepper masala.",
      ingredients: [
        { sku: "ING-CHK-02", qty: 0.6 },
        { sku: "ING-GHE-04", qty: 0.06 },
        { sku: "ING-SPC-07", qty: 0.03 },
      ],
    },
    {
      slug: "mushroom-steak",
      name: "Mushroom Steak Sizzler",
      prepTime: 22,
      instructions: "Char-grill marinated chicken or beef fillet to medium-well, rest 3 mins, plate on smoking cast-iron sizzler with mushroom cream sauce.",
      ingredients: [
        { sku: "ING-CHK-02", qty: 0.35 },
        { sku: "ING-MOZ-05", qty: 0.06 },
        { sku: "ING-GHE-04", qty: 0.03 },
      ],
    },
    {
      slug: "turkish-cheese-kunafa",
      name: "Turkish Cheese Kunafa (Copper Pan)",
      prepTime: 15,
      instructions: "Butter copper pan with pure desi ghee, layer kataifi pastry, fill with sweet stretchy cheese, bake golden on slow flame, drizzle syrup & crushed pistachios.",
      ingredients: [
        { sku: "ING-KNF-06", qty: 0.16 },
        { sku: "ING-MOZ-05", qty: 0.14 },
        { sku: "ING-GHE-04", qty: 0.05 },
      ],
    },
  ];

  for (const rs of recipeSeeds) {
    const mi = itemBySlug.get(rs.slug);
    if (!mi) continue;
    const [recipe] = await db
      .insert(recipesTable)
      .values({
        menuItemId: mi.id,
        menuItemName: mi.name,
        name: rs.name,
        yieldServings: 1,
        prepTimeMinutes: rs.prepTime,
        instructions: rs.instructions,
        isActive: true,
      })
      .returning();

    const ingRows = rs.ingredients
      .map((ing) => {
        const inv = invBySku.get(ing.sku);
        if (!inv) return null;
        return {
          recipeId: recipe.id,
          inventoryItemId: inv.id,
          inventoryItemName: inv.name,
          quantity: ing.qty,
          unit: inv.unit,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    if (ingRows.length > 0) {
      await db.insert(recipeIngredientsTable).values(ingRows);
    }
  }

  // 6. Seed Purchase Orders & Supplier Payments
  const [po1, po2] = await db
    .insert(purchaseOrdersTable)
    .values([
      {
        poNumber: "PO-2026-001",
        supplierId: sMeat.id,
        supplierName: sMeat.name,
        branchId: zafarwalId,
        status: "received",
        expectedDate: addDays(-2),
        invoiceNumber: "INV-SM-4410",
        totalAmount: 84540,
        paidAmount: 50000,
        notes: "Weekly meat & poultry restock for Zafarwal kitchen.",
        items: [
          {
            inventoryItemId: invBySku.get("ING-MTN-01")!.id,
            inventoryItemName: "Fresh Halal Mutton (Bone-in)",
            quantity: 30,
            unit: "kg",
            unitCost: 1950,
            lineTotal: 58500,
            expiryDate: addDays(3),
          },
          {
            inventoryItemId: invBySku.get("ING-CHK-02")!.id,
            inventoryItemName: "Fresh Farm Chicken",
            quantity: 42,
            unit: "kg",
            unitCost: 620,
            lineTotal: 26040,
            expiryDate: addDays(4),
          },
        ],
        receivedAt: new Date(),
      },
      {
        poNumber: "PO-2026-002",
        supplierId: sDairy.id,
        supplierName: sDairy.name,
        branchId: narowalId,
        status: "sent",
        expectedDate: addDays(1),
        invoiceNumber: "INV-ND-902",
        totalAmount: 36250,
        paidAmount: 0,
        notes: "Urgent cheese & desi ghee replenishment.",
        items: [
          {
            inventoryItemId: invBySku.get("ING-MOZ-05")!.id,
            inventoryItemName: "Mozzarella & Kunafa Cheese",
            quantity: 15,
            unit: "kg",
            unitCost: 1450,
            lineTotal: 21750,
            expiryDate: addDays(20),
          },
          {
            inventoryItemId: invBySku.get("ING-GHE-04")!.id,
            inventoryItemName: "Pure Desi Ghee",
            quantity: 10,
            unit: "kg",
            unitCost: 1450,
            lineTotal: 14500,
            expiryDate: addDays(90),
          },
        ],
      },
    ])
    .returning();

  await db.insert(supplierPaymentsTable).values([
    {
      supplierId: sMeat.id,
      purchaseOrderId: po1.id,
      amount: 50000,
      paymentMethod: "bank",
      reference: "MZN-SUP-77120",
      notes: "Partial payment against INV-SM-4410",
    },
  ]);

  // 7. Seed Employees, Attendance, Leave Requests & Payroll
  const emps = await db
    .insert(employeesTable)
    .values([
      {
        employeeCode: "MG-EMP-001",
        branchId: zafarwalId,
        name: "Ustad Muhammad Ilyas",
        phone: "+92 300 4412098",
        email: "ilyas@moongrill.pk",
        department: "Kitchen",
        designation: "Head Karahi & BBQ Chef",
        joiningDate: "2024-03-01",
        status: "active",
        baseSalary: 95000,
        roleId: roleBySlug.get("chef") ?? null,
      },
      {
        employeeCode: "MG-EMP-002",
        branchId: zafarwalId,
        name: "Bilal Ahmed",
        phone: "+92 301 5520911",
        email: "bilal@moongrill.pk",
        department: "Front of House",
        designation: "Branch Manager",
        joiningDate: "2024-01-15",
        status: "active",
        baseSalary: 85000,
        roleId: roleBySlug.get("restaurant-manager") ?? null,
      },
      {
        employeeCode: "MG-EMP-003",
        branchId: narowalId,
        name: "Salman Khan",
        phone: "+92 322 7781203",
        email: "salman@moongrill.pk",
        department: "Front of House",
        designation: "Senior Cashier",
        joiningDate: "2024-06-10",
        status: "active",
        baseSalary: 52000,
        roleId: roleBySlug.get("cashier") ?? null,
      },
      {
        employeeCode: "MG-EMP-004",
        branchId: narowalId,
        name: "Hafiz Awais Raza",
        phone: "+92 315 6601842",
        email: "awais@moongrill.pk",
        department: "Inventory",
        designation: "Store & Purchase Supervisor",
        joiningDate: "2024-08-01",
        status: "active",
        baseSalary: 60000,
        roleId: roleBySlug.get("inventory-manager") ?? null,
      },
      {
        employeeCode: "MG-EMP-005",
        branchId: zafarwalId,
        name: "Kamran Akmal",
        phone: "+92 345 9012231",
        email: "kamran@moongrill.pk",
        department: "Delivery",
        designation: "Lead Delivery Rider",
        joiningDate: "2025-01-05",
        status: "active",
        baseSalary: 38000,
        roleId: null,
      },
    ])
    .returning();

  await db.insert(attendanceTable).values([
    { employeeId: emps[0].id, employeeName: emps[0].name, branchId: zafarwalId, date: todayStr, checkIn: "11:30", checkOut: "23:30", status: "present", workingHours: 10, overtimeHours: 2, notes: "Dinner rush coverage" },
    { employeeId: emps[1].id, employeeName: emps[1].name, branchId: zafarwalId, date: todayStr, checkIn: "11:45", checkOut: "21:45", status: "present", workingHours: 9, overtimeHours: 1, notes: null },
    { employeeId: emps[2].id, employeeName: emps[2].name, branchId: narowalId, date: todayStr, checkIn: "12:15", checkOut: "21:00", status: "late", workingHours: 8, overtimeHours: 0, notes: "15 mins late" },
    { employeeId: emps[3].id, employeeName: emps[3].name, branchId: narowalId, date: todayStr, checkIn: "10:00", checkOut: "18:00", status: "present", workingHours: 8, overtimeHours: 0, notes: "Morning stock check" },
  ]);

  await db.insert(leaveRequestsTable).values([
    {
      employeeId: emps[4].id,
      employeeName: emps[4].name,
      leaveType: "casual",
      startDate: addDays(2),
      endDate: addDays(3),
      days: 2,
      reason: "Family wedding in Shakargarh",
      status: "pending",
    },
  ]);

  await db.insert(payrollRecordsTable).values([
    {
      employeeId: emps[0].id,
      employeeName: emps[0].name,
      department: emps[0].department,
      branchId: zafarwalId,
      month: currentMonth,
      baseSalary: 95000,
      allowances: 5000,
      overtimeHours: 12,
      overtimePay: 6000,
      bonuses: 3000,
      advances: 5000,
      deductions: 0,
      unpaidLeaveDeduction: 0,
      netPayable: 104000,
      status: "paid",
      paymentMethod: "bank",
      paidAt: new Date(),
    },
    {
      employeeId: emps[1].id,
      employeeName: emps[1].name,
      department: emps[1].department,
      branchId: zafarwalId,
      month: currentMonth,
      baseSalary: 85000,
      allowances: 5000,
      overtimeHours: 4,
      overtimePay: 2000,
      bonuses: 0,
      advances: 0,
      deductions: 0,
      unpaidLeaveDeduction: 0,
      netPayable: 92000,
      status: "approved",
      paymentMethod: "bank",
    },
  ]);

  // 8. Seed Finance Transactions
  await db.insert(financeTransactionsTable).values([
    {
      branchId: zafarwalId,
      type: "income",
      category: "Sales",
      account: "cash",
      amount: 148500,
      description: "Daily Dine-in & Takeaway Cash Settlement — Zafarwal",
      reference: "POS-DAY-01",
      transactionDate: todayStr,
    },
    {
      branchId: narowalId,
      type: "income",
      category: "Sales",
      account: "bank",
      amount: 112400,
      description: "Raast QR & Bank Transfer Orders Settlement — Narowal",
      reference: "RAAST-DAY-01",
      transactionDate: todayStr,
    },
    {
      branchId: zafarwalId,
      type: "expense",
      category: "Purchases",
      account: "bank",
      amount: 50000,
      description: "Supplier payment to Sialkot Prime Meats (PO-2026-001)",
      reference: "MZN-SUP-77120",
      transactionDate: todayStr,
    },
    {
      branchId: zafarwalId,
      type: "expense",
      category: "Salaries",
      account: "bank",
      amount: 104000,
      description: `Monthly Salary Paid — Ustad Muhammad Ilyas (${currentMonth})`,
      reference: `PAY-${currentMonth}-001`,
      transactionDate: todayStr,
    },
    {
      branchId: zafarwalId,
      type: "expense",
      category: "Utilities",
      account: "cash",
      amount: 18500,
      description: "Commercial LPG cylinders & charcoal supply",
      reference: "UTL-2026-12",
      transactionDate: todayStr,
    },
    {
      branchId: narowalId,
      type: "expense",
      category: "Rent",
      account: "bank",
      amount: 65000,
      description: "Monthly premises rent installment — Jassar Bypass",
      reference: "RNT-NRW-12",
      transactionDate: todayStr,
    },
  ]);

  logger.info("Moon Grill RMS ERP seed completed.");
}
