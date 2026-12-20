import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useListBranches } from "@workspace/api-client-react";
import { BuyTable, CenterTable, LedgerTable } from "@/components/center-stock";
import { AdminLayout, Panel } from "@/components/admin-layout";
import { useStaff } from "@/lib/staff";
import { useAdminScope } from "@/lib/store";
import { erpApi } from "@/lib/erp-api";
import { opsApi } from "@/lib/ops-api";
import { rs, niceDate } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { Field } from "@/components/field";
import { AlertTriangle, Clock, Package, Plus, Trash2, ArrowDownUp, Pencil, X, Send } from "lucide-react";

const UNITS = ["kg", "g", "litre", "ml", "piece", "pack"];

export default function InventoryPage() {
  const { scope: chosen } = useAdminScope();
  const { data: branches = [] } = useListBranches();
  const [picked, setPicked] = useState<number | null>(null);
  // Stock belongs to one branch, so "All branches" shows the first one until another is picked.
  const scope = chosen ?? picked ?? branches[0]?.id ?? null;
  const { toast } = useToast();
  const { can } = useStaff();
  const qc = useQueryClient();
  const [tab, setTab] = useState<"stock" | "stores" | "buy" | "movements" | "wastage">("stock");
  const [selectedCat, setSelectedCat] = useState<string>("all");
  const [stockOutForm, setStockOutForm] = useState({ inventoryItemId: "", toStoreId: "", quantity: "", reason: "" });
  const [newRawCat, setNewRawCat] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [moveModal, setMoveModal] = useState<{ itemId: number; itemName: string; unit: string; defaultType: string; storeId?: number } | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["erp", "inventory", scope],
    queryFn: () => erpApi.getInventory(scope),
    enabled: scope !== null,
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
    category: "Dairy & Milk",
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
      qc.invalidateQueries({ queryKey: ["erp"] });
      setShowAdd(false);
      setEditingId(null);
      setForm({ sku: "", name: "", category: "Dairy & Milk", unit: "kg", currentStock: "0", minStock: "5", reorderQty: "20", unitCost: "0", supplierId: "", expiryDate: "" });
      toast({ title: editingId ? "Ingredient updated" : "Ingredient added to inventory" });
    },
    onError: (e: Error) => toast({ title: "Not saved", description: e.message, variant: "destructive" }),
  });

  const deleteItem = useMutation({
    mutationFn: (id: number) => erpApi.deleteInventoryItem(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp"] });
      toast({ title: "Raw material deleted" });
    },
    onError: (e: Error) => toast({ title: "Could not delete", description: e.message, variant: "destructive" }),
  });

  const recordMove = useMutation({
    mutationFn: () =>
      erpApi.recordStockMovement({
        inventoryItemId: moveModal!.itemId,
        storeId: moveModal!.storeId ?? null,
        movementType: moveForm.movementType,
        quantity: Number(moveForm.quantity),
        reason: moveForm.reason || "Stock adjustment",
        reference: moveForm.reference || null,
        expiryDate: moveForm.expiryDate || undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp"] });
      setMoveModal(null);
      toast({ title: "Saved" });
    },
    onError: (e: Error) => toast({ title: "Not saved", description: e.message, variant: "destructive" }),
  });

  const items = data?.items ?? [];
  const centers = (data?.stores ?? []).filter((s) => s.storeType !== "main");
  const categories = Array.from(new Set([...(data?.rawCategories ?? []).map((c) => c.name), ...items.map((i) => i.category)]));
  const give = useMutation({
    mutationFn: () => erpApi.giveStock({ toStoreId: Number(stockOutForm.toStoreId), lines: [{ inventoryItemId: Number(stockOutForm.inventoryItemId), quantity: Number(stockOutForm.quantity) }], reason: stockOutForm.reason.trim() || undefined }),
    onSuccess: () => {
      toast({ title: `Given to ${centers.find((c) => c.id === Number(stockOutForm.toStoreId))?.name ?? "the center"}` });
      setStockOutForm({ ...stockOutForm, inventoryItemId: "", quantity: "", reason: "" });
    },
    onError: (e: Error) => toast({ title: "Not given", description: e.message, variant: "destructive" }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["erp"] }),
  });
  const giveItem = items.find((i) => i.id === Number(stockOutForm.inventoryItemId));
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
          <Plus className="h-3.5 w-3.5" /> Add raw material
        </button>
      }
    >
      {chosen === null && branches.length > 1 && (
        <Field label="Branch" className="mb-4 w-fit"><select aria-label="Branch" value={scope ?? ""} onChange={(e) => setPicked(Number(e.target.value))} className="block h-10 rounded-lg border bg-card px-3 text-sm font-medium">
          {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select></Field>
      )}
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        <div className="rounded-xl border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Stock value</span>
            <Package className="h-4 w-4 text-primary" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-primary">{rs(alerts?.totalValuation ?? 0)}</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">{items.length} raw materials</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Running low</span>
            <AlertTriangle className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-amber-700">{alerts?.lowStockCount ?? 0}</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">Below the smallest amount you set</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Old or nearly old</span>
            <Clock className="h-4 w-4 text-rose-600" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-rose-700">
            {(alerts?.expiringSoonCount ?? 0) + (alerts?.expiredCount ?? 0)}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">Use within 7 days</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Wasted</span>
            <Trash2 className="h-4 w-4 text-muted-foreground" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold">{rs(alerts?.totalWastageCost ?? 0)}</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">{alerts?.wastageCount ?? 0} records</p>
        </div>
      </div>

      {/* Low Stock & Expiry Notification Banner */}
      {items.some((i) => i.isLowStock || i.expiryStatus !== "ok") && (
        <div className="mb-5 rounded-xl border border-amber-300 bg-amber-50/90 p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
            <AlertTriangle className="h-4 w-4 text-amber-700" /> Look at these now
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
                      {i.expiryStatus === "expired" ? "Too old" : `Use before ${niceDate(i.expiryDate)}`}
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
          { id: "stock", label: `Raw materials (${items.length})` },
          { id: "stores", label: "Centers" },
          { id: "buy", label: `What to buy (${(data?.toBuy ?? []).filter((p) => p.buy > 0).length})` },
          { id: "movements", label: "Ledger" },
          { id: "wastage", label: "Wastage" },
        ].map((t) => (
          <button
            key={t.id}
            data-testid={`tab-${t.id}`}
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
        <div className="p-10 text-center text-muted-foreground">Loading...</div>
      ) : !data || scope === null ? (
        <div className="p-10 text-center text-muted-foreground">Could not load the stock.</div>
      ) : tab === "stores" ? (
        <div className={can("inventory.manage") ? "grid grid-cols-1 items-start gap-5 xl:grid-cols-[300px_1fr]" : ""}>
          {can("inventory.manage") && (
            <Panel title="Give stock to a center">
              <div className="space-y-3 p-5 text-xs">
                <div>
                  <label htmlFor="give-center" className="block font-medium mb-1">Center</label>
                  <select id="give-center" data-testid="give-center" value={stockOutForm.toStoreId} onChange={(e) => setStockOutForm({ ...stockOutForm, toStoreId: e.target.value })} className="w-full h-10 rounded-lg border bg-background px-3 text-sm">
                    <option value="">Choose...</option>
                    {centers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="give-item" className="block font-medium mb-1">Raw material</label>
                  <select id="give-item" data-testid="give-item" value={stockOutForm.inventoryItemId} onChange={(e) => setStockOutForm({ ...stockOutForm, inventoryItemId: e.target.value })} className="w-full h-10 rounded-lg border bg-background px-3 text-sm">
                    <option value="">Choose...</option>
                    {categories.map((c) => {
                      const list = items.filter((i) => i.category === c && i.currentStock > 0);
                      return list.length ? <optgroup key={c} label={c}>{list.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.currentStock} {i.unit})</option>)}</optgroup> : null;
                    })}
                  </select>
                </div>
                <div>
                  <label htmlFor="give-amount" className="block font-medium mb-1">How much{giveItem ? ` (${giveItem.unit})` : ""}</label>
                  <input id="give-amount" data-testid="give-amount" type="number" min="0" step="any" value={stockOutForm.quantity} onChange={(e) => setStockOutForm({ ...stockOutForm, quantity: e.target.value })} className="w-full h-10 rounded-lg border bg-background px-3 text-sm" />
                  {giveItem && Number(stockOutForm.quantity) > giveItem.currentStock && <p className="mt-1 text-rose-700">The store has only {giveItem.currentStock} {giveItem.unit}.</p>}
                </div>
                <div>
                  <label htmlFor="give-note" className="block font-medium mb-1">Note</label>
                  <input id="give-note" value={stockOutForm.reason} onChange={(e) => setStockOutForm({ ...stockOutForm, reason: e.target.value })} placeholder="Optional" className="w-full h-10 rounded-lg border bg-background px-3 text-sm" />
                </div>
                <button data-testid="give-save" disabled={give.isPending || !giveItem || !stockOutForm.toStoreId || !(Number(stockOutForm.quantity) > 0) || Number(stockOutForm.quantity) > giveItem.currentStock} onClick={() => give.mutate()} className="w-full rounded-lg bg-primary text-primary-foreground py-2.5 text-sm font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50">
                  <Send className="h-3.5 w-3.5" /> {!giveItem ? "Choose an item" : !stockOutForm.toStoreId ? "Choose a center" : !(Number(stockOutForm.quantity) > 0) ? "Type how much" : Number(stockOutForm.quantity) > giveItem.currentStock ? "Not enough in the store" : "Give stock"}
                </button>
              </div>
            </Panel>
          )}
          <CenterTable data={data} branchId={scope} canChange={can("inventory.manage")} onWaste={(storeId, itemId) => {
            const it = items.find((i) => i.id === itemId);
            if (!it) return;
            setMoveForm({ movementType: "wastage", quantity: "", reason: "", reference: "", expiryDate: "" });
            setMoveModal({ itemId, itemName: `${it.name} at ${data.stores.find((s) => s.id === storeId)?.name}`, unit: it.unit, defaultType: "wastage", storeId });
          }} />
        </div>
      ) : tab === "buy" ? (
        <BuyTable data={data} />
      ) : tab === "stock" ? (
        <Panel
          title="Raw materials in the main store"
          action={
            <div className="flex flex-wrap items-end gap-2">
              <Field label="Category"><select
                value={selectedCat}
                onChange={(e) => setSelectedCat(e.target.value)}
                className="h-8 rounded-md border bg-background px-2 text-xs"
              >
                <option value="all">All Categories</option>
                {categories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select></Field>
              <Field label="Add a new category"><input
                value={newRawCat}
                onChange={(e) => setNewRawCat(e.target.value)}
                placeholder="e.g. Spices"
                className="h-8 w-32 rounded-md border bg-background px-2 text-xs"
              /></Field>
              <button
                onClick={async () => {
                  if (!newRawCat.trim()) return;
                  await opsApi.createRawCategory({ name: newRawCat.trim() });
                  setNewRawCat("");
                  qc.invalidateQueries({ queryKey: ["erp"] });
                  toast({ title: "Category added" });
                }}
                className="h-8 rounded-md border px-2.5 text-xs font-medium hover:bg-muted"
              >
                + Add
              </button>
            </div>
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/50 text-muted-foreground border-b">
                <tr>
                  <th className="px-4 py-3">Raw material</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">In store</th>
                  <th className="px-4 py-3">In centers</th>
                  <th className="px-4 py-3">Price</th>
                  <th className="px-4 py-3">Worth</th>
                  <th className="px-4 py-3">Use before</th>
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
                    <td className="px-4 py-3">
                      {data.storeBalances.filter((b) => b.inventoryItemId === it.id && b.quantity > 0).map((b) => (
                        <span key={b.id} className="block whitespace-nowrap">{data.stores.find((s) => s.id === b.storeId)?.name}: <b>{b.quantity}</b></span>
                      ))}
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
                          {niceDate(it.expiryDate)}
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
        <LedgerTable key={tab} data={data} branchId={scope} wasteOnly={tab === "wastage"} />
      )}

      {/* Add raw material Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-foreground/40 flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl border max-w-lg w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-2xl">Add raw material</h3>
              <button aria-label="Close" onClick={() => setShowAdd(false)}><X className="h-5 w-5" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="col-span-2">
                <label className="block mb-1 font-medium">Name *</label>
                <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" placeholder="e.g. Fresh Tomatoes" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Code (optional)</label>
                <input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" placeholder="ING-TOM-09" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Category</label>
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background">
                  {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block mb-1 font-medium">Unit</label>
                <select value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background">
                  {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
              <div>
                <label className="block mb-1 font-medium">Price for one (Rs.)</label>
                <input type="number" value={form.unitCost} onChange={(e) => setForm({ ...form, unitCost: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
              </div>
              <div>
                <label className="block mb-1 font-medium">{editingId ? "Counted stock (a change is recorded)" : "Opening stock"}</label>
                <input type="number" step="0.1" value={form.currentStock} onChange={(e) => setForm({ ...form, currentStock: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Tell me when below</label>
                <input type="number" step="0.1" value={form.minStock} onChange={(e) => setForm({ ...form, minStock: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Use before</label>
                <input type="date" value={form.expiryDate} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Supplier</label>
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
                {addItem.isPending ? "Saving..." : form.name.trim() ? "Save" : "Type the name"}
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
              <h3 className="font-display text-2xl">Stock of {moveModal.itemName}</h3>
              <button aria-label="Close" onClick={() => setMoveModal(null)}><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block mb-1 font-medium">What happened?</label>
                <select
                  value={moveForm.movementType}
                  onChange={(e) => setMoveForm({ ...moveForm, movementType: e.target.value })}
                  className="w-full rounded-lg border px-3 py-2 bg-background"
                >
                  <option value="purchase_receipt">Stock came in</option>
                  <option value="manual_adjustment">Correct the amount (+ or -)</option>
                  <option value="wastage">Wasted (old or spoiled)</option>
                  <option value="damage">Damaged</option>
                </select>
              </div>
              <div>
                <label className="block mb-1 font-medium">Quantity ({moveModal.unit})</label>
                <input type="number" step="0.1" value={moveForm.quantity} onChange={(e) => setMoveForm({ ...moveForm, quantity: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Why? *</label>
                <input value={moveForm.reason} onChange={(e) => setMoveForm({ ...moveForm, reason: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" placeholder="e.g. milk went bad" />
              </div>
              {moveForm.movementType === "purchase_receipt" && (
                <div>
                  <label className="block mb-1 font-medium">New use before date (optional)</label>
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
                {recordMove.isPending ? "Saving..." : moveForm.reason.trim() ? "Save" : "Type the reason"}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
