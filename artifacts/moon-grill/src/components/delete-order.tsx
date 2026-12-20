import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getGetOrderQueryKey, type Order } from "@workspace/api-client-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { erpApi } from "@/lib/erp-api";
import { errMsg, orderLabel, pkr, receivedFor, TYPE_LABEL } from "@/lib/format";
import { Field } from "@/components/field";
import { cn } from "@/lib/utils";

const REASONS = ["Wrong order", "Made twice", "Guest left", "Test order"];

/** Asks once, with the reason, then deletes the order. */
export function DeleteOrderDialog({ order, onClose, onDeleted }: { order: Order; onClose: () => void; onDeleted: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [reason, setReason] = useState("");
  const received = receivedFor(order);
  const del = useMutation({
    mutationFn: () => erpApi.deleteOrder(order.id, { reason: reason.trim(), received }),
    onSuccess: () => {
      toast({ title: `${orderLabel(order)} deleted` });
      onDeleted();
      qc.removeQueries({ queryKey: getGetOrderQueryKey(order.id) });
      qc.invalidateQueries(); // sales, tables, stock and bills all change with it
    },
    onError: (e) => {
      toast({ title: "Not deleted", description: errMsg(e), variant: "destructive" });
      qc.invalidateQueries({ queryKey: getGetOrderQueryKey(order.id) });
    },
  });

  return (
    <Dialog open onOpenChange={(v) => !v && !del.isPending && onClose()}>
      <DialogContent className="max-w-md">
        <DialogTitle>Delete {orderLabel(order)}?</DialogTitle>
        <DialogDescription>
          {order.customerName} · {TYPE_LABEL[order.orderType]} · <strong className="text-foreground">{pkr(order.grandTotal)}</strong>
          <br />
          It is removed from orders, the kitchen, bills and sales. You cannot undo this.
        </DialogDescription>
        {received > 0 && (
          <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" data-testid="text-delete-paid">
            The guest already paid {pkr(received)}. This money will no longer count in your sales. Give it back if the guest should not pay.
          </p>
        )}
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (reason.trim() && !del.isPending) del.mutate(); }}>
          <p className="text-sm font-medium">Why are you deleting it?</p>
          <div className="flex flex-wrap gap-2">
            {REASONS.map((r) => (
              <button key={r} type="button" aria-pressed={reason === r} onClick={() => setReason(r)} className={cn("min-h-10 rounded-full border px-4 text-sm", reason === r ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-secondary")}>{r}</button>
            ))}
          </div>
          <Field label="Reason"><Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="Or write another reason" aria-label="Reason" data-testid="input-delete-reason" /></Field>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={onClose} disabled={del.isPending}>Keep order</Button>
            <Button type="submit" variant="destructive" disabled={!reason.trim() || del.isPending} data-testid="button-confirm-delete">{del.isPending ? "Deleting..." : "Delete order"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Who deleted which order, when and why. */
export function DeletedOrdersDialog({ branchId, onClose }: { branchId: number | null; onClose: () => void }) {
  const { data, error, isLoading } = useQuery({ queryKey: ["deleted-orders", branchId], queryFn: () => erpApi.listDeletedOrders(branchId) });
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto">
        <DialogTitle>Deleted orders</DialogTitle>
        <DialogDescription>These orders are not counted in sales.</DialogDescription>
        {isLoading && <Skeleton className="h-24" />}
        {error && <p className="text-sm text-destructive">{errMsg(error)}</p>}
        {data?.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No order has been deleted.</p>}
        <ul className="divide-y" data-testid="list-deleted-orders">
          {data?.map((o) => (
            <li key={o.id} className="flex justify-between gap-3 py-3 text-sm">
              <div className="min-w-0">
                <p className="font-semibold">{o.customerName} <span className="font-mono text-xs font-normal text-muted-foreground">{o.orderNumber}</span></p>
                <p className="break-words">{o.reason}</p>
                <p className="text-xs text-muted-foreground">{o.deletedBy} · {new Date(o.deletedAt).toLocaleString()}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="font-medium tabular-nums">{pkr(o.grandTotal)}</p>
                <p className="text-xs text-muted-foreground">{o.amountReceived > 0 ? `${pkr(o.amountReceived)} was paid` : "Not paid"}</p>
              </div>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
