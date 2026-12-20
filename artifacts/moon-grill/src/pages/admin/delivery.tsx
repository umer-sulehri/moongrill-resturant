import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Bike, MapPin, PackageCheck, Wallet, BarChart3, Plus, Trash2, CheckCircle2, XCircle } from "lucide-react";
import { AdminLayout, Panel } from "@/components/admin-layout";
import { Pill } from "@/components/pill";
import { Link } from "wouter";
import { useStaff } from "@/lib/staff";
import { useAdminScope } from "@/lib/store";
import { opsApi, type DeliveryRider } from "@/lib/ops-api";
import { METHOD_LABEL, niceTime, pkr, errMsg, label, orderLabel, advancePaid } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { Field } from "@/components/field";
import { cn } from "@/lib/utils";

const ORDER_FILTERS = [
  { id: "all", label: "All" },
  { id: "new", label: "New" },
  { id: "confirmed", label: "Accepted" },
  { id: "preparing", label: "Cooking" },
  { id: "ready_for_dispatch", label: "Ready to go" },
  { id: "out_for_delivery", label: "On the way" },
  { id: "delivered", label: "Delivered" },
  { id: "failed", label: "Not delivered" },
];

export default function DeliveryPage() {
  const { can } = useStaff();
  const { scope } = useAdminScope();
  const branchId = scope ?? undefined;
  const qc = useQueryClient();
  const { toast } = useToast();
  const [orderFilter, setOrderFilter] = useState("all");
  const [riderModal, setRiderModal] = useState<Partial<DeliveryRider> | null>(null);
  const [handoverRiderId, setHandoverRiderId] = useState<number>(0);
  const [handedOverAmount, setHandedOverAmount] = useState<string>("");
  const [handoverNotes, setHandoverNotes] = useState("");

  const { data } = useQuery({
    queryKey: ["delivery", branchId],
    queryFn: () => opsApi.getDeliveryDashboard(branchId),
    refetchInterval: 15000,
  });

  const orders = data?.orders ?? [];
  const riders = data?.riders ?? [];
  const zones = data?.zones ?? [];
  const handovers = data?.handovers ?? [];
  const summary = data?.summary ?? {};

  const inv = () => qc.invalidateQueries({ queryKey: ["delivery"] });

  const updOrder = useMutation({
    mutationFn: ({ id, body }: { id: number; body: Record<string, unknown> }) => opsApi.updateDeliveryOrder(id, body),
    onSuccess: () => { inv(); toast({ title: "Delivery updated" }); },
    onError: (e) => toast({ title: "Not saved", description: errMsg(e), variant: "destructive" }),
  });

  const saveRider = useMutation({
    mutationFn: (r: Partial<DeliveryRider>) =>
      r.id ? opsApi.updateRider(r.id, r) : opsApi.createRider({ ...r, branchId: branchId ?? 1 }),
    onSuccess: () => { inv(); setRiderModal(null); toast({ title: "Rider saved" }); },
    onError: (e) => toast({ title: "Not saved", description: errMsg(e), variant: "destructive" }),
  });

  const recordHandover = useMutation({
    mutationFn: (body: { riderId: number; orderIds: number[]; expectedAmount: number; handedOverAmount: number; notes?: string }) =>
      opsApi.recordHandover(body),
    onSuccess: () => { inv(); setHandoverRiderId(0); setHandedOverAmount(""); setHandoverNotes(""); toast({ title: "Cash received" }); },
    onError: (e) => toast({ title: "Not saved", description: errMsg(e), variant: "destructive" }),
  });

  const normStatus = (o: Record<string, any>) => {
    if (o.status === "pending") return "new";
    if (o.status === "accepted") return "confirmed";
    if (o.status === "preparing") return "preparing";
    if (o.status === "ready") return "ready_for_dispatch";
    if (o.status === "dispatched") return "out_for_delivery";
    if (o.status === "completed") return "delivered";
    if (o.status === "cancelled") return "failed";
    return "new";
  };

  const filteredOrders = useMemo(
    () => orders.filter((o) => orderFilter === "all" || normStatus(o) === orderFilter),
    [orders, orderFilter],
  );

  const riderPendingCod = useMemo(() => {
    if (!handoverRiderId) return { orderIds: [] as number[], expected: 0 };
    const matching = orders.filter(
      (o) => o.deliveryRiderId === handoverRiderId && o.paymentMethod === "cod" && o.status === "completed" && !o.codHandedOver,
    );
    return {
      orderIds: matching.map((o) => o.id),
      expected: matching.reduce((s, o) => s + Number(o.grandTotal || 0) - advancePaid(o), 0),
    };
  }, [orders, handoverRiderId]);

  return (
    <AdminLayout title="Delivery">
      <Tabs defaultValue="dashboard">
        <TabsList className="mb-4 bg-card border flex-wrap h-auto">
          <TabsTrigger value="dashboard">Today</TabsTrigger>
          <TabsTrigger value="orders">Deliveries ({orders.length})</TabsTrigger>
          <TabsTrigger value="riders">Riders ({riders.length})</TabsTrigger>
          <TabsTrigger value="zones">Areas ({zones.length})</TabsTrigger>
          <TabsTrigger value="cash">Cash from riders</TabsTrigger>
          <TabsTrigger value="reports">Reports</TabsTrigger>
        </TabsList>

        {/* 1. DELIVERY DASHBOARD */}
        <TabsContent value="dashboard" className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: "Deliveries today", val: summary.totalToday ?? 0, cls: "" },
              { label: "New", val: summary.pending ?? 0, cls: "text-amber-700" },
              { label: "Cooking", val: summary.preparing ?? 0, cls: "text-sky-700" },
              { label: "Riders working", val: summary.activeRiders ?? 0, cls: "text-emerald-700" },
              { label: "Delivered", val: summary.completed ?? 0, cls: "text-emerald-700" },
              { label: "Not delivered", val: summary.failed ?? 0, cls: "text-rose-700" },
            ].map((k) => (
              <div key={k.label} className="rounded-xl border bg-card p-4">
                <p className="text-xs text-muted-foreground">{k.label}</p>
                <p className={cn("font-mono text-2xl font-bold mt-1", k.cls)}>{k.val}</p>
              </div>
            ))}
          </div>
          <div className="grid lg:grid-cols-2 gap-4">
            <Panel title="Deliveries to send now">
              <div className="divide-y">
                {orders.filter((o) => !["completed", "cancelled"].includes(o.status)).slice(0, 8).map((o) => (
                  <div key={o.id} className="px-4 py-3 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-mono font-bold">{orderLabel(o as Parameters<typeof orderLabel>[0])} · {o.customerName}</p>
                      <p className="text-muted-foreground">{o.deliveryZone || "No zone"} · {o.deliveryAddress || "No address"}</p>
                    </div>
                    <div className="text-right">
                      <Pill value={normStatus(o)} />
                      <p className="font-mono mt-1">{pkr(o.grandTotal)}</p>
                    </div>
                  </div>
                ))}
                {orders.filter((o) => !["completed", "cancelled"].includes(o.status)).length === 0 && (
                  <p className="p-6 text-center text-sm text-muted-foreground">No deliveries waiting.</p>
                )}
              </div>
            </Panel>
            <Panel title="Delivery money">
              <div className="p-5 space-y-3 text-sm">
                <div className="flex justify-between border-b pb-2">
                  <span className="text-muted-foreground">Cash still with riders</span>
                  <span className="font-mono font-bold text-amber-700">{pkr(summary.codOutstanding ?? 0)}</span>
                </div>
                <div className="flex justify-between border-b pb-2">
                  <span className="text-muted-foreground">Delivery fees received</span>
                  <span className="font-mono font-bold text-emerald-700">{pkr(summary.totalFeesCollected ?? 0)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">On the way now</span>
                  <span className="font-mono font-bold">{summary.outForDelivery ?? 0}</span>
                </div>
              </div>
            </Panel>
          </div>
        </TabsContent>

        {/* 2. DELIVERY ORDERS */}
        <TabsContent value="orders" className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {ORDER_FILTERS.map((f) => (
              <button
                key={f.id}
                onClick={() => setOrderFilter(f.id)}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-semibold border",
                  orderFilter === f.id ? "bg-foreground text-background border-foreground" : "bg-card hover:bg-muted",
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
          <Panel title={`Deliveries (${filteredOrders.length})`}>
            <div className="divide-y">
              {filteredOrders.length === 0 && (
                <p className="p-8 text-center text-sm text-muted-foreground">No deliveries here.</p>
              )}
              {filteredOrders.map((o) => {
                const st = normStatus(o);
                return (
                  <div key={o.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="space-y-0.5 min-w-[240px]">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm">{orderLabel(o as Parameters<typeof orderLabel>[0])}</span>
                        <Pill value={st} />
                        <span className="rounded bg-secondary px-1.5 py-0.5 font-semibold">{METHOD_LABEL[o.paymentMethod] ?? o.paymentMethod}</span>
                      </div>
                      <p className="font-medium">{o.customerName} · {o.customerPhone}</p>
                      <p className="text-muted-foreground">{o.deliveryZone ? `[${o.deliveryZone}] ` : ""}{o.deliveryAddress}</p>
                    </div>
                    <div className="flex flex-wrap items-end gap-2">
                      <Field label="Rider"><select
                        value={o.deliveryRiderId || ""}
                        onChange={(e) => {
                          const rid = Number(e.target.value);
                          const r = riders.find((x) => x.id === rid);
                          updOrder.mutate({ id: o.id, body: { deliveryRiderId: rid || null, deliveryRiderName: r?.name || null } });
                        }}
                        className="h-8 rounded-md border bg-background px-2 text-xs"
                      >
                        <option value="">Choose a rider...</option>
                        {riders.map((r) => <option key={r.id} value={r.id}>{r.name} ({({ available: "free", on_delivery: "on the way", off_duty: "not working" } as Record<string, string>)[r.status] ?? r.status})</option>)}
                      </select></Field>
                      {st === "new" && <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => updOrder.mutate({ id: o.id, body: { deliveryStatus: "confirmed" } })}>Accept</Button>}
                      {st === "confirmed" && <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => updOrder.mutate({ id: o.id, body: { deliveryStatus: "preparing" } })}>Cooking</Button>}
                      {st === "preparing" && <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => updOrder.mutate({ id: o.id, body: { deliveryStatus: "ready_for_dispatch" } })}>Ready</Button>}
                      {(st === "ready_for_dispatch" || st === "confirmed") && (
                        <Button size="sm" className="h-8 text-xs" onClick={() => updOrder.mutate({ id: o.id, body: { deliveryStatus: "out_for_delivery" } })}>
                          <Bike className="h-3.5 w-3.5 mr-1" /> Send
                        </Button>
                      )}
                      {st === "out_for_delivery" && (
                        <>
                          <Button size="sm" className="h-8 text-xs bg-emerald-700 hover:bg-emerald-800" onClick={() => updOrder.mutate({ id: o.id, body: { deliveryStatus: "delivered", codCollected: o.paymentMethod === "cod" } })}>
                            <CheckCircle2 className="h-3.5 w-3.5 mr-1" /> Delivered
                          </Button>
                          <Button size="sm" variant="destructive" className="h-8 text-xs" onClick={() => updOrder.mutate({ id: o.id, body: { deliveryStatus: "failed", deliveryFailureReason: "Customer unreachable" } })}>
                            <XCircle className="h-3.5 w-3.5 mr-1" /> Not saved
                          </Button>
                        </>
                      )}
                      <span className="ml-2 text-right font-mono font-bold text-sm">{pkr(o.grandTotal)}{o.paymentMethod === "cod" && advancePaid(o) > 0 && <span className="block font-sans text-xs font-normal">Rider collects {pkr(o.grandTotal - advancePaid(o))}</span>}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </Panel>
        </TabsContent>

        {/* 3. RIDER MANAGEMENT */}
        <TabsContent value="riders">
          <Panel
            title={`Riders (${riders.length})`}
            action={<Button size="sm" onClick={() => setRiderModal({ vehicleType: "Bike", status: "available", earningsPerDelivery: 150 })}><Plus className="h-4 w-4 mr-1" /> Add Rider</Button>}
          >
            <div className="divide-y">
              {riders.map((r) => {
                const deliveredCount = orders.filter((o) => o.deliveryRiderId === r.id && (o.status === "completed" || o.deliveryStatus === "delivered")).length;
                return (
                  <div key={r.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                    <div>
                      <p className="font-semibold">{r.name} <span className="text-xs font-mono text-muted-foreground ml-2">{r.phone}</span></p>
                      <p className="text-xs text-muted-foreground">
                        {r.vehicleType} {r.vehicleNumber || ""} · Shift: {r.shiftStart} – {r.shiftEnd} · Delivered: <strong>{deliveredCount}</strong> · Earnings: <strong>{pkr(deliveredCount * r.earningsPerDelivery)}</strong>
                      </p>
                    </div>
                    <div className="flex items-end gap-2">
                      <Field label="Now"><select
                        value={r.status}
                        onChange={(e) => saveRider.mutate({ id: r.id, status: e.target.value })}
                        className="h-8 rounded-md border bg-background px-2 text-xs font-medium"
                      >
                        <option value="available">Free</option>
                        <option value="on_delivery">On the way</option>
                        <option value="off_duty">Not working</option>
                      </select></Field>
                      <Button size="icon" variant="ghost" className="text-destructive" onClick={async () => { await opsApi.deleteRider(r.id); inv(); }}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </Panel>
        </TabsContent>

        {/* 4. DELIVERY ZONES */}
        <TabsContent value="zones">
          <Panel
            title={`Delivery areas (${zones.length})`}
            action={can("branches.manage") ? <Link href="/admin/branches" className="text-sm font-medium text-primary hover:underline">Change in Branches</Link> : <span className="text-xs text-muted-foreground">The owner can change these in Branches</span>}
          >
            <div className="divide-y">
              {zones.map((z) => (
                <div key={z.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                  <div>
                    <p className="font-semibold flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-primary" />{z.name}</p>
                    <p className="text-xs text-muted-foreground">{z.branchName}</p>
                  </div>
                  <div className="flex items-center gap-4 text-xs">
                    <span>Fee: <strong className="font-mono">{pkr(z.deliveryFee)}</strong></span>
                    <span>Smallest order: <strong className="font-mono">{pkr(z.minOrderAmount)}</strong></span>
                    <span>Time: <strong>{z.estimatedMinutes}m</strong></span>
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </TabsContent>

        {/* 5. CASH & COD HANDOVER */}
        <TabsContent value="cash" className="grid lg:grid-cols-2 gap-4">
          <Panel title="Take cash from a rider">
            <div className="p-5 space-y-3 text-sm">
              <div>
                <Label className="text-xs mb-1 block">Rider</Label>
                <select
                  value={handoverRiderId}
                  onChange={(e) => {
                    const id = Number(e.target.value);
                    setHandoverRiderId(id);
                  }}
                  className="w-full h-9 rounded-md border bg-background px-3 text-sm"
                >
                  <option value={0}>Choose a rider...</option>
                  {riders.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </div>
              {handoverRiderId > 0 && (
                <div className="rounded-lg bg-secondary/50 p-3 text-xs space-y-1">
                  <p>Delivered cash orders: <strong>{riderPendingCod.orderIds.length}</strong></p>
                  <p>Cash to collect: <strong className="font-mono text-primary">{pkr(riderPendingCod.expected)}</strong></p>
                </div>
              )}
              <div>
                <Label className="text-xs mb-1 block">Cash you received (Rs.)</Label>
                <Input type="number" value={handedOverAmount} onChange={(e) => setHandedOverAmount(e.target.value)} placeholder="0" />
              </div>
              <div>
                <Label className="text-xs mb-1 block">Note</Label>
                <Input value={handoverNotes} onChange={(e) => setHandoverNotes(e.target.value)} placeholder="If the cash is short or extra, write why" />
              </div>
              <Button
                className="w-full"
                disabled={!handoverRiderId || !riderPendingCod.orderIds.length || !handedOverAmount || recordHandover.isPending}
                onClick={() =>
                  recordHandover.mutate({
                    riderId: handoverRiderId,
                    orderIds: riderPendingCod.orderIds,
                    expectedAmount: riderPendingCod.expected,
                    handedOverAmount: Number(handedOverAmount),
                    notes: handoverNotes || undefined,
                  })
                }
              >
                <Wallet className="h-4 w-4 mr-1.5" /> {!handoverRiderId ? "Choose a rider" : !riderPendingCod.orderIds.length ? "No cash to collect" : !handedOverAmount ? "Type the cash received" : "Save"}
              </Button>
            </div>
          </Panel>
          <Panel title="Cash received before">
            <div className="divide-y">
              {handovers.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">No cash received from riders yet.</p>}
              {handovers.map((h) => (
                <div key={h.id} className="px-4 py-3 text-xs flex items-center justify-between">
                  <div>
                    <p className="font-semibold">{h.riderName} <span className="text-muted-foreground">({h.orderIds.length} orders)</span></p>
                    <p className="text-muted-foreground">{niceTime(h.handedOverAt)}</p>
                  </div>
                  <div className="text-right font-mono">
                    <p className="font-bold">{pkr(h.handedOverAmount)}</p>
                    <p className={cn(h.variance < 0 ? "text-rose-600" : "text-emerald-700")}>
                      Var: {pkr(h.variance)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </TabsContent>

        {/* 6. DELIVERY REPORTS */}
        <TabsContent value="reports">
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <Panel title="Riders">
              <div className="divide-y">
                {riders.map((r) => {
                  const delivered = orders.filter((o) => o.deliveryRiderId === r.id && o.status === "completed").length;
                  const failed = orders.filter((o) => o.deliveryRiderId === r.id && o.status === "cancelled").length;
                  return (
                    <div key={r.id} className="px-4 py-2.5 text-xs flex justify-between">
                      <span className="font-medium">{r.name}</span>
                      <span className="font-mono">{delivered} delivered · {failed} failed</span>
                    </div>
                  );
                })}
              </div>
            </Panel>
            <Panel title="Areas">
              <div className="divide-y">
                {zones.map((z) => {
                  const zOrders = orders.filter((o) => o.deliveryZone === z.name);
                  return (
                    <div key={z.id} className="px-4 py-2.5 text-xs flex justify-between">
                      <span className="font-medium">{z.name}</span>
                      <span className="font-mono">{zOrders.length} orders</span>
                    </div>
                  );
                })}
              </div>
            </Panel>
            <Panel title="Totals">
              <div className="p-4 space-y-2 text-xs">
                <div className="flex justify-between"><span>All deliveries</span><strong className="font-mono">{orders.length}</strong></div>
                <div className="flex justify-between"><span>Delivered</span><strong className="font-mono">{summary.completed ?? 0}</strong></div>
                <div className="flex justify-between"><span>Not delivered</span><strong className="font-mono">{summary.failed ?? 0}</strong></div>
                <div className="flex justify-between"><span>Delivery fees</span><strong className="font-mono">{pkr(summary.totalFeesCollected ?? 0)}</strong></div>
              </div>
            </Panel>
          </div>
        </TabsContent>
      </Tabs>

      {/* Add Rider Modal */}
      <Dialog open={!!riderModal} onOpenChange={(v) => !v && setRiderModal(null)}>
        <DialogContent className="bg-card max-w-md">
          <DialogTitle>Add a rider</DialogTitle>
          {riderModal && (
            <div className="space-y-3 pt-2">
              <div><Label className="text-xs mb-1 block">Name *</Label><Input value={riderModal.name ?? ""} onChange={(e) => setRiderModal({ ...riderModal, name: e.target.value })} /></div>
              <div><Label className="text-xs mb-1 block">Phone *</Label><Input value={riderModal.phone ?? ""} onChange={(e) => setRiderModal({ ...riderModal, phone: e.target.value })} /></div>
              <div className="grid grid-cols-2 gap-2">
                <div><Label className="text-xs mb-1 block">Vehicle</Label><Input value={riderModal.vehicleType ?? "Bike"} onChange={(e) => setRiderModal({ ...riderModal, vehicleType: e.target.value })} /></div>
                <div><Label className="text-xs mb-1 block">Number plate</Label><Input value={riderModal.vehicleNumber ?? ""} onChange={(e) => setRiderModal({ ...riderModal, vehicleNumber: e.target.value })} /></div>
              </div>
              <div><Label className="text-xs mb-1 block">Pay for each delivery (Rs.)</Label><Input type="number" value={riderModal.earningsPerDelivery ?? 150} onChange={(e) => setRiderModal({ ...riderModal, earningsPerDelivery: Number(e.target.value) })} /></div>
              <Button className="w-full" onClick={() => saveRider.mutate(riderModal)} disabled={saveRider.isPending}>Save rider</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}
