import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useListKitchenTickets, getListKitchenTicketsQueryKey, useUpdateOrderStatus, type OrderStatusUpdateStatus } from "@workspace/api-client-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { ChefHat, Timer, RotateCcw } from "lucide-react";
import { AdminLayout } from "@/components/admin-layout";
import { Pill } from "@/components/pill";
import { useAdminScope } from "@/lib/store";
import { opsApi } from "@/lib/ops-api";
import { TYPE_LABEL, errMsg, orderLabel, since } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const STATIONS = ["All", "Grill", "Karahi & Desi", "Main Kitchen", "Fast Food", "Drinks & Desserts"];
/** One tap moves a dish on: waiting, cooking, ready. */
const DISH: Record<string, { to: string; l: string; tone: string }> = {
  queued: { to: "preparing", l: "Start", tone: "border-primary text-primary" },
  preparing: { to: "ready", l: "Done", tone: "border-amber-500 bg-amber-50 text-amber-900" },
  ready: { to: "preparing", l: "✓ Ready", tone: "border-emerald-600 bg-emerald-600 text-white" },
  served: { to: "ready", l: "Served", tone: "border-stone-300 text-stone-600" },
  voided: { to: "queued", l: "Put back", tone: "border-stone-300 text-stone-600" },
};
const NEXT: Record<string, { s: OrderStatusUpdateStatus; l: string } | undefined> = {
  pending: { s: "accepted", l: "Accept" },
  accepted: { s: "preparing", l: "Start cooking" },
  preparing: { s: "ready", l: "All ready" },
};

