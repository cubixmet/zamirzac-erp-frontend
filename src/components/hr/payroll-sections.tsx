import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Download, Eye, Printer, RotateCcw, Send } from "lucide-react";
import { toast } from "sonner";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import { KpiCard, Panel, StatusBadge } from "@/components/erp/primitives";
import { DataTable, DetailGrid, FormGrid } from "@/components/erp/DataTable";
import { ExportButtons, SectionHeader } from "@/components/erp/ModuleLayout";
import { Steps } from "@/components/ops/common";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { escapeHtml, inr } from "@/lib/format";
import { months, type Run, type Slip } from "@/data/hr";
import { api } from "@/lib/api";
import { downloadAuthedFile, downloadTabularExport, type PaperSize } from "@/lib/download";
import { useLiveEmployees } from "./attendance-sections";
import { M, Person, axis, k, sum, tip } from "./common";
import { companyConfig as company, gstinAnd } from "@/config/company";
import { CompanyLogo } from "@/components/erp/CompanyLogo";

const flow = ["Draft", "Review", "Approved", "Processed"] as const;

type LiveSlip = Slip & {
  backendId?: number | undefined;
  payrollRunStatus?: string | undefined;
  pfApplicable?: boolean | undefined;
  esiApplicable?: boolean | undefined;
  basicPct?: number | undefined;
  hraPct?: number | undefined;
  conveyancePct?: number | undefined;
  specialPct?: number | undefined;
  expenseClaims?: Array<{ id: number; code: string; title: string; amount: number }> | undefined;
};
type LiveRun = Run & {
  backendId?: number;
  paymentAccountId?: number | null;
  paymentAccountCode?: string;
  paymentAccountName?: string;
  journalEntryNumber?: string;
  slips: LiveSlip[];
};
type PaymentSourceOption = { glAccountId: number; label: string; kind: "Bank" | "Cash" | "GL" };
type SalaryRevisionRow = {
  id: string;
  emp: string;
  effective: string;
  iso: string;
  change: string;
  old: number;
  next: number;
  by: string;
  reason?: string;
};

const currentMonthLabel = () =>
  new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" });

