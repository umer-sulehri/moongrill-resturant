import { useState, useEffect, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useListBranches } from "@workspace/api-client-react";
import {
  LayoutDashboard,
  ClipboardList,
  Calculator,
  ChefHat,
  BookOpen,
  Building2,
  CalendarDays,
  Megaphone,
  ArrowUpRight,
  Menu as MenuIcon,
  X,
  Package,
  UtensilsCrossed,
  Truck,
  Users,
  Wallet,
  ShieldCheck,
  Lock,
  Receipt,
  LogOut,
  KeyRound,
  Bike,
} from "lucide-react";
import { useAdminScope } from "@/lib/store";
import { erpApi } from "@/lib/erp-api";
import { Moon } from "@/components/pill";
import { cn } from "@/lib/utils";

interface NavItem {
  href: string;
  l: string;
  i: typeof LayoutDashboard;
  perm: string;
  group: string;
}

const NAV: NavItem[] = [
  { href: "/admin", l: "Dashboard", i: LayoutDashboard, perm: "dashboard.view", group: "Operations" },
  { href: "/admin/orders", l: "Orders", i: ClipboardList, perm: "orders.view", group: "Operations" },
  { href: "/admin/billing", l: "Order Billing", i: Receipt, perm: "orders.view", group: "Operations" },
  { href: "/admin/pos", l: "POS Terminal", i: Calculator, perm: "pos.use", group: "Operations" },
  { href: "/admin/kitchen", l: "Kitchen Display", i: ChefHat, perm: "kitchen.view", group: "Operations" },
  { href: "/admin/delivery", l: "Delivery & Riders", i: Bike, perm: "orders.view", group: "Operations" },
  { href: "/admin/reservations", l: "Floor & Bookings", i: CalendarDays, perm: "reservations.manage", group: "Operations" },

  { href: "/admin/inventory", l: "Inventory & Stock", i: Package, perm: "inventory.view", group: "ERP & Supply" },
  { href: "/admin/recipes", l: "Recipes & Costing", i: UtensilsCrossed, perm: "recipes.manage", group: "ERP & Supply" },
  { href: "/admin/purchasing", l: "Suppliers & POs", i: Truck, perm: "purchasing.manage", group: "ERP & Supply" },

  { href: "/admin/employees", l: "HR & Payroll", i: Users, perm: "employees.manage", group: "Team & Finance" },
  { href: "/admin/finance", l: "Finance & P&L", i: Wallet, perm: "finance.view", group: "Team & Finance" },

  { href: "/admin/menu", l: "Menu CMS", i: BookOpen, perm: "menu.manage", group: "Brand & Control" },
  { href: "/admin/branches", l: "Branches", i: Building2, perm: "branches.manage", group: "Brand & Control" },
  { href: "/admin/cms", l: "Website & Promos", i: Megaphone, perm: "cms.manage", group: "Brand & Control" },
  { href: "/admin/roles", l: "Roles & Access", i: ShieldCheck, perm: "roles.manage", group: "Brand & Control" },
];

const GROUPS = ["Operations", "ERP & Supply", "Team & Finance", "Brand & Control"];