export default function Kitchen() {
  const { scope } = useAdminScope();
  const [station, setStation] = useState("All");
  const qc = useQueryClient();
  const { toast } = useToast();
  const params = { ...(scope ? { branchId: scope } : {}), ...(station !== "All" ? { station } : {}) };
  const { data, isLoading, dataUpdatedAt } = useListKitchenTickets(params, { query: { queryKey: getListKitchenTicketsQueryKey(params), refetchInterval: 10000 } });
  const upd = useUpdateOrderStatus();
  const itemUpd = useMutation({
    mutationFn: ({ orderId, itemId, kitchenStatus }: { orderId: number; itemId: number; kitchenStatus: string }) =>
      opsApi.updateItemKitchenStatus(orderId, itemId, kitchenStatus),
    onSuccess: () => qc.invalidateQueries({ queryKey: getListKitchenTicketsQueryKey() }),
    onError: (e) => toast({ title: "Not saved", description: errMsg(e), variant: "destructive" }),
  });
  const bumpMut = useMutation({
    mutationFn: ({ orderId, kitchenStatus }: { orderId: number; kitchenStatus: string }) =>
      opsApi.bumpOrderItems(orderId, kitchenStatus),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: getListKitchenTicketsQueryKey() });
      toast({ title: "Order updated" });
    },
    onError: (e) => toast({ title: "Not saved", description: errMsg(e), variant: "destructive" }),
  });
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 30000); return () => clearInterval(t); }, []);

  const elapsed = (created: string, fallback: number) => {
    const m = Math.floor((Date.now() - new Date(created).getTime()) / 60000);
    return Number.isFinite(m) && m >= 0 ? m : fallback;
  };

  return (
    <AdminLayout title="Kitchen" actions={<span className="text-xs text-muted-foreground">Updated {new Date(dataUpdatedAt || Date.now()).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}</span>}>
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar mb-4">
        {STATIONS.map((s) => <button key={s} onClick={() => setStation(s)} data-testid={`station-${s}`} className={cn("shrink-0 rounded-lg px-4 py-2 text-sm font-medium border", station === s ? "bg-foreground text-background" : "bg-card")}>{s}</button>)}
      </div>
      {isLoading && <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">{Array.from({ length: 4 }).map((_, k) => <Skeleton key={k} className="h-64 rounded-xl" />)}</div>}
      {data?.length === 0 && <div className="text-center py-24 rounded-xl border bg-card"><ChefHat className="h-12 w-12 mx-auto text-accent" /><p className="font-display text-3xl mt-3">The pass is clear</p><p className="text-muted-foreground">New tickets appear automatically.</p></div>}
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3 items-start">
        {data?.map((t) => {
          const m = elapsed(t.createdAt, t.elapsedMinutes);
          const late = m >= 25, warn = m >= 15;
          const next = NEXT[t.status];
          return (
            <div key={t.orderId} className={cn("rise rounded-xl border-2 bg-card overflow-hidden", late ? "border-rose-400" : warn ? "border-amber-400" : "border-border")} data-testid={`ticket-${t.orderId}`}>
              <div className={cn("px-4 py-2.5 flex items-center justify-between", late ? "bg-rose-50" : warn ? "bg-amber-50" : "bg-secondary/50")}>
                <div>
                  <div className="flex items-center gap-1.5">
                    <p className="text-lg font-bold">{orderLabel(t)}</p>
                    {t.orderType === "pickup" && (
                      <span className="rounded bg-amber-600 text-white px-1.5 py-0.5 text-[10px] font-bold uppercase">TAKEAWAY</span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">{TYPE_LABEL[t.orderType] ?? t.orderType}{t.tableNumber ? ` · Table ${t.tableNumber}` : ""}{scope ? "" : ` · ${t.branchName}`}</p>
                </div>
                <div className="text-right"><p className={cn("flex items-center gap-1 font-mono font-bold", late ? "text-rose-700" : warn ? "text-amber-700" : "")}><Timer className="h-4 w-4" />{since(t.createdAt)}</p><Pill value={t.status} /></div>
              </div>
              <div className="divide-y">
                {t.items.map((it) => {
                  const ks = (it as typeof it & { kitchenStatus?: string }).kitchenStatus || "queued";
                  return (
                    <div key={it.id} className={cn("px-4 py-2.5", ks === "ready" && "bg-emerald-50/70", ks === "voided" && "opacity-50 line-through")}>
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold"><span className="text-primary text-lg mr-1">{it.quantity}x</span>{it.itemName}{it.variantName ? <span className="text-muted-foreground font-normal"> · {it.variantName}</span> : null}</p>
                        <button
                          disabled={itemUpd.isPending}
                          onClick={() => itemUpd.mutate({ orderId: t.orderId, itemId: it.id, kitchenStatus: (DISH[ks] ?? DISH.queued).to })}
                          data-testid={`dish-${it.id}`}
                          className={cn("h-9 min-w-20 shrink-0 rounded-lg border-2 px-3 text-sm font-bold no-underline", (DISH[ks] ?? DISH.queued).tone)}
                        >
                          {(DISH[ks] ?? DISH.queued).l}
                        </button>
                      </div>
                      {it.addons.map((a) => <p key={a.addonOptionId} className="text-sm text-muted-foreground">+ {a.optionName}</p>)}
                      {it.specialInstructions && <p className="text-sm font-medium text-primary bg-primary/5 rounded px-2 py-0.5 mt-1">{it.specialInstructions}</p>}
                      <p className="text-[10px] uppercase tracking-wider text-muted-foreground mt-0.5">{it.kitchenStation}</p>
                    </div>
                  );
                })}
              </div>
              {t.customerNotes && <p className="mx-4 mb-2 text-xs rounded bg-amber-50 border border-amber-200 p-2">{t.customerNotes}</p>}
              <div className="p-3 border-t flex gap-2">
                {next ? (
                  <Button className="h-12 flex-1 text-base" disabled={upd.isPending || bumpMut.isPending} data-testid={`button-advance-${t.orderId}`} onClick={() => {
                    // Cooking and ready also mark every dish on the ticket.
                    if (next.s !== "accepted") return bumpMut.mutate({ orderId: t.orderId, kitchenStatus: next.s });
                    upd.mutate({ id: t.orderId, data: { status: next.s } }, {
                      onSuccess: () => { qc.invalidateQueries({ queryKey: getListKitchenTicketsQueryKey() }); toast({ title: `${t.orderNumber} accepted` }); },
                      onError: (e) => toast({ title: "Not saved", description: errMsg(e), variant: "destructive" }),
                    });
                  }}>{next.l}</Button>
                ) : (
                  <Button variant="outline" className="h-12 flex-1" disabled={bumpMut.isPending} onClick={() => bumpMut.mutate({ orderId: t.orderId, kitchenStatus: "preparing" })}>
                    <RotateCcw className="mr-1.5 h-4 w-4" /> Not ready yet
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </AdminLayout>
  );
}