function monthToIsoEnd(monthStr?: string): string {
  if (!monthStr) return new Date().toISOString().slice(0, 10);
  const parsed = Date.parse(`1 ${monthStr}`);
  if (!Number.isNaN(parsed)) {
    const d = new Date(parsed);
    const end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    const y = end.getFullYear();
    const m = String(end.getMonth() + 1).padStart(2, "0");
    const day = String(end.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }
  return new Date().toISOString().slice(0, 10);
}

function mapBackendSlip(s: any): LiveSlip {
  return {
    id: s.code || `PS-${s.id}`,
    backendId: s.id,
    emp: s.employee_code || (s.employee?.code ?? String(s.employee)),
    month: s.month,
    days: Number(s.working_days ?? 30),
    lop: Number(s.lop_days ?? 0),
    basic: Number(s.basic) || 0,
    roleAllowance: Number(s.role_allowance) || 0,
    hra: Number(s.hra) || 0,
    conveyance: Number(s.conveyance) || 0,
    special: Number(s.special) || 0,
    overtime: Number(s.overtime) || 0,
    ta: Number(s.ta) || 0,
    reimbursement: Number(s.reimbursement) || 0,
    adjust: Number(s.adjust) || 0,
    gross: Number(s.gross) || 0,
    pf: Number(s.pf) || 0,
    esi: Number(s.esi) || 0,
    pt: Number(s.pt) || 0,
    tds: Number(s.tds) || 0,
    advance: Number(s.advance) || 0,
    lateMinutes: Number(s.late_minutes) || 0,
    lateDeduction: Number(s.late_deduction) || 0,
    sandwichLopDays: Number(s.sandwich_lop_days) || 0,
    deductions: Number(s.deductions) || 0,
    net: Number(s.net) || 0,
    iso: monthToIsoEnd(s.month),
    payrollRunStatus: s.payroll_run_status || undefined,
    pfApplicable: s.pf_applicable ?? true,
    esiApplicable: s.esi_applicable ?? true,
    basicPct: Number(s.basic_pct ?? 0) || undefined,
    hraPct: Number(s.hra_pct ?? 0) || undefined,
    conveyancePct: Number(s.conveyance_pct ?? 0) || undefined,
    specialPct: Number(s.special_pct ?? 0) || undefined,
    expenseClaims: Array.isArray(s.expense_claims) ? s.expense_claims : undefined,
  };
}

function mapBackendRun(r: any): LiveRun {
  return {
    id: r.code || `PR-${r.id}`,
    backendId: r.id,
    month: r.month,
    status: r.status as Run["status"],
    employees: r.total_employees || 0,
    gross: Number(r.gross_amount) || 0,
    deductions: Number(r.deductions_amount) || 0,
    net: Number(r.net_amount) || 0,
    processed: r.processed_date || "—",
    by: r.processed_by || "Accounts Manager",
    paymentAccountId: r.payment_account ?? null,
    paymentAccountCode: r.payment_account_code || "",
    paymentAccountName: r.payment_account_name || "",
    journalEntryNumber: r.journal_entry_number || "",
    slips: Array.isArray(r.slips) ? r.slips.map(mapBackendSlip) : [],
  };
}

function buildMonthOptions(runs: LiveRun[], extra: string[] = []): string[] {
  return Array.from(new Set([...runs.map((r) => r.month), ...extra, currentMonthLabel(), ...months])).filter(Boolean);
}

export function PayrollDashboard() {
  const { employees, getEmp } = useLiveEmployees();
  const [runs, setRuns] = useState<LiveRun[]>([]);

  useEffect(() => {
    api.get<any>("/hr/payroll-runs/")
      .then((res: any) => {
        const list = Array.isArray(res) ? res : (res?.results ?? []);
        setRuns(list.map(mapBackendRun));
      })
      .catch(() => {});
  }, []);

  const cur: LiveRun = runs[0] ?? {
    id: "NO-RUN",
    month: currentMonthLabel(),
    status: "Draft",
    employees: employees.length,
    gross: 0,
    deductions: 0,
    net: 0,
    processed: "—",
    by: "Payroll Team",
    slips: [],
  };

  const curSlips = cur.slips;
  const deptNames = Array.from(
    new Set([
      ...employees.map((e) => e.dept).filter(Boolean),
      ...curSlips.map((s) => getEmp(s.emp)?.dept || "General"),
    ]),
  );
  const byDept = deptNames.map((dName) => {
    const dSlips = curSlips.filter((s) => (getEmp(s.emp)?.dept || "General") === dName);
    return {
      name: dName.split(" ")[0] || dName,
      gross: sum(dSlips, (s) => s.gross),
      net: sum(dSlips, (s) => s.net),
    };
  });

  const chartData = runs
    .slice()
    .reverse()
    .map((r) => ({ m: r.month.slice(0, 3), gross: r.gross, net: r.net }));

  const statusIdx = flow.indexOf(cur.status);
  const statusHint =
    cur.status === "Processed"
      ? cur.journalEntryNumber
        ? `JV ${cur.journalEntryNumber}${cur.paymentAccountName ? ` · ${cur.paymentAccountName}` : ""}`
        : `Processed ${cur.processed}`
      : cur.status === "Approved"
      ? "Ready to disburse"
      : cur.status === "Review"
      ? "Awaiting approval"
      : runs.length > 0
      ? "Draft — review & submit"
      : "No payroll run generated yet";

  return (
    <>
      <SectionHeader
        title="Payroll dashboard"
        description={`${cur.month} · ${cur.slips.length || employees.length} employees`}
        actions={<ExportButtons exportEndpoint="/hr/payroll-slips/export/" filenamePrefix="payroll_summary" moduleName="Payroll" />}
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        <KpiCard label="Gross payroll" value={inr(cur.gross)} />
        <KpiCard label="Deductions" value={inr(cur.deductions)} hint="PF, ESI, PT, TDS, advances" />
        <KpiCard label="Net payable" value={inr(cur.net)} />
        <KpiCard label="Overtime" value={inr(sum(curSlips, (s) => s.overtime))} />
        <KpiCard label="Travel allowance" value={inr(sum(curSlips, (s) => s.ta))} />
        <KpiCard label="Status" value={cur.status} hint={statusHint} tone={cur.status === "Processed" ? "up" : "down"} />
      </div>
      <Steps steps={[...flow]} current={cur.status === "Processed" ? 4 : Math.max(0, statusIdx)} />
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Payroll trend" description="FY 2026-27">
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid vertical={false} stroke="var(--color-border)" />
                <XAxis dataKey="m" {...axis} />
                <YAxis {...axis} tickFormatter={k} />
                <RTooltip contentStyle={tip} formatter={(v: number) => inr(v)} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="gross" name="Gross" fill="var(--color-chart-4)" radius={[3, 3, 0, 0]} />
                <Bar dataKey="net" name="Net" fill="var(--color-chart-1)" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        <Panel title="Cost by department">
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byDept} layout="vertical" margin={{ left: 20 }}>
                <XAxis type="number" {...axis} tickFormatter={k} />
                <YAxis type="category" dataKey="name" {...axis} width={90} />
                <RTooltip contentStyle={tip} formatter={(v: number) => inr(v)} />
                <Bar dataKey="gross" name="Gross" fill="var(--color-chart-2)" radius={[0, 3, 3, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>
    </>
  );
}

export function SalaryStructure() {
  const { employees, reload } = useLiveEmployees();
  return (
    <>
      <SectionHeader
        title="Salary structure"
        description="India CTC percentage breakup (Basic / HRA / Conveyance / Special), Role allowance, and PF/ESI toggles."
        actions={<ExportButtons exportEndpoint="/hr/employees/export/" filenamePrefix="salary_structure" moduleName="Payroll" />}
      />
      <DataTable
        rows={employees}
        getId={(e) => e.id}
        entity="salary structure"
        search={(e) => `${e.name} ${e.id} ${e.designation}`}
        filters={[{ label: "Departments", get: (e) => e.dept }]}
        removeLabel={null}
        columns={[
          { key: "e", header: "Employee", sort: (e) => e.name, render: (e) => <Person e={e} sub={e.designation} /> },
          { key: "b", header: "Basic", align: "right", sort: (e) => e.basic, render: (e) => inr(e.basic) },
          { key: "ra", header: "Role Allowance", align: "right", sort: (e) => e.roleAllowance || 0, render: (e) => (e.roleAllowance ? inr(e.roleAllowance) : <M>—</M>) },
          { key: "h", header: "HRA", align: "right", render: (e) => inr(e.hra) },
          { key: "c", header: "Conveyance", align: "right", render: (e) => inr(e.conveyance) },
          { key: "s", header: "Special", align: "right", render: (e) => inr(e.special) },
          { key: "g", header: "Gross", align: "right", sort: (e) => e.gross, render: (e) => <b>{inr(e.gross)}</b> },
          { key: "pf", header: "PF / ESI", align: "right", render: (e) => `${e.pfApplicable === false ? "PF Exempt" : inr(Math.round(Math.min(e.basic, 15000) * 0.12))} · ${e.esiApplicable === false ? "ESI Exempt" : "ESI On"}` },
        ]}
        onSave={async (data, item) => {
          if (!item?.pk) {
            toast.error("Employee database ID not available.");
            return false;
          }
          const splitMode = String(data["Split mode"] ?? "India CTC %");
          const ctcAutoSplit = splitMode === "India CTC %";
          const autoSplit = splitMode === "Role-based";
          const basic = Math.max(0, Number(data["Basic (₹)"] ?? item.basic) || 0);
          const roleAllowance = Math.max(0, Number(data["Role allowance (₹)"] ?? (item.roleAllowance || 0)) || 0);
          const hra = Math.max(0, Number(data["HRA (₹)"] ?? item.hra) || 0);
          const conveyance = Math.max(0, Number(data["Conveyance (₹)"] ?? item.conveyance) || 0);
          const special = Math.max(0, Number(data["Special allowance (₹)"] ?? item.special) || 0);
          const pfApplicable = String(data["PF applicable"] ?? "Yes") === "Yes";
          const esiApplicable = String(data["ESI applicable"] ?? "Yes") === "Yes";
          const reason = String(data["Revision reason"] || "").trim();
          const grossTotal = Number(data["Monthly CTC / Gross (₹)"] || 0);
          await api.patch(`/hr/employees/${item.pk}/salary-structure/`, {
            basic_salary: basic,
            role_allowance: roleAllowance,
            hra,
            conveyance,
            special_allowance: special,
            ctc_auto_split: ctcAutoSplit && grossTotal > 0,
            auto_split: autoSplit,
            ...((ctcAutoSplit || autoSplit) && grossTotal > 0 ? { gross_salary: grossTotal } : {}),
            pf_applicable: pfApplicable,
            esi_applicable: esiApplicable,
            ...(reason ? { revision_reason: reason } : {}),
          });
          reload();
          toast.success(`Salary structure updated for ${item.name} and logged to Salary History`);
          return true;
        }}
        form={(e) => (
          <FormGrid
            fields={[
              { label: "Split mode", value: "Manual", options: ["Manual", "India CTC %", "Role-based"] },
              { label: "Monthly CTC / Gross (₹)", value: e?.gross ?? 0, type: "number", min: 0, step: "any", required: false },
              { label: "Basic (₹)", value: e?.basic, type: "number", min: 0, step: "any" },
              { label: "Role allowance (₹)", value: e?.roleAllowance ?? 0, type: "number", min: 0, step: "any", required: false },
              { label: "HRA (₹)", value: e?.hra, type: "number", min: 0, step: "any" },
              { label: "Conveyance (₹)", value: e?.conveyance, type: "number", min: 0, step: "any" },
              { label: "Special allowance (₹)", value: e?.special, type: "number", min: 0, step: "any" },
              { label: "PF applicable", value: e?.pfApplicable === false ? "No" : "Yes", options: ["Yes", "No"] },
              { label: "ESI applicable", value: e?.esiApplicable === false ? "No" : "Yes", options: ["Yes", "No"] },
              { label: "Revision reason", value: "", wide: true, required: false },
            ]}
          />
        )}
      />
    </>
  );
}

export function MonthlyPayroll() {
  const { getEmp } = useLiveEmployees();
  const [runs, setRuns] = useState<LiveRun[]>([]);
  const [month, setMonth] = useState(currentMonthLabel);
  const [confirm, setConfirm] = useState(false);
  const [advancing, setAdvancing] = useState(false);
  const [slip, setSlip] = useState<LiveSlip | null>(null);
  const [liveSlips, setLiveSlips] = useState<LiveSlip[]>([]);
  const [calculating, setCalculating] = useState(false);
  const [paySources, setPaySources] = useState<PaymentSourceOption[]>([]);
  const [selectedPayAccount, setSelectedPayAccount] = useState<string>("");

  const fetchRunsAndSlips = useCallback(() => {
    Promise.allSettled([
      api.get<any>("/hr/payroll-runs/"),
      api.get<any>(`/hr/payroll-slips/?month=${encodeURIComponent(month)}`),
    ]).then(([runRes, slipRes]) => {
      if (runRes.status === "fulfilled") {
        const list = Array.isArray(runRes.value) ? runRes.value : (runRes.value?.results ?? []);
        setRuns(list.map(mapBackendRun));
      }
      if (slipRes.status === "fulfilled") {
        const list = Array.isArray(slipRes.value) ? slipRes.value : (slipRes.value?.results ?? []);
        setLiveSlips(list.map(mapBackendSlip));
      }
    });
  }, [month]);

  useEffect(() => {
    fetchRunsAndSlips();
  }, [fetchRunsAndSlips]);

  useEffect(() => {
    Promise.allSettled([
      api.get<any>("/finance/bank-accounts/"),
      api.get<any>("/finance/cash-accounts/"),
      api.get<any>("/finance/accounts/"),
    ]).then(([bankRes, cashRes, acctRes]) => {
      const options = new Map<number, PaymentSourceOption>();
      if (bankRes.status === "fulfilled") {
        const list = Array.isArray(bankRes.value) ? bankRes.value : (bankRes.value?.results ?? []);
        for (const b of list) {
          if (b.gl_account && b.is_active !== false && !options.has(Number(b.gl_account))) {
            options.set(Number(b.gl_account), {
              glAccountId: Number(b.gl_account),
              label: `${b.gl_account_code || "BANK"} · ${b.bank_name || b.name}`.trim(),
              kind: "Bank",
            });
          }
        }
      }
      if (cashRes.status === "fulfilled") {
        const list = Array.isArray(cashRes.value) ? cashRes.value : (cashRes.value?.results ?? []);
        for (const c of list) {
          if (c.gl_account && c.is_active !== false && !options.has(Number(c.gl_account))) {
            options.set(Number(c.gl_account), {
              glAccountId: Number(c.gl_account),
              label: `${c.gl_account_code || "CASH"} · ${c.name}`.trim(),
              kind: "Cash",
            });
          }
        }
      }
      if (options.size === 0 && acctRes.status === "fulfilled") {
        const list = Array.isArray(acctRes.value) ? acctRes.value : (acctRes.value?.results ?? []);
        for (const a of list) {
          if (!a.is_group && a.is_active !== false && a.account_type === "Assets") {
            options.set(Number(a.id), {
              glAccountId: Number(a.id),
              label: `${a.code} · ${a.name}`,
              kind: "GL",
            });
          }
        }
      }
      const resolved = Array.from(options.values());
      setPaySources(resolved);
      const firstSource = resolved[0];
      if (firstSource) {
        setSelectedPayAccount((prev) => prev || String(firstSource.glAccountId));
      }
    });
  }, []);

  const handleGeneratePayroll = async () => {
    setCalculating(true);
    try {
      const res = await api.post<any>("/hr/payroll-runs/generate_monthly/", { month });
      toast.success(`Payroll generated for ${month} (${res?.total_employees || 0} employees) with Attendance, LOP & Travel Claim sync`);
      fetchRunsAndSlips();
    } catch (err: any) {
      toast.error(err?.message || "Failed to generate payroll");
    } finally {
      setCalculating(false);
    }
  };

  const fallbackRun: LiveRun = {
    id: "",
    month,
    status: "Draft",
    employees: 0,
    gross: 0,
    deductions: 0,
    net: 0,
    processed: "—",
    by: "—",
    slips: [],
  };
  const run = runs.find((r) => r.month === month) ?? fallbackRun;
  const slips: LiveSlip[] = liveSlips;
  const idx = flow.indexOf(run.status);
  const next = flow[idx + 1];
  const monthOptions = useMemo(() => buildMonthOptions(runs, [month]), [runs, month]);

  const advance = async () => {
    if (!run?.id) {
      toast.error(`Generate payroll for ${month} before advancing status.`);
      setConfirm(false);
      return;
    }
    setAdvancing(true);
    try {
      const payload =
        next === "Processed" && selectedPayAccount
          ? { payment_account: Number(selectedPayAccount) }
          : {};
      const res = await api.post<any>(`/hr/payroll-runs/${run.backendId ?? run.id}/advance_status/`, payload);
      fetchRunsAndSlips();
      if (next === "Processed") {
        toast.success(
          res?.journal_entry_number
            ? `${month} payroll processed — GL Voucher ${res.journal_entry_number} posted`
            : `${month} payroll moved to Processed — download bank transfer statement in Payroll Reports`,
        );
      } else {
        toast.success(`${month} payroll moved to ${next}`);
      }
      setConfirm(false);
    } catch (err: any) {
      toast.error(err?.error || err?.detail || err?.message || "Could not advance payroll run status");
    } finally {
      setAdvancing(false);
    }
  };

  return (
    <>
      <SectionHeader
        title="Monthly payroll"
        description="Draft → Review → Approved → Processed"
        actions={
          <>
            <Select value={month} onValueChange={setMonth}>
              <SelectTrigger className="h-9 w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {monthOptions.map((m) => (
                  <SelectItem key={m} value={m}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button size="sm" variant="outline" onClick={handleGeneratePayroll} disabled={calculating || run.status === "Processed"}>
              <RotateCcw className={`size-4 mr-1.5 ${calculating ? "animate-spin" : ""}`} />
              {calculating ? "Calculating..." : "Run / Recalculate Payroll"}
            </Button>
            <ExportButtons exportEndpoint="/hr/payroll-slips/export/" filenamePrefix="monthly_payroll" moduleName="Payroll" />
            {next ? (
              <Button size="sm" disabled={!run.id || slips.length === 0} onClick={() => setConfirm(true)}>
                <Check className="size-4" />
                {next === "Review" ? "Submit for review" : next === "Approved" ? "Approve payroll" : "Process payments"}
              </Button>
            ) : null}
          </>
        }
      />
      <Steps steps={[...flow]} current={run.status === "Processed" ? 4 : Math.max(0, idx)} />
      <div className="grid gap-3 sm:grid-cols-4">
        <KpiCard label="Employees" value={String(slips.length)} />
        <KpiCard label="Gross" value={inr(sum(slips, (s) => s.gross))} />
        <KpiCard label="Deductions" value={inr(sum(slips, (s) => s.deductions))} />
        <KpiCard
          label="Net pay"
          value={inr(sum(slips, (s) => s.net))}
          hint={
            run.status === "Processed"
              ? `Paid ${run.processed}${run.paymentAccountName ? ` from ${run.paymentAccountName}` : ""}${run.journalEntryNumber ? ` · ${run.journalEntryNumber}` : ""}`
              : "Not yet paid"
          }
        />
      </div>
      <DataTable
        rows={slips}
        getId={(s) => s.id}
        entity="payroll line"
        search={(s) => `${getEmp(s.emp)?.name ?? s.emp} ${s.emp}`}
        filters={[{ label: "Departments", get: (s) => getEmp(s.emp)?.dept ?? "General" }]}
        removeLabel={null}
        pageSize={10}
        onRowClick={setSlip}
        extraActions={[{ label: "View payslip", icon: <Eye className="size-4" />, onClick: setSlip }]}
        columns={[
          { key: "e", header: "Employee", sort: (s) => getEmp(s.emp)?.name ?? s.emp, render: (s) => <Person e={getEmp(s.emp)} sub={`${s.days} paid days${s.lop ? ` · ${s.lop} LOP` : ""}`} /> },
          { key: "b", header: "Basic", align: "right", render: (s) => inr(s.basic) },
          { key: "al", header: "Allowances", align: "right", render: (s) => inr(s.hra + s.conveyance + s.special) },
          { key: "ot", header: "Overtime", align: "right", sort: (s) => s.overtime, render: (s) => (s.overtime ? inr(s.overtime) : <M>—</M>) },
          { key: "ta", header: "Travel", align: "right", sort: (s) => s.ta, render: (s) => (s.ta ? inr(s.ta) : <M>—</M>) },
          { key: "reimb", header: "Expense Bills", align: "right", sort: (s) => s.reimbursement || 0, render: (s) => (s.reimbursement ? inr(s.reimbursement) : <M>—</M>) },
          { key: "adj", header: "Adjust.", align: "right", render: (s) => (s.adjust ? inr(s.adjust) : <M>—</M>) },
          { key: "g", header: "Gross", align: "right", sort: (s) => s.gross, render: (s) => inr(s.gross) },
          { key: "d", header: "Deductions", align: "right", sort: (s) => s.deductions, render: (s) => <span className="text-destructive">{inr(s.deductions)}</span> },
          { key: "n", header: "Net", align: "right", sort: (s) => s.net, render: (s) => <b>{inr(s.net)}</b> },
        ]}
        footer={(r) => (
          <tfoot className="border-t border-border bg-muted/40 font-semibold">
            <tr>
              <td colSpan={7} className="p-3 text-right text-sm">
                Total ({r.length})
              </td>
              <td className="p-3 text-right text-sm tabular">{inr(sum(r, (s) => s.gross))}</td>
              <td className="p-3 text-right text-sm tabular">{inr(sum(r, (s) => s.deductions))}</td>
              <td className="p-3 text-right text-sm tabular">{inr(sum(r, (s) => s.net))}</td>
              <td />
            </tr>
          </tfoot>
        )}
      />
      <PayslipDialog slip={slip} onClose={() => setSlip(null)} />
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Move {month} payroll to {next}?</AlertDialogTitle>
            <AlertDialogDescription>
              {next === "Processed"
                ? `This will finalize payment of ${inr(sum(slips, (s) => s.net))} and post a balanced salary disbursement journal entry to the General Ledger.`
                : `The payroll run will transition to ${next} stage.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {next === "Processed" && (
            <div className="space-y-1.5 py-2">
              <label className="text-xs font-medium text-foreground">Pay from (Bank / Cash Account)</label>
              <Select value={selectedPayAccount} onValueChange={setSelectedPayAccount}>
                <SelectTrigger className="h-9 w-full">
                  <SelectValue placeholder="Default Operating Bank / Cash GL" />
                </SelectTrigger>
                <SelectContent>
                  {paySources.map((src) => (
                    <SelectItem key={src.glAccountId} value={String(src.glAccountId)}>
                      {src.label} ({src.kind})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={advancing}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={advancing}
              onClick={(e) => {
                e.preventDefault();
                advance();
              }}
            >
              {advancing ? "Processing..." : "Confirm"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function printPayslip(slip: LiveSlip, e: any, paper: PaperSize = "A4") {
  const pct = (v: number, fallback?: number) => {
    if (fallback && fallback > 0) return ` (${Math.round(fallback)}%)`;
    return slip.gross > 0 && v > 0 ? ` (${Math.round((v / slip.gross) * 100)}%)` : "";
  };
  const earn: [string, number][] = [
    [`Basic${pct(slip.basic, slip.basicPct)}`, slip.basic],
    ["Role allowance", slip.roleAllowance || 0],
    [`House rent allowance${pct(slip.hra, slip.hraPct)}`, slip.hra],
    [`Conveyance${pct(slip.conveyance, slip.conveyancePct)}`, slip.conveyance],
    [`Special allowance${pct(slip.special, slip.specialPct)}`, slip.special],
    ["Overtime", slip.overtime],
    ["Travel allowance", slip.ta],
    [
      slip.expenseClaims?.length
        ? `Expense reimbursements (${slip.expenseClaims.map((c) => c.code).join(", ")})`
        : "Expense reimbursements (bills)",
      slip.reimbursement || 0,
    ],
    ["Other adjustments", slip.adjust],
  ];
  const ded: [string, number][] = [
    [slip.pfApplicable === false ? "Provident fund (Exempt)" : "Provident fund (12%)", slip.pf],
    [slip.esiApplicable === false ? "ESI (Exempt)" : "ESI (0.75%)", slip.esi],
    ["Professional tax", slip.pt],
    ["Income tax (TDS)", slip.tds],
    [`Late deduction (${slip.lateMinutes || 0} min)`, slip.lateDeduction || 0],
    ["Salary advance", slip.advance],
  ];

  const printWindow = window.open("", "_blank");
  if (!printWindow) {
    window.print();
    return;
  }
  const margin = paper === "A5" ? "9mm" : "15mm";
  printWindow.document.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>Payslip_${escapeHtml(slip.id)}_${escapeHtml((e.name || "Employee").replace(/\s+/g, "_"))}</title>
        <style>
          @page { size: ${paper}; margin: ${margin}; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #111; line-height: 1.4; padding: 20px; }
          .header { display: flex; justify-content: space-between; border-bottom: 2px solid #13213f; padding-bottom: 12px; margin-bottom: 16px; }
          .company-name { font-size: 20px; font-weight: bold; color: #13213f; }
          .meta-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; font-size: 12px; background: #f8fafc; padding: 12px; border-radius: 6px; margin-bottom: 20px; }
          .meta-label { color: #64748b; font-size: 10px; text-transform: uppercase; font-weight: 600; }
          .meta-val { font-weight: 600; color: #0f172a; margin-top: 2px; }
          .tables-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
          table { width: 100%; border-collapse: collapse; font-size: 12px; }
          th, td { padding: 7px 10px; border-bottom: 1px solid #e2e8f0; }
          th { text-align: left; background: #f1f5f9; color: #334155; font-size: 11px; text-transform: uppercase; font-weight: 600; }
          .num { text-align: right; }
          .subtotal { font-weight: bold; background: #f8fafc; }
          .net-box { margin-top: 24px; padding: 14px 20px; background: #13213f; color: #fff; font-size: 16px; font-weight: bold; display: flex; justify-content: space-between; border-radius: 6px; }
          .footer-note { margin-top: 24px; font-size: 11px; color: #64748b; text-align: center; border-top: 1px solid #e2e8f0; padding-top: 12px; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <div class="company-name">${escapeHtml(company.name)}</div>
            <div style="font-size: 12px; color: #475569;">${escapeHtml(company.location)}</div>
            <div style="font-size: 12px; color: #475569;">${company.gstin ? `GSTIN: ${escapeHtml(company.gstin)} · ` : ""}Phone: ${escapeHtml(company.phone)}</div>
          </div>
          <div style="text-align: right;">
            <div style="font-size: 18px; font-weight: bold; color: #13213f;">PAYSLIP</div>
            <div style="font-size: 13px; font-weight: 600; color: #475569;">${escapeHtml(slip.month)}</div>
            <div style="font-size: 11px; color: #64748b;">Ref: ${escapeHtml(slip.id)}</div>
          </div>
        </div>
        <div class="meta-grid">
          <div><div class="meta-label">Employee Name</div><div class="meta-val">${escapeHtml(e.name || "—")}</div></div>
          <div><div class="meta-label">Employee ID</div><div class="meta-val">${escapeHtml(e.id || slip.emp)}</div></div>
          <div><div class="meta-label">Department</div><div class="meta-val">${escapeHtml(e.dept || "General")}</div></div>
          <div><div class="meta-label">Designation</div><div class="meta-val">${escapeHtml(e.designation || "Staff")}</div></div>
          <div><div class="meta-label">Paid Days / LOP</div><div class="meta-val">${escapeHtml(slip.days)} days / ${escapeHtml(slip.lop)} LOP</div></div>
          <div><div class="meta-label">Bank Account</div><div class="meta-val">${escapeHtml(e.bank || "Bank")} - ${escapeHtml(e.account || "—")}</div></div>
        </div>
        <div class="tables-grid">
          <div>
            <table>
              <thead><tr><th>Earnings</th><th class="num">Amount (₹)</th></tr></thead>
              <tbody>
                ${earn.filter(([, v]) => v).map(([l, v]) => `<tr><td>${escapeHtml(l)}</td><td class="num">${escapeHtml(inr(v))}</td></tr>`).join("")}
                <tr class="subtotal"><td>Total Earnings</td><td class="num">${escapeHtml(inr(slip.gross))}</td></tr>
              </tbody>
            </table>
          </div>
          <div>
            <table>
              <thead><tr><th>Deductions</th><th class="num">Amount (₹)</th></tr></thead>
              <tbody>
                ${ded.filter(([, v]) => v).map(([l, v]) => `<tr><td>${escapeHtml(l)}</td><td class="num">${escapeHtml(inr(v))}</td></tr>`).join("")}
                <tr class="subtotal"><td>Total Deductions</td><td class="num">${escapeHtml(inr(slip.deductions))}</td></tr>
              </tbody>
            </table>
          </div>
        </div>
        <div class="net-box">
          <span>Net Take-Home Pay</span>
          <span>${escapeHtml(inr(slip.net))}</span>
        </div>
        <div class="footer-note">
          This is a system-generated salary payslip for Zamirzac Solutions ERP. No physical signature is required.
        </div>
      </body>
    </html>
  `);
  printWindow.document.close();
  printWindow.focus();
  setTimeout(() => {
    printWindow.print();
  }, 300);
  toast.success(`Payslip ${slip.id} ready for printing / PDF save`);
}

export function PayslipDialog({ slip, onClose }: { slip: LiveSlip | null; onClose: () => void }) {
  const { getEmp } = useLiveEmployees();
  const [sendingEmail, setSendingEmail] = useState(false);
  const [paperSize, setPaperSize] = useState<PaperSize>("A4");

  if (!slip) return null;
  const e = getEmp(slip.emp);
  const pct = (v: number, fallback?: number) => {
    if (fallback && fallback > 0) return ` (${Math.round(fallback)}%)`;
    return slip.gross > 0 && v > 0 ? ` (${Math.round((v / slip.gross) * 100)}%)` : "";
  };
  const earn: [string, number][] = [
    [`Basic${pct(slip.basic, slip.basicPct)}`, slip.basic],
    ["Role allowance", slip.roleAllowance || 0],
    [`House rent allowance${pct(slip.hra, slip.hraPct)}`, slip.hra],
    [`Conveyance${pct(slip.conveyance, slip.conveyancePct)}`, slip.conveyance],
    [`Special allowance${pct(slip.special, slip.specialPct)}`, slip.special],
    ["Overtime", slip.overtime],
    ["Travel allowance", slip.ta],
    [
      slip.expenseClaims?.length
        ? `Expense reimbursements (${slip.expenseClaims.map((c) => c.code).join(", ")})`
        : "Expense reimbursements (bills)",
      slip.reimbursement || 0,
    ],
    ["Other adjustments", slip.adjust],
  ];
  const ded: [string, number][] = [
    [slip.pfApplicable === false ? "Provident fund (Exempt)" : "Provident fund (12%)", slip.pf],
    [slip.esiApplicable === false ? "ESI (Exempt)" : "ESI (0.75%)", slip.esi],
    ["Professional tax", slip.pt],
    ["Income tax (TDS)", slip.tds],
    [`Late deduction (${slip.lateMinutes || 0} min)`, slip.lateDeduction || 0],
    ["Salary advance", slip.advance],
  ];

  const handleSendEmail = async () => {
    if (!slip.backendId) return;
    setSendingEmail(true);
    try {
      const res = await api.post<any>(`/hr/payroll-slips/${slip.backendId}/send-email/`, {});
      toast.success(res?.message || `Payslip emailed to ${e.email}`);
      onClose();
    } catch (err: any) {
      toast.error(err?.error || err?.detail || err?.message || "Failed to send payslip email");
    } finally {
      setSendingEmail(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Payslip preview</DialogTitle>
          <DialogDescription>{slip.id}</DialogDescription>
        </DialogHeader>
        <div className="max-h-[65vh] overflow-auto rounded-md border border-border bg-card p-5 text-sm">
          <div className="flex items-start justify-between border-b border-border pb-3">
            <div className="flex items-start gap-3">
              <CompanyLogo className="h-12 w-12" />
              <div>
                <p className="text-base font-semibold text-primary">{company.name}</p>
                <p className="text-xs text-muted-foreground">{company.location}</p>
                <p className="text-xs text-muted-foreground">
                  {gstinAnd(company.phone, company.email)}
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className="font-semibold">Payslip</p>
              <p className="text-xs text-muted-foreground">{slip.month}</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-1 py-3 text-xs sm:grid-cols-3">
            {[
              ["Employee", e.name],
              ["ID", e.id],
              ["Designation", e.designation],
              ["Department", e.dept],
              ["Paid days", `${slip.days} / 30`],
              ["LOP days", `${slip.lop}${slip.sandwichLopDays ? ` (incl. ${slip.sandwichLopDays} sandwich)` : ""}`],
              ["Late minutes", `${slip.lateMinutes || 0} min`],
              ["Bank", e.bank],
              ["Account", e.account],
              ["UAN", e.uan],
            ].map(([a, b]) => (
              <div key={a}>
                <M>{a}</M>
                <p className="font-medium">{b}</p>
              </div>
            ))}
          </div>
          <div className="grid gap-4 border-t border-border pt-3 sm:grid-cols-2">
            {([["Earnings", earn, slip.gross], ["Deductions", ded, slip.deductions]] as const).map(([t, rows, total]) => (
              <div key={t}>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t}</p>
                <ul className="space-y-1">
                  {rows
                    .filter(([, v]) => v)
                    .map(([l, v]) => (
                      <li key={l} className="flex justify-between">
                        <span>{l}</span>
                        <span className="tabular">{inr(v)}</span>
                      </li>
                    ))}
                </ul>
                <p className="mt-2 flex justify-between border-t border-border pt-1.5 font-semibold">
                  <span>Total {t.toLowerCase()}</span>
                  <span className="tabular">{inr(total)}</span>
                </p>
              </div>
            ))}
          </div>
          <div className="mt-4 flex items-center justify-between rounded-md bg-primary px-4 py-3 text-primary-foreground">
            <span className="font-medium">Net pay</span>
            <span className="text-lg font-semibold tabular">{inr(slip.net)}</span>
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground">Computer-generated payslip — no signature required.</p>
        </div>
        <DialogFooter className="flex-wrap gap-2">
          <div className="mr-auto inline-flex rounded-md border border-border bg-muted/40 p-0.5 text-xs">
            {(["A4", "A5"] as PaperSize[]).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setPaperSize(sz)}
                className={paperSize === sz ? "rounded bg-primary px-2 py-0.5 font-semibold text-primary-foreground" : "rounded px-2 py-0.5 text-muted-foreground"}
              >
                {sz}
              </button>
            ))}
          </div>
          <Button variant="outline" onClick={() => printPayslip(slip, e, paperSize)}>
            <Printer className="size-4" /> Print ({paperSize})
          </Button>
          {slip.backendId ? (
            <Button
              variant="outline"
              onClick={() =>
                void downloadAuthedFile(
                  `/hr/payroll-slips/${slip.backendId}/pdf/?paper=${paperSize.toLowerCase()}`,
                  `${slip.id}_payslip_${paperSize}.pdf`,
                  `Downloading ${slip.id} (${paperSize}) PDF...`,
                )
              }
            >
              <Download className="size-4" /> PDF ({paperSize})
            </Button>
          ) : null}
          <Button disabled={!slip.backendId || sendingEmail} onClick={handleSendEmail}>
            <Send className="size-4" /> {sendingEmail ? "Sending..." : "Email to employee"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function Payslips() {
  const [slip, setSlip] = useState<LiveSlip | null>(null);
  const { getEmp } = useLiveEmployees();
  const [liveSlips, setLiveSlips] = useState<LiveSlip[]>([]);

  useEffect(() => {
    api.get<any>("/hr/payroll-slips/")
      .then((res) => {
        const list = Array.isArray(res) ? res : (res?.results ?? []);
        setLiveSlips(list.map(mapBackendSlip));
      })
      .catch(() => {});
  }, []);

  return (
    <>
      <SectionHeader title="Payslips" description="Generated and released payslips from monthly payroll runs." />
      <DataTable
        rows={liveSlips}
        getId={(s) => s.id}
        entity="payslip"
        search={(s) => `${getEmp(s.emp)?.name ?? s.emp} ${s.id}`}
        date={(s) => s.iso}
        filters={[
          { label: "Months", get: (s) => s.month },
          { label: "Departments", get: (s) => getEmp(s.emp)?.dept ?? "General" },
        ]}
        removeLabel={null}
        onRowClick={setSlip}
        extraActions={[
          { label: "Preview", icon: <Eye className="size-4" />, onClick: setSlip },
          {
            label: "Download PDF",
            icon: <Download className="size-4" />,
            show: (s) => Boolean(s.backendId),
            onClick: (s) => {
              if (s.backendId) void downloadAuthedFile(`/hr/payroll-slips/${s.backendId}/pdf/`, `${s.id}_payslip.pdf`, `Downloading ${s.id} PDF...`);
            },
          },
          {
            label: "Print",
            icon: <Printer className="size-4" />,
            onClick: (s) => {
              const e = getEmp(s.emp);
              printPayslip(s, e);
            },
          },
        ]}
        columns={[
          { key: "id", header: "Payslip", sort: (s) => s.id, render: (s) => <span className="font-mono text-xs">{s.id}</span> },
          { key: "m", header: "Month", sort: (s) => s.iso, render: (s) => s.month },
          { key: "e", header: "Employee", sort: (s) => getEmp(s.emp)?.name ?? s.emp, render: (s) => <Person e={getEmp(s.emp)} /> },
          { key: "g", header: "Gross", align: "right", render: (s) => inr(s.gross) },
          { key: "n", header: "Net", align: "right", sort: (s) => s.net, render: (s) => <b>{inr(s.net)}</b> },
          {
            key: "st",
            header: "Status",
            render: (s) => {
              const st = s.payrollRunStatus || "Draft";
              return (
                <StatusBadge
                  status={st === "Processed" ? "paid" : st === "Approved" ? "approved" : "pending"}
                  label={st === "Processed" ? "Released" : st}
                />
              );
            },
          },
        ]}
      />
      <PayslipDialog slip={slip} onClose={() => setSlip(null)} />
    </>
  );
}

export function SalaryHistory() {
  const { getEmp } = useLiveEmployees();
  const [rows, setRows] = useState<SalaryRevisionRow[]>([]);

  useEffect(() => {
    api.get<any>("/hr/salary-revisions/")
      .then((res) => {
        const list = Array.isArray(res) ? res : (res?.results ?? []);
        setRows(
          list.map((r: any) => ({
            id: String(r.id),
            emp: r.employee_code || String(r.employee),
            effective: r.effective_date,
            iso: r.effective_date,
            change: r.change_type,
            old: Number(r.previous_gross) || 0,
            next: Number(r.new_gross) || 0,
            by: r.approved_by || "HR Admin",
            reason: r.reason || "",
          })),
        );
      })
      .catch(() => {});
  }, []);

  return (
    <>
      <SectionHeader
        title="Salary history"
        description="Increments, promotions and revisions."
        actions={<ExportButtons exportEndpoint="/hr/salary-revisions/export/" filenamePrefix="salary_history" moduleName="Payroll" />}
      />
      <DataTable
        rows={rows}
        getId={(h) => h.id}
        entity="revision"
        search={(h) => `${getEmp(h.emp)?.name ?? h.emp} ${h.change}`}
        date={(h) => h.iso}
        filters={[{ label: "Changes", get: (h) => h.change }]}
        removeLabel={null}
        columns={[
          { key: "e", header: "Employee", sort: (h) => getEmp(h.emp)?.name ?? h.emp, render: (h) => <Person e={getEmp(h.emp)} /> },
          { key: "eff", header: "Effective", sort: (h) => h.iso, render: (h) => h.effective },
          { key: "c", header: "Change", render: (h) => h.change },
          { key: "o", header: "Previous gross", align: "right", render: (h) => inr(h.old) },
          { key: "n", header: "New gross", align: "right", sort: (h) => h.next, render: (h) => <b>{inr(h.next)}</b> },
          {
            key: "p",
            header: "Hike",
            align: "right",
            sort: (h) => h.next / (h.old || 1),
            render: (h) => {
              const pct = h.old > 0 ? ((h.next - h.old) / h.old) * 100 : 0;
              return <span className={pct >= 0 ? "text-success" : "text-destructive"}>{pct >= 0 ? `+${pct.toFixed(1)}%` : `${pct.toFixed(1)}%`}</span>;
            },
          },
          { key: "by", header: "Approved by", render: (h) => <M>{h.by}</M> },
        ]}
        detail={(h) => (
          <DetailGrid
            items={[
              ["Employee", getEmp(h.emp)?.name ?? h.emp],
              ["Effective", h.effective],
              ["Change", h.change],
              ["Previous", inr(h.old)],
              ["New", inr(h.next)],
              ["Approved by", h.by],
              ...(h.reason ? ([["Reason", h.reason]] as [string, string][]) : []),
            ]}
          />
        )}
      />
    </>
  );
}

export function PayrollReports() {
  const { employees, getEmp } = useLiveEmployees();
  const [runs, setRuns] = useState<LiveRun[]>([]);
  const [month, setMonth] = useState(currentMonthLabel);
  const [slips, setSlips] = useState<LiveSlip[]>([]);

  useEffect(() => {
    api.get<any>("/hr/payroll-runs/")
      .then((res) => {
        const list = Array.isArray(res) ? res : (res?.results ?? []);
        const mapped: LiveRun[] = list.map(mapBackendRun);
        setRuns(mapped);
        const firstRun = mapped[0];
        if (firstRun) {
          setMonth((prev) => (mapped.some((r) => r.month === prev) ? prev : firstRun.month));
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    api.get<any>(`/hr/payroll-slips/?month=${encodeURIComponent(month)}`)
      .then((res) => {
        const list = Array.isArray(res) ? res : (res?.results ?? []);
        setSlips(list.map(mapBackendSlip));
      })
      .catch(() => {});
  }, [month]);

  const monthOptions = useMemo(() => buildMonthOptions(runs, [month]), [runs, month]);
  const deptNames = useMemo(
    () =>
      Array.from(
        new Set([
          ...slips.map((s) => getEmp(s.emp)?.dept || "General"),
          ...employees.map((e) => e.dept).filter(Boolean),
        ]),
      ),
    [slips, employees, getEmp],
  );

  const buildRowsForReport = (reportTitle: string): { headers: string[]; rows: (string | number)[][]; totals: (string | number)[] } => {
    const rows = slips.map((s) => {
      const emp = getEmp(s.emp);
      if (reportTitle.startsWith("PF")) {
        return [emp?.id || s.emp, emp?.name || s.emp, emp?.uan || "", s.basic, s.pf, s.pf, s.pf * 2];
      }
      if (reportTitle.startsWith("ESI")) {
        const employerEsi = s.esi > 0 ? Math.round(s.gross * 0.0325) : 0;
        return [emp?.id || s.emp, emp?.name || s.emp, s.gross, s.esi, employerEsi, Math.round(s.esi + employerEsi)];
      }
      if (reportTitle.startsWith("Professional")) {
        return [emp?.id || s.emp, emp?.name || s.emp, emp?.dept || "General", s.gross, s.pt];
      }
      if (reportTitle.startsWith("TDS")) {
        return [emp?.id || s.emp, emp?.name || s.emp, emp?.pan || "", s.gross, s.tds];
      }
      if (reportTitle.startsWith("Bank")) {
        return [emp?.id || s.emp, emp?.name || s.emp, emp?.bank || "", emp?.account || "", s.net];
      }
      return [emp?.id || s.emp, emp?.name || s.emp, s.overtime, s.ta, s.overtime + s.ta];
    });
    if (reportTitle.startsWith("PF")) {
      return {
        headers: ["Emp ID", "Employee", "UAN", "Basic", "Employee PF", "Employer PF", "Total ECR"],
        rows,
        totals: ["Total", `${rows.length} employees`, "", sum(slips, (x) => x.basic), sum(slips, (x) => x.pf), sum(slips, (x) => x.pf), sum(slips, (x) => x.pf) * 2],
      };
    }
    if (reportTitle.startsWith("ESI")) {
      const totalEmployerEsi = sum(slips, (x) => (x.esi > 0 ? Math.round(x.gross * 0.0325) : 0));
      const totalEmpEsi = sum(slips, (x) => x.esi);
      return {
        headers: ["Emp ID", "Employee", "Gross", "Employee ESI (0.75%)", "Employer ESI (3.25%)", "Total ESI"],
        rows,
        totals: ["Total", `${rows.length} employees`, sum(slips, (x) => x.gross), totalEmpEsi, totalEmployerEsi, totalEmpEsi + totalEmployerEsi],
      };
    }
    if (reportTitle.startsWith("Professional")) {
      return {
        headers: ["Emp ID", "Employee", "Department", "Gross", "Professional Tax"],
        rows,
        totals: ["Total", `${rows.length} employees`, "", sum(slips, (x) => x.gross), sum(slips, (x) => x.pt)],
      };
    }
    if (reportTitle.startsWith("TDS")) {
      return {
        headers: ["Emp ID", "Employee", "PAN", "Gross", "TDS Deducted"],
        rows,
        totals: ["Total", `${rows.length} employees`, "", sum(slips, (x) => x.gross), sum(slips, (x) => x.tds)],
      };
    }
    if (reportTitle.startsWith("Bank")) {
      return {
        headers: ["Emp ID", "Employee", "Bank", "Account (Masked)", "Net Pay"],
        rows,
        totals: ["Total", `${rows.length} employees`, "", "", sum(slips, (x) => x.net)],
      };
    }
    return {
      headers: ["Emp ID", "Employee", "Overtime", "Travel Allowance", "Total Variable"],
      rows,
      totals: ["Total", `${rows.length} employees`, sum(slips, (x) => x.overtime), sum(slips, (x) => x.ta), sum(slips, (x) => x.overtime + x.ta)],
    };
  };

  const totalEmployerEsi = sum(slips, (s) => (s.esi > 0 ? Math.round(s.gross * 0.0325) : 0));
  const totalEmpEsi = sum(slips, (s) => s.esi);

  const reports: [string, string, number][] = [
    ["PF contribution (ECR)", "Employee + employer PF for EPFO upload", sum(slips, (s) => s.pf) * 2],
    ["ESI contribution", "Employee 0.75% + employer 3.25%", totalEmpEsi + totalEmployerEsi],
    ["Professional tax", "Kerala PT — payable to local body", sum(slips, (s) => s.pt)],
    ["TDS on salary (24Q)", "Income tax deducted", sum(slips, (s) => s.tds)],
    ["Bank transfer statement", "Net pay by bank", sum(slips, (s) => s.net)],
    ["Overtime & travel", "Variable pay summary", sum(slips, (s) => s.overtime + s.ta)],
  ];

  return (
    <>
      <SectionHeader
        title="Payroll reports"
        description="Statutory and management reports."
        actions={
          <Select value={month} onValueChange={setMonth}>
            <SelectTrigger className="h-9 w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {monthOptions.map((m) => (
                <SelectItem key={m} value={m}>
                  {m}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {reports.map(([t, d, v]) => (
          <Panel key={t}>
            <p className="font-semibold">{t}</p>
            <p className="text-xs text-muted-foreground">{d}</p>
            <p className="mt-3 text-xl font-semibold tabular">{inr(Math.round(v))}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={slips.length === 0}
                onClick={() => {
                  const spec = buildRowsForReport(t);
                  void downloadTabularExport({
                    module: "Payroll",
                    format: "xlsx",
                    title: `${t} — ${month}`,
                    subtitle: d,
                    ...spec,
                    filename: `${t.replace(/[^a-zA-Z0-9]/g, "_")}_${month}`,
                  });
                }}
              >
                <Download className="size-4" /> Excel (.xlsx)
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={slips.length === 0}
                onClick={() => {
                  const spec = buildRowsForReport(t);
                  void downloadTabularExport({
                    module: "Payroll",
                    format: "pdf",
                    title: `${t} — ${month}`,
                    subtitle: d,
                    ...spec,
                    filename: `${t.replace(/[^a-zA-Z0-9]/g, "_")}_${month}`,
                  });
                }}
              >
                <Download className="size-4" /> PDF
              </Button>
            </div>
          </Panel>
        ))}
      </div>
      <Panel title={`Department summary · ${month}`} bodyClassName="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border text-xs text-muted-foreground">
              <tr>
                <th className="p-3 text-left font-medium">Department</th>
                <th className="p-3 text-right font-medium">Employees</th>
                <th className="p-3 text-right font-medium">Gross</th>
                <th className="p-3 text-right font-medium">Deductions</th>
                <th className="p-3 text-right font-medium">Net</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {deptNames.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-4 text-center text-muted-foreground">
                    No department payroll records for {month}.
                  </td>
                </tr>
              ) : (
                deptNames.map((dName) => {
                  const dSlips = slips.filter((x) => (getEmp(x.emp)?.dept || "General") === dName);
                  return (
                    <tr key={dName}>
                      <td className="p-3">{dName}</td>
                      <td className="p-3 text-right tabular">{dSlips.length}</td>
                      <td className="p-3 text-right tabular">{inr(sum(dSlips, (x) => x.gross))}</td>
                      <td className="p-3 text-right tabular">{inr(sum(dSlips, (x) => x.deductions))}</td>
                      <td className="p-3 text-right font-medium tabular">{inr(sum(dSlips, (x) => x.net))}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}
