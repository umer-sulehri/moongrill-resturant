import { useState, useEffect, type ReactNode } from "react";
import { Link, Redirect, useLocation } from "wouter";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useListBranches } from "@workspace/api-client-react";
import { ArrowUpRight, Building2, HelpCircle, KeyRound, Lock, LogOut, Menu as MenuIcon, X } from "lucide-react";
import { useAdminScope } from "@/lib/store";
import { erpApi } from "@/lib/erp-api";
import { Moon } from "@/components/pill";
import { GROUPS, NAV, navFor, type NavItem } from "@/lib/admin-nav";
import { IN_DESKTOP_APP } from "@/lib/staff";
import { cn } from "@/lib/utils";

/** Signs the Super Admin in as another job, or back with null, and starts again from Home with nothing left over. */
export async function signInAs(roleId: number | null, branchId?: number | null) {
  await erpApi.actAs(roleId, branchId);
  localStorage.setItem("moongrill.adminScope", branchId ? String(branchId) : "all");
  localStorage.removeItem("moongrill.activeRole");
  window.location.assign(`${import.meta.env.BASE_URL.replace(/\/$/, "")}/admin`);
}

/** Short numbered help at the top of each page. Each person can hide it. */
function HowTo({ path, steps }: { path: string; steps: string[] }) {
  const key = `moongrill.help.${path}`;
  const [shown, setShown] = useState(() => localStorage.getItem(key) !== "off");
  useEffect(() => setShown(localStorage.getItem(key) !== "off"), [key]);
  const toggle = (on: boolean) => { localStorage.setItem(key, on ? "on" : "off"); setShown(on); };
  if (!shown)
    return (
      <button onClick={() => toggle(true)} className="mb-3 inline-flex items-center gap-1.5 text-xs text-primary hover:underline no-print"><HelpCircle className="h-4 w-4" /> How does this page work?</button>
    );
  return (
    <div className="mb-4 flex items-start gap-3 rounded-xl border bg-card px-4 py-3 no-print" data-testid="how-to">
      <ol className="flex flex-1 flex-col gap-x-6 gap-y-1.5 text-sm md:flex-row md:flex-wrap">
        {steps.map((t, i) => (
          <li key={t} className="flex items-start gap-2"><span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">{i + 1}</span>{t}</li>
        ))}
      </ol>
      <button onClick={() => toggle(false)} aria-label="Hide help" className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
    </div>
  );
}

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
      qc.invalidateQueries();
      // Redirect non-super/owner users to their first permitted screen if dashboard.view is not granted
      const perms = new Set(res.user.permissions);
      if (!res.user.canSwitchRoles && !perms.has("dashboard.view")) {
        const firstAllowed = NAV.find((n) => perms.has(n.perm) || (n.orPerm && perms.has(n.orPerm)));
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
          <h1 className="font-display text-3xl mt-1">{IN_DESKTOP_APP ? "Desktop sign in" : "Staff sign in"}</h1>
          <p className="text-xs text-muted-foreground mt-1.5">
            {IN_DESKTOP_APP ? "Use your desktop username and password, not the website one." : "Type your username and password. You will go straight to your own work."}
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
              placeholder="Your username"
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
              placeholder="Your password"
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
            <KeyRound className="h-4 w-4" /> {login.isPending ? "Signing in..." : "Sign in"}
          </button>
        </form>

        <div className="mt-6 pt-4 border-t flex items-center justify-between text-xs text-muted-foreground">
          <span>Forgot it? Ask {IN_DESKTOP_APP ? "the Super Admin" : "your manager"}.</span>
          {!IN_DESKTOP_APP && <Link href="/" className="text-primary hover:underline inline-flex items-center gap-1">
            Back to Website <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>}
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
  requireSuperAdmin,
  fullScreen,
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
  requireBranch?: boolean;
  requiredPermission?: string;
  requireSuperAdmin?: boolean;
  /** Everything on one screen: the side menu waits behind the menu button. */
  fullScreen?: boolean;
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
    enabled: Boolean(authData?.user?.canSwitchRoles),
  });
  const [open, setOpen] = useState(false);

  const logout = useMutation({
    mutationFn: erpApi.authLogout,
    onSuccess: () => {
      // Nothing from this person may stay on a shared screen.
      setActiveRoleSlug("");
      qc.clear();
      qc.setQueryData(["auth", "me"], { authenticated: false, user: null });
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
        Loading...
      </div>
    );
  }

  if (!authData?.authenticated || !authData.user) {
    return <StaffLoginGate />;
  }

  const user = authData.user;
  const roles = rolesData?.roles ?? [];

  // An Owner can look at another job's pages. The Super Admin really signs in as that job instead (signInAs).
  const canSwitch = user.canSwitchRoles && !user.canAccessAllBranches;
  const previewRole = canSwitch
    ? roles.find((r) => r.slug === activeRoleSlug && r.slug !== "super-admin") ?? roles.find((r) => r.slug === user.roleSlug) ?? null
    : roles.find((r) => r.id === user.roleId) ?? null;

  const effectiveRoleSlug = previewRole?.slug ?? user.roleSlug;
  const effectiveRoleName = previewRole?.name ?? user.roleName;
  const effectivePermissions = new Set(previewRole?.permissions ?? user.permissions);

  const hasPerm = (perm?: string) => {
    if (!perm) return true;
    if (effectiveRoleSlug === "super-admin" || effectiveRoleSlug === "owner") return true;
    return effectivePermissions.has(perm);
  };

  const page = navFor(loc);
  const canOpen = (n: NavItem) => (!n.superOnly || user.canAccessAllBranches) && (hasPerm(n.perm) || Boolean(n.orPerm && hasPerm(n.orPerm)));
  const allowedOnCurrentPage = page ? canOpen(page) : (!requireSuperAdmin || user.canAccessAllBranches) && hasPerm(requiredPermission);
  const previewing = canSwitch && effectiveRoleSlug !== user.roleSlug;
  const firstPermittedNav = NAV.find((n) => canOpen(n));

  if (loc === "/admin" && !allowedOnCurrentPage && firstPermittedNav) return <Redirect to={firstPermittedNav.href} />;

  const side = (
    <aside className="w-64 shrink-0 bg-sidebar border-r h-full flex flex-col">
      <div className="h-16 px-4 flex items-center gap-2.5 border-b">
        <Moon className="h-10 w-auto shrink-0" />
        <div className="leading-tight min-w-0">
          <p className="font-display text-lg truncate">Moon Grill</p>
          <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Staff</p>
        </div>
      </div>

      {/* Branch Scope (Multi-branch ONLY for Super Admin; locked for Branch Owners & staff) + Role Control */}
      <div className="p-3 border-b space-y-2.5 bg-card/40">
        {user.canAccessAllBranches ? (
          <div>
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground px-1 mb-1">Branch</p>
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
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground">Your branch</p>
            <p className="text-xs font-semibold text-foreground mt-0.5 truncate">
              {branches?.find((b) => b.id === user.branchId)?.name ?? `Branch #${user.branchId}`}
            </p>
          </div>
        )}
      </div>

      <nav className="p-2 flex-1 overflow-y-auto space-y-3">
        {GROUPS.map((group) => {
          const groupItems = NAV.filter((n) => n.group === group && canOpen(n));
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
                        "flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm transition-colors",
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
          {!IN_DESKTOP_APP && <Link
            href="/"
            className="flex-1 flex items-center justify-center gap-1 rounded-lg border bg-card px-2 py-1.5 text-[11px] text-muted-foreground hover:text-primary hover:border-primary"
          >
            Website <ArrowUpRight className="h-3 w-3" />
          </Link>}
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
    <div className={cn("min-h-[100dvh] flex bg-[hsl(40_38%_95%)] text-[14px]", fullScreen && "md:h-[100dvh]")}>
      {!fullScreen && <div className="hidden lg:block sticky top-0 h-[100dvh] no-print">{side}</div>}
      {open && (
        <div className={cn("fixed inset-0 z-50 flex no-print", !fullScreen && "lg:hidden")}>
          <div className="h-full">{side}</div>
          <button className="flex-1 bg-foreground/30" onClick={() => setOpen(false)} aria-label="Close menu" />
        </div>
      )}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className={cn("sticky top-0 z-30 bg-card/90 backdrop-blur border-b px-4 sm:px-6 flex items-center gap-x-3 gap-y-2 no-print", fullScreen ? "h-16" : "min-h-16 flex-wrap py-2 sm:flex-nowrap")}>
          <button className={cn("-m-2 p-2", !fullScreen && "lg:hidden")} aria-label="Open menu" onClick={() => setOpen(true)}>
            {open ? <X /> : <MenuIcon />}
          </button>
          <div className={fullScreen ? "shrink-0 max-w-[55%] md:max-w-44 lg:max-w-56" : "min-w-0 flex-1 basis-40"}>
            <h1 className="font-display text-2xl leading-none truncate">{title}</h1>
            <p className="text-xs text-muted-foreground mt-0.5 truncate">{scoped ? scoped.name : "All branches"} · {user.fullName}</p>
          </div>
          <div id="page-actions" className={cn("ml-auto flex flex-wrap items-center justify-end gap-2 sm:flex-nowrap", fullScreen && "min-w-0 flex-1 justify-end")}>{actions}</div>
        </header>
        {user.actingAs && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-100 px-4 py-2 text-sm text-amber-950 sm:px-6 no-print" data-testid="banner-acting">
            <span>You are signed in as <b>{user.roleName}</b>. What you do is saved under your own name.</span>
            <button onClick={() => void signInAs(null)} data-testid="button-back-super" className="font-semibold underline">Back to Super Admin</button>
          </div>
        )}
        {previewing && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-100 px-4 py-2 text-sm text-amber-950 sm:px-6 no-print" data-testid="banner-preview">
            <span>You are seeing what a <b>{effectiveRoleName}</b> sees.</span>
            <button onClick={() => setActiveRoleSlug(user.roleSlug)} className="font-semibold underline">Back to my own view</button>
          </div>
        )}
        <main className={cn("flex-1", fullScreen ? "min-h-0 p-3 md:overflow-y-auto" : "p-4 sm:p-6")}>
          {page && allowedOnCurrentPage && !fullScreen && <HowTo key={page.href} path={page.href} steps={page.steps} />}
          {!allowedOnCurrentPage ? (
            <div className="max-w-lg mx-auto mt-16 text-center rounded-2xl border bg-card p-10">
              <Lock className="h-10 w-10 mx-auto text-primary" />
              <p className="font-display text-3xl mt-4">This page is not part of your work</p>
              <p className="text-muted-foreground mt-2 text-sm">
                If you need it, ask your manager to change your job in Staff logins.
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
              <p className="text-muted-foreground mt-2">This page works with one branch at a time.</p>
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
