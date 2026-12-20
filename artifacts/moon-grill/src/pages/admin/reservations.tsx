import { useState, useMemo } from "react";
import { useLocation } from "wouter";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import {
  useListTables, getListTablesQueryKey, useCreateTable, useUpdateTable,
  useListReservations, getListReservationsQueryKey, useCreateReservation, useUpdateReservation,
  type RestaurantTableStatus, type ReservationUpdateStatus, type TableInputShape, type RestaurantTable,
} from "@workspace/api-client-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, Users, Pencil, Trash2, Layers, LayoutGrid, CalendarCheck, UtensilsCrossed, ShoppingBag, ArrowRightLeft, GitMerge, Split, BarChart3, UserCheck, Move } from "lucide-react";
import { AdminLayout, Panel } from "@/components/admin-layout";
import { Pill } from "@/components/pill";
import { todayLocal, niceDate, niceTime, clock } from "@/lib/format";
import { useAdminScope } from "@/lib/store";
import { erpApi } from "@/lib/erp-api";
import { opsApi } from "@/lib/ops-api";
import { STATUS_TONE, label, errMsg } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { Field } from "@/components/field";
import { cn } from "@/lib/utils";

const TSTAT: RestaurantTableStatus[] = ["available", "reserved", "occupied", "cleaning", "unavailable"];
const DEFAULT_FLOORS = ["Main Hall", "Family Hall", "Outdoor Patio", "VIP Cabin"];
const BOOKING_TYPES = ["Advance Booking", "VIP", "Walk-in"] as const;
type BookingType = (typeof BOOKING_TYPES)[number];

const BOOKING_TYPE_BADGE: Record<string, string> = {
  "VIP": "bg-amber-100 text-amber-900 border-amber-300",
  "Advance Booking": "bg-sky-100 text-sky-900 border-sky-300",
  "Walk-in": "bg-emerald-100 text-emerald-900 border-emerald-300",
};

