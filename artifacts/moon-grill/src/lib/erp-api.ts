const API_BASE = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api`;

const OFFLINE = "Cannot reach Moon Grill. Check the Wi-Fi and that the main computer is on, then try again.";

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    ...init,
  }).catch(() => {
    throw new Error(OFFLINE);
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Object.assign(new Error(data?.error || (res.status >= 500 ? OFFLINE : `Request failed (${res.status})`)), { status: res.status });
  }
  return data as T;
}

export interface DeletedOrder {
  id: number;
  orderNumber: string;
  dailyNumber: number | null;
  orderType: string;
  customerName: string;
  grandTotal: number;
  amountReceived: number;
  reason: string;
  deletedBy: string;
  orderedAt: string;
  deletedAt: string;
}

export interface RoleRecord {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  isSystem: boolean;
  permissions: string[];
  createdAt: string;
}

export interface PermissionDef {
  key: string;
  label: string;
  group: string;
}

export interface RolesResponse {
  roles: RoleRecord[];
  allPermissions: PermissionDef[];
}

export interface InventoryItemRecord {
  id: number;
  branchId: number | null;
  sku: string;
  name: string;
  category: string;
  icon: string | null;
  imageUrl: string | null;
  unit: string;
  currentStock: number;
  minStock: number;
  reorderQty: number;
  unitCost: number;
  supplierId: number | null;
  supplierName: string | null;
  expiryDate: string | null;
  stockValue: number;
  isLowStock: boolean;
  expiryStatus: "ok" | "expiring_soon" | "expired";
}

export interface StockMovementRecord {
  id: number;
  inventoryItemId: number;
  inventoryItemName: string;
  branchId: number | null;
  movementType: string;
  quantity: number;
  unit: string;
  unitCost: number;
  totalCost: number;
  reference: string | null;
  reason: string | null;
  actor: string | null;
  createdAt: string;
}

export interface StoreRecord {
  id: number;
  branchId: number | null;
  name: string;
  code: string | null;
  icon: string | null;
  imageUrl: string | null;
  storeType: "main" | "store" | "kitchen_center";
}

export interface RawCategory {
  id: number;
  name: string;
  icon: string | null;
  imageUrl: string | null;
}

export interface StoreBalance {
  id: number;
  storeId: number;
  inventoryItemId: number;
  quantity: number;
  keepQuantity: number;
}

/** What to buy of one item: for each center, and to fill the store again. */
export interface BuyPlan {
  inventoryItemId: number;
  centers: Array<{ storeId: number; have: number; keep: number; short: number; buy: number }>;
  need: number;
  canGiveNow: number;
  onOrder: number;
  forCenters: number;
  forStore: number;
  buy: number;
}

export interface LedgerRow {
  id: number;
  inventoryItemId: number;
  movementType: string;
  quantity: number;
  unit: string;
  totalCost: number;
  reference: string | null;
  reason: string | null;
  actor: string | null;
  fromStoreName: string | null;
  toStoreName: string | null;
  storeId: number | null;
  centerId: number | null;
  createdAt: string;
  balance: number;
}

export interface UsageRow {
  storeId: number;
  inventoryItemId: number;
  opening: number;
  got: number;
  used: number;
  wasted: number;
  returned: number;
  corrected: number;
  closing: number;
  usedCost: number;
  wastedCost: number;
}

export interface InventoryResponse {
  items: InventoryItemRecord[];
  stores: StoreRecord[];
  rawCategories: RawCategory[];
  storeBalances: StoreBalance[];
  toBuy: BuyPlan[];
  menuCategories: Array<{ id: number; name: string; centerCode: string | null }>;
  movements: StockMovementRecord[];
  alerts: {
    lowStockCount: number;
    expiringSoonCount: number;
    expiredCount: number;
    totalValuation: number;
    totalWastageCost: number;
    wastageCount: number;
  };
}

export interface RecipeRecord {
  id: number;
  menuItemId: number;
  menuItemName: string;
  name: string;
  yieldServings: number;
  prepTimeMinutes: number;
  instructions: string | null;
  isActive: boolean;
  sellingPrice: number;
  totalRecipeCost: number;
  costPerServing: number;
  grossProfit: number;
  profitMarginPercent: number;
  foodCostPercent: number;
  kitchenStation: string;
  imageUrl: string | null;
  centerCode: string | null;
  /** The recipe's own center, or the one of its menu part. */
  usesCenterCode: string | null;
  ingredients: Array<{
    id: number;
    inventoryItemId: number;
    inventoryItemName: string;
    quantity: number;
    unit: string;
    unitCost: number;
    lineCost: number;
    availableStock: number;
  }>;
}

export interface PurchasingResponse {
  vendorCategories: Array<{ id: number; name: string }>;
  suppliers: Array<{
    id: number;
    name: string;
    category: string;
    isActive: boolean;
    contactPerson: string | null;
    phone: string;
    email: string | null;
    address: string | null;
    paymentTerms: string | null;
    notes: string | null;
    totalPurchased: number;
    totalPaid: number;
    outstandingBalance: number;
    poCount: number;
  }>;
  purchaseOrders: Array<{
    id: number;
    poNumber: string;
    supplierId: number;
    supplierName: string;
    branchId: number | null;
    status: string;
    expectedDate: string | null;
    purchaseDate: string | null;
    collectorName: string | null;
    receivingStore: string | null;
    receivedBy: string | null;
    receiptUrl: string | null;
    invoiceNumber: string | null;
    totalAmount: number;
    paidAmount: number;
    outstandingAmount: number;
    notes: string | null;
    items: Array<{
      inventoryItemId: number;
      inventoryItemName: string;
      quantity: number;
      unit: string;
      unitCost: number;
      lineTotal: number;
      expiryDate?: string | null;
      receivedQuantity?: number;
    }>;
    createdAt: string;
    receivedAt: string | null;
  }>;
  payments: Array<{
    id: number;
    supplierId: number;
    purchaseOrderId: number | null;
    amount: number;
    paymentMethod: string;
    reference: string | null;
    notes: string | null;
    paidAt: string;
  }>;
  summary: {
    totalSuppliers: number;
    totalPurchased: number;
    totalPaid: number;
    totalOutstanding: number;
  };
}

export interface HrResponse {
  employees: Array<{
    id: number;
    employeeCode: string;
    branchId: number | null;
    name: string;
    phone: string;
    email: string | null;
    department: string;
    designation: string;
    joiningDate: string;
    status: string;
    baseSalary: number;
    roleId: number | null;
    roleName: string | null;
  }>;
  attendance: Array<{
    id: number;
    employeeId: number;
    employeeName: string;
    date: string;
    checkIn: string | null;
    checkOut: string | null;
    status: string;
    workingHours: number;
    overtimeHours: number;
    notes: string | null;
  }>;
  leaves: Array<{
    id: number;
    employeeId: number;
    employeeName: string;
    leaveType: string;
    startDate: string;
    endDate: string;
    days: number;
    reason: string | null;
    status: string;
    createdAt: string;
  }>;
  payroll: Array<{
    id: number;
    employeeId: number;
    employeeName: string;
    department: string;
    month: string;
    baseSalary: number;
    allowances: number;
    overtimeHours: number;
    overtimePay: number;
    bonuses: number;
    advances: number;
    deductions: number;
    unpaidLeaveDeduction: number;
    netPayable: number;
    status: string;
    paymentMethod: string | null;
    paidAt: string | null;
  }>;
  advances: Array<{
    id: number;
    employeeId: number;
    employeeName: string;
    amount: number;
    takenOff: number;
    date: string;
    paymentMethod: string;
    note: string | null;
    givenBy: string;
  }>;
  summary: {
    totalEmployees: number;
    activeEmployees: number;
    monthlyPayrollBudget: number;
    pendingLeaves: number;
    totalPaidPayroll: number;
  };
}

export interface FinanceResponse {
  transactions: Array<{
    id: number;
    branchId: number | null;
    type: "income" | "expense";
    category: string;
    account: string;
    amount: number;
    description: string;
    reference: string | null;
    transactionDate: string;
    createdAt: string;
  }>;
  pnl: {
    orderRevenue: number;
    unpaidOrders: number;
    wastageCost: number;
    ledgerIncome: number;
    totalIncome: number;
    purchaseExpenses: number;
    salaryExpenses: number;
    operatingExpenses: number;
    totalExpenses: number;
    grossProfit: number;
    netProfit: number;
    profitMarginPercent: number;
    supplierPayables: number;
    unpaidPayroll: number;
  };
  accounts: {
    cash: number;
    bank: number;
    mobile_wallet: number;
  };
  expensesByCategory: Array<{ category: string; amount: number }>;
}

export const erpApi = {
  // Roles
  getRoles: () => req<RolesResponse>("/roles"),
  createRole: (body: { name: string; description?: string | null; permissions: string[] }) =>
    req<RoleRecord>("/roles", { method: "POST", body: JSON.stringify(body) }),
  updateRole: (id: number, body: { name?: string; description?: string | null; permissions?: string[] }) =>
    req<RoleRecord>(`/roles/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteRole: (id: number) => req<{ deleted: boolean }>(`/roles/${id}`, { method: "DELETE" }),

  // Inventory
  getInventory: (branchId?: number | null) =>
    req<InventoryResponse>(`/inventory${branchId ? `?branchId=${branchId}` : ""}`),
  createInventoryItem: (body: Record<string, unknown>) =>
    req<InventoryItemRecord>("/inventory/items", { method: "POST", body: JSON.stringify(body) }),
  updateInventoryItem: (id: number, body: Record<string, unknown>) =>
    req<InventoryItemRecord>(`/inventory/items/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteInventoryItem: (id: number) =>
    req<{ deleted: boolean }>(`/inventory/items/${id}`, { method: "DELETE" }),
  recordStockMovement: (body: Record<string, unknown>) =>
    req<{ movement: StockMovementRecord; currentStock: number }>("/inventory/movements", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  giveStock: (body: { fromStoreId?: number; toStoreId: number; lines: Array<{ inventoryItemId: number; quantity: number }>; reason?: string }) =>
    req("/inventory/stock-out", { method: "POST", body: JSON.stringify(body) }),
  countStock: (storeId: number, lines: Array<{ inventoryItemId: number; left: number }>) =>
    req<{ changed: number }>("/inventory/count", { method: "POST", body: JSON.stringify({ storeId, lines }) }),
  setKeep: (storeId: number, inventoryItemId: number, keep: number) =>
    req("/inventory/levels", { method: "POST", body: JSON.stringify({ storeId, inventoryItemId, keep }) }),
  getLedger: (branchId: number, inventoryItemId: number | null, place: string) =>
    req<LedgerRow[]>(`/inventory/ledger?branchId=${branchId}${inventoryItemId ? `&inventoryItemId=${inventoryItemId}` : ""}${place ? `&place=${place}` : ""}`),
  getUsage: (branchId: number, from: string, to: string) =>
    req<{ rows: UsageRow[] }>(`/inventory/usage?branchId=${branchId}&from=${from}&to=${to}`),
  /** kind is "stores" or "categories". Without an id it adds a new one. */
  saveStockPart: (kind: "stores" | "categories", id: number | null, body: Record<string, unknown>) =>
    req(`/inventory/${kind}${id ? `/${id}` : ""}`, { method: id ? "PATCH" : "POST", body: JSON.stringify(body) }),
  deleteCategory: (id: number) => req(`/inventory/categories/${id}`, { method: "DELETE" }),
  setDishCenter: (menuCategoryId: number, centerCode: string | null) =>
    req("/inventory/dish-centers", { method: "POST", body: JSON.stringify({ menuCategoryId, centerCode }) }),
  setRecipeCenter: (id: number, centerCode: string | null) =>
    req(`/recipes/${id}`, { method: "PATCH", body: JSON.stringify({ centerCode }) }),

  // Tables & Reservations delete helpers
  deleteTable: (id: number) => req<{ deleted: boolean }>(`/tables/${id}`, { method: "DELETE" }),
  deleteReservation: (id: number) => req<{ deleted: boolean }>(`/reservations/${id}`, { method: "DELETE" }),

  // Add new items or attached takeaway parcel to an existing order
  setOrderGuest: (orderId: number, guest: { name: string; phone: string }) =>
    req(`/orders/${orderId}/guest`, { method: "PATCH", body: JSON.stringify({ customerName: guest.name, customerPhone: guest.phone }) }),
  addOrderCharge: (orderId: number, charge: { name: string; amount: number }) =>
    req(`/orders/${orderId}/charges`, { method: "POST", body: JSON.stringify(charge) }),
  removeOrderCharge: (orderId: number, chargeId: number) =>
    req(`/orders/${orderId}/charges/${chargeId}`, { method: "DELETE" }),
  /** left is the amount the screen showed as still to pay, so pressing twice never counts twice. */
  addOrderPayment: (orderId: number, payment: { amount: number; method: string; left: number }) =>
    req(`/orders/${orderId}/payments`, { method: "POST", body: JSON.stringify(payment) }),
  removeOrderPayment: (orderId: number, paymentId: number) =>
    req(`/orders/${orderId}/payments/${paymentId}`, { method: "DELETE" }),
  addOrderItems: (
    orderId: number,
    body: {
      asTakeAway?: boolean;
      items: Array<{
        menuItemId: number;
        variantId?: number | null;
        addonOptionIds?: number[];
        quantity: number;
        specialInstructions?: string | null;
        isTakeAway?: boolean;
      }>;
    },
  ) => req<unknown>(`/orders/${orderId}/items`, { method: "POST", body: JSON.stringify(body) }),

  // Recipes
  getRecipes: () => req<RecipeRecord[]>("/recipes"),
  createRecipe: (body: Record<string, unknown>) =>
    req<RecipeRecord>("/recipes", { method: "POST", body: JSON.stringify(body) }),
  deleteRecipe: (id: number) => req<{ deleted: boolean }>(`/recipes/${id}`, { method: "DELETE" }),

  // Purchasing
  getPurchasing: (branchId?: number | null) =>
    req<PurchasingResponse>(`/purchasing${branchId ? `?branchId=${branchId}` : ""}`),
  createSupplier: (body: Record<string, unknown>) =>
    req("/purchasing/suppliers", { method: "POST", body: JSON.stringify(body) }),
  updateSupplier: (id: number, body: Record<string, unknown>) =>
    req(`/purchasing/suppliers/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteSupplier: (id: number) =>
    req<{ deleted: boolean }>(`/purchasing/suppliers/${id}`, { method: "DELETE" }),
  createPurchaseOrder: (body: Record<string, unknown>) =>
    req("/purchasing/orders", { method: "POST", body: JSON.stringify(body) }),
  receivePurchaseOrder: (id: number, body: Record<string, unknown>) =>
    req(`/purchasing/orders/${id}/receive`, { method: "POST", body: JSON.stringify(body) }),
  saveBillPhoto: (id: number, receiptUrl: string) =>
    req(`/purchasing/orders/${id}/bill-photo`, { method: "POST", body: JSON.stringify({ receiptUrl }) }),
  cancelPurchaseOrder: (id: number) => req(`/purchasing/orders/${id}/cancel`, { method: "POST", body: "{}" }),
  recordSupplierPayment: (body: Record<string, unknown>) =>
    req("/purchasing/payments", { method: "POST", body: JSON.stringify(body) }),

  // HR & Payroll
  getHr: (branchId?: number | null) =>
    req<HrResponse>(`/hr${branchId ? `?branchId=${branchId}` : ""}`),
  createEmployee: (body: Record<string, unknown>) =>
    req("/hr/employees", { method: "POST", body: JSON.stringify(body) }),
  updateEmployee: (id: number, body: Record<string, unknown>) =>
    req(`/hr/employees/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteEmployee: (id: number) =>
    req<{ deleted: boolean }>(`/hr/employees/${id}`, { method: "DELETE" }),
  recordAttendance: (body: Record<string, unknown>) =>
    req("/hr/attendance", { method: "POST", body: JSON.stringify(body) }),
  createLeave: (body: Record<string, unknown>) =>
    req("/hr/leaves", { method: "POST", body: JSON.stringify(body) }),
  updateLeaveStatus: (id: number, status: "approved" | "rejected") =>
    req(`/hr/leaves/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }),
  giveAdvance: (body: { employeeId: number; amount: number; date: string; paymentMethod: string; note: string | null }) =>
    req("/hr/advances", { method: "POST", body: JSON.stringify(body) }),
  deleteAdvance: (id: number) => req<{ deleted: boolean }>(`/hr/advances/${id}`, { method: "DELETE" }),
  generatePayroll: (body: Record<string, unknown>) =>
    req("/hr/payroll", { method: "POST", body: JSON.stringify(body) }),
  payPayroll: (id: number) => req(`/hr/payroll/${id}/pay`, { method: "PATCH" }),

  // Finance
  getFinance: (branchId?: number | null) =>
    req<FinanceResponse>(`/finance${branchId ? `?branchId=${branchId}` : ""}`),
  createFinanceTransaction: (body: Record<string, unknown>) =>
    req("/finance/transactions", { method: "POST", body: JSON.stringify(body) }),
  deleteFinanceTransaction: (id: number) =>
    req<{ deleted: boolean }>(`/finance/transactions/${id}`, { method: "DELETE" }),

  // Deleting orders: the server keeps a copy of each one
  deleteOrder: (id: number, body: { reason: string; received: number }) =>
    req<{ deleted: boolean }>(`/orders/${id}`, { method: "DELETE", body: JSON.stringify(body) }),
  listDeletedOrders: (branchId?: number | null) =>
    req<DeletedOrder[]>(`/orders/deleted${branchId ? `?branchId=${branchId}` : ""}`),

  // Staff Auth
  authMe: () => req<{ authenticated: boolean; user: StaffSessionUser | null }>("/auth/me"),
  authLogin: (username: string, password: string) =>
    req<{ authenticated: boolean; user: StaffSessionUser }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  authLogout: () => req<{ loggedOut: boolean }>("/auth/logout", { method: "POST" }),
  /** Super Admin only: work as another job in one branch, or go back with null. */
  actAs: (roleId: number | null, branchId?: number | null) =>
    req<{ ok: boolean }>("/auth/act-as", { method: "POST", body: JSON.stringify({ roleId, branchId }) }),
  listStaffUsers: (app: "web" | "desktop" = "web") => req<StaffUserRecord[]>(`/auth/users?app=${app}`),
  getMobile: () => req<{ ready: boolean }>("/mobile"),
  getDesktop: () => req<DesktopInfo>("/desktop"),
  createStaffUser: (body: { username: string; fullName: string; email?: string | null; password: string; roleId: number; branchId?: number | null; app?: "web" | "desktop" }) =>
    req("/auth/users", { method: "POST", body: JSON.stringify(body) }),
  updateStaffUser: (id: number, body: { username?: string; fullName?: string; roleId?: number; branchId?: number | null; password?: string; isActive?: boolean }) =>
    req(`/auth/users/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteStaffUser: (id: number) => req<{ deleted: boolean }>(`/auth/users/${id}`, { method: "DELETE" }),

  // Order Billing
  getBilling: (branchId?: number | null) =>
    req<BillingResponse>(`/billing${branchId ? `?branchId=${branchId}` : ""}`),
  createBill: (body: Record<string, unknown>) =>
    req<OrderBillRecord>("/billing", { method: "POST", body: JSON.stringify(body) }),
  payBill: (id: number, body?: { amountPaid?: number; paymentMethod?: string }) =>
    req<OrderBillRecord>(`/billing/${id}/pay`, { method: "PATCH", body: JSON.stringify(body ?? {}) }),
};

export interface StaffSessionUser {
  id: number;
  username: string;
  fullName: string;
  email: string | null;
  branchId: number | null;
  roleId: number;
  roleSlug: string;
  roleName: string;
  permissions: string[];
  canSwitchRoles: boolean;
  canAccessAllBranches: boolean;
  /** A Super Admin who has signed in as this job. */
  actingAs: boolean;
}

export interface StaffUserRecord {
  id: number;
  username: string;
  fullName: string;
  email: string | null;
  roleId: number;
  roleName: string;
  roleSlug: string;
  branchId: number | null;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface DesktopInfo {
  files: { platform: string; sizeMb: number | null; builtAt: string | null }[];
  addresses: string[];
}
export const MOBILE_DOWNLOAD = `${API_BASE}/mobile/download`;
export const DESKTOP_DOWNLOAD = (platform: string) => `${API_BASE}/desktop/download/${platform}`;

export interface OrderBillRecord {
  id: number;
  billNumber: string;
  orderId: number;
  orderNumber: string;
  branchId: number;
  branchName: string;
  branchAddress: string;
  branchPhone: string;
  customerName: string;
  customerPhone: string | null;
  orderType: string;
  tableLabel: string | null;
  items: Array<{
    name: string;
    variantName?: string | null;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }>;
  subtotal: number;
  discountAmount: number;
  taxPercent: number;
  taxAmount: number;
  serviceCharge: number;
  extraCharges?: Array<{ name: string; amount: number }>;
  dailyNumber?: number | null;
  deliveryFee: number;
  grandTotal: number;
  /** Paid before this bill. */
  advanceAmount?: number;
  paymentMethod: string;
  paymentStatus: string;
  amountPaid: number;
  changeDue: number;
  notes: string | null;
  generatedBy: string | null;
  createdAt: string;
}

export interface BillingResponse {
  bills: OrderBillRecord[];
  billableOrders: Array<{
    id: number;
    orderNumber: string;
    branchId: number;
    branchName: string;
    customerName: string;
    customerPhone: string | null;
    orderType: string;
    tableLabel: string | null;
    subtotal: number;
    discountAmount: number;
    extraCharges?: Array<{ name: string; amount: number }>;
  dailyNumber?: number | null;
  deliveryFee: number;
    taxAmount: number;
    serviceCharge: number;
    totalAmount: number;
    advanceAmount?: number;
    status: string;
    paymentStatus: string;
    paymentMethod: string;
    billId: number | null;
    billNumber: string | null;
    items: Array<{ name: string; variantName?: string | null; quantity: number; unitPrice: number; lineTotal: number }>;
    createdAt: string;
  }>;
  summary: {
    totalBills: number;
    totalBilled: number;
    totalPaid: number;
    unpaidCount: number;
  };
}
