import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useListBranches } from "@workspace/api-client-react";
import { AdminLayout, Panel } from "@/components/admin-layout";
import { todayLocal, niceDate, niceMonth, label } from "@/lib/format";
import { useAdminScope } from "@/lib/store";
import { erpApi, type HrResponse } from "@/lib/erp-api";
import { rs } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { Plus, Printer, CheckCircle2, XCircle, Trash2, X } from "lucide-react";
import { Field } from "@/components/field";
import { AdvanceList, GiveAdvance, advanceLeft } from "@/components/staff-advances";
import { useStaff } from "@/lib/staff";
import { Moon } from "@/components/pill";

const DEPARTMENTS = ["Management", "Front of House", "Kitchen", "Inventory", "Delivery", "Finance", "HR"];

export default function EmployeesPage() {
  const { scope } = useAdminScope();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [tab, setTab] = useState<"employees" | "attendance" | "leaves" | "advances" | "payroll">("employees");
  const [showAddEmp, setShowAddEmp] = useState(false);
  const [showAtt, setShowAtt] = useState(false);
  const [showLeave, setShowLeave] = useState(false);
  const [showPayroll, setShowPayroll] = useState(false);
  const { can } = useStaff();
  const canPay = can("payroll.manage");
  const [advanceFor, setAdvanceFor] = useState<number | "choose" | null>(null);
  const [slip, setSlip] = useState<HrResponse["payroll"][number] | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["erp", "hr", scope],
    queryFn: () => erpApi.getHr(scope),
  });
  const { data: rolesData } = useQuery({ queryKey: ["erp", "roles"], queryFn: erpApi.getRoles });
  const { data: branches = [] } = useListBranches();

  const [empForm, setEmpForm] = useState({
    name: "",
    phone: "",
    email: "",
    branchId: scope ? String(scope) : "",
    department: "Kitchen",
    designation: "",
    joiningDate: todayLocal(),
    baseSalary: "45000",
    roleId: "",
  });

  const [attForm, setAttForm] = useState({
    employeeId: "",
    date: todayLocal(),
    checkIn: "12:00",
    checkOut: "21:00",
    status: "present",
    workingHours: "8",
    overtimeHours: "0",
    notes: "",
  });

  const [leaveForm, setLeaveForm] = useState({
    employeeId: "",
    leaveType: "casual",
    startDate: todayLocal(),
    endDate: todayLocal(),
    days: "1",
    reason: "",
  });

  const [payForm, setPayForm] = useState({
    employeeId: "",
    month: new Date().toISOString().slice(0, 7),
    allowances: "0",
    overtimeHours: "0",
    overtimeRate: "500",
    bonuses: "0",
    advances: "0",
    deductions: "0",
    unpaidLeaveDeduction: "0",
    paymentMethod: "bank",
  });

  const createEmp = useMutation({
    mutationFn: () =>
      erpApi.createEmployee({
        name: empForm.name,
        phone: empForm.phone,
        email: empForm.email || null,
        branchId: empForm.branchId ? Number(empForm.branchId) : null,
        department: empForm.department,
        designation: empForm.designation,
        joiningDate: empForm.joiningDate,
        baseSalary: Number(empForm.baseSalary) || 0,
        roleId: empForm.roleId ? Number(empForm.roleId) : null,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp", "hr"] });
      setShowAddEmp(false);
      toast({ title: "Employee added" });
    },
    onError: (e: Error) => toast({ title: "Not saved", description: e.message, variant: "destructive" }),
  });

  const updateEmpRole = useMutation({
    mutationFn: ({ id, roleId }: { id: number; roleId: number | null }) =>
      erpApi.updateEmployee(id, { roleId }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp", "hr"] });
      toast({ title: "Job updated" });
    },
  });

  const deleteEmp = useMutation({
    mutationFn: (id: number) => erpApi.deleteEmployee(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp", "hr"] });
      toast({ title: "Employee deleted" });
    },
  });

  const logAtt = useMutation({
    mutationFn: () =>
      erpApi.recordAttendance({
        employeeId: Number(attForm.employeeId),
        date: attForm.date,
        checkIn: attForm.checkIn || null,
        checkOut: attForm.checkOut || null,
        status: attForm.status,
        workingHours: Number(attForm.workingHours) || 0,
        overtimeHours: Number(attForm.overtimeHours) || 0,
        notes: attForm.notes || null,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp", "hr"] });
      setShowAtt(false);
      toast({ title: "Attendance saved" });
    },
  });

  const createLeave = useMutation({
    mutationFn: () =>
      erpApi.createLeave({
        employeeId: Number(leaveForm.employeeId),
        leaveType: leaveForm.leaveType,
        startDate: leaveForm.startDate,
        endDate: leaveForm.endDate,
        days: Number(leaveForm.days) || 1,
        reason: leaveForm.reason || null,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp", "hr"] });
      setShowLeave(false);
      toast({ title: "Leave request saved" });
    },
  });

  const decideLeave = useMutation({
    mutationFn: ({ id, status }: { id: number; status: "approved" | "rejected" }) =>
      erpApi.updateLeaveStatus(id, status),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp", "hr"] });
      toast({ title: "Leave updated" });
    },
  });

  const genPayroll = useMutation({
    mutationFn: () =>
      erpApi.generatePayroll({
        employeeId: Number(payForm.employeeId),
        month: payForm.month,
        allowances: Number(payForm.allowances) || 0,
        overtimeHours: Number(payForm.overtimeHours) || 0,
        overtimeRate: Number(payForm.overtimeRate) || 500,
        bonuses: Number(payForm.bonuses) || 0,
        advances: Number(payForm.advances) || 0,
        deductions: Number(payForm.deductions) || 0,
        unpaidLeaveDeduction: Number(payForm.unpaidLeaveDeduction) || 0,
        paymentMethod: payForm.paymentMethod,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp", "hr"] });
      setShowPayroll(false);
      setPayForm((f) => ({ ...f, employeeId: "", advances: "0" }));
      toast({ title: "Salary slip made" });
    },
    onError: (e: Error) => toast({ title: "Slip not made", description: e.message, variant: "destructive" }),
  });

  const markPaid = useMutation({
    mutationFn: (id: number) => erpApi.payPayroll(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["erp", "hr"] });
      qc.invalidateQueries({ queryKey: ["erp", "finance"] });
      toast({ title: "Salary paid. It is also in Money in and out." });
    },
  });

  const summary = data?.summary;
  const employees = data?.employees ?? [];
  const roles = rolesData?.roles ?? [];
  const payPerson = employees.find((e) => e.id === Number(payForm.employeeId));
  const payOwed = payPerson ? advanceLeft(data?.advances, payPerson.id) : 0;
  const n = (v: string) => Number(v) || 0;
  const payBefore = payPerson
    ? Math.max(0, payPerson.baseSalary + n(payForm.allowances) + Math.round(n(payForm.overtimeHours) * (n(payForm.overtimeRate) || 500)) + n(payForm.bonuses) - n(payForm.deductions) - n(payForm.unpaidLeaveDeduction))
    : 0;
  const payProblem = !payPerson ? "Choose an employee" : n(payForm.advances) > payOwed ? "Advance is too much" : n(payForm.advances) > payBefore ? "Advance is more than the salary" : "";

  return (
    <AdminLayout
      title="Staff and salaries"
      requiredPermission="employees.manage"
      actions={
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setShowAtt(true)} className="rounded-lg border bg-card px-3 py-2 text-xs font-medium hover:border-primary">
            Mark attendance
          </button>
          {canPay && <button onClick={() => setAdvanceFor("choose")} data-testid="button-give-advance" className="rounded-lg border bg-card px-3 py-2 text-xs font-medium hover:border-primary">
            Give advance
          </button>}
          <button onClick={() => setShowPayroll(true)} className="rounded-lg border bg-card px-3 py-2 text-xs font-medium hover:border-primary">
            Make salary slip
          </button>
          <button onClick={() => setShowAddEmp(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-foreground px-3.5 py-2 text-xs font-medium">
            <Plus className="h-3.5 w-3.5" /> Add Employee
          </button>
        </div>
      }
    >
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">Working now</p>
          <p className="mt-2 font-mono text-2xl font-semibold">{summary?.activeEmployees ?? 0} / {summary?.totalEmployees ?? 0}</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">Salaries each month</p>
          <p className="mt-2 font-mono text-2xl font-semibold">{rs(summary?.monthlyPayrollBudget ?? 0)}</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">Salaries paid</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-emerald-700">{rs(summary?.totalPaidPayroll ?? 0)}</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">Leave to answer</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-amber-700">{summary?.pendingLeaves ?? 0}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mb-4">
        {[
          { id: "employees", label: `Employees (${employees.length})` },
          { id: "attendance", label: `Attendance (${data?.attendance.length ?? 0})` },
          { id: "leaves", label: `Leave (${data?.leaves.length ?? 0})` },
          { id: "advances", label: `Advances (${data?.advances?.length ?? 0})` },
          { id: "payroll", label: `Salaries (${data?.payroll.length ?? 0})` },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as typeof tab)}
            className={`rounded-lg px-3.5 py-2 text-xs font-medium border ${tab === t.id ? "bg-primary text-primary-foreground border-primary" : "bg-card hover:bg-muted"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="p-10 text-center text-muted-foreground">Loading...</div>
      ) : tab === "employees" ? (
        <Panel title="All employees">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/50 text-muted-foreground border-b">
                <tr>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Joined</th>
                  <th className="px-4 py-3">Monthly salary</th>
                  <th className="px-4 py-3">Advance to take off</th>
                  <th className="px-4 py-3">Job</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {employees.map((e) => (
                  <tr key={e.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <p className="font-medium">{e.name}</p>
                      <p className="text-[11px] font-mono text-muted-foreground">{e.employeeCode} · {e.designation}</p>
                    </td>
                    <td className="px-4 py-3">{e.department}</td>
                    <td className="px-4 py-3 font-mono text-muted-foreground">{e.phone}</td>
                    <td className="px-4 py-3 font-mono text-muted-foreground">{niceDate(e.joiningDate)}</td>
                    <td className="px-4 py-3 font-mono font-semibold">{rs(e.baseSalary)}</td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {advanceLeft(data?.advances, e.id) > 0 && <span className="mr-2 font-mono font-semibold text-amber-800">{rs(advanceLeft(data?.advances, e.id))}</span>}
                      {canPay ? <button onClick={() => setAdvanceFor(e.id)} aria-label={`Give advance to ${e.name}`} className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] hover:border-primary hover:text-primary"><Plus className="h-3 w-3" /> Advance</button> : !advanceLeft(data?.advances, e.id) && "—"}
                    </td>
                    <td className="px-4 py-3">
                      <select
                        aria-label={`Job of ${e.name}`}
                        value={e.roleId ?? ""}
                        onChange={(ev) => updateEmpRole.mutate({ id: e.id, roleId: ev.target.value ? Number(ev.target.value) : null })}
                        className="rounded-md border bg-background px-2 py-1 text-xs mr-2"
                      >
                        <option value="">None</option>
                        {roles.map((r) => (
                          <option key={r.id} value={r.id}>{r.name}</option>
                        ))}
                      </select>
                      <button
                        onClick={() => confirm(`Delete employee ${e.name}?${advanceLeft(data?.advances, e.id) > 0 ? ` They still have ${rs(advanceLeft(data?.advances, e.id))} of advance to give back.` : ""}`) && deleteEmp.mutate(e.id)}
                        className="rounded-md border border-rose-200 text-rose-700 p-1 hover:bg-rose-50 inline-flex align-middle"
                        title="Delete employee"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : tab === "attendance" ? (
        <Panel title="Attendance">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/50 text-muted-foreground border-b">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Came and left</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Hours and extra time</th>
                  <th className="px-4 py-3">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data?.attendance.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-3 font-mono">{niceDate(a.date)}</td>
                    <td className="px-4 py-3 font-medium">{a.employeeName}</td>
                    <td className="px-4 py-3 font-mono text-muted-foreground">{a.checkIn ?? "—"} – {a.checkOut ?? "—"}</td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${a.status === "present" ? "bg-emerald-100 text-emerald-800" : a.status === "late" ? "bg-amber-100 text-amber-800" : "bg-rose-100 text-rose-800"}`}>
                        {label(a.status)}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono">{a.workingHours}h {a.overtimeHours > 0 ? <span className="text-primary">(+{a.overtimeHours}h OT)</span> : ""}</td>
                    <td className="px-4 py-3 text-muted-foreground">{a.notes ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : tab === "leaves" ? (
        <Panel
          title="Leave"
          action={<button onClick={() => setShowLeave(true)} className="rounded-md bg-primary text-primary-foreground px-3 py-1 text-xs font-medium">+ New leave</button>}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/50 text-muted-foreground border-b">
                <tr>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Dates</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data?.leaves.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-3 font-medium">{l.employeeName}</td>
                    <td className="px-4 py-3 capitalize">{l.leaveType} ({l.days}d)</td>
                    <td className="px-4 py-3 font-mono text-muted-foreground">{niceDate(l.startDate)} to {niceDate(l.endDate)}</td>
                    <td className="px-4 py-3 text-muted-foreground">{l.reason ?? "—"}</td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${l.status === "approved" ? "bg-emerald-100 text-emerald-800" : l.status === "rejected" ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-800"}`}>
                        {label(l.status)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {l.status === "pending" && (
                        <div className="inline-flex gap-1.5">
                          <button onClick={() => decideLeave.mutate({ id: l.id, status: "approved" })} className="text-emerald-700 hover:underline inline-flex items-center gap-0.5"><CheckCircle2 className="h-3.5 w-3.5" /> Approve</button>
                          <button onClick={() => decideLeave.mutate({ id: l.id, status: "rejected" })} className="text-rose-700 hover:underline inline-flex items-center gap-0.5"><XCircle className="h-3.5 w-3.5" /> Reject</button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : tab === "advances" && data ? (
        <AdvanceList data={data} canChange={canPay} onGive={() => setAdvanceFor("choose")} />
      ) : (
        <Panel title="Salary slips">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/50 text-muted-foreground border-b">
                <tr>
                  <th className="px-4 py-3">Employee and month</th>
                  <th className="px-4 py-3">Salary</th>
                  <th className="px-4 py-3">Extra</th>
                  <th className="px-4 py-3">Taken off</th>
                  <th className="px-4 py-3">To pay</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data?.payroll.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium">{p.employeeName}</p>
                      <p className="text-[11px] font-mono text-muted-foreground">{niceMonth(p.month)} · {p.department}</p>
                    </td>
                    <td className="px-4 py-3 font-mono">{rs(p.baseSalary)}</td>
                    <td className="px-4 py-3 font-mono text-emerald-700">+{rs(p.allowances + p.overtimePay + p.bonuses)}</td>
                    <td className="px-4 py-3 font-mono text-rose-700">-{rs(p.advances + p.deductions + p.unpaidLeaveDeduction)}</td>
                    <td className="px-4 py-3 font-mono font-semibold text-foreground">{rs(p.netPayable)}</td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${p.status === "paid" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                        {p.status === "paid" ? "Paid" : "Not paid yet"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        <button onClick={() => setSlip(p)} className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] hover:border-primary">
                          <Printer className="h-3 w-3" /> Salary Slip
                        </button>
                        {p.status !== "paid" && (
                          <button onClick={() => markPaid.mutate(p.id)} className="rounded-md bg-emerald-600 text-white px-2.5 py-1 text-[11px] font-medium hover:bg-emerald-700">
                            Pay now
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {/* Printable Salary Slip Modal — Upgraded Official Design */}
      {slip && (
        <div className="fixed inset-0 z-50 bg-foreground/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-card rounded-2xl border max-w-lg w-full p-6 shadow-2xl my-auto">
            <div className="flex items-center justify-between mb-4 no-print">
              <h3 className="font-display text-2xl">Salary slip</h3>
              <button aria-label="Close" onClick={() => setSlip(null)}><X className="h-5 w-5" /></button>
            </div>
            <div className="border-2 border-neutral-200 rounded-xl p-6 space-y-4 text-xs bg-white text-black">
              <div className="flex items-center justify-between border-b-2 border-neutral-200 pb-4">
                <div className="flex items-center gap-3">
                  <Moon className="h-14 w-auto" />
                  <div>
                    <p className="font-display text-lg font-bold tracking-tight">MOON GRILL FAMILY RESTAURANT</p>
                    <p className="text-[11px] text-neutral-600">Zafarwal &amp; Jassar/Narowal · Salary slip</p>
                  </div>
                </div>
                <div className="text-right">
                  <span className="inline-block rounded-full bg-amber-100 text-amber-900 px-2.5 py-0.5 text-[10px] font-bold uppercase">
                    Salary Slip
                  </span>
                  <p className="font-mono font-bold text-sm mt-1">{niceMonth(slip.month)}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 rounded-lg bg-neutral-50 border p-3 text-[11px]">
                <div><span className="text-neutral-500 block">Employee Name</span><strong className="text-sm">{slip.employeeName}</strong></div>
                <div><span className="text-neutral-500 block">Department</span><strong>{slip.department}</strong></div>
                <div><span className="text-neutral-500 block">Payment Status</span><strong className="uppercase">{slip.status}</strong></div>
                <div><span className="text-neutral-500 block">Payment Method</span><strong className="uppercase">{slip.paymentMethod ?? "Bank"}</strong></div>
              </div>

              <div className="grid grid-cols-2 gap-3 font-mono text-[11px]">
                <div className="rounded-lg border p-3 space-y-1.5">
                  <p className="font-sans font-bold text-emerald-800 uppercase text-[10px] border-b pb-1">Earnings</p>
                  <div className="flex justify-between"><span>Basic Salary</span><span>{rs(slip.baseSalary)}</span></div>
                  <div className="flex justify-between"><span>Allowances</span><span>{rs(slip.allowances)}</span></div>
                  <div className="flex justify-between"><span>Overtime ({slip.overtimeHours}h)</span><span>{rs(slip.overtimePay)}</span></div>
                  <div className="flex justify-between"><span>Bonuses</span><span>{rs(slip.bonuses)}</span></div>
                </div>
                <div className="rounded-lg border p-3 space-y-1.5">
                  <p className="font-sans font-bold text-rose-800 uppercase text-[10px] border-b pb-1">Deductions</p>
                  <div className="flex justify-between text-rose-700"><span>Advances</span><span>-{rs(slip.advances)}</span></div>
                  <div className="flex justify-between text-rose-700"><span>Other Deductions</span><span>-{rs(slip.deductions)}</span></div>
                  <div className="flex justify-between text-rose-700"><span>Unpaid Leave</span><span>-{rs(slip.unpaidLeaveDeduction)}</span></div>
                </div>
              </div>

              <div className="rounded-xl bg-amber-50 border border-amber-300 p-4 flex items-center justify-between font-mono">
                <span className="font-sans font-bold text-sm text-neutral-800">TO PAY</span>
                <span className="text-xl font-bold text-[#b44a1f]">{rs(slip.netPayable)}</span>
              </div>

              <div className="grid grid-cols-2 gap-8 pt-6 text-[10px] text-neutral-500 text-center">
                <div className="border-t border-neutral-400 pt-1.5">Authorized Management Signature</div>
                <div className="border-t border-neutral-400 pt-1.5">Employee Signature</div>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2 no-print">
              <button onClick={() => setSlip(null)} className="rounded-lg border px-4 py-2 text-xs">Close</button>
              <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-foreground px-5 py-2 text-xs font-medium">
                <Printer className="h-3.5 w-3.5" /> Print
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Employee Modal — Every Input Labeled */}
      {showAddEmp && (
        <div className="fixed inset-0 z-50 bg-foreground/40 flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl border max-w-lg w-full p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-2xl">Add employee</h3>
              <button aria-label="Close" onClick={() => setShowAddEmp(false)}><X className="h-5 w-5" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="col-span-2">
                <label className="block mb-1 font-medium">Full Name *</label>
                <input placeholder="e.g. Bilal Ahmed" value={empForm.name} onChange={(e) => setEmpForm({ ...empForm, name: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Phone Number *</label>
                <input placeholder="+92 300 1234567" value={empForm.phone} onChange={(e) => setEmpForm({ ...empForm, phone: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Email Address</label>
                <input placeholder="staff@moongrill.pk" value={empForm.email} onChange={(e) => setEmpForm({ ...empForm, email: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Department *</label>
                <select value={empForm.department} onChange={(e) => setEmpForm({ ...empForm, department: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background">
                  {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <label className="block mb-1 font-medium">Job title *</label>
                <input placeholder="e.g. Head Chef" value={empForm.designation} onChange={(e) => setEmpForm({ ...empForm, designation: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
              </div>
              <div>
                <label className="block mb-1 font-medium">Branch</label>
                <select value={empForm.branchId} onChange={(e) => setEmpForm({ ...empForm, branchId: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background">
                  <option value="">All Branches</option>
                  {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block mb-1 font-medium">Monthly salary (Rs.) *</label>
                <input type="number" placeholder="45000" value={empForm.baseSalary} onChange={(e) => setEmpForm({ ...empForm, baseSalary: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" />
              </div>
              <div className="col-span-2">
                <label className="block mb-1 font-medium">Job in this system (optional)</label>
                <select value={empForm.roleId} onChange={(e) => setEmpForm({ ...empForm, roleId: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background">
                  <option value="">None</option>
                  {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setShowAddEmp(false)} className="rounded-lg border px-4 py-2 text-xs">Cancel</button>
              <button disabled={!empForm.name.trim() || !empForm.designation.trim()} onClick={() => createEmp.mutate()} className="rounded-lg bg-primary text-primary-foreground px-4 py-2 text-xs font-medium disabled:opacity-50">
                {!empForm.name.trim() ? "Type the name" : !empForm.designation.trim() ? "Type their job" : "Save"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Attendance Modal */}
      {showAtt && (
        <div className="fixed inset-0 z-50 bg-foreground/40 flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl border max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4"><h3 className="font-display text-2xl">Mark attendance</h3><button aria-label="Close" onClick={() => setShowAtt(false)}><X className="h-5 w-5" /></button></div>
            <div className="space-y-3 text-xs">
              <Field label="Employee *"><select value={attForm.employeeId} onChange={(e) => setAttForm({ ...attForm, employeeId: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background">
                <option value="">Choose employee...</option>
                {employees.map((e) => <option key={e.id} value={e.id}>{e.name} ({e.department})</option>)}
              </select></Field>
              <div className="grid grid-cols-2 gap-2">
                <label className="grid gap-1 font-medium">Day<input type="date" value={attForm.date} onChange={(e) => setAttForm({ ...attForm, date: e.target.value })} className="rounded-lg border px-3 py-2 bg-background" /></label>
                <label className="grid gap-1 font-medium">Did they come?<select value={attForm.status} onChange={(e) => setAttForm({ ...attForm, status: e.target.value })} className="rounded-lg border px-3 py-2 bg-background">
                  <option value="present">Present</option><option value="late">Late</option><option value="half_day">Half day</option><option value="absent">Absent</option>
                </select></label>
                <label className="grid gap-1 font-medium">Came at<input type="time" value={attForm.checkIn} onChange={(e) => setAttForm({ ...attForm, checkIn: e.target.value })} className="rounded-lg border px-3 py-2 bg-background" /></label>
                <label className="grid gap-1 font-medium">Left at<input type="time" value={attForm.checkOut} onChange={(e) => setAttForm({ ...attForm, checkOut: e.target.value })} className="rounded-lg border px-3 py-2 bg-background" /></label>
                <label className="grid gap-1 font-medium">Hours worked<input type="number" placeholder="Hours worked" value={attForm.workingHours} onChange={(e) => setAttForm({ ...attForm, workingHours: e.target.value })} className="rounded-lg border px-3 py-2 bg-background" /></label>
                <label className="grid gap-1 font-medium">Extra hours<input type="number" placeholder="Extra hours" value={attForm.overtimeHours} onChange={(e) => setAttForm({ ...attForm, overtimeHours: e.target.value })} className="rounded-lg border px-3 py-2 bg-background" /></label>
              </div>
              <Field label="Notes (optional)"><input placeholder="e.g. came late because of rain" value={attForm.notes} onChange={(e) => setAttForm({ ...attForm, notes: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" /></Field>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setShowAtt(false)} className="rounded-lg border px-4 py-2 text-xs">Cancel</button>
              <button disabled={!attForm.employeeId} onClick={() => logAtt.mutate()} className="rounded-lg bg-primary text-primary-foreground px-4 py-2 text-xs font-medium disabled:opacity-50">{attForm.employeeId ? "Save" : "Choose an employee"}</button>
            </div>
          </div>
        </div>
      )}

      {/* Leave Modal */}
      {showLeave && (
        <div className="fixed inset-0 z-50 bg-foreground/40 flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl border max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4"><h3 className="font-display text-2xl">New leave</h3><button aria-label="Close" onClick={() => setShowLeave(false)}><X className="h-5 w-5" /></button></div>
            <div className="space-y-3 text-xs">
              <Field label="Employee *"><select value={leaveForm.employeeId} onChange={(e) => setLeaveForm({ ...leaveForm, employeeId: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background">
                <option value="">Choose employee...</option>
                {employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select></Field>
              <Field label="Kind of leave"><select value={leaveForm.leaveType} onChange={(e) => setLeaveForm({ ...leaveForm, leaveType: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background">
                <option value="casual">Short leave</option><option value="sick">Sick leave</option><option value="annual">Yearly leave</option><option value="unpaid">Unpaid leave</option>
              </select></Field>
              <div className="grid grid-cols-3 gap-2">
                <label className="grid gap-1 font-medium">From<input type="date" value={leaveForm.startDate} onChange={(e) => setLeaveForm({ ...leaveForm, startDate: e.target.value })} className="rounded-lg border px-2 py-2 bg-background" /></label>
                <label className="grid gap-1 font-medium">To<input type="date" value={leaveForm.endDate} onChange={(e) => setLeaveForm({ ...leaveForm, endDate: e.target.value })} className="rounded-lg border px-2 py-2 bg-background" /></label>
                <label className="grid gap-1 font-medium">Days<input type="number" min={1} placeholder="Days" value={leaveForm.days} onChange={(e) => setLeaveForm({ ...leaveForm, days: e.target.value })} className="rounded-lg border px-2 py-2 bg-background" /></label>
              </div>
              <Field label="Reason"><input placeholder="e.g. family wedding" value={leaveForm.reason} onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" /></Field>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setShowLeave(false)} className="rounded-lg border px-4 py-2 text-xs">Cancel</button>
              <button disabled={!leaveForm.employeeId} onClick={() => createLeave.mutate()} className="rounded-lg bg-primary text-primary-foreground px-4 py-2 text-xs font-medium disabled:opacity-50">{leaveForm.employeeId ? "Save" : "Choose an employee"}</button>
            </div>
          </div>
        </div>
      )}

      {advanceFor !== null && data && <GiveAdvance data={data} employeeId={advanceFor === "choose" ? null : advanceFor} onClose={() => setAdvanceFor(null)} />}

      {/* Generate Payroll Modal */}
      {showPayroll && (
        <div className="fixed inset-0 z-50 bg-foreground/40 flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl border max-w-lg w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4"><h3 className="font-display text-2xl">Make a salary slip</h3><button aria-label="Close" onClick={() => setShowPayroll(false)}><X className="h-5 w-5" /></button></div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <Field label="Employee *" className="col-span-2"><select value={payForm.employeeId} onChange={(e) => {
                const person = employees.find((x) => x.id === Number(e.target.value));
                setPayForm({ ...payForm, employeeId: e.target.value, advances: String(person ? Math.min(advanceLeft(data?.advances, person.id), person.baseSalary) : 0) });
              }} data-testid="slip-employee" className="w-full rounded-lg border px-3 py-2 bg-background">
                <option value="">Choose employee...</option>
                {employees.map((e) => <option key={e.id} value={e.id}>{e.name} — Base {rs(e.baseSalary)}</option>)}
              </select></Field>
              <div><label className="block mb-1">Month</label><input type="month" value={payForm.month} onChange={(e) => setPayForm({ ...payForm, month: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" /></div>
              <div><label className="block mb-1">Allowance (Rs.)</label><input type="number" value={payForm.allowances} onChange={(e) => setPayForm({ ...payForm, allowances: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" /></div>
              <div><label className="block mb-1">Extra hours</label><input type="number" value={payForm.overtimeHours} onChange={(e) => setPayForm({ ...payForm, overtimeHours: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" /></div>
              <div><label className="block mb-1">Pay for each extra hour (Rs.)</label><input type="number" value={payForm.overtimeRate} onChange={(e) => setPayForm({ ...payForm, overtimeRate: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" /></div>
              <div><label className="block mb-1">Bonus (Rs.)</label><input type="number" value={payForm.bonuses} onChange={(e) => setPayForm({ ...payForm, bonuses: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" /></div>
              <div><label className="block mb-1" htmlFor="slip-advance">Advance to take off (Rs.)</label><input id="slip-advance" type="number" min={0} max={payOwed} value={payForm.advances} onChange={(e) => setPayForm({ ...payForm, advances: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" /></div>
              <div><label className="block mb-1">Other money to take off (Rs.)</label><input type="number" value={payForm.deductions} onChange={(e) => setPayForm({ ...payForm, deductions: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" /></div>
              <div><label className="block mb-1">For unpaid leave (Rs.)</label><input type="number" value={payForm.unpaidLeaveDeduction} onChange={(e) => setPayForm({ ...payForm, unpaidLeaveDeduction: e.target.value })} className="w-full rounded-lg border px-3 py-2 bg-background" /></div>
              {payPerson && (
                <div className="col-span-2 space-y-1 rounded-lg border bg-secondary/40 p-3 text-sm" data-testid="slip-sum">
                  <p className="flex justify-between text-muted-foreground"><span>Advance {payPerson.name} took</span><span>{rs(payOwed)}</span></p>
                  {payOwed > n(payForm.advances) && <p className="flex justify-between text-muted-foreground"><span>Left for the next salary</span><span>{rs(payOwed - n(payForm.advances))}</span></p>}
                  <p className="flex justify-between font-semibold"><span>To pay now</span><span>{rs(Math.max(0, payBefore - n(payForm.advances)))}</span></p>
                </div>
              )}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setShowPayroll(false)} className="rounded-lg border px-4 py-2 text-xs">Cancel</button>
              <button disabled={!!payProblem || genPayroll.isPending} onClick={() => genPayroll.mutate()} className="rounded-lg bg-primary text-primary-foreground px-4 py-2 text-xs font-medium disabled:opacity-50">{payProblem || "Make slip"}</button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