function StaffLoginGate() {
  const qc = useQueryClient();
  const [, nav] = useLocation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const login = useMutation({
    mutationFn: () => erpApi.authLogin(username, password),
    onSuccess: (res) => {
      setError(null);
      qc.invalidateQueries({ queryKey: ["auth", "me"] });
      qc.invalidateQueries({ queryKey: ["erp", "roles"] });
      // Redirect non-super/owner users to their first permitted screen if dashboard.view is not granted
      const perms = new Set(res.user.permissions);
      if (!res.user.canSwitchRoles && !perms.has("dashboard.view")) {
        const firstAllowed = NAV.find((n) => perms.has(n.perm));
        if (firstAllowed) nav(firstAllowed.href);
      }
    },
    onError: (e: Error) => setError(e.message),
  });

  return (
    <div className="min-h-[100dvh] flex items-center justify-center bg-[hsl(40_38%_95%)] p-4">
      <div className="w-full max-w-md rounded-3xl border bg-card p-8 shadow-xl">
        <div className="text-center">
          <Moon className="h-20 w-auto mx-auto" />
          <p className="text-[11px] uppercase tracking-[0.28em] text-primary font-semibold mt-4">
            Moon Grill Family Restaurant
          </p>
          <h1 className="font-display text-3xl mt-1">Staff & Admin Sign In</h1>
          <p className="text-xs text-muted-foreground mt-1.5">
            Sign in with your assigned role credentials. Only Owner and Super Admin can switch across all dashboards.
          </p>
        </div>

        <form
          className="mt-6 space-y-4 text-xs"
          onSubmit={(e) => {
            e.preventDefault();
            login.mutate();
          }}
        >
          <div>
            <label className="block font-medium mb-1">Username</label>
            <input
              type="text"
              required
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. owner, superadmin, manager, cashier, chef..."
              data-testid="input-login-username"
              className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm outline-none focus:border-primary"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your role password"
              data-testid="input-login-password"
              className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm outline-none focus:border-primary"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={login.isPending}
            data-testid="button-login-submit"
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-primary text-primary-foreground py-3 text-sm font-semibold hover:opacity-95 disabled:opacity-50"
          >
            <KeyRound className="h-4 w-4" /> {login.isPending ? "Signing in..." : "Sign In to Dashboard"}
          </button>
        </form>

        <div className="mt-6 pt-4 border-t flex items-center justify-between text-xs text-muted-foreground">
          <span>Protected Role-Based Access</span>
          <Link href="/" className="text-primary hover:underline inline-flex items-center gap-1">
            Back to Website <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}

export function AdminLayout({
  title,
  actions,
  children,
  requireBranch,
  requiredPermission,
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
  requireBranch?: boolean;
  requiredPermission?: string;
}) {
  const [loc, nav] = useLocation();
  const qc = useQueryClient();
  const { scope, setScope, activeRoleSlug, setActiveRoleSlug } = useAdminScope();
  const { data: branches } = useListBranches();
  const { data: authData, isLoading: authLoading } = useQuery({
    queryKey: ["auth", "me"],
    queryFn: erpApi.authMe,
  });
  const { data: rolesData } = useQuery({
    queryKey: ["erp", "roles"],
    queryFn: erpApi.getRoles,
    enabled: Boolean(authData?.authenticated),
  });
  const [open, setOpen] = useState(false);

  const logout = useMutation({
    mutationFn: erpApi.authLogout,
    onSuccess: () => {
      setActiveRoleSlug("super-admin");
      qc.invalidateQueries({ queryKey: ["auth", "me"] });
    },
  });

  // Enforce strict branch lock for Branch Owners and branch-assigned staff (only Super Admin has both branches)
  const loggedInUser = authData?.authenticated ? authData.user : null;
  useEffect(() => {
    if (!loggedInUser) return;
    if (!loggedInUser.canAccessAllBranches && loggedInUser.branchId != null && scope !== loggedInUser.branchId) {
      setScope(loggedInUser.branchId);
    }
  }, [loggedInUser, scope, setScope]);

  if (authLoading) {
    return (
      <div className="min-h-[100dvh] grid place-items-center bg-[hsl(40_38%_95%)] text-sm text-muted-foreground">
        Verifying Moon Grill session...
      </div>
    );
  }

  if (!authData?.authenticated || !authData.user) {
    return <StaffLoginGate />;
  }

  const user = authData.user;
  const roles = rolesData?.roles ?? [];

  // ONLY Owner and Super Admin can preview/switch into any role dashboard.
  // All other roles are strictly locked to their own assigned role & permissions.
  const canSwitch = user.canSwitchRoles;
  const previewRole = canSwitch
    ? roles.find((r) => r.slug === activeRoleSlug) ?? roles.find((r) => r.slug === user.roleSlug) ?? null
    : roles.find((r) => r.id === user.roleId) ?? null;

  const effectiveRoleSlug = previewRole?.slug ?? user.roleSlug;
  const effectiveRoleName = previewRole?.name ?? user.roleName;
  const effectivePermissions = new Set(previewRole?.permissions ?? user.permissions);

  const hasPerm = (perm?: string) => {
    if (!perm) return true;
    if (effectiveRoleSlug === "super-admin" || effectiveRoleSlug === "owner") return true;
    return effectivePermissions.has(perm);
  };

  const allowedOnCurrentPage = hasPerm(requiredPermission);
  const firstPermittedNav = NAV.find((n) => hasPerm(n.perm));

  const side = (
    <aside className="w-64 shrink-0 bg-sidebar border-r h-full flex flex-col">
      <div className="h-16 px-4 flex items-center gap-2.5 border-b">
        <Moon className="h-10 w-auto shrink-0" />
        <div className="leading-tight min-w-0">
          <p className="font-display text-lg truncate">Moon Grill</p>
          <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Operations RMS</p>
        </div>
      </div>

      {/* Branch Scope (Multi-branch ONLY for Super Admin; locked for Branch Owners & staff) + Role Control */}
      <div className="p-3 border-b space-y-2.5 bg-card/40">
        {user.canAccessAllBranches ? (
          <div>
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground px-1 mb-1">Branch Scope (Both Branches)</p>
            <select
              value={scope ?? "all"}
              onChange={(e) => setScope(e.target.value === "all" ? null : Number(e.target.value))}
              data-testid="select-admin-scope"
              className="w-full h-8 rounded-md border bg-card px-2 text-xs font-medium"
            >
              <option value="all">All branches</option>
              {branches?.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="rounded-lg border bg-card px-2.5 py-2">
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground">Assigned Branch</p>
            <p className="text-xs font-semibold text-foreground mt-0.5 truncate">
              {branches?.find((b) => b.id === user.branchId)?.name ?? `Branch #${user.branchId}`}
            </p>
          </div>
        )}

        {canSwitch ? (
          <div>
            <div className="flex items-center justify-between px-1 mb-1">
              <p className="text-[10px] uppercase tracking-widest text-muted-foreground">Preview Any Role</p>
              <Link href="/admin/roles" className="text-[10px] text-primary hover:underline">
                Manage
              </Link>
            </div>
            <select
              value={effectiveRoleSlug}
              onChange={(e) => setActiveRoleSlug(e.target.value)}
              data-testid="select-admin-role"
              className="w-full h-8 rounded-md border border-primary/30 bg-card px-2 text-xs font-medium text-foreground"
            >
              {roles.length === 0 ? (
                <option value={user.roleSlug}>{user.roleName}</option>
              ) : (
                roles.map((r) => (
                  <option key={r.id} value={r.slug}>
                    {r.name} ({r.permissions.length} perms)
                  </option>
                ))
              )}
            </select>
          </div>
        ) : (
          <div className="rounded-lg border bg-card px-2.5 py-2">
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground">Assigned Role</p>
            <p className="text-xs font-semibold text-primary mt-0.5">{user.roleName}</p>
          </div>
        )}
      </div>

      <nav className="p-2 flex-1 overflow-y-auto space-y-3">
        {GROUPS.map((group) => {
          const groupItems = NAV.filter((n) => n.group === group && hasPerm(n.perm));
          if (groupItems.length === 0) return null;
          return (
            <div key={group}>
              <p className="px-3 mb-1 text-[10px] uppercase tracking-[0.18em] text-muted-foreground font-medium">
                {group}
              </p>
              <div className="space-y-0.5">
                {groupItems.map((n) => {
                  const active = n.href === "/admin" ? loc === "/admin" : loc.startsWith(n.href);
                  return (
                    <Link
                      key={n.href}
                      href={n.href}
                      onClick={() => setOpen(false)}
                      data-testid={`link-admin-${n.l.toLowerCase().replace(/\s|&/g, "-")}`}
                      className={cn(
                        "flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] transition-colors",
                        active ? "bg-primary text-primary-foreground shadow-sm font-medium" : "hover:bg-sidebar-accent",
                      )}
                    >
                      <n.i className="h-4 w-4 shrink-0" />
                      <span className="truncate">{n.l}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="p-3 border-t space-y-2 bg-card/40">
        <div className="px-1">
          <p className="text-xs font-semibold truncate">{user.fullName}</p>
          <p className="text-[10px] font-mono text-muted-foreground truncate">@{user.username} · {user.roleName}</p>
        </div>
        <div className="flex gap-1.5">
          <Link
            href="/"
            className="flex-1 flex items-center justify-center gap-1 rounded-lg border bg-card px-2 py-1.5 text-[11px] text-muted-foreground hover:text-primary hover:border-primary"
          >
            Website <ArrowUpRight className="h-3 w-3" />
          </Link>
          <button
            onClick={() => logout.mutate()}
            data-testid="button-admin-logout"
            className="flex-1 flex items-center justify-center gap-1 rounded-lg border border-rose-200 bg-card px-2 py-1.5 text-[11px] text-rose-700 hover:bg-rose-50"
          >
            <LogOut className="h-3 w-3" /> Sign Out
          </button>
        </div>
      </div>
    </aside>
  );

  const scoped = branches?.find((b) => b.id === scope);
  return (
    <div className="min-h-[100dvh] flex bg-[hsl(40_38%_95%)] text-[14px]">
      <div className="hidden lg:block sticky top-0 h-[100dvh] no-print">{side}</div>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="h-full">{side}</div>
          <button className="flex-1 bg-foreground/30" onClick={() => setOpen(false)} aria-label="Close" />
        </div>
      )}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 sticky top-0 z-30 bg-card/90 backdrop-blur border-b px-4 sm:px-6 flex items-center gap-3 no-print">
          <button className="lg:hidden" onClick={() => setOpen(true)}>
            {open ? <X /> : <MenuIcon />}
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-2xl leading-none truncate">{title}</h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              {scoped ? scoped.name : "All branches"} · Viewing as:{" "}
              <span className="font-medium text-foreground">{effectiveRoleName}</span>
            </p>
          </div>
          <div className="ml-auto flex items-center gap-2">{actions}</div>
        </header>
        <main className="flex-1 p-4 sm:p-6">
          {!allowedOnCurrentPage ? (
            <div className="max-w-lg mx-auto mt-16 text-center rounded-2xl border bg-card p-10">
              <Lock className="h-10 w-10 mx-auto text-primary" />
              <p className="font-display text-3xl mt-4">Restricted for {effectiveRoleName}</p>
              <p className="text-muted-foreground mt-2 text-sm">
                This role does not have permission to view {title}.
              </p>
              <div className="mt-6 flex items-center justify-center gap-3">
                {canSwitch ? (
                  <button
                    onClick={() => setActiveRoleSlug(user.roleSlug)}
                    className="rounded-lg bg-primary text-primary-foreground px-4 py-2.5 text-sm font-medium"
                  >
                    Return to {user.roleName}
                  </button>
                ) : firstPermittedNav ? (
                  <button
                    onClick={() => nav(firstPermittedNav.href)}
                    className="rounded-lg bg-primary text-primary-foreground px-4 py-2.5 text-sm font-medium"
                  >
                    Go to {firstPermittedNav.l}
                  </button>
                ) : null}
              </div>
            </div>
          ) : requireBranch && !scope ? (
            <div className="max-w-lg mx-auto mt-16 text-center rounded-2xl border bg-card p-10">
              <Building2 className="h-10 w-10 mx-auto text-primary" />
              <p className="font-display text-3xl mt-4">Pick a branch to continue</p>
              <p className="text-muted-foreground mt-2">This screen operates on a single branch.</p>
              <div className="mt-6 flex flex-col gap-2">
                {branches?.map((b) => (
                  <button
                    key={b.id}
                    onClick={() => setScope(b.id)}
                    className="rounded-lg border px-4 py-3 hover:border-primary hover:bg-primary/5 text-left"
                    data-testid={`button-scope-${b.id}`}
                  >
                    {b.name}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}

export function Panel({
  title,
  action,
  children,
  className,
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("rounded-xl border bg-card", className)}>
      {title && (
        <div className="flex items-center justify-between px-5 py-3.5 border-b">
          <h3 className="font-semibold text-sm">{title}</h3>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
