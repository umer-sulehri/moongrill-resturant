import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useListBranches } from "@workspace/api-client-react";
import { AdminLayout, Panel, signInAs } from "@/components/admin-layout";
import { useAdminScope } from "@/lib/store";
import { erpApi, type RoleRecord, type StaffUserRecord } from "@/lib/erp-api";
import { useStaff } from "@/lib/staff";
import { Field } from "@/components/field";
import { useToast } from "@/hooks/use-toast";
import { LogIn, Pencil, ShieldCheck, Plus, Trash2, Check, UserCheck, X } from "lucide-react";

export default function RolesPage() {
  const { activeRoleSlug, setActiveRoleSlug } = useAdminScope();
  const { isSuperAdmin } = useStaff();
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["erp", "roles"],
    queryFn: erpApi.getRoles,
  });

  const roles = data?.roles ?? [];
  // Only the Super Admin can give someone the Owner or Super Admin job.
  const canGive = (r: RoleRecord) => isSuperAdmin || !["super-admin", "owner"].includes(r.slug);
  const allPermissions = data?.allPermissions ?? [];

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [draftPerms, setDraftPerms] = useState<string[]>([]);
  const [draftName, setDraftName] = useState("");
  const [draftDesc, setDraftDesc] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [newRole, setNewRole] = useState({ name: "", description: "", permissions: ["dashboard.view"] as string[] });
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [newUser, setNewUser] = useState({ username: "", fullName: "", password: "", roleId: "", branchId: "" });
  const [resetPwdUser, setResetPwdUser] = useState<{ id: number; username: string } | null>(null);
  const [newPassword, setNewPassword] = useState("");

  const { data: branches = [] } = useListBranches();
  const { data: authData } = useQuery({ queryKey: ["auth", "me"], queryFn: erpApi.authMe });
  const { data: staffUsers = [] } = useQuery({
    queryKey: ["auth", "users"],
    queryFn: () => erpApi.listStaffUsers(),
  });

  const [asBranch, setAsBranch] = useState("");
  const asBranchId = Number(asBranch) || branches[0]?.id;
  const enter = (roleId: number, branchId?: number | null) =>
    signInAs(roleId, branchId).catch((e: Error) => toast({ title: "Could not sign in as this job", description: e.message, variant: "destructive" }));

  const createStaffUser = useMutation({
    mutationFn: () =>
      erpApi.createStaffUser({
        username: newUser.username,
        fullName: newUser.fullName,
        password: newUser.password,
        roleId: Number(newUser.roleId),
        branchId: newUser.branchId ? Number(newUser.branchId) : null,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["auth", "users"] });
      setShowCreateUser(false);
      setNewUser({ username: "", fullName: "", password: "", roleId: "", branchId: "" });
      toast({ title: "Staff login added" });
    },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  const updateStaffUser = useMutation({
    mutationFn: ({ id, roleId, password }: { id: number; roleId?: number; password?: string }) =>
      erpApi.updateStaffUser(id, { roleId, password }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["auth", "users"] });
      setResetPwdUser(null);
      setNewPassword("");
      toast({ title: "Staff login updated" });
    },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  const [editUser, setEditUser] = useState<StaffUserRecord | null>(null);
  const [deleteUser, setDeleteUser] = useState<{ id: number; username: string; fullName: string; roleName: string } | null>(null);
  const deleteStaffUser = useMutation({
    mutationFn: (id: number) => erpApi.deleteStaffUser(id),
    onSuccess: () => toast({ title: `Login ${deleteUser?.username} deleted` }),
    onError: (e: Error) => toast({ title: "Not deleted", description: e.message, variant: "destructive" }),
    onSettled: () => {
      setDeleteUser(null);
      qc.invalidateQueries({ queryKey: ["auth", "users"] });
    },
  });

  // A Super Admin sees every branch; everyone else works in one.
  const needsBranch = !!authData?.user?.canAccessAllBranches && !newUser.branchId && roles.find((r) => r.id === Number(newUser.roleId))?.slug !== "super-admin";

  const selectedRole: RoleRecord | null = roles.find((r) => r.id === selectedId) ?? roles[0] ?? null;

  useEffect(() => {
    if (selectedRole) {
      setSelectedId(selectedRole.id);
      setDraftPerms(selectedRole.permissions);
      setDraftName(selectedRole.name);
      setDraftDesc(selectedRole.description ?? "");
    }
  }, [selectedRole?.id]);

  const saveRole = useMutation({
    mutationFn: () =>
      erpApi.updateRole(selectedRole!.id, {
        name: draftName,
        description: draftDesc || null,
        permissions: draftPerms,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp", "roles"] });
      toast({ title: "Saved", description: "It works from now on." });
    },
    onError: (e: Error) => toast({ title: "Failed to save role", description: e.message, variant: "destructive" }),
  });

  const createRole = useMutation({
    mutationFn: () =>
      erpApi.createRole({
        name: newRole.name,
        description: newRole.description || null,
        permissions: newRole.permissions,
      }),
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ["erp", "roles"] });
      setShowCreate(false);
      setSelectedId(created.id);
      setNewRole({ name: "", description: "", permissions: ["dashboard.view"] });
      toast({ title: `Custom role "${created.name}" created` });
    },
    onError: (e: Error) => toast({ title: "Failed to create role", description: e.message, variant: "destructive" }),
  });

  const deleteRole = useMutation({
    mutationFn: (id: number) => erpApi.deleteRole(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp", "roles"] });
      setSelectedId(null);
      toast({ title: "Role deleted" });
    },
    onError: (e: Error) => toast({ title: "Cannot delete role", description: e.message, variant: "destructive" }),
  });

  const toggleDraftPerm = (key: string) => {
    setDraftPerms((prev) => (prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key]));
  };

  const toggleNewPerm = (key: string) => {
    setNewRole((prev) => ({
      ...prev,
      permissions: prev.permissions.includes(key)
        ? prev.permissions.filter((p) => p !== key)
        : [...prev.permissions, key],
    }));
  };

  // Group permissions by domain
  const grouped = allPermissions.reduce<Record<string, typeof allPermissions>>((acc, p) => {
    (acc[p.group] ??= []).push(p);
    return acc;
  }, {});

  return (
    <AdminLayout
      title="Staff logins"
      requiredPermission="roles.manage"
      actions={isSuperAdmin &&
        <button
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-foreground px-3.5 py-2 text-xs font-medium"
        >
          <Plus className="h-3.5 w-3.5" /> New job type
        </button>
      }
    >
      <div className="mb-5 rounded-xl border bg-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-primary" /> What each job can open
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {isSuperAdmin ? 'Tap a job to see its pages. "Sign in as" lets you work as that job in the branch you choose.' : 'Tap a job to see its pages. "See as this job" shows you exactly what that person sees.'}
          </p>
        </div>
        {isSuperAdmin && (
          <label className="flex items-center gap-2 text-xs">
            <span className="text-muted-foreground">Sign in as, at branch</span>
            <select value={asBranchId ?? ""} onChange={(e) => setAsBranch(e.target.value)} data-testid="as-branch" className="h-9 rounded-md border bg-background px-2 font-medium">
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
        )}
      </div>

      {isLoading ? (
        <div className="p-10 text-center text-muted-foreground">Loading roles...</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Role List */}
          <div className="lg:col-span-4 space-y-2">
            {roles.map((r) => {
              const selected = selectedRole?.id === r.id;
              const isActive = activeRoleSlug === r.slug;
              return (
                <div
                  key={r.id}
                  onClick={() => setSelectedId(r.id)}
                  className={`cursor-pointer rounded-xl border p-4 transition-all ${
                    selected ? "border-primary bg-card shadow-sm ring-1 ring-primary/30" : "bg-card/70 hover:bg-card"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-sm flex items-center gap-1.5">
                        {r.name}
                        {r.isSystem && (
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-normal text-muted-foreground">
                            System
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-2">{r.description}</p>
                    </div>
                    <span className="font-mono text-[11px] rounded-full bg-muted px-2 py-0.5 shrink-0">
                      {r.permissions.length}/{allPermissions.length}
                    </span>
                  </div>
                  <div className="mt-3 flex items-center justify-between pt-2 border-t">
                    {isSuperAdmin ? (r.slug === "super-admin" ? <span className="text-[11px] text-muted-foreground">This is you</span> : (
                      <button
                        type="button"
                        data-testid={`sign-in-as-${r.slug}`}
                        onClick={(e) => { e.stopPropagation(); void enter(r.id, asBranchId); }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                      >
                        <LogIn className="h-3.5 w-3.5" /> Sign in as {r.name}
                      </button>
                    )) : r.slug !== "super-admin" && <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveRoleSlug(r.slug);
                        toast({ title: `Now showing what a ${r.name} sees` });
                      }}
                      className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                        isActive ? "text-emerald-700" : "text-primary hover:underline"
                      }`}
                    >
                      <UserCheck className="h-3.5 w-3.5" />
                      {isActive ? "Showing now" : "See as this job"}
                    </button>}
                    {isSuperAdmin && !r.isSystem && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (confirm(`Delete the job ${r.name}?`)) deleteRole.mutate(r.id);
                        }}
                        className="text-muted-foreground hover:text-rose-600"
                        title="Delete this job"
                        aria-label={`Delete the job ${r.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Granular Permission Editor */}
          {selectedRole && (
            <Panel
              className="lg:col-span-8"
              title={`What ${selectedRole.name} can open`}
              action={isSuperAdmin &&
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setDraftPerms(allPermissions.map((p) => p.key))}
                    className="rounded-md border px-2.5 py-1 text-[11px] hover:border-primary"
                  >
                    Choose all
                  </button>
                  <button
                    onClick={() => setDraftPerms(["dashboard.view"])}
                    className="rounded-md border px-2.5 py-1 text-[11px] hover:border-primary"
                  >
                    Clear
                  </button>
                  <button
                    disabled={saveRole.isPending}
                    onClick={() => saveRole.mutate()}
                    className="inline-flex items-center gap-1 rounded-md bg-primary text-primary-foreground px-3.5 py-1.5 text-xs font-medium disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" /> {saveRole.isPending ? "Saving..." : "Save"}
                  </button>
                </div>
              }
            >
              <div className="p-5 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block mb-1 font-medium">Job name</label>
                    <input
                      aria-label="Job name"
                      value={draftName}
                      disabled={!isSuperAdmin}
                      onChange={(e) => setDraftName(e.target.value)}
                      className="w-full rounded-lg border px-3 py-2 bg-background"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium">Description</label>
                    <input
                      aria-label="Description"
                      value={draftDesc}
                      disabled={!isSuperAdmin}
                      onChange={(e) => setDraftDesc(e.target.value)}
                      className="w-full rounded-lg border px-3 py-2 bg-background"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {Object.entries(grouped).map(([group, perms]) => (
                    <div key={group} className="rounded-xl border p-3.5 bg-background/50">
                      <p className="text-[11px] uppercase tracking-wider font-semibold text-muted-foreground mb-2.5">
                        {group}
                      </p>
                      <div className="space-y-2">
                        {perms.map((p) => {
                          const checked = draftPerms.includes(p.key);
                          return (
                            <label key={p.key} className="flex items-start gap-2.5 cursor-pointer text-xs">
                              <input
                                disabled={!isSuperAdmin}
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleDraftPerm(p.key)}
                                className="mt-0.5 rounded border-border accent-primary"
                              />
                              <span>
                                <span className="font-medium text-foreground block">{p.label}</span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </Panel>
          )}
        </div>
      )}

      {/* Staff Login Accounts Management (Owner & Super Admin) */}
      <Panel
        className="mt-6"
        title="Website logins"
        action={
          <button
            onClick={() => setShowCreateUser(true)}
            className="inline-flex items-center gap-1 rounded-md bg-primary text-primary-foreground px-3 py-1.5 text-xs font-medium"
          >
            <Plus className="h-3.5 w-3.5" /> Add staff login
          </button>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/50 text-muted-foreground border-b">
              <tr>
                <th className="px-4 py-3">Username</th>
                <th className="px-4 py-3">Staff Name</th>
                <th className="px-4 py-3">Branch</th>
                <th className="px-4 py-3">Job</th>
                <th className="px-4 py-3">Can open</th>
                <th className="px-4 py-3 text-right">Change</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {staffUsers.map((u) => {
                const branchLabel =
                  u.roleSlug === "super-admin"
                    ? "All branches"
                    : u.branchId == null ? "No branch yet"
                    : branches.find((b) => b.id === u.branchId)?.name ?? `Branch #${u.branchId}`;
                return (
                <tr key={u.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3 font-mono font-semibold">{u.username}{!u.isActive && <span className="ml-2 rounded-full bg-rose-100 px-2 py-0.5 font-sans text-[11px] font-medium text-rose-800">Off</span>}</td>
                  <td className="px-4 py-3">{u.fullName}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${u.roleSlug === "super-admin" ? "bg-primary/10 text-primary" : "bg-muted text-foreground"}`}>
                      {branchLabel}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      aria-label={`Job of ${u.fullName}`}
                      value={u.roleId}
                      disabled={!isSuperAdmin && ["super-admin", "owner"].includes(u.roleSlug)}
                      onChange={(e) => updateStaffUser.mutate({ id: u.id, roleId: Number(e.target.value) })}
                      className="rounded-md border bg-background px-2 py-1 text-xs"
                    >
                      {roles.filter((r) => canGive(r) || r.id === u.roleId).map((r) => (
                        <option key={r.id} value={r.id}>{r.name}</option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    {u.roleSlug === "super-admin" || u.roleSlug === "owner" ? (
                      <span className="rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 text-[11px] font-medium">
                        Everything
                      </span>
                    ) : (
                      <span className="rounded-full bg-muted text-muted-foreground px-2.5 py-0.5 text-[11px]">
                        Own pages only
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    {isSuperAdmin && u.roleSlug !== "super-admin" && u.branchId != null && (
                      <button data-testid={`sign-in-user-${u.username}`} onClick={() => void enter(u.roleId, u.branchId)} className="mr-1.5 rounded-md border border-primary px-2.5 py-1 text-[11px] text-primary hover:bg-primary/5">
                        Sign in as
                      </button>
                    )}
                    {isSuperAdmin ? (
                      <button
                        data-testid={`edit-user-${u.username}`}
                        onClick={() => setEditUser(u)}
                        className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] hover:border-primary hover:text-primary"
                      >
                        <Pencil className="h-3 w-3" /> Edit
                      </button>
                    ) : (
                      <button
                        onClick={() => { setResetPwdUser({ id: u.id, username: u.username }); setNewPassword(""); }}
                        className="rounded-md border px-2.5 py-1 text-[11px] hover:border-primary hover:text-primary"
                      >
                        New password
                      </button>
                    )}
                    {isSuperAdmin && u.id !== authData?.user?.id && (
                      <button
                        data-testid={`delete-user-${u.username}`}
                        onClick={() => setDeleteUser(u)}
                        className="ml-1.5 inline-flex items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1 text-[11px] text-rose-700 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3 w-3" /> Delete
                      </button>
                    )}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* Add staff login Modal */}
      {showCreateUser && (
        <div className="fixed inset-0 z-50 bg-foreground/40 flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl border max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-2xl">Add staff login</h3>
              <button aria-label="Close" onClick={() => setShowCreateUser(false)}><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <Field label="Username, used to sign in *"><input placeholder="e.g. nightmanager" value={newUser.username} onChange={(e) => setNewUser({ ...newUser, username: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" /></Field>
              <Field label="Full name *"><input placeholder="e.g. Ali Raza" value={newUser.fullName} onChange={(e) => setNewUser({ ...newUser, fullName: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" /></Field>
              <Field label="Password *"><input type="password" placeholder="At least 8 letters or numbers" value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" /></Field>
              <Field label="Job *"><select value={newUser.roleId} onChange={(e) => setNewUser({ ...newUser, roleId: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background">
                <option value="">Choose the job</option>
                {roles.filter(canGive).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select></Field>
              {authData?.user?.canAccessAllBranches && (
                <Field label="Branch *"><select value={newUser.branchId} onChange={(e) => setNewUser({ ...newUser, branchId: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background">
                  <option value="">Choose the branch</option>
                  {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select></Field>
              )}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setShowCreateUser(false)} className="rounded-lg border px-4 py-2 text-xs">Cancel</button>
              <button disabled={!newUser.username || !newUser.fullName || newUser.password.length < 8 || !newUser.roleId || needsBranch} onClick={() => createStaffUser.mutate()} className="rounded-lg bg-primary text-primary-foreground px-4 py-2 text-xs font-medium disabled:opacity-50">
                {!newUser.username ? "Type a username" : !newUser.fullName ? "Type the full name" : newUser.password.length < 8 ? "Password needs 8 letters or more" : !newUser.roleId ? "Choose the job" : needsBranch ? "Choose the branch" : "Save"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetPwdUser && (
        <div className="fixed inset-0 z-50 bg-foreground/40 flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl border max-w-sm w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-2xl">New password for {resetPwdUser.username}</h3>
              <button aria-label="Close" onClick={() => setResetPwdUser(null)}><X className="h-5 w-5" /></button>
            </div>
            <Field label="New password"><input type="password" placeholder="At least 8 letters or numbers" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="w-full rounded-lg border px-3 py-2 text-xs bg-background" /></Field>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setResetPwdUser(null)} className="rounded-lg border px-4 py-2 text-xs">Cancel</button>
              <button disabled={newPassword.length < 8} onClick={() => updateStaffUser.mutate({ id: resetPwdUser.id, password: newPassword })} className="rounded-lg bg-primary text-primary-foreground px-4 py-2 text-xs font-medium disabled:opacity-50">
                Save password
              </button>
            </div>
          </div>
        </div>
      )}

      {editUser && <EditLogin user={editUser} self={editUser.id === authData?.user?.id} roles={roles} branches={branches} onClose={() => setEditUser(null)} />}

      {/* Delete login Modal */}
      {deleteUser && (
        <div className="fixed inset-0 z-50 bg-foreground/40 flex items-center justify-center p-4">
          <div role="dialog" aria-modal="true" aria-label={`Delete login ${deleteUser.username}`} className="bg-card rounded-2xl border max-w-sm w-full p-6 shadow-xl">
            <h3 className="font-display text-2xl break-words">Delete login {deleteUser.username}?</h3>
            <p className="mt-2 text-sm">{deleteUser.fullName} · {deleteUser.roleName}</p>
            <p className="mt-2 text-sm text-muted-foreground">This person is signed out and cannot sign in again. Orders and bills they made stay. You cannot undo this.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button disabled={deleteStaffUser.isPending} onClick={() => setDeleteUser(null)} className="rounded-lg border px-4 py-2 text-sm">Keep login</button>
              <button disabled={deleteStaffUser.isPending} onClick={() => deleteStaffUser.mutate(deleteUser.id)} data-testid="button-confirm-delete-user" className="rounded-lg bg-destructive text-destructive-foreground px-4 py-2 text-sm font-medium disabled:opacity-50">
                {deleteStaffUser.isPending ? "Deleting..." : "Delete login"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New job type Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-foreground/40 flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl border max-w-2xl w-full p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-2xl">New job type</h3>
              <button aria-label="Close" onClick={() => setShowCreate(false)}><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block mb-1 font-medium">Job name *</label>
                  <input
                    placeholder="e.g. Night Shift Supervisor"
                    value={newRole.name}
                    onChange={(e) => setNewRole({ ...newRole, name: e.target.value })}
                    className="w-full rounded-lg border px-3 py-2 bg-background"
                  />
                </div>
                <div>
                  <label className="block mb-1 font-medium">Description</label>
                  <input
                    placeholder="What this job is for"
                    value={newRole.description}
                    onChange={(e) => setNewRole({ ...newRole, description: e.target.value })}
                    className="w-full rounded-lg border px-3 py-2 bg-background"
                  />
                </div>
              </div>

              <div>
                <p className="font-medium mb-2">What can they open? ({newRole.permissions.length} selected)</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto pr-1">
                  {allPermissions.map((p) => (
                    <label key={p.key} className="flex items-center gap-2 rounded-lg border p-2.5 cursor-pointer hover:bg-muted/40">
                      <input
                        type="checkbox"
                        checked={newRole.permissions.includes(p.key)}
                        onChange={() => toggleNewPerm(p.key)}
                        className="accent-primary"
                      />
                      <span>
                        <span className="font-medium block">{p.label}</span>
                        <span className="text-[10px] text-muted-foreground">{p.group}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setShowCreate(false)} className="rounded-lg border px-4 py-2 text-xs">Cancel</button>
              <button
                disabled={!newRole.name.trim() || createRole.isPending}
                onClick={() => createRole.mutate()}
                className="rounded-lg bg-primary text-primary-foreground px-4 py-2 text-xs font-medium disabled:opacity-50"
              >
                {createRole.isPending ? "Creating..." : newRole.name.trim() ? "Save" : "Type a name"}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}

function EditLogin({ user, self, roles, branches, onClose }: { user: StaffUserRecord; self: boolean; roles: RoleRecord[]; branches: { id: number; name: string }[]; onClose: () => void }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [d, setD] = useState({ fullName: user.fullName, username: user.username, roleId: user.roleId, branchId: user.branchId, isActive: user.isActive, password: "" });
  const allBranches = roles.find((r) => r.id === d.roleId)?.slug === "super-admin";
  const save = useMutation({
    mutationFn: () => erpApi.updateStaffUser(user.id, {
      fullName: d.fullName,
      username: d.username,
      ...(d.password && { password: d.password }),
      ...(!self && { roleId: d.roleId, branchId: allBranches ? null : d.branchId, isActive: d.isActive }),
    }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["auth"] });
      toast({ title: `Login ${d.username.trim().toLowerCase()} saved` });
      onClose();
    },
    onError: (e: Error) => toast({ title: "Not saved", description: e.message, variant: "destructive" }),
  });
  const missing = d.fullName.trim().length < 2 ? "Type the full name" : d.username.trim().length < 2 ? "Type a username" : !allBranches && !d.branchId ? "Choose the branch" : d.password && d.password.length < 8 ? "Password needs 8 letters or more" : "";
  const box = "w-full rounded-lg border bg-background px-3 py-2 text-sm font-normal disabled:opacity-60";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4">
      <form role="dialog" aria-modal="true" aria-label={`Edit login ${user.username}`} onSubmit={(e) => { e.preventDefault(); if (!missing) save.mutate(); }} className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-2xl border bg-card p-6 shadow-xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <h3 className="min-w-0 break-words font-display text-2xl">Edit login {user.username}</h3>
          <button type="button" aria-label="Close" onClick={onClose}><X className="h-5 w-5" /></button>
        </div>
        <div className="space-y-3">
          <Field label="Full name"><input value={d.fullName} onChange={(e) => setD({ ...d, fullName: e.target.value })} className={box} data-testid="edit-login-name" /></Field>
          <Field label="Username, used to sign in"><input autoComplete="off" autoCapitalize="none" value={d.username} onChange={(e) => setD({ ...d, username: e.target.value })} className={box} data-testid="edit-login-username" /></Field>
          <Field label="Job"><select disabled={self} value={d.roleId} onChange={(e) => setD({ ...d, roleId: Number(e.target.value) })} className={box} data-testid="edit-login-job">
            {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select></Field>
          {allBranches ? <p className="text-sm text-muted-foreground">A Super Admin works in all branches.</p> : (
            <Field label="Branch"><select value={d.branchId ?? ""} onChange={(e) => setD({ ...d, branchId: Number(e.target.value) || null })} className={box} data-testid="edit-login-branch">
              <option value="">Choose the branch</option>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select></Field>
          )}
          <Field label="Can sign in?"><select disabled={self} value={d.isActive ? "yes" : "no"} onChange={(e) => setD({ ...d, isActive: e.target.value === "yes" })} className={box} data-testid="edit-login-active">
            <option value="yes">Yes</option>
            <option value="no">No, switched off</option>
          </select></Field>
          <Field label="New password (leave empty to keep the old one)"><input type="password" autoComplete="new-password" placeholder="At least 8 letters or numbers" value={d.password} onChange={(e) => setD({ ...d, password: e.target.value })} className={box} data-testid="edit-login-password" /></Field>
          {self && <p className="text-xs text-muted-foreground">This is your own login, so you cannot change its job or switch it off.</p>}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border px-4 py-2 text-sm">Cancel</button>
          <button disabled={!!missing || save.isPending} data-testid="edit-login-save" className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">{save.isPending ? "Saving..." : missing || "Save"}</button>
        </div>
      </form>
    </div>
  );
}
