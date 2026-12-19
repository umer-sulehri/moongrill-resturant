async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
  return data as T;
}

export interface MenuSubcategory {
  id: number;
  categoryId: number;
  name: string;
  slug: string;
  description?: string | null;
  sortOrder: number;
  isPublished: boolean;
}

export interface FloorRecord {
  id: number;
  branchId: number;
  name: string;
  sortOrder: number;
}

export interface AreaRecord {
  id: number;
  branchId: number;
  floorId?: number | null;
  name: string;
  sortOrder: number;
}

export interface TableSessionRecord {
  id: number;
  branchId: number;
  tableId: number;
  tableName: string;
  waiterName?: string | null;
  guestName?: string | null;
  guestCount: number;
  status: string;
  dineInOrderId?: number | null;
  notes?: string | null;
  openedAt: string;
  closedAt?: string | null;
}

export interface TableHistoryRecord {
  id: number;
  tableId: number;
  tableName: string;
  action: string;
  details?: string | null;
  actor?: string | null;
  createdAt: string;
}

export interface CustomerRecord {
  id: number;
  branchId?: number | null;
  name: string;
  phone: string;
  email?: string | null;
  address?: string | null;
  preferences?: string | null;
  notes?: string | null;
  totalVisits: number;
  totalOrders: number;
  createdAt: string;
}

export interface DeliveryRider {
  id: number;
  branchId?: number | null;
  name: string;
  phone: string;
  vehicleType: string;
  vehicleNumber?: string | null;
  status: string;
  shiftStart?: string | null;
  shiftEnd?: string | null;
  zoneNames: string[];
  earningsPerDelivery: number;
  isActive: boolean;
}

export interface DeliveryZone {
  id: number;
  branchId?: number | null;
  name: string;
  areas: string;
  deliveryFee: number;
  minOrderAmount: number;
  estimatedMinutes: number;
  isActive: boolean;
}

export interface RiderCashHandover {
  id: number;
  riderId: number;
  riderName: string;
  orderIds: number[];
  expectedAmount: number;
  handedOverAmount: number;
  variance: number;
  receivedBy?: string | null;
  notes?: string | null;
  handedOverAt: string;
}

