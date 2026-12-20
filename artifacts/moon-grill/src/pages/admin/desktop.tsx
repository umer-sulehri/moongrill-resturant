import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useListBranches } from "@workspace/api-client-react";
import { Download, KeyRound, Monitor, Plus, X } from "lucide-react";
import { AdminLayout, Panel } from "@/components/admin-layout";
import { QrCode } from "@/components/qr-code";
import { useToast } from "@/hooks/use-toast";
import { DESKTOP_DOWNLOAD, erpApi, type StaffUserRecord } from "@/lib/erp-api";
import { useStaff } from "@/lib/staff";
import { cn } from "@/lib/utils";

const NAMES: Record<string, string> = { windows: "Windows", mac: "Mac" };
const field = "h-10 w-full rounded-lg border bg-background px-3 text-sm";
const empty = { fullName: "", username: "", password: "", roleId: "", branchId: "" };

/** Easy to read out and type: no letters or numbers that look alike. */
function makePassword() {
  const letters = "abcdefghjkmnpqrstuvwxyz23456789";
  const picks = Array.from(crypto.getRandomValues(new Uint32Array(12)), (n) => letters[n % letters.length]).join("");
  return picks.replace(/(.{4})(?=.)/g, "$1-");
}

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Karachi" }) : "Never");

