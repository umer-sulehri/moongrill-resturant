import { Link } from "wouter";
import { useGetAdminDashboard, getGetAdminDashboardQueryKey } from "@workspace/api-client-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Banknote, ShoppingBag, Flame, ShieldAlert, CalendarDays, Receipt } from "lucide-react";
import { AdminLayout, Panel } from "@/components/admin-layout";
import { Pill } from "@/components/pill";
import { useAdminScope } from "@/lib/store";
import { useStaff } from "@/lib/staff";
import { NAV } from "@/lib/admin-nav";
import { pkr, label } from "@/lib/format";

const COLORS = ["hsl(16 70% 45%)", "hsl(39 78% 50%)", "hsl(150 30% 36%)", "hsl(22 30% 28%)", "hsl(200 30% 45%)", "hsl(0 60% 55%)", "hsl(270 25% 50%)"];

export default function Dashboard() {
  const { scope } = useAdminScope();
  const { can } = useStaff();
  const jobs = NAV.filter((n) => n.href !== "/admin" && !n.superOnly && can(n.perm, n.orPerm ?? n.perm)).slice(0, 8);
  const params = scope ? { branchId: scope } : {};
  const { data: d, isLoading, isError, refetch } = useGetAdminDashboard(params, { query: { queryKey: getGetAdminDashboardQueryKey(params), refetchInterval: 30000 } });

  const kpis = d ? [
    { l: "Total sales", v: pkr(d.totalRevenue), i: Banknote, tone: "text-primary" },
    { l: "Orders", v: d.totalOrders.toLocaleString(), i: ShoppingBag, tone: "text-foreground" },
    { l: "Orders in progress", v: d.activeOrdersCount, i: Flame, tone: "text-orange-700" },
    { l: "Payments to check", v: d.pendingVerificationsCount, i: ShieldAlert, tone: "text-amber-700" },
    { l: "Bookings today", v: d.todayReservationsCount, i: CalendarDays, tone: "text-emerald-700" },
    { l: "Average order", v: pkr(d.averageOrderValue), i: Receipt, tone: "text-foreground" },
  ] : [];

  return (
    <AdminLayout title="Home" actions={<Button size="sm" variant="outline" onClick={() => refetch()} data-testid="button-refresh">Refresh</Button>}>
      {isError && <div className="rounded-xl border bg-card p-8 text-center"><p>The numbers did not load.</p><Button className="mt-3" onClick={() => refetch()}>Try again</Button></div>}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {jobs.map((j) => (
          <Link key={j.href} href={j.href} data-testid={`job-${j.href.split("/").pop()}`} className="flex items-center gap-3 rounded-xl border-2 bg-card p-4 transition-colors hover:border-primary">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><j.i className="h-5 w-5" /></span>
            <span className="min-w-0"><b className="block leading-tight">{j.l}</b><span className="text-xs text-muted-foreground">{j.what}</span></span>
          </Link>
        ))}
      </div>
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {isLoading && Array.from({ length: 6 }).map((_, k) => <Skeleton key={k} className="h-24 rounded-xl" />)}
        {kpis.map((k, n) => (
          <div key={k.l} className="rise rounded-xl border bg-card p-4" style={{ animationDelay: `${n * 50}ms` }} data-testid={`kpi-${n}`}>
            <div className="flex items-center justify-between text-xs text-muted-foreground">{k.l}<k.i className="h-4 w-4" /></div>
            <p className={`mt-2 text-2xl font-semibold tabular-nums ${k.tone}`}>{k.v}</p>
          </div>
        ))}
      </div>
      {d && (
        <div className="mt-4 grid grid-cols-1 xl:grid-cols-3 gap-4">
          <Panel title="Sales by branch" className="xl:col-span-2">
            <div className="h-72 p-4">
              <ResponsiveContainer>
                <BarChart data={d.revenueByBranch}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(36 30% 88%)" vertical={false} />
                  <XAxis dataKey="branchName" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                  <Tooltip formatter={(v: number) => pkr(v)} contentStyle={{ borderRadius: 8, border: "1px solid hsl(36 30% 86%)" }} />
                  <Bar dataKey="revenue" radius={[6, 6, 0, 0]}>{d.revenueByBranch.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>
          <Panel title="Orders by status">
            <div className="h-48 p-2">
              <ResponsiveContainer>
                <PieChart><Pie data={d.ordersByStatus} dataKey="count" nameKey="status" innerRadius={45} outerRadius={75} paddingAngle={2}>{d.ordersByStatus.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip formatter={(v: number, n: string) => [v, label(n)]} /></PieChart>
              </ResponsiveContainer>
            </div>
            <div className="px-5 pb-4 flex flex-wrap gap-2">{d.ordersByStatus.map((s, i) => <span key={s.status} className="text-xs flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />{label(s.status)} {s.count}</span>)}</div>
          </Panel>
          <Panel title="How guests order">
            <div className="p-5 space-y-3">
              {d.ordersByServiceType.map((s) => {
                const total = d.ordersByServiceType.reduce((a, x) => a + x.count, 0) || 1;
                return (
                  <div key={s.status}><div className="flex justify-between text-sm"><span>{label(s.status)}</span><span className="tabular-nums">{s.count}</span></div>
                    <div className="h-2 rounded-full bg-muted mt-1 overflow-hidden"><div className="h-full bg-primary rounded-full transition-all duration-700" style={{ width: `${(s.count / total) * 100}%` }} /></div></div>
                );
              })}
            </div>
          </Panel>
          <Panel title="Best sellers">
            <div className="divide-y">{d.topSellingItems.map((t, i) => (
              <div key={t.itemName} className="flex items-center gap-3 px-5 py-2.5"><span className="font-display text-xl text-primary/50 w-6">{i + 1}</span><span className="flex-1 truncate">{t.itemName}</span><span className="text-xs text-muted-foreground">{t.quantitySold} sold</span><span className="text-sm font-medium tabular-nums w-24 text-right">{pkr(t.revenue)}</span></div>
            ))}{!d.topSellingItems.length && <p className="p-5 text-muted-foreground text-sm">No sales yet.</p>}</div>
          </Panel>
          <Panel title="Recent orders" action={<Link href="/admin/orders" className="text-xs text-primary">View all</Link>}>
            <div className="divide-y">{d.recentOrders.slice(0, 8).map((o) => (
              <Link key={o.id} href={`/admin/orders?id=${o.id}`} className="flex items-center gap-3 px-5 py-2.5 hover:bg-secondary/50">
                <div className="flex-1 min-w-0"><p className="font-mono text-xs">{o.orderNumber}</p><p className="truncate text-sm">{o.customerName}</p></div>
                <Pill value={o.status} /><span className="text-sm tabular-nums w-20 text-right">{pkr(o.grandTotal)}</span>
              </Link>
            ))}{!d.recentOrders.length && <p className="p-5 text-muted-foreground text-sm">No orders yet.</p>}</div>
          </Panel>
        </div>
      )}
    </AdminLayout>
  );
}