export const opsApi = {
  // Menu Subcategories
  listSubcategories: (categoryId?: number) =>
    req<MenuSubcategory[]>(`/api/menu/subcategories${categoryId ? `?categoryId=${categoryId}` : ""}`),
  createSubcategory: (body: { categoryId: number; name: string; description?: string; sortOrder?: number }) =>
    req<MenuSubcategory>("/api/menu/subcategories", { method: "POST", body: JSON.stringify(body) }),
  deleteSubcategory: (id: number) =>
    req<{ deleted: boolean }>(`/api/menu/subcategories/${id}`, { method: "DELETE" }),

  // Floors, Areas, Table Layout & Sessions
  getFloorsData: (branchId: number) =>
    req<{ floors: FloorRecord[]; areas: AreaRecord[]; sessions: TableSessionRecord[]; history: TableHistoryRecord[] }>(
      `/api/floors?branchId=${branchId}`,
    ),
  createFloor: (body: { branchId: number; name: string }) =>
    req<FloorRecord>("/api/floors", { method: "POST", body: JSON.stringify(body) }),
  deleteFloor: (id: number) => req<{ ok: boolean }>(`/api/floors/${id}`, { method: "DELETE" }),
  createArea: (body: { branchId: number; floorId?: number | null; name: string }) =>
    req<AreaRecord>("/api/areas", { method: "POST", body: JSON.stringify(body) }),
  deleteArea: (id: number) => req<{ ok: boolean }>(`/api/areas/${id}`, { method: "DELETE" }),
  updateTableLayout: (id: number, body: Record<string, unknown>) =>
    req<unknown>(`/api/tables/${id}/layout`, { method: "PATCH", body: JSON.stringify(body) }),
  startTableSession: (id: number, body: { waiterName?: string; guestName?: string; guestCount?: number; notes?: string }) =>
    req<TableSessionRecord>(`/api/tables/${id}/session`, { method: "POST", body: JSON.stringify(body) }),
  transferTable: (id: number, targetTableId: number) =>
    req<{ ok: boolean }>(`/api/tables/${id}/transfer`, { method: "POST", body: JSON.stringify({ targetTableId }) }),
  mergeTable: (id: number, targetTableId: number) =>
    req<{ ok: boolean }>(`/api/tables/${id}/merge`, { method: "POST", body: JSON.stringify({ targetTableId }) }),
  splitTable: (id: number) =>
    req<{ ok: boolean }>(`/api/tables/${id}/split`, { method: "POST", body: JSON.stringify({}) }),
  closeTableSession: (id: number, nextStatus: "cleaning" | "available") =>
    req<{ ok: boolean }>(`/api/tables/${id}/close-session`, { method: "POST", body: JSON.stringify({ nextStatus }) }),

  // Customers
  listCustomers: (branchId?: number) =>
    req<CustomerRecord[]>(`/api/customers${branchId ? `?branchId=${branchId}` : ""}`),
  createCustomer: (body: Partial<CustomerRecord>) =>
    req<CustomerRecord>("/api/customers", { method: "POST", body: JSON.stringify(body) }),

  // KDS item-level
  updateItemKitchenStatus: (orderId: number, itemId: number, kitchenStatus: string) =>
    req<unknown>(`/api/orders/${orderId}/items/${itemId}/kitchen-status`, {
      method: "PATCH",
      body: JSON.stringify({ kitchenStatus }),
    }),
  bumpOrderItems: (orderId: number, kitchenStatus = "ready") =>
    req<{ ok: boolean }>(`/api/orders/${orderId}/items/bump`, {
      method: "POST",
      body: JSON.stringify({ kitchenStatus }),
    }),

  // Delivery
  getDeliveryDashboard: (branchId?: number) =>
    req<{
      orders: Array<Record<string, any>>;
      riders: DeliveryRider[];
      zones: DeliveryZone[];
      handovers: RiderCashHandover[];
      summary: Record<string, number>;
    }>(`/api/delivery${branchId ? `?branchId=${branchId}` : ""}`),
  createRider: (body: Partial<DeliveryRider> & { branchId?: number }) =>
    req<DeliveryRider>("/api/delivery/riders", { method: "POST", body: JSON.stringify(body) }),
  updateRider: (id: number, body: Partial<DeliveryRider>) =>
    req<DeliveryRider>(`/api/delivery/riders/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteRider: (id: number) => req<{ ok: boolean }>(`/api/delivery/riders/${id}`, { method: "DELETE" }),
  createZone: (body: Partial<DeliveryZone> & { branchId?: number }) =>
    req<DeliveryZone>("/api/delivery/zones", { method: "POST", body: JSON.stringify(body) }),
  updateZone: (id: number, body: Partial<DeliveryZone>) =>
    req<DeliveryZone>(`/api/delivery/zones/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteZone: (id: number) => req<{ ok: boolean }>(`/api/delivery/zones/${id}`, { method: "DELETE" }),
  updateDeliveryOrder: (id: number, body: Record<string, unknown>) =>
    req<unknown>(`/api/delivery/orders/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  recordHandover: (body: {
    riderId: number;
    orderIds: number[];
    expectedAmount: number;
    handedOverAmount: number;
    receivedBy?: string;
    notes?: string;
  }) => req<RiderCashHandover>("/api/delivery/handovers", { method: "POST", body: JSON.stringify(body) }),

  // Inventory Stores & Stock Out
  createStore: (body: { branchId?: number; name: string; storeType?: string }) =>
    req<unknown>("/api/inventory/stores", { method: "POST", body: JSON.stringify(body) }),
  createRawCategory: (body: { name: string; description?: string }) =>
    req<unknown>("/api/inventory/categories", { method: "POST", body: JSON.stringify(body) }),
  stockOutToCenter: (body: {
    inventoryItemId: number;
    fromStoreName?: string;
    toStoreName: string;
    quantity: number;
    reason?: string;
    actor?: string;
  }) => req<unknown>("/api/inventory/stock-out", { method: "POST", body: JSON.stringify(body) }),

  // Purchasing Vendor Categories
  createVendorCategory: (body: { name: string; description?: string }) =>
    req<unknown>("/api/purchasing/vendor-categories", { method: "POST", body: JSON.stringify(body) }),
};
