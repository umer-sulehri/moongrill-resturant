import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AdminLayout, Panel } from "@/components/admin-layout";
import { useStaff } from "@/lib/staff";
import { useAdminScope } from "@/lib/store";
import { erpApi } from "@/lib/erp-api";
import { opsApi } from "@/lib/ops-api";
import { rs } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { AlertTriangle, Clock, Package, Plus, Trash2, ArrowDownUp, Pencil, X, Send, Warehouse } from "lucide-react";

const CATEGORIES = ["Meat & Poultry", "Spices & Dry Goods", "Dairy & Cheese", "Produce", "Packaging", "Beverages"];
const UNITS = ["kg", "g", "litre", "ml", "piece", "pack"];

export default function InventoryPage() {
  const { scope } = useAdminScope();
  const { toast } = useToast();
  const { can } = useStaff();
  const qc = useQueryClient();
  const [tab, setTab] = useState<"stock" | "stores" | "movements" | "wastage">("stock");
  const [selectedCat, setSelectedCat] = useState<string>("all");
  const [stockOutForm, setStockOutForm] = useState({ inventoryItemId: "", toStoreName: "BarbiQ", quantity: "1", reason: "", actor: "Storekeeper" });
  const [newRawCat, setNewRawCat] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [moveModal, setMoveModal] = useState<{ itemId: number; itemName: string; unit: string; defaultType: string } | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["erp", "inventory", scope],
    queryFn: () => erpApi.getInventory(scope),
  });
  const { data: purchasing } = useQuery({
    queryKey: ["erp", "purchasing", scope],
    queryFn: () => erpApi.getPurchasing(scope),
    enabled: can("purchasing.manage", "inventory.manage"),
  });

  // Add item form
  const [form, setForm] = useState({
    sku: "",
    name: "",
    category: "Meat & Poultry",
    unit: "kg",
    currentStock: "0",
    minStock: "5",
    reorderQty: "20",
    unitCost: "0",
    supplierId: "",
    expiryDate: "",
  });

  // Stock movement / wastage form
  const [moveForm, setMoveForm] = useState({
    movementType: "manual_adjustment",
    quantity: "1",
    reason: "",
    reference: "",
    expiryDate: "",
  });

  const addItem = useMutation({
    mutationFn: () => {
      const payload = {
        branchId: scope,
        sku: form.sku || `ING-${Date.now().toString().slice(-4)}`,
        name: form.name,
        category: form.category,
        unit: form.unit,
        currentStock: Number(form.currentStock) || 0,
        minStock: Number(form.minStock) || 5,
        reorderQty: Number(form.reorderQty) || 20,
        unitCost: Number(form.unitCost) || 0,
        supplierId: form.supplierId ? Number(form.supplierId) : null,
        expiryDate: form.expiryDate || null,
      };
      return editingId ? erpApi.updateInventoryItem(editingId, payload) : erpApi.createInventoryItem(payload);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp", "inventory"] });
      setShowAdd(false);
      setEditingId(null);
      setForm({ sku: "", name: "", category: "Meat & Poultry", unit: "kg", currentStock: "0", minStock: "5", reorderQty: "20", unitCost: "0", supplierId: "", expiryDate: "" });
      toast({ title: editingId ? "Ingredient updated" : "Ingredient added to inventory" });
    },
    onError: (e: Error) => toast({ title: "Failed to save item", description: e.message, variant: "destructive" }),
  });

  const deleteItem = useMutation({
    mutationFn: (id: number) => erpApi.deleteInventoryItem(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp", "inventory"] });
      toast({ title: "Ingredient deleted" });
    },
    onError: (e: Error) => toast({ title: "Could not delete", description: e.message, variant: "destructive" }),
  });

  const recordMove = useMutation({
    mutationFn: () =>
      erpApi.recordStockMovement({
        inventoryItemId: moveModal!.itemId,
        movementType: moveForm.movementType,
        quantity: Number(moveForm.quantity),
        reason: moveForm.reason || "Stock adjustment",
        reference: moveForm.reference || null,
        expiryDate: moveForm.expiryDate || undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp", "inventory"] });
      qc.invalidateQueries({ queryKey: ["erp", "finance"] });
      setMoveModal(null);
      toast({ title: "Stock movement recorded" });
    },
    onError: (e: Error) => toast({ title: "Failed to record movement", description: e.message, variant: "destructive" }),
  });

  const items = data?.items ?? [];
  const movements = data?.movements ?? [];
  const wastageList = movements.filter((m) => m.movementType === "wastage" || m.movementType === "damage");
  const alerts = data?.alerts;

  return (
    <AdminLayout
      title="Stock"
      requiredPermission="inventory.view"
      actions={
        <button
          onClick={() => setShowAdd(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-foreground px-3.5 py-2 text-xs font-medium hover:opacity-90"
        >
          <Plus className="h-3.5 w-3.5" /> Add Ingredient
        </button>
      }
    >
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        <div className="rounded-xl border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Stock Valuation</span>
            <Package className="h-4 w-4 text-primary" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-primary">{rs(alerts?.totalValuation ?? 0)}</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">{items.length} tracked ingredients</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Low Stock Alerts</span>
            <AlertTriangle className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-amber-700">{alerts?.lowStockCount ?? 0}</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">Below minimum threshold</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Expiring / Expired</span>
            <Clock className="h-4 w-4 text-rose-600" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-rose-700">
            {(alerts?.expiringSoonCount ?? 0) + (alerts?.expiredCount ?? 0)}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">Within 7 days or expired</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Wastage cost</span>
            <Trash2 className="h-4 w-4 text-muted-foreground" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold">{rs(alerts?.totalWastageCost ?? 0)}</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">{wastageList.length} logged incidents</p>
        </div>
      </div>

      {/* Low Stock & Expiry Notification Banner */}
      {items.some((i) => i.isLowStock || i.expiryStatus !== "ok") && (
        <div className="mb-5 rounded-xl border border-amber-300 bg-amber-50/90 p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
            <AlertTriangle className="h-4 w-4 text-amber-700" /> Action Required — Stock & Expiry Alerts
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {items
              .filter((i) => i.isLowStock || i.expiryStatus !== "ok")
              .map((i) => (
                <span key={i.id} className="inline-flex items-center gap-1.5 rounded-full bg-white border border-amber-200 px-3 py-1 text-xs">
                  <span className="font-medium">{i.name}</span>
                  {i.isLowStock && <span className="text-amber-700 font-mono">Low ({i.currentStock}/{i.minStock} {i.unit})</span>}
                  {i.expiryStatus !== "ok" && (
                    <span className="text-rose-700 font-mono">
                      {i.expiryStatus === "expired" ? "Expired" : `Exp ${i.expiryDate}`}
                    </span>
                  )}
                </span>
              ))}
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 mb-4">
        {[
          { id: "stock", label: `Raw Materials & Ledger (${items.length})` },
          { id: "stores", label: "Stores & 8 Kitchen Centers (Stock Out)" },
          { id: "movements", label: `Stock In / Out Ledger (${movements.length})` },
          { id: "wastage", label: `Wastage & Damage (${wastageList.length})` },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as typeof tab)}
            className={`rounded-lg px-3.5 py-2 text-xs font-medium border transition-colors ${
              tab === t.id ? "bg-primary text-primary-foreground border-primary" : "bg-card hover:bg-muted"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="p-10 text-center text-muted-foreground">Loading inventory...</div>
      ) : tab === "stores" ? (
        <div className="grid lg:grid-cols-[420px_1fr] gap-5">
          <Panel title="Stock Out — Issue from Main Store to Center">
            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-medium mb-1">Raw Material *</label>
                <select
                  value={stockOutForm.inventoryItemId}
                  onChange={(e) => setStockOutForm({ ...stockOutForm, inventoryItemId: e.target.value })}
                  className="w-full h-9 rounded-lg border bg-background px-3 text-sm"
                >
                  <option value="">Select raw material...</option>
                  {items
                  .filter((it) => selectedCat === "all" || it.category === selectedCat)
                  .map((it) => (
                    <option key={it.id} value={it.id}>{it.name} ({it.currentStock} {it.unit} in Main Store)</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Destination Kitchen / Center *</label>
                <select
                  value={stockOutForm.toStoreName}
                  onChange={(e) => setStockOutForm({ ...stockOutForm, toStoreName: e.target.value })}
                  className="w-full h-9 rounded-lg border bg-background px-3 text-sm"
                >
                  {((data as unknown as { stores?: Array<{ id: number; name: string; storeType: string }> })?.stores ?? [
                    { id: 2, name: "BarbiQ", storeType: "kitchen_center" },
                    { id: 3, name: "Fast Food", storeType: "kitchen_center" },
                    { id: 4, name: "Chinese", storeType: "kitchen_center" },
                    { id: 5, name: "Pakistani", storeType: "kitchen_center" },
                    { id: 6, name: "Tandoor", storeType: "kitchen_center" },
                    { id: 7, name: "Bar", storeType: "kitchen_center" },
                    { id: 8, name: "Pakwan Center", storeType: "kitchen_center" },
                    { id: 9, name: "Continental", storeType: "kitchen_center" },
                  ])
                    .filter((s) => s.storeType !== "main")
                    .map((s) => (
                      <option key={s.id} value={s.name}>{s.name}</option>
                    ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-medium mb-1">Quantity *</label>
                  <input
                    type="number"
                    min="0.1"
                    step="0.1"
                    value={stockOutForm.quantity}
                    onChange={(e) => setStockOutForm({ ...stockOutForm, quantity: e.target.value })}
                    className="w-full h-9 rounded-lg border bg-background px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Issued By</label>
                  <input
                    value={stockOutForm.actor}
                    onChange={(e) => setStockOutForm({ ...stockOutForm, actor: e.target.value })}
                    className="w-full h-9 rounded-lg border bg-background px-3 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Reason / Note</label>
                <input
                  value={stockOutForm.reason}
                  onChange={(e) => setStockOutForm({ ...stockOutForm, reason: e.target.value })}
                  placeholder="e.g. Evening dinner prep"
                  className="w-full h-9 rounded-lg border bg-background px-3 text-sm"
                />
              </div>
              <button
                disabled={!stockOutForm.inventoryItemId || Number(stockOutForm.quantity) <= 0}
                onClick={async () => {
                  try {
                    await opsApi.stockOutToCenter({
                      inventoryItemId: Number(stockOutForm.inventoryItemId),
                      fromStoreName: "Main Store",
                      toStoreName: stockOutForm.toStoreName,
                      quantity: Number(stockOutForm.quantity),
                      reason: stockOutForm.reason || `Issued to ${stockOutForm.toStoreName}`,
                      actor: stockOutForm.actor,
                    });
                    qc.invalidateQueries({ queryKey: ["erp", "inventory"] });
                    setStockOutForm({ ...stockOutForm, quantity: "1", reason: "" });
                    toast({ title: `Issued to ${stockOutForm.toStoreName}` });
                  } catch (e) {
                    toast({ title: "Stock out failed", description: (e as Error).message, variant: "destructive" });
                  }
                }}
                className="w-full rounded-lg bg-primary text-primary-foreground py-2.5 text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" /> Issue Stock to {stockOutForm.toStoreName}
              </button>
            </div>
          </Panel>
          <Panel title="Store & Kitchen Center Balances (Main Store + 8 Centers)">
            <div className="divide-y">
              {((data as unknown as { storeBalances?: Array<{ id: number; storeName: string; inventoryItemName: string; quantity: number; unit: string }> })?.storeBalances ?? []).length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  <Warehouse className="h-8 w-8 mx-auto mb-2 text-muted-foreground/60" />
                  No stock issued to centers yet. Use the form on the left to issue raw materials to BarbiQ, Fast Food, Chinese, Pakistani, Tandoor, Bar, Pakwan Center, or Continental.
                </div>
              ) : (
                ((data as unknown as { storeBalances?: Array<{ id: number; storeName: string; inventoryItemName: string; quantity: number; unit: string }> })?.storeBalances ?? []).map((b) => (
                  <div key={b.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <span className="rounded bg-primary/10 text-primary px-2 py-0.5 font-semibold mr-2">{b.storeName}</span>
                      <span className="font-medium">{b.inventoryItemName}</span>
                    </div>
                    <span className="font-mono font-bold">{b.quantity} {b.unit}</span>
                  </div>
                ))
              )}
            </div>
          </Panel>
        </div>
      ) : tab === "stock" ? (
        <Panel
          title="All Raw Materials & Ledger"
          action={
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedCat}
                onChange={(e) => setSelectedCat(e.target.value)}
                className="h-8 rounded-md border bg-background px-2 text-xs"
              >
                <option value="all">All Categories</option>
                {Array.from(new Set([...CATEGORIES, ...items.map((i) => i.category)])).map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <input
                value={newRawCat}
                onChange={(e) => setNewRawCat(e.target.value)}
                placeholder="New category..."
                className="h-8 w-32 rounded-md border bg-background px-2 text-xs"
              />
              <button
                onClick={async () => {
                  if (!newRawCat.trim()) return;
                  await opsApi.createRawCategory({ name: newRawCat.trim() });
                  setNewRawCat("");
                  qc.invalidateQueries({ queryKey: ["erp", "inventory"] });
                  toast({ title: "Category added" });
                }}
                className="h-8 rounded-md border px-2.5 text-xs font-medium hover:bg-muted"
              >
                + Cat
              </button>
            </div>
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/50 text-muted-foreground border-b">
                <tr>
                  <th className="px-4 py-3">Ingredient</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Current Stock</th>
                  <th className="px-4 py-3">Unit Cost</th>
                  <th className="px-4 py-3">Stock Value</th>
                  <th className="px-4 py-3">Expiry</th>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {items
                  .filter((it) => selectedCat === "all" || it.category === selectedCat)
                  .map((it) => (
                  <tr key={it.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">{it.name}</p>
                      <p className="text-[11px] font-mono text-muted-foreground">{it.sku}</p>
                    </td>
                    <td className="px-4 py-3">{it.category}</td>
                    <td className="px-4 py-3 font-mono">
                      <span className={it.isLowStock ? "text-amber-700 font-semibold" : "font-medium"}>
                        {it.currentStock} {it.unit}
                      </span>
                      <span className="block text-[10px] text-muted-foreground">Min: {it.minStock} {it.unit}</span>
                    </td>
                    <td className="px-4 py-3 font-mono">{rs(it.unitCost)}</td>
                    <td className="px-4 py-3 font-mono font-medium">{rs(it.stockValue)}</td>
                    <td className="px-4 py-3">
                      {it.expiryDate ? (
                        <span
                          className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-mono ${
                            it.expiryStatus === "expired"
                              ? "bg-rose-100 text-rose-800"
                              : it.expiryStatus === "expiring_soon"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-emerald-50 text-emerald-800"
                          }`}
                        >
                          {it.expiryDate}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{it.supplierName ?? "—"}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        <button
                          onClick={() => {
                            setMoveForm({ movementType: "manual_adjustment", quantity: "5", reason: "", reference: "", expiryDate: it.expiryDate ?? "" });
                            setMoveModal({ itemId: it.id, itemName: it.name, unit: it.unit, defaultType: "manual_adjustment" });
                          }}
                          className="rounded-md border px-2.5 py-1 text-[11px] font-medium hover:border-primary hover:text-primary inline-flex items-center gap-1"
                        >
                          <ArrowDownUp className="h-3 w-3" /> Adjust
                        </button>
                        <button
                          onClick={() => {
                            setMoveForm({ movementType: "wastage", quantity: "1", reason: "Spoiled / damaged", reference: "", expiryDate: "" });
                            setMoveModal({ itemId: it.id, itemName: it.name, unit: it.unit, defaultType: "wastage" });
                          }}
                          className="rounded-md border border-rose-200 text-rose-700 px-2 py-1 text-[11px] font-medium hover:bg-rose-50"
                        >
                          Wastage
                        </button>
                        <button
                          onClick={() => {
                            setEditingId(it.id);
                            setForm({
                              sku: it.sku,
                              name: it.name,
                              category: it.category,
                              unit: it.unit,
                              currentStock: String(it.currentStock),
                              minStock: String(it.minStock),
                              reorderQty: String(it.reorderQty),
                              unitCost: String(it.unitCost),
                              supplierId: it.supplierId ? String(it.supplierId) : "",
                              expiryDate: it.expiryDate ?? "",
                            });
                            setShowAdd(true);
                          }}
                          className="rounded-md border px-2 py-1 text-[11px] hover:border-primary"
                          title="Edit ingredient"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          onClick={() => confirm(`Delete ${it.name}?`) && deleteItem.mutate(it.id)}
                          className="rounded-md border border-rose-200 text-rose-700 px-2 py-1 text-[11px] hover:bg-rose-50"
                          title="Delete ingredient"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : (
        <Panel title={tab === "wastage" ? "Wastage & Damaged Stock Records" : "All Stock Movements (In / Out / Auto-Deducted Sales)"}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/50 text-muted-foreground border-b">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Ingredient</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Quantity</th>
                  <th className="px-4 py-3">Cost Impact</th>
                  <th className="px-4 py-3">Reference</th>
                  <th className="px-4 py-3">Reason / Actor</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {(tab === "wastage" ? wastageList : movements).map((m) => (
                  <tr key={m.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3 font-mono text-muted-foreground">{m.createdAt.slice(0, 10)}</td>
                    <td className="px-4 py-3 font-medium">{m.inventoryItemName}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          m.movementType === "purchase_receipt"
                            ? "bg-emerald-100 text-emerald-800"
                            : m.movementType === "sale_consumption"
                              ? "bg-blue-100 text-blue-800"
                              : m.movementType === "wastage" || m.movementType === "damage"
                                ? "bg-rose-100 text-rose-800"
                                : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {m.movementType.replace(/_/g, " ")}
                      </span>
                    </td>
                    <td className={`px-4 py-3 font-mono font-semibold ${m.quantity >= 0 ? "text-emerald-700" : "text-rose-700"}`}>
                      {m.quantity > 0 ? `+${m.quantity}` : m.quantity} {m.unit}
                    </td>
                    <td className="px-4 py-3 font-mono">{rs(m.totalCost)}</td>
                    <td className="px-4 py-3 font-mono text-muted-foreground">{m.reference ?? "—"}</td>
                    <td className="px-4 py-3">
                      <p>{m.reason ?? "—"}</p>
                      <p className="text-[10px] text-muted-foreground">{m.actor}</p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {/* Add Ingredient Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-foreground/40 flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl border max-w-lg w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-2xl">Add Inventory Ingredient</h3>
              <button onClick={() => setShowAdd(false)}><X className="h-5 w-5" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="col-span-2">
                <label className="block mb-1 font-medium">Ingredient Name *</label>
                <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" placeholder="e.g. Fresh Tomatoes" />
              </div>
              <div>
                <label className="block mb-1 font-medium">SKU / Code</label>
                <input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" placeholder="ING-TOM-09" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Category</label>
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background">
                  {Array.from(new Set([...CATEGORIES, ...items.map((i) => i.category)])).map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block mb-1 font-medium">Unit</label>
                <select value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background">
                  {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
              <div>
                <label className="block mb-1 font-medium">Unit Cost (Rs.)</label>
                <input type="number" value={form.unitCost} onChange={(e) => setForm({ ...form, unitCost: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
              </div>
              <div>
                <label className="block mb-1 font-medium">{editingId ? "Counted stock (a change is recorded)" : "Opening stock"}</label>
                <input type="number" step="0.1" value={form.currentStock} onChange={(e) => setForm({ ...form, currentStock: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Min Stock Alert Level</label>
                <input type="number" step="0.1" value={form.minStock} onChange={(e) => setForm({ ...form, minStock: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Expiry Date</label>
                <input type="date" value={form.expiryDate} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Preferred Supplier</label>
                <select value={form.supplierId} onChange={(e) => setForm({ ...form, supplierId: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background">
                  <option value="">None</option>
                  {purchasing?.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setShowAdd(false)} className="rounded-lg border px-4 py-2 text-xs">Cancel</button>
              <button
                disabled={!form.name.trim() || addItem.isPending}
                onClick={() => addItem.mutate()}
                className="rounded-lg bg-primary text-primary-foreground px-4 py-2 text-xs font-medium disabled:opacity-50"
              >
                {addItem.isPending ? "Saving..." : "Save Ingredient"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stock Adjustment / Wastage Modal */}
      {moveModal && (
        <div className="fixed inset-0 z-50 bg-foreground/40 flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl border max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-2xl">Stock Movement — {moveModal.itemName}</h3>
              <button onClick={() => setMoveModal(null)}><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block mb-1 font-medium">Movement Type</label>
                <select
                  value={moveForm.movementType}
                  onChange={(e) => setMoveForm({ ...moveForm, movementType: e.target.value })}
                  className="w-full rounded-lg border px-3 py-2 bg-background"
                >
                  <option value="purchase_receipt">Stock In (Purchase / Restock)</option>
                  <option value="manual_adjustment">Manual Adjustment (+ or -)</option>
                  <option value="wastage">Wastage (Expired / Spoiled / Over-prepared)</option>
                  <option value="damage">Damaged Stock</option>
                </select>
              </div>
              <div>
                <label className="block mb-1 font-medium">Quantity ({moveModal.unit})</label>
                <input type="number" step="0.1" value={moveForm.quantity} onChange={(e) => setMoveForm({ ...moveForm, quantity: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Reason / Notes *</label>
                <input value={moveForm.reason} onChange={(e) => setMoveForm({ ...moveForm, reason: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" placeholder="e.g. Evening prep audit or expired batch" />
              </div>
              {moveForm.movementType === "purchase_receipt" && (
                <div>
                  <label className="block mb-1 font-medium">Updated Expiry Date (Optional)</label>
                  <input type="date" value={moveForm.expiryDate} onChange={(e) => setMoveForm({ ...moveForm, expiryDate: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
                </div>
              )}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setMoveModal(null)} className="rounded-lg border px-4 py-2 text-xs">Cancel</button>
              <button
                disabled={!moveForm.reason.trim() || recordMove.isPending}
                onClick={() => recordMove.mutate()}
                className="rounded-lg bg-primary text-primary-foreground px-4 py-2 text-xs font-medium disabled:opacity-50"
              >
                {recordMove.isPending ? "Recording..." : "Record Movement"}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