export default function AdminReservations() {
  const { scope } = useAdminScope();
  const branchId = scope ?? 0;
  const [, setLocation] = useLocation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [tab, setTab] = useState<"floors" | "floorplan" | "tables" | "bookings" | "customers" | "reports">("tables");
  const [customFloors, setCustomFloors] = useState<string[]>([]);
  const [newFloorName, setNewFloorName] = useState("");
  const [selectedFloorFilter, setSelectedFloorFilter] = useState<string>("all");
  const [draggingId, setDraggingId] = useState<number | null>(null);
  const [transferModal, setTransferModal] = useState<{ table: RestaurantTable; mode: "transfer" | "merge" } | null>(null);
  const [targetTableId, setTargetTableId] = useState<string>("");
  const [custModal, setCustModal] = useState(false);
  const [custForm, setCustForm] = useState({ name: "", phone: "", email: "", preferences: "", notes: "" });

  const { data: floorsData } = useQuery({
    queryKey: ["floors", branchId],
    queryFn: () => opsApi.getFloorsData(branchId),
    enabled: !!scope,
  });
  const { data: customers = [] } = useQuery({
    queryKey: ["customers", branchId],
    queryFn: () => opsApi.listCustomers(branchId),
    enabled: !!scope,
  });

  const tp = { branchId };
  const { data: tables = [], isLoading: tl } = useListTables(tp, {
    query: { enabled: !!scope, queryKey: getListTablesQueryKey(tp) },
  });
  const [date, setDate] = useState(todayLocal());
  const [status, setStatus] = useState("");
  const [bookingTypeFilter, setBookingTypeFilter] = useState("");
  const rp = { branchId, ...(date ? { date } : {}), ...(status ? { status } : {}) };
  const { data: reservations = [], isLoading: rl } = useListReservations(rp, {
    query: { enabled: !!scope, queryKey: getListReservationsQueryKey(rp), refetchInterval: 30000 },
  });

  const createT = useCreateTable();
  const updT = useUpdateTable();
  const createR = useCreateReservation();
  const updR = useUpdateReservation();

  const delT = useMutation({
    mutationFn: (id: number) => erpApi.deleteTable(id),
    onSuccess: () => { invT(); toast({ title: "Table deleted" }); },
    onError: (e: Error) => toast({ title: "Could not delete table", description: e.message, variant: "destructive" }),
  });

  const delR = useMutation({
    mutationFn: (id: number) => erpApi.deleteReservation(id),
    onSuccess: () => { invR(); invT(); toast({ title: "Booking deleted" }); },
    onError: (e: Error) => toast({ title: "Could not delete the booking", description: e.message, variant: "destructive" }),
  });

  const [tableModal, setTableModal] = useState<{
    id?: number;
    name: string;
    section: string;
    capacity: number;
    shape: TableInputShape;
    waiterName: string;
  } | null>(null);

  const [bookingModal, setBookingModal] = useState<{
    customerName: string;
    customerPhone: string;
    bookingType: BookingType;
    reservationDate: string;
    timeSlot: string;
    guestCount: number;
    tableId: string;
    specialRequest: string;
  } | null>(null);

  const invT = () => qc.invalidateQueries({ queryKey: getListTablesQueryKey() });
  const invR = () => qc.invalidateQueries({ queryKey: getListReservationsQueryKey() });
  const err = (e: unknown) => toast({ title: "Not saved", description: errMsg(e), variant: "destructive" });

  const setRes = (id: number, data: { status?: ReservationUpdateStatus; tableId?: number | null }) =>
    updR.mutate({ id, data }, {
      onSuccess: () => { invR(); invT(); toast({ title: "Booking updated" }); },
      onError: err,
    });

  // Combine existing table sections + default floors + newly added floors
  const floors = useMemo(() => {
    const set = new Set<string>([...DEFAULT_FLOORS, ...customFloors, ...tables.map((t) => t.section)]);
    return Array.from(set).filter(Boolean);
  }, [tables, customFloors]);

  const filteredTables = selectedFloorFilter === "all" ? tables : tables.filter((t) => t.section === selectedFloorFilter);

  // Helper: check if a table is already booked on a given date + timeSlot
  const isTableBookedForSlot = (tableId: number, resDate: string, slot: string, excludeResId?: number) => {
    const active = new Set(["pending", "confirmed", "seated"]);
    return reservations.some(
      (r) =>
        r.id !== excludeResId &&
        active.has(r.status) &&
        r.reservationDate === resDate &&
        r.timeSlot === slot &&
        r.tableId === tableId,
    );
  };

  const handleSaveTable = () => {
    if (!tableModal || !tableModal.name.trim()) return;
    if (tableModal.id) {
      updT.mutate(
        {
          id: tableModal.id,
          data: {
            name: tableModal.name.trim(),
            section: tableModal.section.trim(),
            capacity: Number(tableModal.capacity) || 4,
            waiterName: tableModal.waiterName.trim() || null,
          },
        },
        {
          onSuccess: () => { invT(); setTableModal(null); toast({ title: "Table updated" }); },
          onError: err,
        },
      );
    } else {
      createT.mutate(
        {
          data: {
            branchId,
            name: tableModal.name.trim(),
            section: tableModal.section.trim(),
            capacity: Number(tableModal.capacity) || 4,
            shape: tableModal.shape,
            waiterName: tableModal.waiterName.trim() || null,
          },
        },
        {
          onSuccess: () => { invT(); setTableModal(null); toast({ title: "Table added" }); },
          onError: err,
        },
      );
    }
  };

  const handleAddFloor = () => {
    const name = newFloorName.trim();
    if (!name) return;
    if (floors.some((f) => f.toLowerCase() === name.toLowerCase())) {
      toast({ title: "Already there", description: `There is already a hall called "${name}".`, variant: "destructive" });
      return;
    }
    setCustomFloors((prev) => [...prev, name]);
    setNewFloorName("");
    toast({ title: `${name} added. Now add its tables.` });
  };

  const openEditTable = (t: RestaurantTable) => {
    setTableModal({
      id: t.id,
      name: t.name,
      section: t.section,
      capacity: t.capacity,
      shape: t.shape as TableInputShape,
      waiterName: t.waiterName ?? "",
    });
  };

  return (
    <AdminLayout
      title="Tables and bookings"
      requireBranch
      requiredPermission="reservations.manage"
      actions={
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setLocation("/admin/pos")}
            data-testid="button-go-create-order"
          >
            <UtensilsCrossed className="h-4 w-4 mr-1" /> Take an order
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setTableModal({ name: "", section: floors[0] ?? "Main Hall", capacity: 4, shape: "rectangle", waiterName: "" })}
            data-testid="button-new-table"
          >
            <Plus className="h-4 w-4 mr-1" /> Add table
          </Button>
          <Button
            size="sm"
            onClick={() =>
              setBookingModal({
                customerName: "",
                customerPhone: "",
                bookingType: "Advance Booking",
                reservationDate: date,
                timeSlot: "19:30",
                guestCount: 4,
                tableId: "",
                specialRequest: "",
              })
            }
            data-testid="button-new-booking"
          >
            <Plus className="h-4 w-4 mr-1" /> New booking
          </Button>
        </div>
      }
    >
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">Halls</p>
          <p className="mt-1 font-mono text-2xl font-semibold">{floors.length}</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">Tables</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-primary">{tables.length}</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">Free tables</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-emerald-700">
            {tables.filter((t) => t.status === "available").length}
          </p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">Bookings on {niceDate(date)}</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-amber-700">{reservations.length}</p>
        </div>
      </div>

      {/* Separate Management Tabs */}
      <div className="flex flex-wrap gap-2 mb-4">
        <button
          onClick={() => setTab("floors")}
          className={cn("inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold border transition-colors", tab === "floors" ? "bg-primary text-primary-foreground border-primary" : "bg-card hover:bg-muted")}
        >
          <Layers className="h-3.5 w-3.5" /> Halls ({floors.length})
        </button>
        <button
          onClick={() => setTab("floorplan")}
          className={cn("inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold border transition-colors", tab === "floorplan" ? "bg-primary text-primary-foreground border-primary" : "bg-card hover:bg-muted")}
        >
          <Move className="h-3.5 w-3.5" /> Hall map
        </button>
        <button
          onClick={() => setTab("tables")}
          className={cn("inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold border transition-colors", tab === "tables" ? "bg-primary text-primary-foreground border-primary" : "bg-card hover:bg-muted")}
        >
          <LayoutGrid className="h-3.5 w-3.5" /> Tables ({tables.length})
        </button>
        <button
          onClick={() => setTab("bookings")}
          className={cn("inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold border transition-colors", tab === "bookings" ? "bg-primary text-primary-foreground border-primary" : "bg-card hover:bg-muted")}
        >
          <CalendarCheck className="h-3.5 w-3.5" /> Bookings ({reservations.length})
        </button>
        <button
          onClick={() => setTab("customers")}
          className={cn("inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold border transition-colors", tab === "customers" ? "bg-primary text-primary-foreground border-primary" : "bg-card hover:bg-muted")}
        >
          <UserCheck className="h-3.5 w-3.5" /> Regular guests ({customers.length})
        </button>
        <button
          onClick={() => setTab("reports")}
          className={cn("inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold border transition-colors", tab === "reports" ? "bg-primary text-primary-foreground border-primary" : "bg-card hover:bg-muted")}
        >
          <BarChart3 className="h-3.5 w-3.5" /> History
        </button>
      </div>

      {/* TAB: DRAG & DROP FLOOR PLAN */}
      {tab === "floorplan" && (
        <Panel
          title="Hall map"
          action={<span className="text-xs text-muted-foreground">Drag a table to move it. It saves by itself.</span>}
        >
          <div
            className="relative h-[500px] w-full overflow-auto bg-[radial-gradient(#d6d3cd_1px,transparent_1px)] [background-size:20px_20px] rounded-b-xl border-t"
            onDragOver={(e) => e.preventDefault()}
            onDrop={async (e) => {
              e.preventDefault();
              if (!draggingId) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const posX = Math.max(12, Math.round(e.clientX - rect.left + e.currentTarget.scrollLeft - 55));
              const posY = Math.max(12, Math.round(e.clientY - rect.top + e.currentTarget.scrollTop - 40));
              setDraggingId(null);
              await opsApi.updateTableLayout(draggingId, { posX, posY }).then(() => toast({ title: "Table moved" }), err);
              invT();
            }}
          >
            {tables.map((t, idx) => {
              const ext = t as RestaurantTable & { posX?: number; posY?: number; mergedIntoTableId?: number | null };
              // 40, 40 is where every new table starts. Until someone drags it, it gets its own place in a row.
              const placed = ext.posX != null && ext.posY != null && !(ext.posX === 40 && ext.posY === 40);
              const left = placed ? ext.posX : 30 + (idx % 5) * 145;
              const top = placed ? ext.posY : 30 + Math.floor(idx / 5) * 115;
              return (
                <div
                  key={t.id}
                  draggable
                  onDragStart={() => setDraggingId(t.id)}
                  style={{ left, top }}
                  className={cn(
                    "absolute w-32 rounded-xl border-2 p-2.5 shadow-sm cursor-grab active:cursor-grabbing select-none bg-card transition-shadow hover:shadow-md",
                    t.status === "occupied" ? "border-amber-400 bg-amber-50/90" :
                    t.status === "reserved" ? "border-rose-400 bg-rose-50/90" :
                    t.status === "cleaning" ? "border-sky-400 bg-sky-50/90" :
                    "border-emerald-400 bg-emerald-50/80",
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-xs">{t.name}</span>
                    <span className="text-[10px] font-semibold">{t.capacity} seats</span>
                  </div>
                  <p className="text-[10px] text-muted-foreground truncate">{t.section}</p>
                  <div className="mt-2 flex gap-1">
                    {t.status !== "reserved" && (
                      <button
                        onClick={() => setLocation(`/admin/pos?table=${encodeURIComponent(t.name)}`)}
                        className="flex-1 rounded bg-primary text-primary-foreground text-[10px] font-semibold py-1"
                      >
                        Order
                      </button>
                    )}
                    {t.status === "occupied" && (
                      <button
                        onClick={() => setLocation(`/admin/pos?table=${encodeURIComponent(t.name)}&mode=takeaway`)}
                        className="rounded bg-amber-600 text-white text-[10px] font-semibold px-1.5 py-1"
                        title="Add Takeaway Order"
                      >
                        + Takeaway
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>
      )}

      {/* TAB 1: FLOORS / SECTIONS (Managed Separately) */}
      {tab === "floors" && (
        <div className="space-y-4">
          <Panel title="Add a hall">
            <div className="p-4 flex flex-col sm:flex-row gap-3 sm:items-end">
              <div className="flex-1">
                <Label className="text-xs font-semibold mb-1.5 block">Hall name</Label>
                <Input
                  value={newFloorName}
                  onChange={(e) => setNewFloorName(e.target.value)}
                  placeholder="e.g. Rooftop, Family Hall"
                />
              </div>
              <Button onClick={handleAddFloor} disabled={!newFloorName.trim()}>
                <Plus className="h-4 w-4 mr-1" /> Add hall
              </Button>
            </div>
          </Panel>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {floors.map((floor) => {
              const floorTables = tables.filter((t) => t.section === floor);
              const totalSeats = floorTables.reduce((s, t) => s + t.capacity, 0);
              return (
                <div key={floor} className="rounded-xl border bg-card p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-2xl">{floor}</h3>
                      <span className="rounded-full bg-primary/10 text-primary px-2.5 py-0.5 text-xs font-semibold">
                        {floorTables.length} tables
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      Seats: <strong className="text-foreground">{totalSeats}</strong>
                    </p>
                  </div>
                  <div className="mt-4 pt-3 border-t flex items-center justify-between gap-2">
                    <button
                      onClick={() => { setSelectedFloorFilter(floor); setTab("tables"); }}
                      className="text-xs font-semibold text-primary hover:underline"
                    >
                      See tables →
                    </button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setTableModal({ name: "", section: floor, capacity: 4, shape: "rectangle", waiterName: "" })}
                    >
                      <Plus className="h-3.5 w-3.5 mr-1" /> Add table here
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: TABLES MANAGEMENT (Full CRUD, Proper Alignment, Add Extra Tables Separately) */}
      {tab === "tables" && (
        <Panel
          title="All tables"
          action={
            <div className="flex items-center gap-2">
              <Label className="text-xs text-muted-foreground">Hall</Label>
              <select
                value={selectedFloorFilter}
                onChange={(e) => setSelectedFloorFilter(e.target.value)}
                className="h-8 rounded-md border bg-background px-2 text-xs font-medium"
              >
                <option value="all">All halls ({tables.length})</option>
                {floors.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </div>
          }
        >
          {tl ? (
            <div className="p-6"><Skeleton className="h-44" /></div>
          ) : filteredTables.length === 0 ? (
            <div className="p-10 text-center text-muted-foreground text-sm">
              No tables in this floor yet. Click <strong>Add table</strong> above to add one.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/50 text-muted-foreground border-b">
                  <tr>
                    <th className="px-4 py-3">Table</th>
                    <th className="px-4 py-3">Hall</th>
                    <th className="px-4 py-3">Seats</th>
                    <th className="px-4 py-3">Shape</th>
                    <th className="px-4 py-3">Waiter</th>
                    <th className="px-4 py-3">Now</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredTables.map((t) => (
                    <tr key={t.id} className="hover:bg-muted/30" data-testid={`table-${t.id}`}>
                      <td className="px-4 py-3 font-bold text-sm">{t.name}</td>
                      <td className="px-4 py-3">{t.section}</td>
                      <td className="px-4 py-3 font-mono">
                        <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5 text-primary" /> {t.capacity} seats</span>
                      </td>
                      <td className="px-4 py-3 capitalize">{t.shape}</td>
                      <td className="px-4 py-3 text-muted-foreground">{t.waiterName || "—"}</td>
                      <td className="px-4 py-3">
                        <select
                          aria-label={`Table ${t.name} now`}
                          value={t.status}
                          onChange={(e) => updT.mutate({ id: t.id, data: { status: e.target.value as RestaurantTableStatus } }, { onSuccess: invT, onError: err })}
                          className={cn("h-7 rounded-md border px-2 text-xs font-medium", STATUS_TONE[t.status])}
                          data-testid={`select-table-status-${t.id}`}
                        >
                          {TSTAT.map((s) => <option key={s} value={s}>{label(s)}</option>)}
                        </select>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {t.status === "reserved" ? (
                            <span className="rounded-md bg-rose-50 border border-rose-200 text-rose-700 px-2 py-1 text-[11px] font-semibold">
                              Booked
                            </span>
                          ) : (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-[11px] border-primary/40 text-primary hover:bg-primary hover:text-primary-foreground"
                                onClick={() => setLocation(`/admin/pos?table=${encodeURIComponent(t.name)}`)}
                                data-testid={`button-table-order-${t.id}`}
                              >
                                <UtensilsCrossed className="h-3 w-3 mr-1" /> Take order
                              </Button>
                              {t.status === "occupied" && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-[11px] border-amber-400 text-amber-800 hover:bg-amber-50"
                                  onClick={() => setLocation(`/admin/pos?table=${encodeURIComponent(t.name)}&mode=takeaway`)}
                                  title="New takeaway order for this table"
                                >
                                  <ShoppingBag className="h-3 w-3 mr-1" /> + Takeaway
                                </Button>
                              )}
                            </>
                          )}
                          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => { setTransferModal({ table: t, mode: "transfer" }); setTargetTableId(""); }} title="Move guests to another table">
                            <ArrowRightLeft className="h-3.5 w-3.5" />
                          </Button>
                          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => { setTransferModal({ table: t, mode: "merge" }); setTargetTableId(""); }} title="Join with another table">
                            <GitMerge className="h-3.5 w-3.5" />
                          </Button>
                          {(t as RestaurantTable & { mergedIntoTableId?: number | null }).mergedIntoTableId && (
                            <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={async () => { try { await opsApi.splitTable(t.id); invT(); toast({ title: `${t.name} is separate again` }); } catch (e) { err(e); } }}>
                              <Split className="h-3 w-3 mr-1" /> Separate
                            </Button>
                          )}
                          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => openEditTable(t)} title="Edit table">
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-destructive"
                            onClick={() => confirm(`Delete table ${t.name}?`) && delT.mutate(t.id)}
                            title="Delete table"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}

      {/* TAB 3: TABLE BOOKINGS (With Double-Booking Prevention) */}
      {tab === "bookings" && (
        <Panel
          title="Bookings"
          action={
            <div className="flex flex-wrap gap-2 items-center">
              <Field label="Day"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-8 w-36 text-xs" data-testid="filter-res-date" /></Field>
              <Field label="Kind"><select value={bookingTypeFilter} onChange={(e) => setBookingTypeFilter(e.target.value)} className="block h-8 rounded-md border bg-card px-2 text-xs">
                <option value="">All kinds</option>
                {BOOKING_TYPES.map((bt) => (
                  <option key={bt} value={bt}>{bt}</option>
                ))}
              </select></Field>
              <Field label="Status"><select value={status} onChange={(e) => setStatus(e.target.value)} className="block h-8 rounded-md border bg-card px-2 text-xs">
                <option value="">All</option>
                {["pending", "confirmed", "seated", "completed", "cancelled", "no_show"].map((s) => (
                  <option key={s} value={s}>{label(s)}</option>
                ))}
              </select></Field>
            </div>
          }
        >
          <div className="divide-y">
            {rl && <Skeleton className="h-40 m-4" />}
            {!rl && reservations.filter((r) => !bookingTypeFilter || (r.seatingPreference ?? "Advance Booking") === bookingTypeFilter).length === 0 && (
              <p className="p-10 text-center text-muted-foreground text-sm">No bookings on {niceDate(date)}.</p>
            )}
            {reservations
              .filter((r) => !bookingTypeFilter || (r.seatingPreference ?? "Advance Booking") === bookingTypeFilter)
              .map((r) => {
                const bType = r.seatingPreference || "Advance Booking";
                const bTone = BOOKING_TYPE_BADGE[bType] ?? "bg-muted text-foreground border-border";
                return (
              <div key={r.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3" data-testid={`row-res-${r.id}`}>
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-bold text-primary">{clock(r.timeSlot)}</span>
                    <span className="font-semibold text-sm">{r.customerName}</span>
                    <span className="text-xs text-muted-foreground">({r.guestCount} guests)</span>
                    <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold", bTone)}>
                      {bType}
                    </span>
                    <Pill value={r.status} />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {r.customerPhone ? r.customerPhone : "No phone"} · Ref <span className="font-mono">{r.reservationCode}</span>
                    {r.tableName ? ` · Table ${r.tableName}` : " · No table yet"}
                  </p>
                  {r.specialRequest && <p className="text-xs italic text-muted-foreground">Note: {r.specialRequest}</p>}
                </div>

                <div className="flex flex-wrap gap-1.5 items-end">
                  <Field label="Table"><select
                    value={r.tableId ?? ""}
                    onChange={(e) => setRes(r.id, { tableId: e.target.value ? Number(e.target.value) : null })}
                    className="block h-8 rounded-md border bg-background text-xs px-2 font-medium"
                    data-testid={`select-assign-table-${r.id}`}
                  >
                    <option value="">Choose a table...</option>
                    {tables.map((t) => {
                      const booked = isTableBookedForSlot(t.id, r.reservationDate, r.timeSlot, r.id);
                      return (
                        <option key={t.id} value={t.id} disabled={booked}>
                          {t.name} · {t.section} ({t.capacity} seats){booked ? " — ALREADY BOOKED" : ""}
                        </option>
                      );
                    })}
                  </select></Field>
                  {r.status === "pending" && <Button size="sm" className="h-8 text-xs" onClick={() => setRes(r.id, { status: "confirmed" })}>Accept</Button>}
                  {["pending", "confirmed"].includes(r.status) && <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => setRes(r.id, { status: "seated" })}>Guests are here</Button>}
                  {r.status === "seated" && (
                    <Button
                      size="sm"
                      className="h-8 text-xs bg-emerald-700 hover:bg-emerald-800 text-white"
                      onClick={() => {
                        const qs = new URLSearchParams();
                        if (r.tableName) qs.set("table", r.tableName);
                        if (r.customerName) qs.set("guest", r.customerName);
                        if (r.customerPhone) qs.set("phone", r.customerPhone);
                        setLocation(`/admin/pos?${qs.toString()}`);
                      }}
                    >
                      <UtensilsCrossed className="h-3.5 w-3.5 mr-1" /> Take an order
                    </Button>
                  )}
                  {r.status === "seated" && <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => setRes(r.id, { status: "completed" })}>Finished</Button>}
                  {!["cancelled", "completed"].includes(r.status) && (
                    <Button size="sm" variant="ghost" className="h-8 text-xs text-destructive" onClick={() => setRes(r.id, { status: "cancelled" })}>Cancel</Button>
                  )}
                  <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive" onClick={() => confirm(`Delete booking ${r.reservationCode}?`) && delR.mutate(r.id)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
                );
              })}
          </div>
        </Panel>
      )}

      {/* TAB: CUSTOMERS */}
      {tab === "customers" && (
        <Panel
          title={`Regular guests (${customers.length})`}
          action={<Button size="sm" onClick={() => setCustModal(true)}><Plus className="h-4 w-4 mr-1" /> Add guest</Button>}
        >
          <div className="divide-y">
            {customers.length === 0 && (
              <p className="p-8 text-center text-sm text-muted-foreground">No regular guests yet. Add a guest to remember what they like.</p>
            )}
            {customers.map((c) => (
              <div key={c.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                <div>
                  <p className="font-semibold">{c.name} <span className="font-mono text-xs text-muted-foreground ml-2">{c.phone}</span></p>
                  <p className="text-xs text-muted-foreground">
                    {c.preferences ? `Likes: ${c.preferences}` : "Nothing noted"}{c.notes ? ` · ${c.notes}` : ""}
                  </p>
                </div>
                <div className="text-xs text-right">
                  <span className="rounded-full bg-secondary px-2.5 py-1 font-medium">{c.totalVisits} visits · {c.totalOrders} orders</span>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {/* TAB: REPORTS & TABLE HISTORY */}
      {tab === "reports" && (
        <div className="grid lg:grid-cols-2 gap-4">
          <Panel title="Bookings so far">
            <div className="p-5 space-y-3 text-sm">
              {["pending", "confirmed", "seated", "completed", "cancelled", "no_show"].map((st) => {
                const count = reservations.filter((r) => r.status === st).length;
                return (
                  <div key={st} className="flex items-center justify-between border-b pb-2">
                    <span className="capitalize font-medium">{label(st)}</span>
                    <span className="font-mono font-bold">{count}</span>
                  </div>
                );
              })}
            </div>
          </Panel>
          <Panel title="What happened at the tables">
            <div className="divide-y max-h-96 overflow-y-auto">
              {(floorsData?.history ?? []).length === 0 && (
                <p className="p-6 text-center text-sm text-muted-foreground">Nothing yet.</p>
              )}
              {(floorsData?.history ?? []).map((h) => (
                <div key={h.id} className="px-4 py-2.5 text-xs flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-bold mr-1.5">{h.tableName}</span>
                    <span className="capitalize font-semibold text-primary">{h.action}</span>
                    {h.details && <span className="text-muted-foreground ml-1.5">— {h.details}</span>}
                  </div>
                  <span className="text-[11px] text-muted-foreground shrink-0">{niceTime(h.createdAt)}</span>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      )}

      {/* Transfer / Merge Table Dialog */}
      <Dialog open={!!transferModal} onOpenChange={(v) => !v && setTransferModal(null)}>
        <DialogContent className="bg-card max-w-sm">
          <DialogTitle>
            {transferModal?.mode === "transfer" ? `Move guests from ${transferModal.table.name}` : `Join ${transferModal?.table.name} with another table`}
          </DialogTitle>
          {transferModal && (
            <div className="space-y-3 pt-2">
              <Label className="text-xs block">Which table?</Label>
              <select
                value={targetTableId}
                onChange={(e) => setTargetTableId(e.target.value)}
                className="w-full h-9 rounded-md border bg-background px-3 text-sm"
              >
                <option value="">Choose a table...</option>
                {tables
                  .filter((x) => x.id !== transferModal.table.id && (transferModal.mode === "merge" || x.status === "available"))
                  .map((x) => (
                    <option key={x.id} value={x.id}>{x.name} ({x.section} · {x.capacity} seats · {label(x.status)})</option>
                  ))}
              </select>
              <Button
                className="w-full"
                disabled={!targetTableId}
                onClick={async () => {
                  try {
                    if (transferModal.mode === "transfer") {
                      await opsApi.transferTable(transferModal.table.id, Number(targetTableId));
                      toast({ title: `Guests moved from ${transferModal.table.name}` });
                    } else {
                      await opsApi.mergeTable(transferModal.table.id, Number(targetTableId));
                      toast({ title: `${transferModal.table.name} joined` });
                    }
                    setTransferModal(null);
                    invT();
                    qc.invalidateQueries({ queryKey: ["floors", branchId] });
                  } catch (e) {
                    toast({ title: "Not saved", description: errMsg(e), variant: "destructive" });
                  }
                }}
              >
                Accept {transferModal.mode === "transfer" ? "Transfer" : "Merge"}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Add Customer Dialog */}
      <Dialog open={custModal} onOpenChange={setCustModal}>
        <DialogContent className="bg-card max-w-md">
          <DialogTitle>New regular guest</DialogTitle>
          <div className="space-y-3 pt-2">
            <div><Label className="text-xs mb-1 block">Name *</Label><Input value={custForm.name} onChange={(e) => setCustForm({ ...custForm, name: e.target.value })} /></div>
            <div><Label className="text-xs mb-1 block">Phone *</Label><Input value={custForm.phone} onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })} /></div>
            <div><Label className="text-xs mb-1 block">Likes</Label><Input value={custForm.preferences} onChange={(e) => setCustForm({ ...custForm, preferences: e.target.value })} placeholder="e.g. Corner booth, medium spice" /></div>
            <div><Label className="text-xs mb-1 block">Notes</Label><Input value={custForm.notes} onChange={(e) => setCustForm({ ...custForm, notes: e.target.value })} /></div>
            <Button
              className="w-full"
              disabled={!custForm.name.trim() || !custForm.phone.trim()}
              onClick={async () => {
                try { await opsApi.createCustomer({ ...custForm, branchId }); } catch (e) { err(e); return; }
                qc.invalidateQueries({ queryKey: ["customers", branchId] });
                setCustModal(false);
                setCustForm({ name: "", phone: "", email: "", preferences: "", notes: "" });
                toast({ title: "Guest saved" });
              }}
            >
              {!custForm.name.trim() ? "Type the name" : !custForm.phone.trim() ? "Type the phone" : "Save guest"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Add / Edit Table Modal (Every field clearly labeled) */}
      <Dialog open={!!tableModal} onOpenChange={(v) => !v && setTableModal(null)}>
        <DialogContent className="bg-card">
          <DialogTitle>{tableModal?.id ? `Edit Table ${tableModal.name}` : "Add table"}</DialogTitle>
          {tableModal && (
            <div className="space-y-3 pt-2">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="mb-1 block">Table name *</Label>
                  <Input
                    value={tableModal.name}
                    onChange={(e) => setTableModal({ ...tableModal, name: e.target.value })}
                    placeholder="e.g. T-15 or Extra-01"
                    data-testid="input-table-name"
                  />
                </div>
                <div>
                  <Label className="mb-1 block">Hall *</Label>
                  <select
                    value={tableModal.section}
                    onChange={(e) => setTableModal({ ...tableModal, section: e.target.value })}
                    className="h-10 w-full rounded-md border bg-background px-2 text-sm"
                  >
                    {floors.map((f) => <option key={f} value={f}>{f}</option>)}
                  </select>
                </div>
                <div>
                  <Label className="mb-1 block">How many seats *</Label>
                  <Input
                    type="number"
                    min={1}
                    max={30}
                    value={tableModal.capacity}
                    onChange={(e) => setTableModal({ ...tableModal, capacity: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <Label className="mb-1 block">Shape</Label>
                  <select
                    value={tableModal.shape}
                    onChange={(e) => setTableModal({ ...tableModal, shape: e.target.value as TableInputShape })}
                    className="h-10 w-full rounded-md border bg-background px-2 text-sm"
                  >
                    <option value="round">Round</option>
                    <option value="square">Square</option>
                    <option value="rectangle">Rectangle</option>
                  </select>
                </div>
                <div className="col-span-2">
                  <Label className="mb-1 block">Waiter (optional)</Label>
                  <Input
                    value={tableModal.waiterName}
                    onChange={(e) => setTableModal({ ...tableModal, waiterName: e.target.value })}
                    placeholder="e.g. Ali Raza"
                  />
                </div>
              </div>
              <Button
                className="w-full"
                disabled={!tableModal.name.trim() || createT.isPending || updT.isPending}
                onClick={handleSaveTable}
                data-testid="button-save-table"
              >
                {tableModal.id ? "Save" : tableModal.name.trim() ? "Add table" : "Type the table name"}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Manual Booking Modal (With Available-Only Table Selector) */}
      <Dialog open={!!bookingModal} onOpenChange={(v) => !v && setBookingModal(null)}>
        <DialogContent className="bg-card">
          <DialogTitle>New booking</DialogTitle>
          {bookingModal && (
            <div className="space-y-3 pt-2">
              <div>
                <Label className="mb-1.5 block">Kind of booking *</Label>
                <div className="grid grid-cols-3 gap-2">
                  {BOOKING_TYPES.map((bt) => (
                    <button
                      key={bt}
                      type="button"
                      onClick={() => setBookingModal({ ...bookingModal, bookingType: bt })}
                      className={cn(
                        "rounded-lg border px-2 py-2 text-xs font-semibold transition-colors",
                        bookingModal.bookingType === bt
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-background hover:bg-muted",
                      )}
                      data-testid={`btn-booking-type-${bt.toLowerCase().replace(/\s+/g, "-")}`}
                    >
                      {bt}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="mb-1 block">Guest name *</Label>
                  <Input value={bookingModal.customerName} onChange={(e) => setBookingModal({ ...bookingModal, customerName: e.target.value })} placeholder="e.g. Ahmed Khan" data-testid="input-booking-name" />
                </div>
                <div>
                  <Label className="mb-1 block">Phone (optional)</Label>
                  <Input value={bookingModal.customerPhone} onChange={(e) => setBookingModal({ ...bookingModal, customerPhone: e.target.value })} placeholder="Optional — +92 300 1234567" />
                </div>
                <div>
                  <Label className="mb-1 block">Date *</Label>
                  <Input type="date" value={bookingModal.reservationDate} onChange={(e) => setBookingModal({ ...bookingModal, reservationDate: e.target.value })} />
                </div>
                <div>
                  <Label className="mb-1 block">Time *</Label>
                  <Input type="time" value={bookingModal.timeSlot} onChange={(e) => setBookingModal({ ...bookingModal, timeSlot: e.target.value })} />
                </div>
                <div>
                  <Label className="mb-1 block">How many guests *</Label>
                  <Input type="number" min={1} value={bookingModal.guestCount} onChange={(e) => setBookingModal({ ...bookingModal, guestCount: Number(e.target.value) })} />
                </div>
                <div>
                  <Label className="mb-1 block">Table (booked tables cannot be chosen)</Label>
                  <select
                    value={bookingModal.tableId}
                    onChange={(e) => setBookingModal({ ...bookingModal, tableId: e.target.value })}
                    className="h-10 w-full rounded-md border bg-background px-2 text-xs"
                  >
                    <option value="">Choose later</option>
                    {tables.map((t) => {
                      const booked = isTableBookedForSlot(t.id, bookingModal.reservationDate, bookingModal.timeSlot);
                      return (
                        <option key={t.id} value={t.id} disabled={booked}>
                          {t.name} ({t.section} · {t.capacity}p){booked ? " — BOOKED" : ""}
                        </option>
                      );
                    })}
                  </select>
                </div>
                <div className="col-span-2">
                  <Label className="mb-1 block">Note (optional)</Label>
                  <Input value={bookingModal.specialRequest} onChange={(e) => setBookingModal({ ...bookingModal, specialRequest: e.target.value })} placeholder="e.g. Birthday table, baby chair" />
                </div>
              </div>
              <Button
                className="w-full"
                disabled={!bookingModal.customerName.trim() || createR.isPending}
                onClick={() =>
                  createR.mutate(
                    {
                      data: {
                        branchId,
                        customerName: bookingModal.customerName.trim(),
                        customerPhone: bookingModal.customerPhone.trim(),
                        bookingType: bookingModal.bookingType,
                        seatingPreference: bookingModal.bookingType,
                        reservationDate: bookingModal.reservationDate,
                        timeSlot: bookingModal.timeSlot,
                        guestCount: Number(bookingModal.guestCount) || 2,
                        specialRequest: bookingModal.specialRequest || null,
                        ...(bookingModal.tableId ? { tableId: Number(bookingModal.tableId) } : {}),
                      } as never,
                    },
                    {
                      onSuccess: () => { invR(); invT(); setBookingModal(null); toast({ title: "Booking saved" }); },
                      onError: err,
                    },
                  )
                }
                data-testid="button-save-booking"
              >
                {bookingModal.customerName.trim() ? "Save booking" : "Type the guest name"}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}