export default function DesktopPage() {
  const { isSuperAdmin } = useStaff();
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data: branches = [] } = useListBranches();
  const { data: app } = useQuery({ queryKey: ["desktop"], queryFn: erpApi.getDesktop, enabled: isSuperAdmin });
  const { data: roles } = useQuery({ queryKey: ["erp", "roles"], queryFn: erpApi.getRoles, enabled: isSuperAdmin });
  const { data: users, isLoading, error } = useQuery({ queryKey: ["auth", "users", "desktop"], queryFn: () => erpApi.listStaffUsers("desktop"), enabled: isSuperAdmin });
  const jobs = (roles?.roles ?? []).filter((r) => r.slug !== "super-admin");

  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(empty);
  const [changing, setChanging] = useState<{ user: StaffUserRecord; password: string } | null>(null);
  /** Shown once after saving, so it can be written down. */
  const [ready, setReady] = useState<{ username: string; password: string } | null>(null);

  const save = useMutation({
    mutationFn: ({ run }: { run: () => Promise<unknown>; done: () => void }) => run(),
    onSuccess: (_r, v) => { v.done(); qc.invalidateQueries({ queryKey: ["auth", "users"] }); },
    onError: (e: Error) => toast({ title: "Not saved", description: e.message, variant: "destructive" }),
  });
  const add = () => save.mutate({
    run: () => erpApi.createStaffUser({ ...form, roleId: Number(form.roleId), branchId: Number(form.branchId), app: "desktop" }),
    done: () => { setReady({ username: form.username.trim().toLowerCase(), password: form.password }); setAdding(false); },
  });
  const update = (id: number, body: { roleId?: number; branchId?: number; isActive?: boolean }) =>
    save.mutate({ run: () => erpApi.updateStaffUser(id, body), done: () => toast({ title: "Saved" }) });

  // "localhost" only works on this computer, so show the address other computers can use.
  const local = ["localhost", "127.0.0.1"].includes(location.hostname);
  const port = location.port ? `:${location.port}` : "";
  const addresses = local ? (app?.addresses ?? []).map((ip) => `${ip}${port}`) : [location.protocol === "https:" ? location.origin : location.host];

  const phonePage = addresses[0]?.startsWith("https:") ? addresses[0] : `http://${addresses[0]}`;

  return (
    <AdminLayout title="Desktop and phone app" requireSuperAdmin>
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[300px_minmax(0,1fr)]">
        <div className="space-y-5">
        <Panel title="Download for computer">
          <div className="space-y-3 p-5">
            {(app?.files ?? []).map((f) => f.builtAt ? (
              <a key={f.platform} href={DESKTOP_DOWNLOAD(f.platform)} data-testid={`download-${f.platform}`} className="flex items-center gap-3 rounded-xl bg-primary px-4 py-3 text-primary-foreground hover:opacity-95">
                <Download className="h-5 w-5 shrink-0" />
                <span><b className="block text-sm">Download for {NAMES[f.platform]}</b><span className="text-xs opacity-90">{f.sizeMb} MB</span></span>
              </a>
            ) : (
              <p key={f.platform} className="rounded-xl border px-4 py-3 text-xs text-muted-foreground">The {NAMES[f.platform]} app has not been made yet.</p>
            ))}
            <div className="rounded-xl border px-4 py-3" data-testid="server-address">
              <p className="text-xs text-muted-foreground">Server address, typed once when the app first opens</p>
              {addresses.map((a) => <p key={a} className="mt-1 select-all break-all font-mono text-base font-semibold">{a}</p>)}
              {!addresses.length && <p className="mt-1 text-sm">Connect this computer to the Wi-Fi to see it.</p>}
            </div>
            {local && <p className="text-xs text-muted-foreground">The app works while this computer is on and Moon Grill is running, on the same Wi-Fi.</p>}
          </div>
        </Panel>
        <Panel title="Phone app">
          <div className="space-y-3 p-5 text-xs" data-testid="phone-app">
            {addresses[0] && <QrCode text={`${phonePage}/app`} className="mx-auto h-44 w-44 rounded-xl border" />}
            <p>Scan this with a phone camera. It opens the page to get the app, for guests and staff.</p>
            <a href="/app" target="_blank" rel="noreferrer" className="block rounded-xl border px-4 py-3 text-center text-sm font-semibold hover:bg-muted">See the page</a>
            <p className="text-muted-foreground">Staff sign in on the phone with their website login, not a desktop login.</p>
          </div>
        </Panel>
        </div>

        <Panel title="Desktop logins" action={<button data-testid="desktop-add" onClick={() => { setForm({ ...empty, password: makePassword() }); setAdding(true); }} className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"><Plus className="h-3.5 w-3.5" /> Add desktop login</button>}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs" data-testid="desktop-logins">
              <thead className="border-b bg-muted/50 text-muted-foreground"><tr>{["Name", "Job", "Branch", "Last sign in", "Status", ""].map((h, i) => <th key={i} className="px-3 py-3 font-medium">{h}</th>)}</tr></thead>
              <tbody className="divide-y">
                {(users ?? []).map((u) => (
                  <tr key={u.id} data-testid={`desktop-user-${u.username}`} className={cn(!u.isActive && "bg-muted/40 text-muted-foreground")}>
                    <td className="px-3 py-3"><p className="font-medium">{u.fullName}</p><p className="font-mono text-[11px] text-muted-foreground">{u.username}</p></td>
                    <td className="px-3 py-3"><select aria-label={`Job of ${u.fullName}`} value={u.roleId} onChange={(e) => update(u.id, { roleId: Number(e.target.value) })} className="h-9 max-w-32 rounded-md border bg-background px-1.5">{jobs.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></td>
                    <td className="px-3 py-3"><select aria-label={`Branch of ${u.fullName}`} value={u.branchId ?? ""} onChange={(e) => update(u.id, { branchId: Number(e.target.value) })} className="h-9 max-w-32 rounded-md border bg-background px-1.5">{u.branchId == null && <option value="">Choose...</option>}{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></td>
                    <td className="px-3 py-3">{when(u.lastLoginAt)}</td>
                    <td className="px-3 py-3"><span className={cn("rounded-full px-2.5 py-1 font-medium", u.isActive ? "bg-emerald-100 text-emerald-800" : "bg-muted")}>{u.isActive ? "On" : "Off"}</span></td>
                    <td className="px-3 py-3">
                      <div className="flex justify-end gap-1.5">
                        <button onClick={() => setChanging({ user: u, password: makePassword() })} className="whitespace-nowrap rounded-md border px-2.5 py-1.5 font-medium text-foreground hover:bg-muted">New password</button>
                        <button disabled={save.isPending} onClick={() => update(u.id, { isActive: !u.isActive })} className={cn("whitespace-nowrap rounded-md border px-2.5 py-1.5 font-medium", u.isActive ? "border-rose-200 text-rose-700 hover:bg-rose-50" : "border-emerald-300 text-emerald-800 hover:bg-emerald-50")}>{u.isActive ? "Switch off" : "Switch on"}</button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!users?.length && <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">{isLoading ? "Loading..." : error ? (error as Error).message : "No desktop logins yet. Add one for each person who will use the app."}</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="border-t px-4 py-3 text-xs text-muted-foreground">These logins work only in the desktop app. Website logins do not work there. Switching one off signs that person out at once.</p>
        </Panel>
      </div>

      {(adding || changing || ready) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4">
          <div role="dialog" aria-modal="true" className="w-full max-w-md rounded-2xl border bg-card p-6 shadow-xl">
            {ready ? (
              <div data-testid="desktop-ready">
                <h3 className="font-display text-2xl">Write this down</h3>
                <p className="mt-1 text-sm text-muted-foreground">The password is not shown again.</p>
                <dl className="my-4 space-y-2 rounded-xl border bg-background p-4 text-sm">
                  <div className="flex justify-between gap-3"><dt>Username</dt><dd className="select-all font-mono font-semibold" data-testid="ready-username">{ready.username}</dd></div>
                  <div className="flex justify-between gap-3"><dt>Password</dt><dd className="select-all font-mono font-semibold" data-testid="ready-password">{ready.password}</dd></div>
                </dl>
                <button onClick={() => setReady(null)} className="w-full rounded-lg bg-primary py-2.5 text-sm font-semibold text-primary-foreground">I wrote it down</button>
              </div>
            ) : (
              <form className="space-y-3 text-xs" onSubmit={(e) => {
                e.preventDefault();
                if (changing) save.mutate({ run: () => erpApi.updateStaffUser(changing.user.id, { password: changing.password }), done: () => { setReady({ username: changing.user.username, password: changing.password }); setChanging(null); } });
                else add();
              }}>
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-2 font-display text-2xl">{changing ? <><KeyRound className="h-5 w-5 text-primary" /> New password</> : <><Monitor className="h-5 w-5 text-primary" /> Desktop login</>}</h3>
                  <button type="button" aria-label="Close" onClick={() => { setAdding(false); setChanging(null); }}><X className="h-5 w-5" /></button>
                </div>
                {changing ? (
                  <label className="block font-medium">Password for {changing.user.fullName}<input required minLength={8} value={changing.password} onChange={(e) => setChanging({ ...changing, password: e.target.value })} className={cn(field, "mt-1 font-mono")} /></label>
                ) : (
                  <>
                    <label className="block font-medium">Name<input required autoFocus data-testid="desktop-name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="Person or counter" className={cn(field, "mt-1")} /></label>
                    <label className="block font-medium">Job<select required data-testid="desktop-job" value={form.roleId} onChange={(e) => setForm({ ...form, roleId: e.target.value })} className={cn(field, "mt-1")}><option value="">Choose...</option>{jobs.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
                    <label className="block font-medium">Branch<select required data-testid="desktop-branch" value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value })} className={cn(field, "mt-1")}><option value="">Choose...</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
                    <label className="block font-medium">Username<input required minLength={2} autoComplete="off" data-testid="desktop-username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} placeholder="e.g. counter1" className={cn(field, "mt-1 font-mono")} /></label>
                    <label className="block font-medium">Password (at least 8 letters or numbers)<input required minLength={8} autoComplete="off" data-testid="desktop-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className={cn(field, "mt-1 font-mono")} /></label>
                  </>
                )}
                <button data-testid="desktop-save" disabled={save.isPending} className="w-full rounded-lg bg-primary py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50">{save.isPending ? "Saving..." : "Save"}</button>
              </form>
            )}
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
