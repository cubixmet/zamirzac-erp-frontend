import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, ArrowDownLeft, ArrowRightLeft, ArrowUpRight, Ban, Building2, Calendar, CheckCircle2, CheckSquare, Download, Edit2, FileSpreadsheet, Landmark, Lock, Paperclip, Plus, Power, Send, Unlock, Wallet, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { KpiCard, Panel, StatusBadge, EmptyState } from "@/components/erp/primitives";
import { DataTable, DetailGrid, FormGrid, type Column } from "@/components/erp/DataTable";
import { ExportButtons, ReportToolbar, SectionHeader } from "@/components/erp/ModuleLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { inr } from "@/lib/format";
import {
  transfers,
  type Account, type Journal, type LedgerLine,
} from "@/data/finance";
import { companyConfig as company, gstinAnd } from "@/config/company";
import { api } from "@/lib/api";
import { downloadAuthedFile } from "@/lib/download";
import { TakePhotoButton } from "@/components/hr/LiveCameraCapture";

const sum = <T,>(rows: T[], f: (r: T) => number) => rows.reduce((s, r) => s + f(r), 0);
const listOf = (res: any): any[] => (Array.isArray(res) ? res : (res?.results ?? []));
/** Loads every page of a paginated list endpoint (the API caps page_size at 100). */
async function fetchAll(endpoint: string, params: Record<string, any> = {}): Promise<any> {
  const out: any[] = [];
  for (let page = 1; page <= 200; page++) {
    const res = await api.get<any>(endpoint, { ...params, page, page_size: 100 });
    if (Array.isArray(res)) return res;
    out.push(...listOf(res));
    if (!res?.next) break;
  }
  return out;
}
const lakh = (n: number) => `₹${(n / 100000).toFixed(2)} L`;
const Muted = ({ children }: { children: ReactNode }) => <span className="text-muted-foreground">{children}</span>;
const accountNames: string[] = [];
const bankList: string[] = [];

// ---------------- Overview ----------------
export function AccountsOverview() {
  const [bankList, setBankList] = useState<any[]>([]);
  const [cashList, setCashList] = useState<any[]>([]);
  const [accList, setAccList] = useState<Account[]>([]);
  const [recentJournals, setRecentJournals] = useState<Journal[]>([]);

  useEffect(() => {
    Promise.allSettled([
      fetchAll("/finance/bank-accounts/"),
      fetchAll("/finance/cash-accounts/"),
      fetchAll("/finance/accounts/"),
      api.get<any>("/finance/journal-entries/", { page_size: 6 }),
    ]).then(([banksRes, cashRes, accsRes, jnlRes]) => {
      if (banksRes.status === "fulfilled") {
        const list = Array.isArray(banksRes.value) ? banksRes.value : (banksRes.value?.results ?? []);
        setBankList(list.map((b: any) => ({
          id: String(b.id),
          bank: b.bank_name || b.name,
          type: b.account_type || "Current",
          accNo: b.account_number_masked || (b.account_number ? `···· ${b.account_number.slice(-4)}` : "—"),
          ifsc: b.ifsc_code || "—",
          branch: b.branch_name || "Main",
          balance: Number(b.balance ?? 0),
          reconciled: "Live",
        })));
      }

      if (cashRes.status === "fulfilled") {
        const list = Array.isArray(cashRes.value) ? cashRes.value : (cashRes.value?.results ?? []);
        setCashList(list.map((c: any) => ({
          id: String(c.id),
          name: c.name,
          custodian: c.custodian || "Cashier",
          balance: Number(c.balance ?? 0),
        })));
      }

      if (accsRes.status === "fulfilled") {
        const list = Array.isArray(accsRes.value) ? accsRes.value : (accsRes.value?.results ?? []);
        setAccList(list.map((a: any) => ({
          id: a.id,
          code: a.code,
          name: a.name,
          type: a.account_type as Account["type"],
          group: !!a.is_group,
          parent: a.parent_code || undefined,
          opening: Number(a.opening_balance) || 0,
          current: Number(a.current_balance ?? a.opening_balance) || 0,
          status: a.is_active ? "Active" : "Inactive",
        })));
      }

      if (jnlRes.status === "fulfilled") {
        const list = Array.isArray(jnlRes.value) ? jnlRes.value : (jnlRes.value?.results ?? []);
        setRecentJournals(list.slice(0, 6).map((j: any) => ({
          id: j.entry_number || `JV-${j.id}`,
          date: j.date || j.entry_date || new Date().toISOString().slice(0, 10),
          iso: j.date || j.entry_date || new Date().toISOString().slice(0, 10),
          ref: j.reference_number || "—",
          description: j.narration || "Journal entry",
          amount: Number(j.total_debit) || Number(j.total_amount) || 0,
          status: (j.status ?? "Draft") as Journal["status"],
          attachments: 0,
          notes: j.narration || "",
          lines: [],
        })));
      }
    });
  }, []);

  const cash = sum(cashList, (c) => c.balance || 0);
  const bank = sum(bankList, (b) => b.balance || 0);
  const inc = sum(accList.filter((a) => a.type === "Income"), (a) => a.current);
  const exp = sum(accList.filter((a) => a.type === "Expenses"), (a) => a.current);
  const receivables = sum(accList.filter((a) => a.code === "1200" || a.name.toLowerCase().includes("debtor") || a.name.toLowerCase().includes("receivable")), (a) => a.current);
  const payables = sum(accList.filter((a) => a.code === "2110" || a.name.toLowerCase().includes("creditor")), (a) => a.current);
  const quick = [
    { label: "Record receipt", slug: "receipts" }, { label: "Record payment", slug: "payments" },
    { label: "New journal entry", slug: "journal-entries" }, { label: "Add expense", slug: "expenses" },
    { label: "Trial balance", slug: "trial-balance" }, { label: "Profit & loss", slug: "profit-loss" },
  ];
  return (
    <>
      <SectionHeader
        title="Accounts overview"
        description={`Financial position of ${company.name} · ${company.fy} to date`}
        actions={
          <ExportButtons
            moduleName="Accounting"
            filenamePrefix="accounts_overview"
            getTabularData={() => ({
              title: "Accounts Overview",
              subtitle: `${company.name} · ${company.fy}`,
              headers: ["Metric", "Amount (INR)"],
              rows: [
                ["Cash in hand", cash],
                ["Bank balance", bank],
                ["Receivables", receivables],
                ["Payables", payables],
                ["Total Income", inc],
                ["Total Expenses", exp],
                ["Net profit (YTD)", inc - exp],
              ],
            })}
          />
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard label="Cash in hand" value={inr(cash)} hint={`${cashList.length} cash account(s)`} />
        <KpiCard label="Bank balance" value={inr(bank)} hint={`${bankList.length} bank account(s)`} />
        <KpiCard label="Receivables" value={inr(receivables)} hint="Live ledger" tone="up" />
        <KpiCard label="Payables" value={inr(payables)} hint="Live ledger" tone="down" />
        <KpiCard label="Net profit (YTD)" value={inr(inc - exp)} hint={inc > 0 ? `Margin ${(((inc - exp) / inc) * 100).toFixed(1)}%` : "YTD"} tone="up" />
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title="Recent journal entries" className="xl:col-span-2" bodyClassName="p-0"
          actions={<Button variant="ghost" size="sm" asChild><Link to="/accounting/$section" params={{ section: "journal-entries" }}>View all</Link></Button>}>
          <Table>
            <TableHeader><TableRow><TableHead>Entry</TableHead><TableHead>Description</TableHead><TableHead className="text-right">Amount</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
            <TableBody>
              {recentJournals.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="py-6 text-center text-sm text-muted-foreground">
                    No recent journal entries.
                  </TableCell>
                </TableRow>
              ) : (
                recentJournals.slice(0, 6).map((j) => (
                  <TableRow key={j.id}>
                    <TableCell><div className="font-medium">{j.id}</div><div className="text-xs text-muted-foreground">{j.date}</div></TableCell>
                    <TableCell className="max-w-64 truncate">{j.description}</TableCell>
                    <TableCell className="text-right tabular">{inr(j.amount)}</TableCell>
                    <TableCell><StatusBadge status={j.status} /></TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </Panel>
        <Panel title="Quick actions">
          <div className="grid grid-cols-2 gap-2">
            {quick.map((q) => (
              <Link key={q.slug} to="/accounting/$section" params={{ section: q.slug }}
                className="rounded-md border border-border px-3 py-2.5 text-sm font-medium text-foreground transition-colors hover:border-accent hover:bg-accent/5">
                {q.label}
              </Link>
            ))}
          </div>
        </Panel>
      </div>
      <Panel title="Bank & cash balances" bodyClassName="p-0">
        <Table>
          <TableHeader><TableRow><TableHead>Account</TableHead><TableHead className="hidden md:table-cell">Details</TableHead><TableHead className="hidden sm:table-cell">Status</TableHead><TableHead className="text-right">Balance</TableHead></TableRow></TableHeader>
          <TableBody>
            {bankList.length === 0 && cashList.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="py-6 text-center text-sm text-muted-foreground">
                  No bank or cash accounts configured.
                </TableCell>
              </TableRow>
            ) : (
              <>
                {bankList.map((b) => (
                  <TableRow key={b.id}>
                    <TableCell className="font-medium">{b.bank}</TableCell>
                    <TableCell className="hidden md:table-cell text-muted-foreground">{b.type} · {b.accNo}</TableCell>
                    <TableCell className="hidden sm:table-cell text-muted-foreground">{b.reconciled}</TableCell>
                    <TableCell className={cn("text-right tabular", b.balance < 0 && "text-destructive")}>{inr(b.balance)}</TableCell>
                  </TableRow>
                ))}
                {cashList.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="font-medium">{c.name}</TableCell>
                    <TableCell className="hidden md:table-cell text-muted-foreground">Custodian: {c.custodian}</TableCell>
                    <TableCell className="hidden sm:table-cell text-muted-foreground">Active</TableCell>
                    <TableCell className="text-right tabular">{inr(c.balance)}</TableCell>
                  </TableRow>
                ))}
              </>
            )}
          </TableBody>
        </Table>
      </Panel>
    </>
  );
}

// ---------------- Chart of accounts ----------------
const depth = (a: Account, accList: Account[]): number => {
  if (!a.parent) return 0;
  const parentAcc = accList.find((x) => x.code === a.parent);
  return parentAcc ? 1 + depth(parentAcc, accList) : 1;
};
export function ChartOfAccounts() {
  const [tab, setTab] = useState("All");
  const [apiAccounts, setApiAccounts] = useState<Account[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [isTruncated, setIsTruncated] = useState(false);
  const [totalServerCount, setTotalServerCount] = useState(0);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const accountsAbortRef = useRef<AbortController | null>(null);

  const fetchAccounts = async () => {
    if (accountsAbortRef.current) {
      accountsAbortRef.current.abort();
    }
    const controller = new AbortController();
    accountsAbortRef.current = controller;
    setLoadingAccounts(true);
    setFetchError(null);
    setIsTruncated(false);

    try {
      let allResults: any[] = [];
      let pageNum = 1;
      let hasMore = true;
      const MAX_PAGES = 10; // Circuit breaker: up to 1,000 accounts max

      while (hasMore && pageNum <= MAX_PAGES) {
        if (controller.signal.aborted) return;
        const res = await api.get<any>(
          "/finance/accounts/",
          { page: pageNum, page_size: 100 },
          { signal: controller.signal }
        );
        const list = Array.isArray(res) ? res : (res?.results ?? []);
        allResults = [...allResults, ...list];

        const totalCount = res?.count ?? allResults.length;
        setTotalServerCount(totalCount);
        if (Array.isArray(res) || !res?.next || allResults.length >= totalCount) {
          hasMore = false;
        } else if (pageNum >= MAX_PAGES) {
          hasMore = false;
          setIsTruncated(true);
        } else {
          pageNum++;
        }
      }

      // Deduplicate by code or id
      const seen = new Set<string>();
      const deduplicated = allResults.filter((a) => {
        const key = String(a.code || a.id);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });

      const mapped: Account[] = deduplicated.map((a: any) => ({
        id: a.id,
        code: a.code,
        name: a.name,
        type: a.account_type as Account["type"],
        group: !!a.is_group,
        parent: a.parent_code || undefined,
        opening: Number(a.opening_balance) || 0,
        current: Number(a.current_balance ?? a.opening_balance) || 0,
        status: a.is_active ? "Active" : "Inactive",
      }));

      setApiAccounts(mapped);
    } catch (err: any) {
      if (err?.name === "AbortError" || controller.signal.aborted) return;
      toast.error("Failed to load chart of accounts");
      setFetchError(err?.message || "Failed to load Chart of Accounts");
      setApiAccounts([]);
    } finally {
      if (accountsAbortRef.current === controller) {
        setLoadingAccounts(false);
      }
    }
  };

  useEffect(() => {
    fetchAccounts();
    return () => {
      if (accountsAbortRef.current) accountsAbortRef.current.abort();
    };
  }, []);

  const currentAccounts = apiAccounts;
  const rows = useMemo(() => (tab === "All" ? currentAccounts : currentAccounts.filter((a) => a.type === tab)), [tab, currentAccounts]);

  const handleSave = async (formData: Record<string, any>, existing: Account | null) => {
    const parentVal = formData["Parent account"];
    let parentId: number | null = null;
    if (parentVal && parentVal !== "None") {
      const parentObj = currentAccounts.find(
        (x) => x.name === parentVal || `${x.code} · ${x.name}` === parentVal || x.code === parentVal
      );
      if (parentObj?.id) {
        parentId = parentObj.id;
      }
    }

    const payload: any = {
      name: formData["Account name"],
      code: (formData["Account code"] || "").trim().toUpperCase(),
      account_type: formData["Account type"] || "Assets",
      parent: parentId,
      is_group: formData["Account kind"] === "Group",
      opening_balance: Number(formData["Opening balance (₹)"]) || 0,
      is_active: formData["Status"] !== "Inactive",
    };

    try {
      if (existing?.id) {
        await api.patch(`/finance/accounts/${existing.id}/`, payload);
        toast.success(`Account ${payload.code} updated`);
      } else {
        await api.post("/finance/accounts/", payload);
        toast.success(`Account ${payload.code} created`);
      }
      fetchAccounts();
      return true;
    } catch (err: any) {
      toast.error(err?.message || "Failed to save account");
      return false;
    }
  };

  const handleDelete = async (a: Account) => {
    if (!a.id) return;
    try {
      await api.delete(`/finance/accounts/${a.id}/`);
      toast.success(`Account ${a.code} deleted`);
      fetchAccounts();
      return true;
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete account");
      return false;
    }
  };

  const groupOptions = ["None", ...currentAccounts.filter((x) => x.group).map((x) => `${x.code} · ${x.name}`)];

  const cols: Column<Account>[] = [
    { key: "code", header: "Code", sort: (a) => a.code, render: (a) => <span className="font-mono text-xs">{a.code}</span> },
    { key: "name", header: "Account name", sort: (a) => a.name, render: (a) => (
      <span style={{ paddingLeft: depth(a, currentAccounts) * 18 }} className={cn(a.group ? "font-semibold text-foreground" : "")}>{a.name}</span>
    ) },
    { key: "type", header: "Type", render: (a) => <Muted>{a.type}{a.group ? " · Group" : ""}</Muted> },
    { key: "parent", header: "Parent", className: "hidden lg:table-cell", render: (a) => <Muted>{currentAccounts.find((x) => x.code === a.parent)?.name ?? "—"}</Muted> },
    { key: "opening", header: "Opening", align: "right", sort: (a) => a.opening, render: (a) => (a.group ? "" : inr(a.opening)) },
    { key: "current", header: "Current balance", align: "right", sort: (a) => a.current, render: (a) => (a.group ? "" : <span className="font-medium">{inr(a.current)}</span>) },
    { key: "status", header: "Status", render: (a) => <StatusBadge status={a.status} /> },
  ];
  return (
    <>
      <SectionHeader title="Chart of accounts" description="Account hierarchy grouped by Assets, Liabilities, Equity, Income and Expenses." actions={<ExportButtons exportEndpoint="/finance/accounts/export/" filenamePrefix="chart_of_accounts" moduleName="Accounting" />} />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex-wrap">
          {["All", "Assets", "Liabilities", "Equity", "Income", "Expenses"].map((t) => <TabsTrigger key={t} value={t}>{t}</TabsTrigger>)}
        </TabsList>
      </Tabs>
      {fetchError ? (
        <div className="flex items-center justify-between rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          <span>{fetchError}</span>
          <Button variant="outline" size="sm" onClick={() => fetchAccounts()}>Retry</Button>
        </div>
      ) : isTruncated ? (
        <div className="flex items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200">
          <AlertTriangle className="size-4 shrink-0 text-amber-600" />
          <span>
            Showing first {apiAccounts.length} of {totalServerCount} accounts. Account hierarchy is partially loaded. Filter by account group or type to view complete sub-trees.
          </span>
        </div>
      ) : null}
      <DataTable
        rows={rows} columns={cols} getId={(a) => a.code} entity="account" pageSize={14}
        search={(a) => `${a.code} ${a.name}`} searchPlaceholder="Search by code or name"
        filters={[{ label: "Status", get: (a) => a.status }]}
        createLabel="New account"
        onSave={handleSave}
        onDelete={handleDelete}
        removeLabel="Delete"
        form={(a) => {
          const parentCurrent = a?.parent
            ? (currentAccounts.find((x) => x.code === a.parent) ? `${a.parent} · ${currentAccounts.find((x) => x.code === a.parent)?.name}` : a.parent)
            : "None";
          return (
            <FormGrid fields={[
              { label: "Account name", value: a?.name, wide: true, required: true },
              { label: "Account code", value: a?.code, required: true },
              { label: "Account type", value: a?.type || "Assets", options: ["Assets", "Liabilities", "Equity", "Income", "Expenses"] },
              { label: "Account kind", value: a?.group ? "Group" : "Ledger", options: ["Ledger", "Group"] },
              { label: "Parent account", value: parentCurrent, options: groupOptions },
              { label: "Opening balance (₹)", value: a?.opening ?? 0, type: "number" },
              { label: "Status", value: a?.status || "Active", options: ["Active", "Inactive"] },
            ]} />
          );
        }}
        detail={(a) => (
          <DetailGrid items={[["Account name", a.name], ["Code", a.code], ["Type", a.type], ["Parent", currentAccounts.find((x) => x.code === a.parent)?.name ?? "—"],
            ["Opening balance", inr(a.opening)], ["Current balance", inr(a.current)], ["Status", <StatusBadge key="s" status={a.status} />], ["Kind", a.group ? "Group" : "Ledger"]]} />
        )}
      />
    </>
  );
}

// ---------------- Journal entries ----------------
function JournalLines({ j }: { j: Journal }) {
  return (
    <div className="overflow-hidden rounded-md border border-border">
      <Table>
        <TableHeader><TableRow><TableHead>Account</TableHead><TableHead className="text-right">Debit</TableHead><TableHead className="text-right">Credit</TableHead></TableRow></TableHeader>
        <TableBody>
          {j.lines.map((l, i) => (
            <TableRow key={i}>
              <TableCell className={cn(l.credit ? "pl-8" : "")}>{l.credit ? "To " : ""}{l.account}</TableCell>
              <TableCell className="text-right tabular">{l.debit ? inr(l.debit) : ""}</TableCell>
              <TableCell className="text-right tabular">{l.credit ? inr(l.credit) : ""}</TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter><TableRow><TableCell>Total</TableCell><TableCell className="text-right tabular">{inr(j.amount)}</TableCell><TableCell className="text-right tabular">{inr(j.amount)}</TableCell></TableRow></TableFooter>
      </Table>
    </div>
  );
}
function JournalForm({ j, accountOptions = [] }: { j: Journal | null; accountOptions?: string[] }) {
  const options = accountOptions;
  const [lines, setLines] = useState(
    j?.lines && j.lines.length > 0
      ? j.lines
      : [
          { account: options[0] || "", debit: 0, credit: 0 },
          { account: options[1] || options[0] || "", debit: 0, credit: 0 },
        ]
  );
  const [attachedFiles, setAttachedFiles] = useState<File[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const newFiles = Array.from(e.target.files);
      setAttachedFiles((prev) => [...prev, ...newFiles]);
      toast.success(`${newFiles.length} file(s) attached`);
    }
  };

  const removeFile = (index: number) => {
    setAttachedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const dr = sum(lines, (l) => Number(l.debit) || 0);
  const cr = sum(lines, (l) => Number(l.credit) || 0);
  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-4">
      <input type="hidden" name="lines_json" value={JSON.stringify(lines)} />
      <input type="hidden" name="attachments_count" value={attachedFiles.length} />
      <input type="file" ref={fileInputRef} multiple className="hidden" onChange={handleFileChange} />
      <FormGrid fields={[
        { label: "Entry number", value: j?.id ?? "Auto-generated", readOnly: true },
        { label: "Date", value: j?.iso ?? todayIso, type: "date" },
        { label: "Reference", value: j?.ref },
        { label: "Status", value: j?.status ?? "Draft", options: ["Draft", "Posted"] },
        { label: "Description", value: j?.description, wide: true },
      ]} />
      <div className="space-y-2">
        <div className="grid grid-cols-[1fr_95px_95px] sm:grid-cols-[1fr_120px_120px] gap-2 text-xs font-medium text-muted-foreground">
          <span>Account</span><span className="text-right">Debit (₹)</span><span className="text-right">Credit (₹)</span>
        </div>
        {lines.map((l, i) => (
          <div key={i} className="grid grid-cols-[1fr_95px_95px] sm:grid-cols-[1fr_120px_120px] gap-2 items-center">
            <SearchableSelect
              value={l.account}
              onValueChange={(val) => setLines(lines.map((x, k) => (k === i ? { ...x, account: val } : x)))}
              placeholder="Select account"
              searchPlaceholder="Search ledger account..."
              options={Array.from(new Set(options)).map((n) => ({ value: n, label: n }))}
            />
            <Input
              type="number"
              className="h-9 min-w-0 text-right text-xs sm:text-sm"
              defaultValue={l.debit || ""}
              onChange={(e) => setLines(lines.map((x, k) => (k === i ? { ...x, debit: Number(e.target.value) } : x)))}
            />
            <Input
              type="number"
              className="h-9 min-w-0 text-right text-xs sm:text-sm"
              defaultValue={l.credit || ""}
              onChange={(e) => setLines(lines.map((x, k) => (k === i ? { ...x, credit: Number(e.target.value) } : x)))}
            />
          </div>
        ))}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setLines([...lines, { account: options[0] || "1110 · Federal Bank - Current", debit: 0, credit: 0 }])}
          >
            <Plus className="size-4" /> Add line
          </Button>
          <span className={cn("text-xs font-medium tabular", dr === cr && dr > 0 ? "text-success font-semibold" : "text-destructive")}>
            Dr {inr(dr)} · Cr {inr(cr)} {dr === cr && dr > 0 ? "· Balanced ✓" : dr === 0 && cr === 0 ? "· Enter amounts" : `· Unbalanced (${inr(Math.abs(dr - cr))} diff)`}
          </span>
        </div>
      </div>
      <FormGrid fields={[{ label: "Notes", value: j?.notes, wide: true }]} />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex flex-1 items-center justify-center gap-2 rounded-md border border-dashed border-border-strong py-3 text-sm text-muted-foreground hover:bg-muted"
        >
          <Paperclip className="size-4" /> Attach bills or supporting documents
        </button>
        <TakePhotoButton
          size="default"
          className="h-auto py-3"
          filenamePrefix="journal_bill"
          onCaptureFile={(file) => {
            setAttachedFiles((prev) => [...prev, file]);
            toast.success("Supporting bill photo attached");
          }}
        />
      </div>
      {attachedFiles.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <div className="text-xs font-semibold text-muted-foreground">Attached Files ({attachedFiles.length})</div>
          <div className="flex flex-wrap gap-2">
            {attachedFiles.map((file, idx) => (
              <span key={idx} className="inline-flex items-center gap-1.5 rounded bg-muted px-2.5 py-1 text-xs">
                <Paperclip className="size-3 text-muted-foreground" />
                <span className="max-w-[150px] truncate">{file.name}</span>
                <span className="text-[10px] text-muted-foreground">({(file.size / 1024).toFixed(1)} KB)</span>
                <button type="button" onClick={() => removeFile(idx)} className="ml-1 text-muted-foreground hover:text-destructive">
                  <X className="size-3" />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
type LiveJournal = Journal & { entryType?: string; backendId?: number; time?: string };

const formatIstTime = (isoTimestamp?: string | null): string => {
  if (!isoTimestamp) return "";
  const dt = new Date(isoTimestamp);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  });
};

export function JournalEntries() {
  const [entryRows, setEntryRows] = useState<LiveJournal[]>([]);
  const [accountOptions, setAccountOptions] = useState<string[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [entryTypeFilter, setEntryTypeFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const abortRef = useRef<AbortController | null>(null);

  const loadJournalEntries = (
    p = page,
    q = searchQuery,
    status = statusFilter,
    size = pageSize,
    entryType = entryTypeFilter,
  ) => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);

    const params: Record<string, any> = {
      page: p + 1, // DRF 1-indexed
      page_size: size,
    };
    if (q.trim()) params["q"] = q.trim();
    if (status && status !== "all") params["status"] = status;
    if (entryType && entryType !== "all") params["entry_type"] = entryType;

    api.get<any>("/finance/journal-entries/", params, { signal: controller.signal })
      .then((res) => {
        const count = res?.count ?? (Array.isArray(res) ? res.length : 0);
        setTotalCount(count);
        const list = Array.isArray(res) ? res : (res?.results ?? []);
        const mapped: LiveJournal[] = list.map((j: any) => {
          const entryDate = j.date || j.entry_date || new Date().toISOString().slice(0, 10);
          const ts = j.posted_at || j.created_at || j.updated_at || "";
          return {
            id: j.entry_number || `JV-${j.id}`,
            backendId: j.id,
            entryType: j.entry_type || "Journal",
            date: entryDate,
            time: formatIstTime(ts),
            iso: ts || entryDate,
            ref: j.reference_number || "—",
            description: j.narration || "Journal entry",
            amount: Number(j.total_debit) || Number(j.total_amount) || 0,
            status: (j.status ?? "Draft") as Journal["status"],
            attachments: Number(j.attachments_count || 0),
            notes: j.narration || "",
            lines: (j.lines || []).map((l: any) => ({
              account: l.account_code && l.account_name ? `${l.account_code} · ${l.account_name}` : (l.account_name || l.account_code || `Account #${l.account}`),
              debit: Number(l.debit_amount) || 0,
              credit: Number(l.credit_amount) || 0,
            })),
          };
        });
        setEntryRows(mapped);
      })
      .catch((err: any) => {
        if (err?.name === "AbortError") return;
        setEntryRows([]);
      })
      .finally(() => {
        setLoading(false);
      });
  };

  useEffect(() => {
    fetchAll("/finance/accounts/")
      .then((accRes) => {
        const accList = Array.isArray(accRes) ? accRes : (accRes?.results ?? []);
        const nonGroups = accList.filter((a: any) => !a.is_group).map((a: any) => `${a.code} · ${a.name}`);
        if (nonGroups.length > 0) {
          setAccountOptions(nonGroups);
        }
      })
      .catch(() => {});

    loadJournalEntries(0, "", "all", 25, "all");
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  const handleSave = async (formData: Record<string, any>, existing: Journal | null) => {
    let linesRaw: Array<{ account: string; debit: number; credit: number }> = [];
    if (formData["lines_json"]) {
      try {
        linesRaw = JSON.parse(formData["lines_json"]);
      } catch {
        linesRaw = [];
      }
    }
    const linesPayload = linesRaw
      .map((l, idx) => {
        const rawCode = l.account?.includes("·") ? (l.account.split("·")[0]?.trim() ?? l.account) : (l.account ?? "");
        const accCode = rawCode;
        return {
          line_number: idx + 1,
          account: accCode,
          debit_amount: (Number(l.debit) || 0).toFixed(2),
          credit_amount: (Number(l.credit) || 0).toFixed(2),
          description: formData["Description"] || "",
        };
      })
      .filter((l) => Number(l.debit_amount) > 0 || Number(l.credit_amount) > 0);

    if (linesPayload.length < 2) {
      toast.error("A journal entry requires at least two lines (at least one debit and one credit)");
      return false;
    }

    const totalDebit = linesRaw.reduce((s, l) => s + (Number(l.debit) || 0), 0);
    const totalCredit = linesRaw.reduce((s, l) => s + (Number(l.credit) || 0), 0);
    if (Math.abs(totalDebit - totalCredit) > 0.01) {
      toast.error(`Entry is not balanced: Total Debit (${inr(totalDebit)}) must equal Total Credit (${inr(totalCredit)}). Difference: ${inr(Math.abs(totalDebit - totalCredit))}`);
      return false;
    }

    const payload = {
      date: formData["Date"] || new Date().toISOString().slice(0, 10),
      narration: formData["Description"] || "",
      lines: linesPayload,
    };
    const wantPosted = formData["Status"] === "Posted";

    try {
      const targetId = (existing as LiveJournal | null)?.backendId;
      const res = targetId && existing?.status === "Draft"
        ? await api.patch<any>(`/finance/journal-entries/${targetId}/`, payload)
        : await api.post<any>("/finance/journal-entries/", payload);

      const entryId = res?.id || targetId;
      if (wantPosted && entryId && res?.status !== "Posted") {
        try {
          const posted = await api.post<any>(`/finance/journal-entries/${entryId}/post/`, {});
          toast.success(`Journal entry ${posted?.entry_number || res?.entry_number || ""} posted to ledger`);
        } catch (postErr: any) {
          toast.error(postErr?.message || "Saved as Draft, but failed to post to General Ledger");
        }
      } else {
        toast.success(existing ? "Journal entry updated" : `Journal entry ${res?.entry_number || "created"} (${res?.status || "Draft"})`);
      }
      loadJournalEntries(page, searchQuery, statusFilter, pageSize, entryTypeFilter);
      return true;
    } catch (err: any) {
      toast.error(err?.message || "Failed to save journal entry");
      return false;
    }
  };

  const cols: Column<Journal>[] = [
    { key: "id", header: "Entry no.", sort: (j) => j.id, render: (j) => <span className="font-medium">{j.id}</span> },
    {
      key: "date",
      header: "Date & Time",
      sort: (j) => j.iso,
      render: (j) => {
        const tm = (j as LiveJournal).time;
        return (
          <div className="leading-tight">
            <Muted>{j.date}</Muted>
            {tm ? <div className="text-[11px] text-muted-foreground/80 tabular">{tm}</div> : null}
          </div>
        );
      },
    },
    { key: "ref", header: "Reference", className: "hidden 2xl:table-cell", render: (j) => <Muted>{j.ref}</Muted> },
    { key: "desc", header: "Description", render: (j) => <span className="block max-w-48 truncate">{j.description}</span> },
    { key: "drcr", header: "Debit / Credit", className: "hidden lg:table-cell", render: (j) => <div className="text-xs leading-5"><div><span className="font-semibold text-success">Dr</span> {j.lines[0]?.account}</div><div><span className="font-semibold text-destructive">Cr</span> <Muted>{j.lines[1]?.account}</Muted></div></div> },
    { key: "amount", header: "Amount", align: "right", sort: (j) => j.amount, render: (j) => inr(j.amount) },
    { key: "att", header: "", className: "hidden md:table-cell", render: (j) => (j.attachments ? <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Paperclip className="size-3" />{j.attachments}</span> : null) },
    { key: "status", header: "Status", render: (j) => <StatusBadge status={j.status} /> },
  ];
  return (
    <>
      <SectionHeader title="Journal entries" description="Double-entry vouchers with debit and credit lines." actions={<ExportButtons exportEndpoint="/finance/journal-entries/export/" filenamePrefix="journal_entries" moduleName="Accounting" />} />
      <div className="grid gap-4 sm:grid-cols-4">
        <KpiCard label="Total vouchers" value={String(totalCount)} />
        <KpiCard label="Posted value (page)" value={inr(sum(entryRows.filter((j) => j.status === "Posted"), (j) => j.amount))} />
        <KpiCard label="Drafts (page)" value={String(entryRows.filter((j) => j.status === "Draft").length)} hint="Awaiting approval" />
        <KpiCard label="Voided (page)" value={String(entryRows.filter((j) => j.status === "Void").length)} />
      </div>
      <DataTable
        rows={entryRows}
        columns={cols}
        getId={(j) => j.id}
        entity="journal entry"
        removeLabel="Void"
        onDelete={async (j: any) => {
          const targetId = j.backendId || j.id;
          await api.post(`/finance/journal-entries/${targetId}/reverse/`, {});
          loadJournalEntries(page, searchQuery, statusFilter, pageSize, entryTypeFilter);
        }}
        searchPlaceholder="Search entry, reference or account"
        filters={[
          { label: "Status", get: (j) => j.status, options: ["Draft", "Posted", "Void"] },
          {
            label: "Entry type",
            get: (j) => (j as LiveJournal).entryType || "Journal",
            options: ["Purchase", "Sales", "Receipt", "Payment", "Credit Note", "Debit Note", "Journal", "Contra", "Opening"],
          },
        ]}
        createLabel="New journal entry"
        form={(j) => <JournalForm j={j} accountOptions={accountOptions} />}
        onSave={handleSave}
        extraActions={[
          {
            label: "Post to ledger",
            icon: <CheckCircle2 className="size-4 text-emerald-600" />,
            show: (j: any) => j.status === "Draft",
            onClick: async (j: any) => {
              const targetId = j.backendId || j.id;
              try {
                const res = await api.post<any>(`/finance/journal-entries/${targetId}/post/`, {});
                toast.success(`Posted ${res?.entry_number || j.id} to General Ledger`);
                loadJournalEntries(page, searchQuery, statusFilter, pageSize, entryTypeFilter);
              } catch (err: any) {
                toast.error(err?.message || "Failed to post journal entry");
              }
            },
          },
          {
            label: "Download PDF",
            icon: <Download className="size-4" />,
            onClick: (j: any) => {
              const targetId = j.backendId || j.id;
              void downloadAuthedFile(`/finance/journal-entries/${targetId}/pdf/`, `${j.id}.pdf`, `Downloading ${j.id} PDF...`);
            },
          },
        ]}
        detail={(j) => (
          <div className="space-y-4">
            <DetailGrid items={[["Date & Time", `${j.date}${(j as LiveJournal).time ? ` · ${(j as LiveJournal).time}` : ""}`], ["Entry type", (j as LiveJournal).entryType || "Journal"], ["Reference", j.ref], ["Description", j.description], ["Status", <StatusBadge key="s" status={j.status} />], ["Notes", j.notes || "—"], ["Attachments", `${j.attachments} file(s)`]]} />
            <JournalLines j={j} />
          </div>
        )}
        serverSide={{
          totalCount,
          page,
          pageSize,
          loading,
          onPageChange: (newPage) => {
            setPage(newPage);
            loadJournalEntries(newPage, searchQuery, statusFilter, pageSize, entryTypeFilter);
          },
          onPageSizeChange: (newSize) => {
            setPageSize(newSize);
            setPage(0);
            loadJournalEntries(0, searchQuery, statusFilter, newSize, entryTypeFilter);
          },
          onSearchChange: (newQ) => {
            setSearchQuery(newQ);
            setPage(0);
            loadJournalEntries(0, newQ, statusFilter, pageSize, entryTypeFilter);
          },
          onFilterChange: (newFv) => {
            const nextStatus = newFv["Status"] || "all";
            const nextType = newFv["Entry type"] || "all";
            setStatusFilter(nextStatus);
            setEntryTypeFilter(nextType);
            setPage(0);
            loadJournalEntries(0, searchQuery, nextStatus, pageSize, nextType);
          },
        }}
      />
    </>
  );
}

// ---------------- Cash & bank ----------------
type BankTxn = {
  id: string;
  lineId?: number;
  date: string;
  iso: string;
  account: string;
  description: string;
  ref: string;
  debit: number;
  credit: number;
  status: string;
};
type Transfer = (typeof transfers)[number];
type BankFormState = {
  id?: string;
  name: string;
  bank_name: string;
  branch_name: string;
  account_number: string;
  ifsc_code: string;
  account_type: "Current" | "Savings" | "Cash Credit" | "Overdraft";
  opening_balance: string;
};
type CashFormState = {
  id?: string;
  name: string;
  custodian: string;
  opening_balance: string;
};

export function CashBank() {
  const [recon, setRecon] = useState<Record<string, boolean>>({});
  const [bankList, setBankList] = useState<any[]>([]);
  const [cashList, setCashList] = useState<any[]>([]);
  const [transferRows, setTransferRows] = useState<Transfer[]>([]);
  const [txns, setTxns] = useState<BankTxn[]>([]);
  const [bankModal, setBankModal] = useState<BankFormState | null>(null);
  const [cashModal, setCashModal] = useState<CashFormState | null>(null);
  const [savingAcct, setSavingAcct] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const stmtInputRef = useRef<HTMLInputElement>(null);

  const fetchAccounts = () => {
    Promise.allSettled([
      fetchAll("/finance/bank-accounts/"),
      fetchAll("/finance/cash-accounts/"),
      fetchAll("/finance/journal-entries/"),
    ]).then(([banksRes, cashRes, jnlRes]) => {
      let bNames: string[] = [];
      let cNames: string[] = [];
      if (banksRes.status === "fulfilled") {
        const list = Array.isArray(banksRes.value) ? banksRes.value : (banksRes.value?.results ?? []);
        bNames = list.map((b: any) => b.bank_name || b.name);
        setBankList(list.map((b: any) => ({
          id: String(b.id),
          name: b.name || b.bank_name,
          bank: b.bank_name || b.name,
          type: b.account_type || "Current",
          accNo: b.account_number_masked || (b.account_number ? `···· ${b.account_number.slice(-4)}` : "—"),
          ifsc: b.ifsc_code || "—",
          ifscRaw: b.ifsc_code || "",
          branch: b.branch_name || "Main",
          branchRaw: b.branch_name || "",
          balance: Number(b.balance ?? 0),
          openingBalance: Number(b.gl_opening_balance ?? 0),
          glCode: b.gl_account_code || "1120",
          isActive: b.is_active !== false,
          reconciled: "Live",
        })));
      }

      if (cashRes.status === "fulfilled") {
        const list = Array.isArray(cashRes.value) ? cashRes.value : (cashRes.value?.results ?? []);
        cNames = list.map((c: any) => c.name);
        setCashList(list.map((c: any) => ({
          id: String(c.id),
          name: c.name,
          custodian: c.custodian || "Cashier",
          custodianRaw: c.custodian || "",
          balance: Number(c.balance ?? 0),
          openingBalance: Number(c.gl_opening_balance ?? 0),
          glCode: c.gl_account_code || "1110",
          isActive: c.is_active !== false,
        })));
      }

      if (jnlRes.status === "fulfilled") {
        const list = Array.isArray(jnlRes.value) ? jnlRes.value : (jnlRes.value?.results ?? []);
        const allKeywords = [...bNames, ...cNames, "bank", "cash"];
        const txnList: BankTxn[] = [];
        const loadedTransfers: Transfer[] = [];
        list.forEach((j: any) => {
          if (j.entry_type === "Contra" || String(j.narration || "").startsWith("Funds transfer")) {
            const drLine = (j.lines || []).find((l: any) => Number(l.debit_amount) > 0);
            const crLine = (j.lines || []).find((l: any) => Number(l.credit_amount) > 0);
            const m = /via\s+(.+)$/i.exec(j.narration || "");
            loadedTransfers.push({
              id: j.entry_number || `TRF-${j.id}`,
              date: j.date || new Date().toISOString().slice(0, 10),
              iso: j.date || new Date().toISOString().slice(0, 10),
              from: crLine?.account_name || crLine?.account_code || "Source",
              to: drLine?.account_name || drLine?.account_code || "Destination",
              amount: Number(j.total_debit) || 0,
              mode: m?.[1]?.trim() || "NEFT",
              status: j.status === "Posted" ? "Completed" : (j.status || "Draft"),
            });
          }
          (j.lines || []).forEach((l: any, idx: number) => {
            const acc = l.account_name || l.account_code || "";
            const isMatch = allKeywords.some((k) => acc.toLowerCase().includes(k.toLowerCase()));
            if (isMatch) {
              const lineStatus = l.is_reconciled
                ? "Reconciled"
                : j.status === "Posted"
                  ? "Unreconciled"
                  : (j.status || "Draft");
              txnList.push({
                id: `TXN-${j.id}-${idx}`,
                lineId: l.id,
                date: j.date || j.entry_date || new Date().toISOString().slice(0, 10),
                iso: j.date || j.entry_date || new Date().toISOString().slice(0, 10),
                account: acc,
                description: j.narration || "Bank / Cash transaction",
                ref: j.reference_number || "—",
                debit: Number(l.debit_amount) || 0,
                credit: Number(l.credit_amount) || 0,
                status: lineStatus,
              });
            }
          });
        });
        setTxns(txnList);
        setTransferRows(loadedTransfers);
      }
    });
  };

  useEffect(() => {
    fetchAccounts();
  }, []);

  const unrec = txns.filter((t) => t.status === "Unreconciled");
  const accountOptions = [...cashList.filter((c) => c.isActive).map((c) => c.name), ...bankList.filter((b) => b.isActive).map((b) => b.bank)];

  const handleSaveBankAccount = async () => {
    if (!bankModal) return;
    if (!bankModal.bank_name.trim() || !bankModal.name.trim()) {
      toast.error("Please enter Account nickname and Bank name.");
      return;
    }
    if (!bankModal.id && !bankModal.account_number.trim()) {
      toast.error("Account number is required for a new bank account.");
      return;
    }
    setSavingAcct(true);
    try {
      const payload: Record<string, any> = {
        name: bankModal.name.trim(),
        bank_name: bankModal.bank_name.trim(),
        branch_name: bankModal.branch_name.trim(),
        ifsc_code: bankModal.ifsc_code.trim().toUpperCase(),
        account_type: bankModal.account_type,
        opening_balance: Number(bankModal.opening_balance || 0).toFixed(2),
      };
      if (bankModal.account_number.trim()) {
        payload["account_number"] = bankModal.account_number.trim();
      }
      if (bankModal.id) {
        await api.patch(`/finance/bank-accounts/${bankModal.id}/`, payload);
        toast.success(`Bank account "${payload["name"]}" updated.`);
      } else {
        await api.post("/finance/bank-accounts/", payload);
        toast.success(`Bank account "${payload["name"]}" added with its dedicated GL ledger.`);
      }
      setBankModal(null);
      fetchAccounts();
    } catch (err: any) {
      toast.error(err?.message || "Failed to save bank account.");
    } finally {
      setSavingAcct(false);
    }
  };

  const handleSaveCashAccount = async () => {
    if (!cashModal || !cashModal.name.trim()) {
      toast.error("Please enter Cash account name.");
      return;
    }
    setSavingAcct(true);
    try {
      const payload = {
        name: cashModal.name.trim(),
        custodian: cashModal.custodian.trim(),
        opening_balance: Number(cashModal.opening_balance || 0).toFixed(2),
      };
      if (cashModal.id) {
        await api.patch(`/finance/cash-accounts/${cashModal.id}/`, payload);
        toast.success(`Cash account "${payload.name}" updated.`);
      } else {
        await api.post("/finance/cash-accounts/", payload);
        toast.success(`Cash account "${payload.name}" added with its dedicated GL ledger.`);
      }
      setCashModal(null);
      fetchAccounts();
    } catch (err: any) {
      toast.error(err?.message || "Failed to save cash account.");
    } finally {
      setSavingAcct(false);
    }
  };

  const toggleAccountStatus = async (kind: "bank" | "cash", acct: any) => {
    const endpoint = kind === "bank" ? `/finance/bank-accounts/${acct.id}/` : `/finance/cash-accounts/${acct.id}/`;
    const nextActive = !acct.isActive;
    try {
      await api.patch(endpoint, { is_active: nextActive });
      toast.success(`${acct.name} marked ${nextActive ? "Active" : "Inactive"}.`);
      fetchAccounts();
    } catch (err: any) {
      toast.error(err?.message || "Failed to update account status.");
    }
  };

  const handleMarkReconciled = async () => {
    const selected = unrec.filter((t) => recon[t.id] && t.lineId);
    if (selected.length === 0) return;
    setReconciling(true);
    try {
      await api.post("/finance/journal-entries/reconcile-lines/", {
        line_ids: selected.map((t) => t.lineId),
        reconciled: true,
      });
      toast.success(`${selected.length} entries reconciled and saved.`);
      setRecon({});
      fetchAccounts();
    } catch (err: any) {
      toast.error(err?.message || "Failed to reconcile selected entries.");
    } finally {
      setReconciling(false);
    }
  };

  const handleStatementUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      toast.success(`Statement "${file.name}" uploaded. Processing reconciliation...`);
    }
  };

  const handleTransferSave = async (formData: Record<string, any>) => {
    const from = formData["From account"];
    const to = formData["To account"];
    const amount = Number(formData["Amount (₹)"]) || 0;
    const date = formData["Date"] || new Date().toISOString().slice(0, 10);
    const mode = formData["Mode"] || "NEFT";

    if (!from || !to || amount <= 0) {
      toast.error("Please specify both accounts and a valid amount");
      return false;
    }
    if (from === to) {
      toast.error("Source and destination accounts must be different");
      return false;
    }

    const resolveGlCode = (label: string): string => {
      const bank = bankList.find((b) => b.bank === label);
      if (bank?.glCode) return bank.glCode;
      const cash = cashList.find((c) => c.name === label);
      if (cash?.glCode) return cash.glCode;
      return label;
    };
    const fromCode = resolveGlCode(from);
    const toCode = resolveGlCode(to);

    const payload = {
      entry_type: "Contra",
      date,
      narration: `Funds transfer from ${from} to ${to} via ${mode}`,
      lines: [
        { line_number: 1, account: toCode, debit_amount: amount.toFixed(2), credit_amount: "0.00", description: `Transfer received into ${to} from ${from}` },
        { line_number: 2, account: fromCode, debit_amount: "0.00", credit_amount: amount.toFixed(2), description: `Transfer sent from ${from} to ${to}` },
      ],
    };

    try {
      const created = await api.post<any>("/finance/journal-entries/", payload);
      if (created?.id && created?.status !== "Posted") {
        try {
          await api.post(`/finance/journal-entries/${created.id}/post/`, {});
        } catch (postErr: any) {
          await api.delete(`/finance/journal-entries/${created.id}/`).catch(() => {});
          throw postErr;
        }
      }
      toast.success(`Transfer of ${inr(amount)} posted (${created?.entry_number || "Contra"})`);
      fetchAccounts();
      return true;
    } catch (err: any) {
      toast.error(err?.message || "Failed to record transfer in journal");
      return false;
    }
  };

  return (
    <>
      <SectionHeader
        title="Cash & bank"
        description="Cash accounts, bank accounts, transactions and transfers."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setCashModal({ name: "", custodian: "", opening_balance: "0" })}
            >
              <Plus className="mr-1 size-3.5" /> Add cash account
            </Button>
            <Button
              size="sm"
              onClick={() =>
                setBankModal({
                  name: "",
                  bank_name: "",
                  branch_name: "",
                  account_number: "",
                  ifsc_code: "",
                  account_type: "Current",
                  opening_balance: "0",
                })
              }
            >
              <Plus className="mr-1 size-3.5" /> Add bank account
            </Button>
            <ExportButtons />
          </div>
        }
      />
      <Tabs defaultValue="accounts">
        <TabsList><TabsTrigger value="accounts">Accounts</TabsTrigger><TabsTrigger value="txns">Transactions</TabsTrigger><TabsTrigger value="transfers">Transfers</TabsTrigger><TabsTrigger value="recon">Reconciliation</TabsTrigger></TabsList>
        <TabsContent value="accounts" className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <KpiCard label="Total cash" value={inr(sum(cashList.filter((c) => c.isActive), (c) => c.balance || 0))} />
            <KpiCard label="Total bank" value={inr(sum(bankList.filter((b) => b.isActive), (b) => b.balance || 0))} />
            <KpiCard label="Unreconciled items" value={String(unrec.length)} hint={inr(sum(unrec, (t) => t.debit + t.credit))} tone="down" />
          </div>
          {bankList.length === 0 && cashList.length === 0 ? (
            <Panel bodyClassName="p-8 text-center text-sm text-muted-foreground">
              <p className="mb-3">No cash or bank accounts configured yet.</p>
              <div className="flex justify-center gap-2">
                <Button size="sm" variant="outline" onClick={() => setCashModal({ name: "Petty Cash", custodian: "Cashier", opening_balance: "0" })}>
                  + Add cash account
                </Button>
                <Button size="sm" onClick={() => setBankModal({ name: "", bank_name: "", branch_name: "", account_number: "", ifsc_code: "", account_type: "Current", opening_balance: "0" })}>
                  + Add bank account
                </Button>
              </div>
            </Panel>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              {bankList.map((b) => (
                <Panel key={b.id} bodyClassName={cn("p-4", !b.isActive && "opacity-60")}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <Landmark className="size-4 shrink-0 text-accent" />
                      <span>{b.name}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7"
                        title="Edit bank account"
                        onClick={() =>
                          setBankModal({
                            id: b.id,
                            name: b.name,
                            bank_name: b.bank,
                            branch_name: b.branchRaw || "",
                            account_number: "",
                            ifsc_code: b.ifscRaw || "",
                            account_type: b.type,
                            opening_balance: String(b.openingBalance ?? 0),
                          })
                        }
                      >
                        <Edit2 className="size-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7"
                        title={b.isActive ? "Deactivate" : "Activate"}
                        onClick={() => toggleAccountStatus("bank", b)}
                      >
                        <Power className={cn("size-3.5", b.isActive ? "text-emerald-600" : "text-muted-foreground")} />
                      </Button>
                    </div>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">{b.bank} · {b.branch}</p>
                  <p className={cn("mt-3 text-lg font-semibold tabular", b.balance < 0 && "text-destructive")}>{inr(b.balance)}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{b.type} · {b.accNo} · {b.ifsc}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">GL {b.glCode} · {b.isActive ? "Active" : "Inactive"}</p>
                </Panel>
              ))}
              {cashList.map((c) => (
                <Panel key={c.id} bodyClassName={cn("p-4", !c.isActive && "opacity-60")}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <Wallet className="size-4 shrink-0 text-accent" />
                      <span>{c.name}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7"
                        title="Edit cash account"
                        onClick={() =>
                          setCashModal({
                            id: c.id,
                            name: c.name,
                            custodian: c.custodianRaw || "",
                            opening_balance: String(c.openingBalance ?? 0),
                          })
                        }
                      >
                        <Edit2 className="size-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7"
                        title={c.isActive ? "Deactivate" : "Activate"}
                        onClick={() => toggleAccountStatus("cash", c)}
                      >
                        <Power className={cn("size-3.5", c.isActive ? "text-emerald-600" : "text-muted-foreground")} />
                      </Button>
                    </div>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">Custodian: {c.custodian}</p>
                  <p className="mt-3 text-lg font-semibold tabular">{inr(c.balance)}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">GL {c.glCode} · {c.isActive ? "Active" : "Inactive"}</p>
                </Panel>
              ))}
            </div>
          )}
        </TabsContent>
        <TabsContent value="txns" className="mt-4">
          <DataTable<BankTxn> rows={txns} getId={(t) => t.id} entity="transaction" removeLabel={null}
            search={(t) => `${t.id} ${t.description} ${t.ref}`} filters={[{ label: "Accounts", get: (t) => t.account ?? "" }, { label: "Status", get: (t) => t.status }]}
            columns={[
              { key: "date", header: "Date", sort: (t) => t.iso, render: (t) => <Muted>{t.date}</Muted> },
              { key: "acc", header: "Account", render: (t) => t.account },
              { key: "desc", header: "Description", render: (t) => <span className="block max-w-64 truncate">{t.description}</span> },
              { key: "ref", header: "Reference", className: "hidden xl:table-cell", render: (t) => <Muted>{t.ref}</Muted> },
              { key: "wd", header: "Withdrawal", align: "right", sort: (t) => t.debit, render: (t) => (t.debit ? <span className="text-destructive">{inr(t.debit)}</span> : "") },
              { key: "dp", header: "Deposit", align: "right", sort: (t) => t.credit, render: (t) => (t.credit ? <span className="text-success">{inr(t.credit)}</span> : "") },
              { key: "status", header: "Status", render: (t) => <StatusBadge status={t.status} /> },
            ]}
            detail={(t) => <DetailGrid items={[["Date", t.date], ["Account", t.account], ["Description", t.description], ["Reference", t.ref], ["Amount", inr(t.debit || t.credit)], ["Status", t.status]]} />}
          />
        </TabsContent>
        <TabsContent value="transfers" className="mt-4">
          <DataTable<Transfer> rows={transferRows} getId={(t) => t.id} entity="transfer" removeLabel={null}
            search={(t) => `${t.id} ${t.from} ${t.to}`} filters={[{ label: "Status", get: (t) => t.status }]}
            createLabel="New transfer"
            onSave={handleTransferSave}
            form={(t) => <FormGrid fields={[{ label: "From account", value: t?.from, options: accountOptions, required: true }, { label: "To account", value: t?.to, options: accountOptions, required: true }, { label: "Date", value: t?.iso ?? new Date().toISOString().slice(0, 10), type: "date" }, { label: "Amount (₹)", value: t?.amount, type: "number", required: true }, { label: "Mode", value: t?.mode || "NEFT", options: ["NEFT", "RTGS", "IMPS", "Cash deposit", "Cash withdrawal"] }]} />}
            columns={[
              { key: "id", header: "Transfer", render: (t) => <span className="font-medium">{t.id}</span> },
              { key: "date", header: "Date", sort: (t) => t.iso, render: (t) => <Muted>{t.date}</Muted> },
              { key: "route", header: "From → To", render: (t) => <span className="inline-flex items-center gap-1.5">{t.from}<ArrowRightLeft className="size-3 text-muted-foreground" />{t.to}</span> },
              { key: "mode", header: "Mode", render: (t) => <Muted>{t.mode}</Muted> },
              { key: "amt", header: "Amount", align: "right", sort: (t) => t.amount, render: (t) => inr(t.amount) },
              { key: "status", header: "Status", render: (t) => <StatusBadge status={t.status} /> },
            ]}
          />
        </TabsContent>
        <TabsContent value="recon" className="mt-4">
          <Panel
            title="Bank reconciliation"
            description="Tick entries that appear on the bank statement. Statement import processes CSV/PDF."
            actions={
              <>
                <input type="file" ref={stmtInputRef} className="hidden" accept=".csv,.xlsx,.xls,.pdf" onChange={handleStatementUpload} />
                <Button size="sm" variant="outline" onClick={() => stmtInputRef.current?.click()}>Upload statement</Button>
              </>
            }
            bodyClassName="p-0"
          >
            {unrec.length === 0 ? <div className="p-5"><EmptyState title="All caught up" description="Every bank entry is reconciled." /></div> : (
              <Table>
                <TableHeader><TableRow><TableHead className="w-10" /><TableHead>Date</TableHead><TableHead>Account</TableHead><TableHead>Description</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader>
                <TableBody>
                  {unrec.map((t) => (
                    <TableRow key={t.id}>
                      <TableCell><input type="checkbox" aria-label={`Reconcile ${t.id}`} checked={!!recon[t.id]} onChange={(e) => setRecon({ ...recon, [t.id]: e.target.checked })} className="size-4 accent-[var(--color-accent)]" /></TableCell>
                      <TableCell className="text-muted-foreground">{t.date}</TableCell><TableCell>{t.account}</TableCell><TableCell>{t.description}</TableCell>
                      <TableCell className="text-right tabular">{inr(t.debit || t.credit)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
            <div className="flex justify-end border-t border-border p-3">
              <Button size="sm" disabled={reconciling || !Object.values(recon).some(Boolean)} onClick={handleMarkReconciled}>
                {reconciling ? "Saving..." : "Mark reconciled"}
              </Button>
            </div>
          </Panel>
        </TabsContent>
      </Tabs>

      <Dialog open={!!bankModal} onOpenChange={(o) => !o && setBankModal(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{bankModal?.id ? "Edit bank account" : "Add bank account"}</DialogTitle>
            <DialogDescription>
              Creates or updates a bank ledger under Cash &amp; Bank. Opening balance posts straight to its dedicated Asset GL account.
            </DialogDescription>
          </DialogHeader>
          {bankModal && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-medium">Account nickname *</label>
                <Input placeholder="e.g. HDFC Main Current" value={bankModal.name} onChange={(e) => setBankModal({ ...bankModal, name: e.target.value })} />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Bank name *</label>
                <Input placeholder="e.g. HDFC Bank" value={bankModal.bank_name} onChange={(e) => setBankModal({ ...bankModal, bank_name: e.target.value })} />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Branch</label>
                <Input placeholder="e.g. Calicut Main" value={bankModal.branch_name} onChange={(e) => setBankModal({ ...bankModal, branch_name: e.target.value })} />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Account type</label>
                <Select value={bankModal.account_type} onValueChange={(v: any) => setBankModal({ ...bankModal, account_type: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Current">Current</SelectItem>
                    <SelectItem value="Savings">Savings</SelectItem>
                    <SelectItem value="Cash Credit">Cash Credit</SelectItem>
                    <SelectItem value="Overdraft">Overdraft</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">{bankModal.id ? "New account number (optional)" : "Account number *"}</label>
                <Input placeholder={bankModal.id ? "Leave blank to keep existing" : "e.g. 50200012345678"} value={bankModal.account_number} onChange={(e) => setBankModal({ ...bankModal, account_number: e.target.value })} />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">IFSC code</label>
                <Input placeholder="e.g. HDFC0000123" value={bankModal.ifsc_code} onChange={(e) => setBankModal({ ...bankModal, ifsc_code: e.target.value })} />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label className="text-xs font-medium">Opening balance (₹)</label>
                <Input type="number" step="0.01" value={bankModal.opening_balance} onChange={(e) => setBankModal({ ...bankModal, opening_balance: e.target.value })} />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setBankModal(null)}>Cancel</Button>
            <Button disabled={savingAcct} onClick={handleSaveBankAccount}>{savingAcct ? "Saving..." : bankModal?.id ? "Save changes" : "Create bank account"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!cashModal} onOpenChange={(o) => !o && setCashModal(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{cashModal?.id ? "Edit cash account" : "Add cash account"}</DialogTitle>
            <DialogDescription>
              Track physical cash drawers or petty cash registers with an automatic Asset GL account.
            </DialogDescription>
          </DialogHeader>
          {cashModal && (
            <div className="grid gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">Cash account name *</label>
                <Input placeholder="e.g. Calicut Counter Cash" value={cashModal.name} onChange={(e) => setCashModal({ ...cashModal, name: e.target.value })} />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Custodian</label>
                <Input placeholder="e.g. Cashier / Admin" value={cashModal.custodian} onChange={(e) => setCashModal({ ...cashModal, custodian: e.target.value })} />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Opening balance (₹)</label>
                <Input type="number" step="0.01" value={cashModal.opening_balance} onChange={(e) => setCashModal({ ...cashModal, opening_balance: e.target.value })} />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setCashModal(null)}>Cancel</Button>
            <Button disabled={savingAcct} onClick={handleSaveCashAccount}>{savingAcct ? "Saving..." : cashModal?.id ? "Save changes" : "Create cash account"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ---------------- Receipts / Payments / Expenses / Income ----------------
type Receipt = {
  id: string;
  backendId?: number;
  date: string;
  iso: string;
  party: string;
  place: string;
  mode: string;
  ref: string;
  account: string;
  against: string;
  amount: number;
  status: "Cleared" | "Pending" | "Bounced";
};
export function Receipts() {
  const [receiptRows, setReceiptRows] = useState<Receipt[]>([]);
  const [customerList, setCustomerList] = useState<Array<{ id: number; name: string }>>([]);
  const [openInvoices, setOpenInvoices] = useState<Array<{ id: number; code: string; customer: number; customerName: string; balance: number }>>([]);
  const [depositOptions, setDepositOptions] = useState<string[]>([]);
  const [bankAccounts, setBankAccounts] = useState<Array<{ id: number; name: string }>>([]);
  const [cashAccounts, setCashAccounts] = useState<Array<{ id: number; name: string }>>([]);

  const fetchReceipts = () => {
    Promise.allSettled([
      fetchAll("/sales/payments/"),
      fetchAll("/parties/customers/"),
      fetchAll("/sales/invoices/"),
      fetchAll("/finance/bank-accounts/"),
      fetchAll("/finance/cash-accounts/"),
    ]).then(([payRes, custRes, invRes, bankRes, cashRes]) => {
      if (payRes.status === "fulfilled") {
        const list = Array.isArray(payRes.value) ? payRes.value : (payRes.value?.results ?? []);
        const mapped: Receipt[] = list.map((p: any) => {
          const normStatus = String(p.status || "Pending").toLowerCase();
          return {
            id: p.code || p.payment_number || `REC-${p.id}`,
            backendId: p.id,
            date: p.payment_date || new Date().toISOString().slice(0, 10),
            iso: p.payment_date || new Date().toISOString().slice(0, 10),
            party: p.customer_name || p.customer?.name || "Customer",
            place: p.place || "Kerala, India",
            mode: p.payment_mode || p.payment_method || "NEFT",
            ref: p.reference_number || "—",
            account: p.bank_account_name || p.deposit_account || (p.payment_mode === "Cash" ? "Cash in Hand" : "Bank Account"),
            against: p.invoice_code || p.invoice_number || "Direct / Advance",
            amount: Number(p.amount) || 0,
            status: (normStatus === "cleared" ? "Cleared" : normStatus === "bounced" ? "Bounced" : "Pending") as Receipt["status"],
          };
        });
        setReceiptRows(mapped);
      }
      if (custRes.status === "fulfilled") {
        const custList = Array.isArray(custRes.value) ? custRes.value : (custRes.value?.results ?? []);
        setCustomerList(custList.map((c: any) => ({ id: c.id, name: c.name || c.company_name })));
      }
      if (invRes.status === "fulfilled") {
        const invList = Array.isArray(invRes.value) ? invRes.value : (invRes.value?.results ?? []);
        setOpenInvoices(
          invList
            .filter((inv: any) => ["Pending", "Partial"].includes(inv.status) && Number(inv.balance_amount) > 0)
            .map((inv: any) => ({
              id: inv.id,
              code: inv.code,
              customer: Number(inv.customer),
              customerName: inv.customer_name || "Customer",
              balance: Number(inv.balance_amount) || 0,
            })),
        );
      }
      const bRows = bankRes.status === "fulfilled" && Array.isArray(bankRes.value)
        ? bankRes.value.map((b: any) => ({ id: Number(b.id), name: b.bank_name || b.name }))
        : [];
      const cRows = cashRes.status === "fulfilled" && Array.isArray(cashRes.value)
        ? cashRes.value.map((c: any) => ({ id: Number(c.id), name: c.name }))
        : [];
      setBankAccounts(bRows);
      setCashAccounts(cRows);
      if (bRows.length || cRows.length) {
        setDepositOptions([...bRows.map((b) => b.name), ...cRows.map((c) => c.name)]);
      }
    });
  };

  useEffect(() => {
    fetchReceipts();
  }, []);

  const invOptionLabel = (inv: { code: string; customerName: string; balance: number }) =>
    `${inv.code} · ${inv.customerName} · due ${inr(inv.balance)}`;

  const handleSave = async (formData: Record<string, any>) => {
    const custLabel = String(formData["Customer"] || "").trim();
    const matchedCustomer = customerList.find((c) => c.name === custLabel);
    const invLabel = String(formData["Against invoice"] || "").trim();
    const matchedInvoice = invLabel && invLabel !== "Direct / Advance"
      ? openInvoices.find((inv) => invOptionLabel(inv) === invLabel || invLabel.startsWith(`${inv.code} ·`) || inv.code === invLabel)
      : undefined;

    const resolvedCustomerId = matchedCustomer?.id ?? matchedInvoice?.customer;
    if (!resolvedCustomerId) {
      toast.error("Please select a Customer before saving the receipt.");
      return false;
    }

    const amount = Number(formData["Amount (₹)"]) || matchedInvoice?.balance || 0;
    if (amount <= 0) {
      toast.error("Receipt amount must be greater than zero.");
      return false;
    }

    const depositTo = String(formData["Deposit to"] || "").trim();
    const rawMode = String(formData["Mode"] || "NEFT").trim();
    const matchedCash = cashAccounts.find((c) => c.name === depositTo);
    const matchedBank = bankAccounts.find((b) => b.name === depositTo);
    const isCashAcct = !!matchedCash || /cash/i.test(depositTo) || rawMode === "Cash";
    const paymentMode = isCashAcct ? "Cash" : (["UPI", "NEFT", "RTGS", "Cheque", "Cash"].includes(rawMode) ? rawMode : "NEFT");

    const payload: Record<string, any> = {
      customer: resolvedCustomerId,
      invoice: matchedInvoice ? matchedInvoice.id : null,
      bank_account: !isCashAcct && matchedBank ? matchedBank.id : null,
      amount: amount.toFixed(2),
      payment_mode: paymentMode,
      reference_number: String(formData["Payment reference / UTR"] || "").trim(),
      payment_date: formData["Date"] || new Date().toISOString().slice(0, 10),
      status: formData["Status"] || "Cleared",
      notes: depositTo ? `Deposited to: ${depositTo}` : "",
    };
    try {
      const created = await api.post<any>("/sales/payments/", payload);
      toast.success(`Receipt ${created?.code || ""} recorded${payload["status"] === "Cleared" ? " and posted to ledger" : ""}`);
      fetchReceipts();
      return true;
    } catch (err: any) {
      toast.error(err?.message || "Failed to record receipt");
      return false;
    }
  };

  const currentBankList = depositOptions;
  const currentCustList = customerList.map((c) => c.name);
  const currentInvList = ["Direct / Advance", ...openInvoices.map(invOptionLabel)];

  return (
    <>
      <SectionHeader title="Receipts" description="Money received from customers against invoices." />
      <div className="grid gap-4 sm:grid-cols-4">
        <KpiCard label="Received" value={inr(sum(receiptRows.filter((r) => r.status === "Cleared"), (r) => r.amount))} hint={<span className="inline-flex items-center gap-1"><ArrowDownLeft className="size-3" /> Money in</span>} tone="up" />
        <KpiCard label="Pending clearance" value={inr(sum(receiptRows.filter((r) => r.status === "Pending"), (r) => r.amount))} />
        <KpiCard label="Bounced cheques" value={String(receiptRows.filter((r) => r.status === "Bounced").length)} tone="down" hint="Follow up required" />
        <KpiCard label="Total receipts" value={String(receiptRows.length)} />
      </div>
      <DataTable<Receipt> rows={receiptRows} getId={(r) => r.id} entity="receipt" removeLabel="Void"
        onDelete={async (r) => {
          const targetId = r.backendId || r.id;
          await api.post(`/sales/payments/${targetId}/void/`, { reason: "Receipt voided from UI" });
          fetchReceipts();
        }}
        search={(r) => `${r.id} ${r.party} ${r.ref} ${r.against}`} searchPlaceholder="Search receipt, customer or UTR"
        filters={[{ label: "Modes", get: (r) => r.mode }, { label: "Status", get: (r) => r.status }]}
        createLabel="New receipt"
        onSave={handleSave}
        form={(r) => <FormGrid fields={[{ label: "Customer", value: r?.party, options: currentCustList, required: true, wide: true }, { label: "Against invoice", value: r?.against && r.against !== "—" ? r.against : "Direct / Advance", options: currentInvList, wide: true }, { label: "Date", value: r?.iso ?? new Date().toISOString().slice(0, 10), type: "date" }, { label: "Amount (₹)", value: r?.amount, type: "number", required: true }, { label: "Mode", value: r?.mode || "NEFT", options: ["NEFT", "RTGS", "UPI", "Cheque", "Cash"] }, { label: "Deposit to", value: r?.account, options: currentBankList }, { label: "Payment reference / UTR", value: r?.ref === "—" ? "" : r?.ref }, { label: "Status", value: r?.status || "Cleared", options: ["Cleared", "Pending", "Bounced"] }]} />}
        detail={(r) => <DetailGrid items={[["Customer", `${r.party}, ${r.place}`], ["Date", r.date], ["Amount", inr(r.amount)], ["Mode", r.mode], ["Reference", r.ref], ["Deposited to", r.account], ["Against", r.against], ["Status", <StatusBadge key="s" status={r.status} />]]} />}
        columns={[
          { key: "id", header: "Receipt", sort: (r) => r.id, render: (r) => <span className="font-medium">{r.id}</span> },
          { key: "date", header: "Date", sort: (r) => r.iso, render: (r) => <Muted>{r.date}</Muted> },
          { key: "party", header: "Customer", sort: (r) => r.party, render: (r) => <div><div>{r.party}</div><div className="text-xs text-muted-foreground">{r.place}</div></div> },
          { key: "mode", header: "Mode", render: (r) => r.mode },
          { key: "ref", header: "Reference", className: "hidden xl:table-cell", render: (r) => <Muted>{r.ref}</Muted> },
          { key: "acc", header: "Deposited to", className: "hidden lg:table-cell", render: (r) => <Muted>{r.account}</Muted> },
          { key: "amt", header: "Amount", align: "right", sort: (r) => r.amount, render: (r) => <span className="font-medium">{inr(r.amount)}</span> },
          { key: "status", header: "Status", render: (r) => <StatusBadge status={r.status} /> },
        ]}
      />
    </>
  );
}

type Payment = {
  id: string;
  date: string;
  iso: string;
  party: string;
  category: string;
  mode: string;
  ref: string;
  account: string;
  amount: number;
  status: "Completed" | "Pending" | "Void";
  source: string;
};

// Payment vouchers are posted automatically by Purchase (bill settlement) and Payroll (salary run).
// Pulls mode / reference out of the auto-generated narration, e.g.
// "Supplier payment (NEFT ref:UTR123) to Apex Materials against bill BILL-0004".
const parseNarrationMode = (narration: string) => {
  const m = /\(([^)]*?)(?:\s+ref:([^)]+))?\)/.exec(narration || "");
  return { mode: m?.[1]?.trim() || "Bank Transfer", ref: m?.[2]?.trim() || "—" };
};

export function Payments() {
  const [paymentRows, setPaymentRows] = useState<Payment[]>([]);
  const [openBills, setOpenBills] = useState<any[]>([]);
  const [bankAccts, setBankAccts] = useState<{ id: number; name: string }[]>([]);

  const fetchPayments = () => {
    Promise.allSettled([
      fetchAll("/finance/journal-entries/", { entry_type: "Payment" }),
      fetchAll("/purchases/bills/"),
      fetchAll("/finance/bank-accounts/"),
    ]).then(([jnlRes, billsRes, bankRes]) => {
      const bills = billsRes.status === "fulfilled" ? billsRes.value : [];
      const billById = new Map<number, any>(bills.map((b: any) => [b.id, b]));
      if (jnlRes.status === "fulfilled") {
        const mapped: Payment[] = jnlRes.value
          .filter((j: any) => j.status !== "Draft")
          .map((j: any) => {
            const isSupplier = j.source_document_type === "PurchaseBillPayment";
            const isPayroll = j.source_document_type === "PayrollRun";
            const bill = isSupplier ? billById.get(j.source_document_id) : null;
            const creditLine = (j.lines || []).find((l: any) => Number(l.credit_amount) > 0);
            const { mode, ref } = parseNarrationMode(j.narration || "");
            return {
              id: j.entry_number || `PAY-${j.id}`,
              date: j.date,
              iso: j.date,
              party: bill ? (bill.supplier_name || "Supplier") : isPayroll ? "Employees (payroll)" : (j.narration || "Payment"),
              category: isSupplier ? "Supplier" : isPayroll ? "Salary" : "Other",
              mode: isPayroll ? "Bank Transfer" : mode,
              ref: bill ? `${bill.code}${ref !== "—" ? ` · ${ref}` : ""}` : ref,
              account: creditLine?.account_name || "—",
              amount: Number(j.total_debit) || 0,
              status: j.status === "Reversed" || j.status === "Void" ? "Void" : "Completed",
              source: isSupplier ? "Purchase" : isPayroll ? "Payroll" : "Journal",
            } as Payment;
          });
        setPaymentRows(mapped);
      }
      setOpenBills(bills.filter((b: any) => b.stage === "Posted" && Number(b.balance_amount) > 0));
      if (bankRes.status === "fulfilled") {
        setBankAccts(bankRes.value.map((b: any) => ({ id: b.id, name: b.bank_name || b.name })));
      }
    });
  };

  useEffect(() => {
    fetchPayments();
  }, []);

  const billLabel = (b: any) => `${b.code} · ${b.supplier_name || "Supplier"} · due ${inr(Number(b.balance_amount) || 0)}`;

  // "New payment" settles a posted purchase bill, so the voucher, bill balance and supplier ledger stay in sync.
  const handleSave = async (formData: Record<string, any>, existing: Payment | null) => {
    if (existing) return true;
    const label = String(formData["Purchase bill"] || "");
    const bill = openBills.find((b) => billLabel(b) === label || label.startsWith(`${b.code} ·`));
    if (!bill) {
      toast.error("Pick the purchase bill you are paying.");
      return false;
    }
    const amt = Number(formData["Amount (₹)"]) || Number(bill.balance_amount) || 0;
    if (amt <= 0) {
      toast.error("Payment amount must be greater than zero.");
      return false;
    }
    const mode = formData["Mode"] || "NEFT";
    const bank = bankAccts.find((b) => b.name === formData["Paid from"]);
    try {
      await api.post(`/purchases/bills/${bill.id}/record-payment/`, {
        amount: amt.toFixed(2),
        payment_date: formData["Date"] || new Date().toISOString().slice(0, 10),
        payment_mode: mode,
        reference_number: formData["Payment reference"] || "",
        ...(mode !== "Cash" && bank ? { bank_account: bank.id } : {}),
      });
      toast.success(`Paid ${inr(amt)} against ${bill.code}. Ledger updated.`);
      fetchPayments();
      return true;
    } catch (err: any) {
      toast.error(err?.message || "Failed to record payment.");
      return false;
    }
  };

  const live = paymentRows.filter((p) => p.status !== "Void");
  const by = (c: string) => sum(live.filter((p) => p.category === c), (p) => p.amount);
  const outstanding = sum(openBills, (b) => Number(b.balance_amount) || 0);

  return (
    <>
      <SectionHeader
        title="Payments"
        description="Posted automatically when a purchase bill is paid or a payroll run is processed."
        actions={<Button variant="outline" size="sm" asChild><Link to="/purchase/$section" params={{ section: "bills" }}>Purchase bills</Link></Button>}
      />
      <div className="grid gap-4 sm:grid-cols-4">
        <KpiCard label="Supplier payments" value={inr(by("Supplier"))} hint={<span className="inline-flex items-center gap-1"><ArrowUpRight className="size-3" /> Money out</span>} />
        <KpiCard label="Salary payments" value={inr(by("Salary"))} />
        <KpiCard label="Other payments" value={inr(by("Other"))} />
        <KpiCard label="Bills still to pay" value={inr(outstanding)} tone="down" hint={`${openBills.length} open bill(s)`} />
      </div>
      <DataTable<Payment> rows={paymentRows} getId={(p) => p.id} entity="payment" removeLabel={null}
        search={(p) => `${p.id} ${p.party} ${p.ref}`} searchPlaceholder="Search voucher, payee, bill or UTR"
        filters={[{ label: "Categories", get: (p) => p.category }, { label: "Status", get: (p) => p.status }]}
        createLabel={openBills.length ? "Pay a bill" : undefined}
        onSave={handleSave}
        date={(p) => p.iso}
        form={(p) => p ? <p className="text-sm text-muted-foreground">Posted payment vouchers can't be edited. Reverse the voucher from Journal entries if it was wrong.</p> : <FormGrid fields={[{ label: "Purchase bill", value: openBills[0] ? billLabel(openBills[0]) : "", options: openBills.map(billLabel), wide: true }, { label: "Date", value: new Date().toISOString().slice(0, 10), type: "date" }, { label: "Amount (₹)", value: openBills[0] ? Number(openBills[0].balance_amount) : "", type: "number" }, { label: "Mode", value: "NEFT", options: ["NEFT", "RTGS", "UPI", "Cheque", "Cash"] }, { label: "Paid from", value: bankAccts[0]?.name ?? "", options: bankAccts.map((b) => b.name) }, { label: "Payment reference", value: "" }]} />}
        detail={(p) => <DetailGrid items={[["Voucher", p.id], ["Payee", p.party], ["Category", p.category], ["Source", p.source], ["Date", p.date], ["Amount", inr(p.amount)], ["Mode", p.mode], ["Reference", p.ref], ["Paid from", p.account], ["Status", <StatusBadge key="s" status={p.status} />]]} />}
        columns={[
          { key: "id", header: "Voucher", sort: (p) => p.id, render: (p) => <span className="font-medium">{p.id}</span> },
          { key: "date", header: "Date", sort: (p) => p.iso, render: (p) => <Muted>{p.date}</Muted> },
          { key: "party", header: "Payee", sort: (p) => p.party, render: (p) => p.party },
          { key: "cat", header: "Category", render: (p) => <Muted>{p.category}</Muted> },
          { key: "mode", header: "Mode", className: "hidden lg:table-cell", render: (p) => p.mode },
          { key: "ref", header: "Reference", className: "hidden xl:table-cell", render: (p) => <Muted>{p.ref}</Muted> },
          { key: "amt", header: "Amount", align: "right", sort: (p) => p.amount, render: (p) => <span className="font-medium">{inr(p.amount)}</span> },
          { key: "status", header: "Status", render: (p) => <StatusBadge status={p.status} /> },
        ]}
      />
    </>
  );
}

export type PaymentBatchRow = {
  id: string;
  batch_number: string;
  bank_name: string;
  payment_method: string;
  total_amount: number;
  item_count: number;
  status: "Draft" | "Submitted" | "Approved" | "Exported" | "Processing" | "Partially Settled" | "Settled" | "Cancelled" | "Recalled";
  export_count: number;
  created_at: string;
  iso: string;
  items: any[];
};

export function PaymentBatches() {
  const [batches, setBatches] = useState<PaymentBatchRow[]>([]);
  const [bankList, setBankList] = useState<{ id: number; name: string }[]>([]);
  const [allocBatch, setAllocBatch] = useState<PaymentBatchRow | null>(null);
  const [allocBills, setAllocBills] = useState<any[]>([]);
  const [selectedBills, setSelectedBills] = useState<Record<number, boolean>>({});
  const [allocating, setAllocating] = useState(false);
  const [reconBatch, setReconBatch] = useState<PaymentBatchRow | null>(null);
  const [reconRows, setReconRows] = useState<Record<string, { status: string; bank_utr: string }>>({});
  const [reconcilingBatch, setReconcilingBatch] = useState(false);

  const fetchBatches = () => {
    Promise.allSettled([
      api.get<any>("/finance/payment-batches/"),
      fetchAll("/finance/bank-accounts/"),
    ]).then(([batchesRes, bankRes]) => {
      if (batchesRes.status === "fulfilled") {
        const list = Array.isArray(batchesRes.value) ? batchesRes.value : (batchesRes.value?.results ?? []);
        const mapped: PaymentBatchRow[] = list.map((b: any) => ({
          id: String(b.id),
          batch_number: b.batch_number || `BATCH-${b.id}`,
          bank_name: b.company_bank_account_name || b.bank_account_name || "Primary Bank",
          payment_method: b.payment_method || "NEFT",
          total_amount: Number(b.total_amount) || 0,
          item_count: Number(b.item_count) || 0,
          status: (b.status || "Draft") as PaymentBatchRow["status"],
          export_count: Number(b.export_count) || 0,
          created_at: b.created_at ? b.created_at.slice(0, 10) : new Date().toISOString().slice(0, 10),
          iso: b.created_at ? b.created_at.slice(0, 10) : new Date().toISOString().slice(0, 10),
          items: b.items || [],
        }));
        setBatches(mapped);
      }
      if (bankRes.status === "fulfilled") {
        const list = Array.isArray(bankRes.value) ? bankRes.value : (bankRes.value?.results ?? []);
        setBankList(list.map((b: any) => ({ id: b.id, name: b.bank_name || b.name })));
      }
    });
  };

  useEffect(() => {
    fetchBatches();
  }, []);

  const handleDownloadFile = async (batchId: string, batchNumber: string) => {
    await downloadAuthedFile(
      `/finance/payment-batches/${batchId}/download-file/`,
      `bank_payment_batch_${batchNumber}.csv`,
      `Downloading bank file for ${batchNumber}...`,
    );
    fetchBatches();
  };

  const handleSave = async (formData: Record<string, any>) => {
    const bankName = formData["Bank Account"];
    const matchedBank = bankList.find((b) => b.name === bankName) || bankList[0];
    if (!matchedBank) {
      toast.error("Please add a Bank Account under Cash & Bank first.");
      return false;
    }
    const payload = {
      company_bank_account: matchedBank.id,
      payment_method: formData["Payment Method"] || "NEFT",
      notes: formData["Notes"] || "",
    };
    try {
      await api.post("/finance/payment-batches/", payload);
      toast.success("Payment batch created. Next, allocate supplier bills.");
      fetchBatches();
      return true;
    } catch (err: any) {
      toast.error(err?.message || "Failed to create payment batch.");
      return false;
    }
  };

  const openAllocateDialog = async (b: PaymentBatchRow) => {
    setAllocBatch(b);
    setSelectedBills({});
    try {
      const bills = await fetchAll("/purchases/bills/");
      const unpaid = bills.filter((bill: any) => bill.stage === "Posted" && bill.payment_status !== "Paid" && Number(bill.balance_amount ?? bill.total_amount) > 0);
      setAllocBills(unpaid);
    } catch {
      setAllocBills([]);
    }
  };

  const handleAllocateSave = async () => {
    if (!allocBatch) return;
    const billIds = Object.entries(selectedBills).filter(([, v]) => v).map(([k]) => Number(k));
    if (billIds.length === 0) {
      toast.error("Select at least one unpaid purchase bill.");
      return;
    }
    setAllocating(true);
    try {
      await api.post(`/finance/payment-batches/${allocBatch.id}/allocate_bills/`, { bill_ids: billIds });
      toast.success(`${billIds.length} bill(s) allocated to ${allocBatch.batch_number}.`);
      setAllocBatch(null);
      fetchBatches();
    } catch (err: any) {
      toast.error(err?.error?.message || err?.message || "Failed to allocate bills (ensure supplier has a verified bank account).");
    } finally {
      setAllocating(false);
    }
  };

  const openReconcileDialog = (b: PaymentBatchRow) => {
    const initial: Record<string, { status: string; bank_utr: string }> = {};
    (b.items || []).forEach((it: any) => {
      initial[it.instruction_reference] = {
        status: it.status === "Paid" ? "PAID" : it.status === "Failed" ? "FAILED" : "PAID",
        bank_utr: it.bank_utr_number || "",
      };
    });
    setReconRows(initial);
    setReconBatch(b);
  };

  const handleBatchReconcile = async () => {
    if (!reconBatch) return;
    const records = Object.entries(reconRows).map(([instruction_reference, v]) => ({
      instruction_reference,
      status: v.status,
      bank_utr: v.bank_utr.trim(),
    }));
    if (records.length === 0) return;
    setReconcilingBatch(true);
    try {
      await api.post(`/finance/payment-batches/${reconBatch.id}/reconcile/`, { records });
      toast.success(`Batch ${reconBatch.batch_number} bank response reconciled.`);
      setReconBatch(null);
      fetchBatches();
    } catch (err: any) {
      toast.error(err?.error?.message || err?.message || "Failed to reconcile bank UTR records.");
    } finally {
      setReconcilingBatch(false);
    }
  };

  return (
    <>
      <SectionHeader title="Bank Payment Batches" description="Maker-checker bulk payment processing and authorized banking portal file generation." />
      <div className="grid gap-4 sm:grid-cols-4">
        <KpiCard label="Total Batches" value={String(batches.length)} />
        <KpiCard label="Draft" value={String(batches.filter((b) => b.status === "Draft").length)} />
        <KpiCard label="Approved" value={String(batches.filter((b) => b.status === "Approved").length)} tone="up" hint="Ready for export" />
        <KpiCard label="Exported" value={String(batches.filter((b) => ["Exported", "Processing", "Partially Settled", "Settled"].includes(b.status)).length)} hint="Sent to bank" />
      </div>
      <DataTable<PaymentBatchRow>
        rows={batches}
        getId={(b) => b.id}
        entity="payment batch"
        search={(b) => `${b.batch_number} ${b.bank_name}`}
        searchPlaceholder="Search batch number or bank"
        filters={[{ label: "Status", get: (b) => b.status }]}
        createLabel="New batch"
        onSave={handleSave}
        form={() => (
          <FormGrid
            fields={[
              { label: "Bank Account", value: bankList[0]?.name, options: bankList.map((b) => b.name), wide: true },
              { label: "Payment Method", value: "NEFT", options: ["NEFT", "RTGS", "IMPS"] },
              { label: "Notes", wide: true },
            ]}
          />
        )}
        detail={(b) => (
          <div className="space-y-3">
            <DetailGrid items={[["Batch", b.batch_number], ["Bank", b.bank_name], ["Method", b.payment_method], ["Bills", String(b.item_count)], ["Total", inr(b.total_amount)], ["Status", b.status]]} />
            {(b.items || []).length > 0 && (
              <Table>
                <TableHeader><TableRow><TableHead>Instruction</TableHead><TableHead>Bill</TableHead><TableHead>Supplier</TableHead><TableHead className="text-right">Amount</TableHead><TableHead>Status</TableHead><TableHead>UTR</TableHead></TableRow></TableHeader>
                <TableBody>
                  {b.items.map((it: any) => (
                    <TableRow key={it.id}>
                      <TableCell className="font-mono text-xs">{it.instruction_reference}</TableCell>
                      <TableCell>{it.purchase_bill_code}</TableCell>
                      <TableCell>{it.supplier_name}</TableCell>
                      <TableCell className="text-right tabular">{inr(Number(it.amount) || 0)}</TableCell>
                      <TableCell><StatusBadge status={it.status === "Paid" ? "completed" : it.status === "Failed" ? "rejected" : "pending"} label={it.status} /></TableCell>
                      <TableCell className="font-mono text-xs">{it.bank_utr_number || "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
        )}
        extraActions={[
          {
            label: "Allocate Bills",
            icon: <CheckSquare className="size-4" />,
            show: (b) => b.status === "Draft",
            onClick: openAllocateDialog,
          },
          {
            label: "Submit for Approval",
            icon: <Send className="size-4" />,
            show: (b) => b.status === "Draft" && b.item_count > 0,
            onClick: async (b) => {
              try {
                await api.post(`/finance/payment-batches/${b.id}/submit_for_approval/`);
                toast.success(`Batch ${b.batch_number} submitted for approval.`);
                fetchBatches();
              } catch (err: any) {
                toast.error(err?.error?.message || err?.message || "Failed to submit batch.");
              }
            },
          },
          {
            label: "Approve (Checker)",
            icon: <CheckCircle2 className="size-4 text-emerald-600" />,
            show: (b) => b.status === "Submitted",
            onClick: async (b) => {
              try {
                await api.post(`/finance/payment-batches/${b.id}/approve/`);
                toast.success(`Batch ${b.batch_number} approved successfully.`);
                fetchBatches();
              } catch (err: any) {
                toast.error(err?.error?.message || err?.message || "Failed to approve batch. Self-approval is barred.");
              }
            },
          },
          {
            label: "Download Bank File",
            icon: <FileSpreadsheet className="size-4 text-blue-600" />,
            show: (b) => b.status === "Approved" || b.status === "Exported",
            onClick: (b) => handleDownloadFile(b.id, b.batch_number),
          },
          {
            label: "Reconcile UTR",
            icon: <CheckCircle2 className="size-4 text-blue-600" />,
            show: (b) => ["Exported", "Processing", "Partially Settled"].includes(b.status) && (b.items || []).length > 0,
            onClick: openReconcileDialog,
          },
        ]}
        columns={[
          { key: "num", header: "Batch Number", sort: (b) => b.batch_number, render: (b) => <span className="font-mono font-medium">{b.batch_number}</span> },
          { key: "bank", header: "Disbursing Bank", render: (b) => b.bank_name },
          { key: "method", header: "Method", render: (b) => b.payment_method },
          { key: "items", header: "Bills", align: "right", sort: (b) => b.item_count, render: (b) => b.item_count },
          { key: "amt", header: "Total Amount", align: "right", sort: (b) => b.total_amount, render: (b) => <span className="font-medium">{inr(b.total_amount)}</span> },
          { key: "status", header: "Status", render: (b) => <StatusBadge status={b.status === "Approved" ? "approved" : ["Exported", "Settled"].includes(b.status) ? "completed" : b.status === "Submitted" ? "pending" : "active"} label={b.status} /> },
          { key: "date", header: "Created", sort: (b) => b.iso, render: (b) => <Muted>{b.created_at}</Muted> },
        ]}
      />

      <Dialog open={!!allocBatch} onOpenChange={(o) => !o && setAllocBatch(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Allocate purchase bills to {allocBatch?.batch_number}</DialogTitle>
            <DialogDescription>Select posted unpaid bills to include in this payment batch.</DialogDescription>
          </DialogHeader>
          {allocBills.length === 0 ? (
            <EmptyState title="No unpaid posted bills" description="Post supplier purchase bills first before allocating to a payment batch." />
          ) : (
            <div className="max-h-72 overflow-y-auto rounded-md border">
              <Table>
                <TableHeader><TableRow><TableHead className="w-10" /><TableHead>Bill</TableHead><TableHead>Supplier</TableHead><TableHead>Due date</TableHead><TableHead className="text-right">Balance</TableHead></TableRow></TableHeader>
                <TableBody>
                  {allocBills.map((bill: any) => (
                    <TableRow key={bill.id}>
                      <TableCell>
                        <input
                          type="checkbox"
                          checked={!!selectedBills[bill.id]}
                          onChange={(e) => setSelectedBills({ ...selectedBills, [bill.id]: e.target.checked })}
                          className="size-4 accent-[var(--color-accent)]"
                        />
                      </TableCell>
                      <TableCell className="font-mono text-xs">{bill.code}</TableCell>
                      <TableCell>{bill.supplier_name}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{bill.due_date || bill.bill_date}</TableCell>
                      <TableCell className="text-right tabular">{inr(Number(bill.balance_amount ?? bill.total_amount) || 0)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setAllocBatch(null)}>Cancel</Button>
            <Button disabled={allocating || !Object.values(selectedBills).some(Boolean)} onClick={handleAllocateSave}>
              {allocating ? "Allocating..." : "Allocate selected"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!reconBatch} onOpenChange={(o) => !o && setReconBatch(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Reconcile bank response — {reconBatch?.batch_number}</DialogTitle>
            <DialogDescription>Enter bank status and UTR reference number for each batch instruction.</DialogDescription>
          </DialogHeader>
          <div className="max-h-80 space-y-2 overflow-y-auto">
            {(reconBatch?.items || []).map((it: any) => {
              const cur = reconRows[it.instruction_reference] || { status: "PAID", bank_utr: "" };
              return (
                <div key={it.id} className="grid items-center gap-2 rounded-md border p-2.5 sm:grid-cols-12">
                  <div className="sm:col-span-4">
                    <div className="font-mono text-xs font-medium">{it.instruction_reference}</div>
                    <div className="text-xs text-muted-foreground">{it.supplier_name} · {inr(Number(it.amount) || 0)}</div>
                  </div>
                  <div className="sm:col-span-3">
                    <Select
                      value={cur.status}
                      onValueChange={(v) => setReconRows({ ...reconRows, [it.instruction_reference]: { ...cur, status: v } })}
                    >
                      <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="PAID">Paid</SelectItem>
                        <SelectItem value="FAILED">Failed</SelectItem>
                        <SelectItem value="UNKNOWN">Unknown</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="sm:col-span-5">
                    <Input
                      className="h-8 text-xs"
                      placeholder="Bank UTR (required if Paid)"
                      value={cur.bank_utr}
                      onChange={(e) => setReconRows({ ...reconRows, [it.instruction_reference]: { ...cur, bank_utr: e.target.value } })}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReconBatch(null)}>Cancel</Button>
            <Button disabled={reconcilingBatch} onClick={handleBatchReconcile}>
              {reconcilingBatch ? "Saving..." : "Submit reconciliation"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

type Expense = {
  id: string;
  date: string;
  iso: string;
  category: string;
  vendor: string;
  account: string;
  amount: number;
  gst: number;
  status: "Paid" | "Pending" | "Partial";
  source: string;
};

// Expenses come from posted purchase bills (with their GST input) plus every other
// expense-ledger posting (payroll salaries, round-off, adjustment journals).
export function Expenses() {
  const [expenseRows, setExpenseRows] = useState<Expense[]>([]);

  useEffect(() => {
    Promise.allSettled([
      fetchAll("/purchases/bills/"),
      fetchAll("/finance/journal-entries/", { status: "Posted" }),
      fetchAll("/finance/accounts/", { account_type: "Expenses" }),
    ]).then(([billsRes, jnlRes, accRes]) => {
      const rows: Expense[] = [];
      if (billsRes.status === "fulfilled") {
        billsRes.value
          .filter((b: any) => b.stage === "Posted")
          .forEach((b: any) => {
            const ps = b.payment_status === "Paid" ? "Paid" : b.payment_status === "Partial" ? "Partial" : "Pending";
            rows.push({
              id: b.code || `BILL-${b.id}`,
              date: b.bill_date,
              iso: b.bill_date,
              category: "Purchases",
              vendor: b.supplier_name || "Supplier",
              account: "5100 · Purchases",
              amount: Number(b.taxable_amount) || 0,
              gst: Number(b.tax_amount) || 0,
              status: ps,
              source: "Purchase bill",
            });
          });
      }
      if (jnlRes.status === "fulfilled" && accRes.status === "fulfilled") {
        const expenseCodes = new Set(accRes.value.map((a: any) => a.code));
        jnlRes.value
          .filter((j: any) => j.source_document_type !== "PurchaseBill")
          .forEach((j: any) => {
            (j.lines || []).forEach((l: any, idx: number) => {
              if (!expenseCodes.has(l.account_code)) return;
              const amt = (Number(l.debit_amount) || 0) - (Number(l.credit_amount) || 0);
              if (!amt) return;
              rows.push({
                id: `${j.entry_number}${idx ? `-${idx + 1}` : ""}`,
                date: j.date,
                iso: j.date,
                category: l.account_name || "Expense",
                vendor: j.source_document_type === "PayrollRun" ? "Employees (payroll)" : (l.description || j.narration || "—"),
                account: `${l.account_code} · ${l.account_name}`,
                amount: amt,
                gst: 0,
                status: "Paid",
                source: j.source_document_type === "PayrollRun" ? "Payroll" : j.source_document_type ? j.entry_type : "Journal",
              });
            });
          });
      }
      rows.sort((a, b) => b.iso.localeCompare(a.iso));
      setExpenseRows(rows);
    });
  }, []);

  const cats = Array.from(new Set(expenseRows.map((e) => e.category))).map((c) => ({ c, v: sum(expenseRows.filter((e) => e.category === c), (e) => e.amount) })).sort((a, b) => b.v - a.v);
  const total = sum(expenseRows, (e) => e.amount);
  return (
    <>
      <SectionHeader
        title="Expenses"
        description="Built from posted purchase bills and payroll runs. Record a cost by entering a purchase bill."
        actions={<Button variant="outline" size="sm" asChild><Link to="/purchase/$section" params={{ section: "new-bill" }}><Plus className="size-4" /> Enter bill</Link></Button>}
      />
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="grid gap-4 sm:grid-cols-3 xl:col-span-2 xl:grid-cols-3">
          <KpiCard label="Total expenses" value={inr(total)} />
          <KpiCard label="GST input on purchases" value={inr(sum(expenseRows, (e) => e.gst))} />
          <KpiCard label="Unpaid bills" value={String(expenseRows.filter((e) => e.status !== "Paid").length)} tone="down" />
        </div>
        <Panel title="By category" bodyClassName="space-y-2 p-4">
          {cats.length === 0 ? (
            <p className="text-xs text-muted-foreground">No expenses posted yet.</p>
          ) : (
            cats.slice(0, 4).map(({ c, v }) => (
              <div key={c} className="text-xs">
                <div className="flex justify-between"><span>{c}</span><span className="tabular text-muted-foreground">{inr(v)}</span></div>
                <div className="mt-1 h-1.5 rounded-full bg-muted"><div className="h-full rounded-full bg-accent" style={{ width: `${(v / (cats[0]?.v || 1)) * 100}%` }} /></div>
              </div>
            ))
          )}
        </Panel>
      </div>
      <DataTable<Expense> rows={expenseRows} getId={(e) => e.id} entity="expense" removeLabel={null} date={(e) => e.iso}
        search={(e) => `${e.id} ${e.vendor} ${e.category}`} filters={[{ label: "Categories", get: (e) => e.category }, { label: "Status", get: (e) => e.status }]}
        detail={(e) => <DetailGrid items={[["Document", e.id], ["Source", e.source], ["Category", e.category], ["Vendor", e.vendor], ["Date", e.date], ["Amount", inr(e.amount)], ["GST", inr(e.gst)], ["Total", inr(e.amount + e.gst)], ["Ledger", e.account], ["Status", e.status]]} />}
        columns={[
          { key: "id", header: "Document", render: (e) => <span className="font-medium">{e.id}</span> },
          { key: "date", header: "Date", sort: (e) => e.iso, render: (e) => <Muted>{e.date}</Muted> },
          { key: "cat", header: "Category", sort: (e) => e.category, render: (e) => e.category },
          { key: "vendor", header: "Vendor", render: (e) => <span className="block max-w-56 truncate text-muted-foreground">{e.vendor}</span> },
          { key: "src", header: "Source", className: "hidden lg:table-cell", render: (e) => <Muted>{e.source}</Muted> },
          { key: "amt", header: "Amount", align: "right", sort: (e) => e.amount, render: (e) => inr(e.amount) },
          { key: "gst", header: "GST", align: "right", className: "hidden md:table-cell", render: (e) => (e.gst ? inr(e.gst) : "—") },
          { key: "status", header: "Status", render: (e) => <StatusBadge status={e.status} /> },
        ]}
      />
    </>
  );
}

type Income = {
  id: string;
  date: string;
  iso: string;
  source: string;
  party: string;
  account: string;
  amount: number;
  received: number;
  status: "Received" | "Partial" | "Pending";
};

// Income comes from confirmed sales invoices (taxable value) plus any other income-ledger postings.
export function IncomePage() {
  const [incomeRows, setIncomeRows] = useState<Income[]>([]);

  useEffect(() => {
    Promise.allSettled([
      fetchAll("/sales/invoices/"),
      fetchAll("/finance/journal-entries/", { status: "Posted" }),
      fetchAll("/finance/accounts/", { account_type: "Income" }),
    ]).then(([invRes, jnlRes, accRes]) => {
      const rows: Income[] = [];
      if (invRes.status === "fulfilled") {
        invRes.value
          .filter((i: any) => ["Pending", "Partial", "Paid"].includes(i.status))
          .forEach((i: any) => {
            rows.push({
              id: i.code || `INV-${i.id}`,
              date: i.invoice_date,
              iso: i.invoice_date,
              source: "Sales",
              party: i.customer_name || "Customer",
              account: Number(i.igst_amount) > 0 ? "4110 · Sales — Interstate" : "4100 · Sales — Kerala",
              amount: Number(i.taxable_amount) || 0,
              received: Number(i.received_amount) || 0,
              status: i.status === "Paid" ? "Received" : i.status === "Partial" ? "Partial" : "Pending",
            });
          });
      }
      if (jnlRes.status === "fulfilled" && accRes.status === "fulfilled") {
        const incomeCodes = new Set(accRes.value.map((a: any) => a.code));
        jnlRes.value
          .filter((j: any) => j.source_document_type !== "SalesInvoice")
          .forEach((j: any) => {
            (j.lines || []).forEach((l: any, idx: number) => {
              if (!incomeCodes.has(l.account_code)) return;
              const amt = (Number(l.credit_amount) || 0) - (Number(l.debit_amount) || 0);
              if (!amt) return;
              rows.push({
                id: `${j.entry_number}${idx ? `-${idx + 1}` : ""}`,
                date: j.date,
                iso: j.date,
                source: l.account_name || "Other income",
                party: l.description || j.narration || "—",
                account: `${l.account_code} · ${l.account_name}`,
                amount: amt,
                received: amt,
                status: "Received",
              });
            });
          });
      }
      rows.sort((a, b) => b.iso.localeCompare(a.iso));
      setIncomeRows(rows);
    });
  }, []);

  return (
    <>
      <SectionHeader
        title="Income"
        description="Built from confirmed sales invoices. Raise an invoice in Sales to record income."
        actions={<Button variant="outline" size="sm" asChild><Link to="/sales/$section" params={{ section: "new-invoice" }}><Plus className="size-4" /> New invoice</Link></Button>}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard label="Sales income (taxable)" value={inr(sum(incomeRows.filter((i) => i.source === "Sales"), (i) => i.amount))} tone="up" />
        <KpiCard label="Other income" value={inr(sum(incomeRows.filter((i) => i.source !== "Sales"), (i) => i.amount))} />
        <KpiCard label="Awaiting payment" value={String(incomeRows.filter((i) => i.status !== "Received").length)} hint="Pending or part-paid invoices" />
      </div>
      <DataTable<Income> rows={incomeRows} getId={(i) => i.id} entity="income entry" removeLabel={null} date={(i) => i.iso}
        search={(i) => `${i.id} ${i.party} ${i.source}`} filters={[{ label: "Sources", get: (i) => i.source }, { label: "Status", get: (i) => i.status }]}
        detail={(i) => <DetailGrid items={[["Document", i.id], ["Source", i.source], ["From", i.party], ["Date", i.date], ["Taxable amount", inr(i.amount)], ["Ledger", i.account], ["Status", i.status]]} />}
        columns={[
          { key: "id", header: "Document", render: (i) => <span className="font-medium">{i.id}</span> },
          { key: "date", header: "Date", sort: (i) => i.iso, render: (i) => <Muted>{i.date}</Muted> },
          { key: "src", header: "Source", sort: (i) => i.source, render: (i) => i.source },
          { key: "party", header: "Customer", render: (i) => <Muted>{i.party}</Muted> },
          { key: "acc", header: "Ledger", className: "hidden lg:table-cell", render: (i) => <Muted>{i.account}</Muted> },
          { key: "amt", header: "Amount", align: "right", sort: (i) => i.amount, render: (i) => <span className="font-medium">{inr(i.amount)}</span> },
          { key: "status", header: "Status", render: (i) => <StatusBadge status={i.status} /> },
        ]}
      />
    </>
  );
}

// ---------------- Ledgers ----------------
function LedgerView({
  title,
  description,
  ledgers,
  debitNormal,
}: {
  title: string;
  description: string;
  ledgers: { name: string; opening: number; lines: LedgerLine[]; place?: string; gstin?: string }[];
  debitNormal: boolean;
}) {
  const [name, setName] = useState(ledgers[0]?.name ?? "");
  const [q, setQ] = useState("");

  useEffect(() => {
    if (ledgers.length > 0 && !ledgers.some((x) => x.name === name)) {
      setName(ledgers[0]?.name ?? "");
    }
  }, [ledgers, name]);

  if (ledgers.length === 0) {
    return (
      <>
        <SectionHeader title={title} description={description} />
        <Panel bodyClassName="p-8">
          <EmptyState title="No ledger records" description="No accounts or transactions found for this ledger." />
        </Panel>
      </>
    );
  }

  const l = ledgers.find((x) => x.name === name) || ledgers[0];
  if (!l) {
    return (
      <>
        <SectionHeader title={title} description={description} />
        <Panel bodyClassName="p-8">
          <EmptyState title="No ledger selected" description="Please select an account to view its ledger." />
        </Panel>
      </>
    );
  }

  let bal = l.opening;
  const rows = l.lines.map((line) => {
    bal += debitNormal ? line.debit - line.credit : line.credit - line.debit;
    return { ...line, bal };
  });
  const shown = rows.filter((r) => `${r.voucher} ${r.narration} ${r.type}`.toLowerCase().includes(q.toLowerCase()));
  const dr = sum(l.lines, (x) => x.debit);
  const cr = sum(l.lines, (x) => x.credit);

  return (
    <>
      <SectionHeader title={title} description={description} />
      <ReportToolbar accountOptions={ledgers.map((x) => x.name)} account={l.name} onAccount={setName} onSearch={setQ} />
      <div className="grid gap-4 sm:grid-cols-4">
        <KpiCard label="Opening balance" value={inr(l.opening)} hint={l.place ? `${l.place}${l.gstin ? ` · ${l.gstin}` : ""}` : undefined} />
        <KpiCard label="Total debit" value={inr(dr)} />
        <KpiCard label="Total credit" value={inr(cr)} />
        <KpiCard label="Closing balance" value={inr(bal)} hint={debitNormal ? "Dr" : "Cr"} />
      </div>
      <Panel bodyClassName="p-0">
        {shown.length === 0 ? (
          <div className="p-5">
            <EmptyState title="No transactions recorded" description="There are no entries for this account." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Voucher</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="hidden md:table-cell">Narration</TableHead>
                  <TableHead className="text-right">Debit</TableHead>
                  <TableHead className="text-right">Credit</TableHead>
                  <TableHead className="text-right">Balance</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow className="bg-muted/40">
                  <TableCell colSpan={6} className="font-medium">Opening balance</TableCell>
                  <TableCell className="text-right tabular font-medium">{inr(l.opening)}</TableCell>
                </TableRow>
                {shown.map((r) => (
                  <TableRow key={r.voucher + r.iso}>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{r.date}</TableCell>
                    <TableCell className="font-medium">{r.voucher}</TableCell>
                    <TableCell className="text-muted-foreground">{r.type}</TableCell>
                    <TableCell className="hidden md:table-cell text-muted-foreground">{r.narration}</TableCell>
                    <TableCell className="text-right tabular">{r.debit ? inr(r.debit) : ""}</TableCell>
                    <TableCell className="text-right tabular">{r.credit ? inr(r.credit) : ""}</TableCell>
                    <TableCell className="text-right tabular">{inr(r.bal)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={4}>Closing balance</TableCell>
                  <TableCell className="text-right tabular">{inr(dr)}</TableCell>
                  <TableCell className="text-right tabular">{inr(cr)}</TableCell>
                  <TableCell className="text-right tabular">{inr(bal)}</TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          </div>
        )}
      </Panel>
    </>
  );
}

export function CustomerLedger() {
  const [ledgers, setLedgers] = useState<{ name: string; opening: number; lines: LedgerLine[]; place?: string; gstin?: string }[]>([]);

  useEffect(() => {
    Promise.allSettled([
      fetchAll("/parties/customers/"),
      fetchAll("/sales/invoices/"),
      fetchAll("/sales/payments/"),
    ]).then(([custRes, invRes, pmtRes]) => {
      const customers = custRes.status === "fulfilled" ? (Array.isArray(custRes.value) ? custRes.value : (custRes.value?.results ?? [])) : [];
      const invoices = invRes.status === "fulfilled" ? (Array.isArray(invRes.value) ? invRes.value : (invRes.value?.results ?? [])) : [];
      const payments = pmtRes.status === "fulfilled" ? (Array.isArray(pmtRes.value) ? pmtRes.value : (pmtRes.value?.results ?? [])) : [];

      const list = customers.map((c: any) => {
        const cInvs = invoices.filter((i: any) => i.customer === c.id || i.customer_name === c.name);
        const cPmts = payments.filter((p: any) => p.customer === c.id || p.customer_name === c.name);

        const lines: LedgerLine[] = [];
        cInvs.forEach((inv: any) => {
          const dt = inv.invoice_date || inv.date || new Date().toISOString().slice(0, 10);
          lines.push({
            date: dt,
            iso: dt,
            voucher: inv.code || `INV-${inv.id}`,
            type: "Invoice",
            narration: `Sales Invoice #${inv.code || inv.id}`,
            debit: Number(inv.total_amount) || 0,
            credit: 0,
          });
        });

        cPmts.forEach((pmt: any) => {
          const dt = pmt.payment_date || pmt.date || new Date().toISOString().slice(0, 10);
          lines.push({
            date: dt,
            iso: dt,
            voucher: pmt.code || `RCPT-${pmt.id}`,
            type: "Receipt",
            narration: pmt.reference_number ? `Receipt ref: ${pmt.reference_number}` : `Customer Receipt #${pmt.code || pmt.id}`,
            debit: 0,
            credit: Number(pmt.amount) || 0,
          });
        });

        lines.sort((a, b) => a.iso.localeCompare(b.iso));

        return {
          name: c.name,
          opening: 0,
          place: c.city || c.address || "",
          gstin: c.gstin || "",
          lines,
        };
      });

      setLedgers(list);
    }).catch(() => {
      setLedgers([]);
    });
  }, []);

  return <LedgerView title="Customer ledger" description="Live invoice and receipt history per customer with running balance." ledgers={ledgers} debitNormal />;
}

export function SupplierLedger() {
  const [ledgers, setLedgers] = useState<{ name: string; opening: number; lines: LedgerLine[]; place?: string; gstin?: string }[]>([]);

  useEffect(() => {
    Promise.allSettled([
      fetchAll("/parties/suppliers/"),
      fetchAll("/purchases/bills/"),
      fetchAll("/finance/journal-entries/", { entry_type: "Payment" }),
    ]).then(([suppRes, billsRes, jnlRes]) => {
      const suppliers = suppRes.status === "fulfilled" ? suppRes.value : [];
      const bills = (billsRes.status === "fulfilled" ? billsRes.value : []).filter((b: any) => b.stage === "Posted");
      const payJournals = (jnlRes.status === "fulfilled" ? jnlRes.value : []).filter(
        (j: any) => j.source_document_type === "PurchaseBillPayment" && j.status === "Posted",
      );

      const list = suppliers.map((s: any) => {
        const sBills = bills.filter((b: any) => b.supplier === s.id);
        const billIds = new Set(sBills.map((b: any) => b.id));
        const lines: LedgerLine[] = [];

        sBills.forEach((b: any) => {
          lines.push({
            date: b.bill_date,
            iso: b.bill_date,
            voucher: b.code || `BILL-${b.id}`,
            type: "Bill",
            narration: `Purchase Bill ${b.code}${b.supplier_bill_no ? ` (supplier no. ${b.supplier_bill_no})` : ""}`,
            debit: 0,
            credit: Number(b.total_amount) || 0,
          });
        });

        payJournals
          .filter((j: any) => billIds.has(j.source_document_id))
          .forEach((j: any) => {
            lines.push({
              date: j.date,
              iso: j.date,
              voucher: j.entry_number,
              type: "Payment",
              narration: j.narration || "Supplier payment",
              debit: Number(j.total_debit) || 0,
              credit: 0,
            });
          });

        lines.sort((a, b) => a.iso.localeCompare(b.iso));

        return {
          name: s.name,
          opening: 0,
          place: s.city || "",
          gstin: s.gstin || "",
          lines,
        };
      });

      setLedgers(list);
    }).catch(() => {
      setLedgers([]);
    });
  }, []);

  return <LedgerView title="Supplier ledger" description="Bills and payments per supplier, taken from posted purchase bills and payment vouchers." ledgers={ledgers} debitNormal={false} />;
}

export function GeneralLedger() {
  const [ledgers, setLedgers] = useState<{ name: string; opening: number; lines: LedgerLine[] }[]>([]);

  useEffect(() => {
    Promise.allSettled([
      fetchAll("/finance/accounts/"),
      fetchAll("/finance/journal-entries/"),
    ]).then(([accRes, jnlRes]) => {
      const accounts = accRes.status === "fulfilled" ? (Array.isArray(accRes.value) ? accRes.value : (accRes.value?.results ?? [])) : [];
      const journals = jnlRes.status === "fulfilled" ? (Array.isArray(jnlRes.value) ? jnlRes.value : (jnlRes.value?.results ?? [])) : [];

      const leafAccs = accounts.filter((a: any) => !a.is_group);
      const list = leafAccs.map((a: any) => {
        const lines: LedgerLine[] = [];

        journals.forEach((j: any) => {
          const jDate = j.date || j.entry_date || new Date().toISOString().slice(0, 10);
          (j.lines || []).forEach((l: any) => {
            if (l.account === a.id || l.account_code === a.code || l.account_name === a.name) {
              lines.push({
                date: jDate,
                iso: jDate,
                voucher: j.entry_number || `JV-${j.id}`,
                type: "Journal",
                narration: l.narration || j.narration || "Journal entry",
                debit: Number(l.debit_amount) || 0,
                credit: Number(l.credit_amount) || 0,
              });
            }
          });
        });

        lines.sort((a, b) => a.iso.localeCompare(b.iso));

        return {
          name: `${a.code} · ${a.name}`,
          opening: Number(a.opening_balance) || 0,
          lines,
        };
      });

      setLedgers(list);
    }).catch(() => {
      setLedgers([]);
    });
  }, []);

  return <LedgerView title="General ledger" description="Account-wise transaction history directly from double-entry journal records." ledgers={ledgers} debitNormal />;
}

// ---------------- Reports ----------------
export function TrialBalance() {
  const [q, setQ] = useState("");
  const [accList, setAccList] = useState<any[]>([]);

  useEffect(() => {
    fetchAll("/finance/accounts/").then((res) => {
      const list = Array.isArray(res) ? res : (res?.results ?? []);
      setAccList(list.filter((a: any) => !a.is_group));
    }).catch(() => {
      setAccList([]);
    });
  }, []);

  const rows = accList.map((a: any) => {
    const bal = Number(a.current_balance ?? a.opening_balance ?? 0);
    const isDebitNormal = a.normal_balance === "Debit" || ["Assets", "Expenses"].includes(a.account_type);
    let debit = 0;
    let credit = 0;
    if (isDebitNormal) {
      if (bal >= 0) debit = bal;
      else credit = Math.abs(bal);
    } else {
      if (bal >= 0) credit = bal;
      else debit = Math.abs(bal);
    }
    return {
      code: a.code,
      name: a.name,
      type: a.account_type,
      debit,
      credit,
    };
  }).filter((r) => `${r.code} ${r.name}`.toLowerCase().includes(q.toLowerCase()));

  const dr = sum(rows, (r) => r.debit);
  const cr = sum(rows, (r) => r.credit);

  return (
    <>
      <SectionHeader title="Trial balance" description={`Live Chart of Accounts trial balance · ${company.name}`} />
      <ReportToolbar onSearch={setQ} moduleName="Accounting" filenamePrefix="trial_balance" />
      <Panel bodyClassName="p-0">
        {rows.length === 0 ? (
          <div className="p-8">
            <EmptyState title="No accounts found" description="No active leaf accounts available to generate trial balance." />
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Code</TableHead>
                <TableHead>Account</TableHead>
                <TableHead className="hidden sm:table-cell">Group</TableHead>
                <TableHead className="text-right">Debit</TableHead>
                <TableHead className="text-right">Credit</TableHead>
                <TableHead className="text-right">Balance</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.code}>
                  <TableCell className="font-mono text-xs">{r.code}</TableCell>
                  <TableCell>{r.name}</TableCell>
                  <TableCell className="hidden sm:table-cell text-muted-foreground">{r.type}</TableCell>
                  <TableCell className="text-right tabular">{r.debit ? inr(r.debit) : ""}</TableCell>
                  <TableCell className="text-right tabular">{r.credit ? inr(r.credit) : ""}</TableCell>
                  <TableCell className="text-right tabular text-muted-foreground">
                    {inr(r.debit || r.credit)} {r.debit ? "Dr" : "Cr"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell colSpan={3}>Total</TableCell>
                <TableCell className="text-right tabular">{inr(dr)}</TableCell>
                <TableCell className="text-right tabular">{inr(cr)}</TableCell>
                <TableCell className="text-right">
                  <StatusBadge status={dr === cr ? "Matched" : "Mismatch"} />
                </TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        )}
      </Panel>
    </>
  );
}

function Statement({ children }: { children: ReactNode }) {
  return <Panel bodyClassName="p-0"><div className="mx-auto max-w-3xl px-4 py-6 sm:px-8">{children}</div></Panel>;
}
function StmtSection({ title, rows, total, totalLabel }: { title: string; rows: [string, number][]; total?: number; totalLabel?: string }) {
  return (
    <div className="mb-5">
      <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</p>
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between border-b border-dashed border-border py-1.5 text-sm">
          <span>{k}</span>
          <span className={cn("tabular", v < 0 && "text-muted-foreground")}>{v < 0 ? `(${inr(-v)})` : inr(v)}</span>
        </div>
      ))}
      {total !== undefined ? (
        <div className="flex justify-between py-2 text-sm font-semibold">
          <span>{totalLabel}</span>
          <span className="tabular">{inr(total)}</span>
        </div>
      ) : null}
    </div>
  );
}
function StmtTotal({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className={cn("mb-5 flex justify-between rounded-md px-3 py-2.5 text-sm font-semibold", strong ? "bg-primary text-primary-foreground" : "bg-muted")}>
      <span>{label}</span>
      <span className="tabular">{inr(value)}</span>
    </div>
  );
}
function StmtHead({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="mb-6 border-b border-border pb-4 text-center">
      <p className="text-sm font-semibold">{company.name}</p>
      <p className="text-xs text-muted-foreground">{[company.location, gstinAnd()].filter(Boolean).join(" · ")}</p>
      <p className="mt-2 text-base font-semibold">{title}</p>
      <p className="text-xs text-muted-foreground">{sub}</p>
    </div>
  );
}

export function ProfitLoss() {
  const [accList, setAccList] = useState<any[]>([]);

  useEffect(() => {
    fetchAll("/finance/accounts/").then((res) => {
      const list = Array.isArray(res) ? res : (res?.results ?? []);
      setAccList(list.filter((a: any) => !a.is_group));
    }).catch(() => {
      setAccList([]);
    });
  }, []);

  const revAccounts: [string, number][] = accList
    .filter((a: any) => a.account_type === "Income")
    .map((a: any) => [a.name, Number(a.current_balance ?? a.opening_balance ?? 0)]);

  const costAccounts: [string, number][] = accList
    .filter((a: any) => a.account_type === "Expenses" && (a.code === "5100" || a.name.toLowerCase().includes("cost of goods")))
    .map((a: any) => [a.name, Number(a.current_balance ?? a.opening_balance ?? 0)]);

  const opexAccounts: [string, number][] = accList
    .filter((a: any) => a.account_type === "Expenses" && !(a.code === "5100" || a.name.toLowerCase().includes("cost of goods")))
    .map((a: any) => [a.name, Number(a.current_balance ?? a.opening_balance ?? 0)]);

  const rev = sum(revAccounts, (x) => x[1]);
  const cost = sum(costAccounts, (x) => x[1]);
  const gross = rev - cost;
  const opex = sum(opexAccounts, (x) => x[1]);
  const pbt = gross - opex;
  const tax = 0;
  const netProfit = pbt - tax;

  return (
    <>
      <SectionHeader title="Profit & loss" description={`Revenue, cost of goods, operating expenses and net profit · ${company.name}`} />
      <ReportToolbar
        moduleName="Accounting"
        filenamePrefix="profit_and_loss"
        getTabularData={() => ({
          title: "Statement of Profit & Loss",
          subtitle: `${company.name} · FY ${company.fy}`,
          headers: ["Section", "Account", "Amount (INR)"],
          rows: [
            ...(revAccounts.length ? revAccounts : [["Operating Revenue", 0] as [string, number]]).map(([k, v]) => ["Revenue", k, v]),
            ...(costAccounts.length ? costAccounts : [["Cost of Sales", 0] as [string, number]]).map(([k, v]) => ["Cost of Goods Sold", k, v]),
            ["Summary", "Gross Profit", gross],
            ...(opexAccounts.length ? opexAccounts : [["General & Administrative", 0] as [string, number]]).map(([k, v]) => ["Operating Expenses", k, v]),
            ["Summary", "Profit Before Tax", pbt],
          ],
          totals: ["", "Net Profit", netProfit],
        })}
      />
      <div className="grid gap-4 sm:grid-cols-4">
        <KpiCard label="Revenue" value={lakh(rev)} />
        <KpiCard label="Gross profit" value={lakh(gross)} hint={rev > 0 ? `${((gross / rev) * 100).toFixed(1)}% margin` : "0% margin"} tone="up" />
        <KpiCard label="Operating expenses" value={lakh(opex)} />
        <KpiCard label="Net profit" value={lakh(netProfit)} hint={rev > 0 ? `${((netProfit / rev) * 100).toFixed(1)}% net margin` : "0% margin"} tone="up" />
      </div>
      <Statement>
        <StmtHead title="Statement of Profit & Loss" sub={`FY ${company.fy} · Live Data`} />
        <StmtSection title="Revenue from operations" rows={revAccounts.length > 0 ? revAccounts : [["Operating Revenue", 0]]} total={rev} totalLabel="Net revenue" />
        <StmtSection title="Cost of goods sold" rows={costAccounts.length > 0 ? costAccounts : [["Cost of Sales", 0]]} total={cost} totalLabel="Total cost" />
        <StmtTotal label="Gross profit" value={gross} />
        <StmtSection title="Operating expenses" rows={opexAccounts.length > 0 ? opexAccounts : [["General & Administrative", 0]]} total={opex} totalLabel="Total operating expenses" />
        <StmtTotal label="Profit before tax" value={pbt} />
        <StmtTotal label="Net profit" value={netProfit} strong />
      </Statement>
    </>
  );
}

export function BalanceSheet() {
  const [accList, setAccList] = useState<any[]>([]);

  useEffect(() => {
    fetchAll("/finance/accounts/").then((res) => {
      const list = Array.isArray(res) ? res : (res?.results ?? []);
      setAccList(list.filter((a: any) => !a.is_group));
    }).catch(() => {
      setAccList([]);
    });
  }, []);

  const getRows = (type: string, codePrefix?: string) =>
    accList
      .filter((a: any) => a.account_type === type && (!codePrefix || String(a.code).startsWith(codePrefix)))
      .map((a: any) => [a.name, Number(a.current_balance ?? a.opening_balance ?? 0)] as [string, number]);

  const ca = getRows("Assets", "11");
  const fa = getRows("Assets", "12");
  const otherAssets = accList
    .filter((a: any) => a.account_type === "Assets" && !String(a.code).startsWith("11") && !String(a.code).startsWith("12"))
    .map((a: any) => [a.name, Number(a.current_balance ?? a.opening_balance ?? 0)] as [string, number]);

  const allAssets = [...ca, ...fa, ...otherAssets];
  const totalAssets = sum(allAssets, (x) => x[1]);

  const cl = getRows("Liabilities", "21");
  const ll = getRows("Liabilities", "22");
  const otherLiab = accList
    .filter((a: any) => a.account_type === "Liabilities" && !String(a.code).startsWith("21") && !String(a.code).startsWith("22"))
    .map((a: any) => [a.name, Number(a.current_balance ?? a.opening_balance ?? 0)] as [string, number]);

  const allLiab = [...cl, ...ll, ...otherLiab];
  const totalLiab = sum(allLiab, (x) => x[1]);

  const equityAccounts = getRows("Equity");
  const directEquity = sum(equityAccounts, (x) => x[1]);
  const reserves = totalAssets - totalLiab - directEquity;

  const equityRows: [string, number][] = [
    ...equityAccounts,
    ...(reserves !== 0 ? [["Reserves & Surplus (Current Earnings)", reserves] as [string, number]] : []),
  ];

  return (
    <>
      <SectionHeader title="Balance sheet" description={`Assets, liabilities and equity · ${company.name}`} />
      <ReportToolbar
        moduleName="Accounting"
        filenamePrefix="balance_sheet"
        getTabularData={() => ({
          title: "Balance Sheet",
          subtitle: `${company.name} · FY ${company.fy}`,
          headers: ["Category", "Account", "Amount (INR)"],
          rows: [
            ...ca.map(([k, v]) => ["Current Assets", k, v]),
            ...fa.map(([k, v]) => ["Fixed Assets", k, v]),
            ...otherAssets.map(([k, v]) => ["Other Assets", k, v]),
            ["Total", "Total Assets", totalAssets],
            ...cl.map(([k, v]) => ["Current Liabilities", k, v]),
            ...ll.map(([k, v]) => ["Long-Term Liabilities", k, v]),
            ...otherLiab.map(([k, v]) => ["Other Liabilities", k, v]),
            ...equityRows.map(([k, v]) => ["Equity & Capital", k, v]),
          ],
          totals: ["Total", "Total Liabilities & Equity", totalAssets],
        })}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Statement>
          <p className="mb-4 text-base font-semibold">Assets</p>
          <StmtSection title="Current assets" rows={ca.length > 0 ? ca : [["Current Assets", 0]]} total={sum(ca, (x) => x[1])} totalLabel="Total current assets" />
          <StmtSection title="Fixed & non-current assets" rows={fa.length > 0 ? fa : [["Fixed Assets", 0]]} total={sum(fa, (x) => x[1])} totalLabel="Total fixed assets" />
          {otherAssets.length > 0 && <StmtSection title="Other assets" rows={otherAssets} total={sum(otherAssets, (x) => x[1])} totalLabel="Total other assets" />}
          <StmtTotal label="Total assets" value={totalAssets} strong />
        </Statement>
        <Statement>
          <p className="mb-4 text-base font-semibold">Liabilities & equity</p>
          <StmtSection title="Current liabilities" rows={cl.length > 0 ? cl : [["Current Liabilities", 0]]} total={sum(cl, (x) => x[1])} totalLabel="Total current liabilities" />
          {ll.length > 0 && <StmtSection title="Long-term borrowings" rows={ll} total={sum(ll, (x) => x[1])} totalLabel="Total borrowings" />}
          {otherLiab.length > 0 && <StmtSection title="Other liabilities" rows={otherLiab} total={sum(otherLiab, (x) => x[1])} totalLabel="Total other liabilities" />}
          <StmtSection title="Equity & capital" rows={equityRows.length > 0 ? equityRows : [["Owner's Equity", reserves]]} total={totalAssets - totalLiab} totalLabel="Total equity" />
          <StmtTotal label="Total liabilities & equity" value={totalAssets} strong />
        </Statement>
      </div>
    </>
  );
}

export function CashFlowPage() {
  const [bankList, setBankList] = useState<any[]>([]);
  const [cashList, setCashList] = useState<any[]>([]);
  const [accList, setAccList] = useState<any[]>([]);

  useEffect(() => {
    Promise.allSettled([
      fetchAll("/finance/bank-accounts/"),
      fetchAll("/finance/cash-accounts/"),
      fetchAll("/finance/accounts/"),
    ]).then(([banksRes, cashRes, accRes]) => {
      if (banksRes.status === "fulfilled") {
        setBankList(Array.isArray(banksRes.value) ? banksRes.value : (banksRes.value?.results ?? []));
      }
      if (cashRes.status === "fulfilled") {
        setCashList(Array.isArray(cashRes.value) ? cashRes.value : (cashRes.value?.results ?? []));
      }
      if (accRes.status === "fulfilled") {
        setAccList(Array.isArray(accRes.value) ? accRes.value : (accRes.value?.results ?? []));
      }
    });
  }, []);

  const totalBankCash = sum(bankList, (b) => Number(b.balance ?? 0)) + sum(cashList, (c) => Number(c.balance ?? 0));
  const income = sum(accList.filter((a) => a.account_type === "Income"), (a) => Number(a.current_balance ?? a.opening_balance ?? 0));
  const expense = sum(accList.filter((a) => a.account_type === "Expenses"), (a) => Number(a.current_balance ?? a.opening_balance ?? 0));
  const netOp = income - expense;

  const opRows: [string, number][] = [
    ["Net profit / (loss) from operations", netOp],
  ];
  const invRows: [string, number][] = [
    ["Capital expenditure / assets", 0],
  ];
  const finRows: [string, number][] = [
    ["Equity / owner contributions", 0],
  ];

  return (
    <>
      <SectionHeader title="Cash flow" description={`Indirect method · FY ${company.fy} · Live Data`} />
      <ReportToolbar
        moduleName="Accounting"
        filenamePrefix="cash_flow"
        getTabularData={() => ({
          title: "Cash Flow Statement",
          subtitle: `${company.name} · FY ${company.fy}`,
          headers: ["Activity", "Particulars", "Amount (INR)"],
          rows: [
            ...opRows.map(([k, v]) => ["Operating", k, v]),
            ...invRows.map(([k, v]) => ["Investing", k, v]),
            ...finRows.map(([k, v]) => ["Financing", k, v]),
            ["Summary", "Net change in cash & bank", netOp],
          ],
          totals: ["Summary", "Closing Cash & Bank", totalBankCash],
        })}
      />
      <div className="grid gap-4 sm:grid-cols-4">
        <KpiCard label="Operating" value={inr(netOp)} tone={netOp >= 0 ? "up" : "down"} hint="Net cash from operations" />
        <KpiCard label="Investing" value={inr(0)} />
        <KpiCard label="Financing" value={inr(0)} />
        <KpiCard label="Closing cash & bank" value={inr(totalBankCash)} hint={`${bankList.length + cashList.length} account(s)`} />
      </div>
      <Statement>
        <StmtHead title="Cash Flow Statement" sub={`FY ${company.fy} · Live Data`} />
        <StmtSection title="A. Operating activities" rows={opRows} total={netOp} totalLabel="Net cash from operating activities" />
        <StmtSection title="B. Investing activities" rows={invRows} total={0} totalLabel="Net cash from investing activities" />
        <StmtSection title="C. Financing activities" rows={finRows} total={0} totalLabel="Net cash from financing activities" />
        <StmtSection title="Summary" rows={[["Net change in cash & bank", netOp], ["Closing cash & bank balance", totalBankCash]]} />
        <StmtTotal label="Closing cash & bank" value={totalBankCash} strong />
      </Statement>
    </>
  );
}

type DayRow = {
  date: string;
  time?: string;
  iso: string;
  voucher: string;
  type: string;
  party: string;
  account: string;
  debit: number;
  credit: number;
};
export function DayBook() {
  const [dayRows, setDayRows] = useState<DayRow[]>([]);

  useEffect(() => {
    fetchAll("/finance/journal-entries/").then((res) => {
      const list = Array.isArray(res) ? res : (res?.results ?? []);
      const rows: DayRow[] = [];
      list.forEach((j: any) => {
        const jDate = j.date || j.entry_date || new Date().toISOString().slice(0, 10);
        const ts = j.posted_at || j.created_at || j.updated_at || "";
        const jTime = formatIstTime(ts);
        (j.lines || []).forEach((l: any) => {
          rows.push({
            date: jDate,
            time: jTime,
            iso: ts || jDate,
            voucher: j.entry_number || `JV-${j.id}`,
            type: j.entry_type || "Journal",
            party: j.narration || "General Journal",
            account: l.account_name || l.account_code || `Account #${l.account}`,
            debit: Number(l.debit_amount) || 0,
            credit: Number(l.credit_amount) || 0,
          });
        });
      });
      setDayRows(rows);
    }).catch(() => {
      setDayRows([]);
    });
  }, []);

  return (
    <>
      <SectionHeader title="Day book" description="All vouchers in chronological order." actions={<ExportButtons />} />
      <DataTable<DayRow> rows={dayRows} getId={(r) => r.voucher} entity="voucher" removeLabel={null} pageSize={15}
        search={(r) => `${r.voucher} ${r.party} ${r.account}`} searchPlaceholder="Search voucher, party or account"
        filters={[{ label: "Voucher types", get: (r) => r.type }]}
        detail={(r) => <DetailGrid items={[["Date & Time", `${r.date}${r.time ? ` · ${r.time}` : ""}`], ["Voucher", r.voucher], ["Type", r.type], ["Party / narration", r.party], ["Account", r.account], ["Debit", r.debit ? inr(r.debit) : "—"], ["Credit", r.credit ? inr(r.credit) : "—"]]} />}
        columns={[
          {
            key: "date",
            header: "Date & Time",
            sort: (r) => r.iso,
            render: (r) => (
              <div className="leading-tight">
                <Muted>{r.date}</Muted>
                {r.time ? <div className="text-[11px] text-muted-foreground/80 tabular">{r.time}</div> : null}
              </div>
            ),
          },
          { key: "voucher", header: "Voucher", render: (r) => <span className="font-medium">{r.voucher}</span> },
          { key: "type", header: "Type", render: (r) => <span className="inline-flex items-center gap-1.5">{r.type === "Receipt" ? <ArrowDownLeft className="size-3 text-success" /> : r.type === "Journal" ? <Building2 className="size-3 text-accent" /> : <ArrowUpRight className="size-3 text-destructive" />}{r.type}</span> },
          { key: "party", header: "Party / narration", render: (r) => <span className="block max-w-60 truncate">{r.party}</span> },
          { key: "acc", header: "Account", className: "hidden lg:table-cell", render: (r) => <span className="block max-w-56 truncate text-muted-foreground">{r.account}</span> },
          { key: "dr", header: "Debit", align: "right", sort: (r) => r.debit, render: (r) => (r.debit ? inr(r.debit) : "") },
          { key: "cr", header: "Credit", align: "right", sort: (r) => r.credit, render: (r) => (r.credit ? inr(r.credit) : "") },
        ]}
        footer={(rs) => <TableFooter><TableRow><TableCell colSpan={5}>Total ({rs.length} vouchers)</TableCell><TableCell className="text-right tabular">{inr(sum(rs, (r) => r.debit))}</TableCell><TableCell className="text-right tabular">{inr(sum(rs, (r) => r.credit))}</TableCell><TableCell /></TableRow></TableFooter>}
      />
    </>
  );
}

// ---------------- Fiscal years & accounting periods ----------------
export function FiscalYearsPeriods() {
  const [fiscalYears, setFiscalYears] = useState<any[]>([]);
  const [periods, setPeriods] = useState<any[]>([]);
  const [fyModalOpen, setFyModalOpen] = useState(false);
  const [periodModalOpen, setPeriodModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fyForm, setFyForm] = useState({ code: "FY2026-27", name: "Financial Year 2026-27", start_date: "2026-04-01", end_date: "2027-03-31" });
  const [periodForm, setPeriodForm] = useState({ fiscal_year: "", period_number: "1", name: "Apr 2026", start_date: "2026-04-01", end_date: "2026-04-30" });

  const loadData = () => {
    Promise.allSettled([
      fetchAll("/finance/fiscal-years/"),
      fetchAll("/finance/periods/"),
    ]).then(([fyRes, pRes]) => {
      if (fyRes.status === "fulfilled") {
        const fys = listOf(fyRes.value);
        setFiscalYears(fys);
        if (fys.length > 0 && !periodForm.fiscal_year) {
          setPeriodForm((prev) => ({ ...prev, fiscal_year: String(fys[0].id) }));
        }
      }
      if (pRes.status === "fulfilled") {
        setPeriods(listOf(pRes.value));
      }
    });
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateFY = async () => {
    if (!fyForm.code.trim() || !fyForm.start_date || !fyForm.end_date) {
      toast.error("Fiscal year code, start date and end date are required.");
      return;
    }
    setSaving(true);
    try {
      await api.post("/finance/fiscal-years/", fyForm);
      toast.success(`Fiscal year ${fyForm.code} created.`);
      setFyModalOpen(false);
      loadData();
    } catch (err: any) {
      toast.error(err?.message || "Failed to create fiscal year.");
    } finally {
      setSaving(false);
    }
  };

  const handleCreatePeriod = async () => {
    if (!periodForm.fiscal_year || !periodForm.name.trim() || !periodForm.start_date || !periodForm.end_date) {
      toast.error("Fiscal year, period name and dates are required.");
      return;
    }
    setSaving(true);
    try {
      await api.post("/finance/periods/", {
        fiscal_year: Number(periodForm.fiscal_year),
        period_number: Number(periodForm.period_number) || 1,
        name: periodForm.name.trim(),
        start_date: periodForm.start_date,
        end_date: periodForm.end_date,
      });
      toast.success(`Period ${periodForm.name} created.`);
      setPeriodModalOpen(false);
      loadData();
    } catch (err: any) {
      toast.error(err?.message || "Failed to create accounting period.");
    } finally {
      setSaving(false);
    }
  };

  const [pendingCloseTarget, setPendingCloseTarget] = useState<{ kind: "fy" | "period"; record: any } | null>(null);

  const executeToggleFY = async (fy: any) => {
    const action = fy.is_closed ? "reopen" : "close";
    try {
      await api.post(`/finance/fiscal-years/${fy.id}/${action}/`, {});
      toast.success(`Fiscal year ${fy.code} ${fy.is_closed ? "reopened" : "closed"}.`);
      loadData();
    } catch (err: any) {
      toast.error(err?.message || `Failed to ${action} fiscal year.`);
    }
  };

  const toggleFY = (fy: any) => {
    if (!fy.is_closed) {
      setPendingCloseTarget({ kind: "fy", record: fy });
      return;
    }
    void executeToggleFY(fy);
  };

  const executeTogglePeriod = async (p: any) => {
    const action = p.is_locked ? "unlock" : "lock";
    try {
      await api.post(`/finance/periods/${p.id}/${action}/`, {});
      toast.success(`Period ${p.name} ${p.is_locked ? "unlocked" : "locked"}.`);
      loadData();
    } catch (err: any) {
      toast.error(err?.message || `Failed to ${action} period.`);
    }
  };

  const togglePeriod = (p: any) => {
    if (!p.is_locked) {
      setPendingCloseTarget({ kind: "period", record: p });
      return;
    }
    void executeTogglePeriod(p);
  };

  return (
    <>
      <SectionHeader
        title="Fiscal years & periods"
        description="Define financial years and lock monthly accounting periods to prevent back-dated entries."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => setPeriodModalOpen(true)} disabled={fiscalYears.length === 0}>
              <Plus className="mr-1 size-3.5" /> Add period
            </Button>
            <Button size="sm" onClick={() => setFyModalOpen(true)}>
              <Calendar className="mr-1 size-3.5" /> New fiscal year
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Fiscal years" description="Close a completed year after final audit, or reopen if adjustments are needed." bodyClassName="p-0">
          {fiscalYears.length === 0 ? (
            <div className="p-6"><EmptyState title="No fiscal years" description="Create FY2026-27 to start locking periods." /></div>
          ) : (
            <Table>
              <TableHeader><TableRow><TableHead>Code</TableHead><TableHead>Dates</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Action</TableHead></TableRow></TableHeader>
              <TableBody>
                {fiscalYears.map((fy: any) => (
                  <TableRow key={fy.id}>
                    <TableCell>
                      <div className="font-medium">{fy.code}</div>
                      <div className="text-xs text-muted-foreground">{fy.name}</div>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{fy.start_date} to {fy.end_date}</TableCell>
                    <TableCell><StatusBadge status={fy.is_closed ? "closed" : "active"} label={fy.is_closed ? "Closed" : "Open"} /></TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="outline" onClick={() => toggleFY(fy)}>
                        {fy.is_closed ? <><Unlock className="mr-1 size-3" /> Reopen</> : <><Lock className="mr-1 size-3" /> Close</>}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Panel>

        <Panel title="Monthly accounting periods" description="Locked periods block new journal postings inside those dates." bodyClassName="p-0">
          {periods.length === 0 ? (
            <div className="p-6"><EmptyState title="No accounting periods" description="Add monthly periods under a fiscal year to lock GST-filed months." /></div>
          ) : (
            <Table>
              <TableHeader><TableRow><TableHead>Period</TableHead><TableHead>FY</TableHead><TableHead>Range</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Action</TableHead></TableRow></TableHeader>
              <TableBody>
                {periods.map((p: any) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-medium">#{p.period_number} · {p.name}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{p.fiscal_year_code}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{p.start_date} → {p.end_date}</TableCell>
                    <TableCell><StatusBadge status={p.is_locked ? "closed" : "active"} label={p.is_locked ? "Locked" : "Open"} /></TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="outline" onClick={() => togglePeriod(p)}>
                        {p.is_locked ? <><Unlock className="mr-1 size-3" /> Unlock</> : <><Lock className="mr-1 size-3" /> Lock</>}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Panel>
      </div>

      <Dialog open={fyModalOpen} onOpenChange={setFyModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New fiscal year</DialogTitle>
            <DialogDescription>Typically Apr 1 to Mar 31 for Indian GST accounting.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Code *</label>
              <Input value={fyForm.code} onChange={(e) => setFyForm({ ...fyForm, code: e.target.value })} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Display name</label>
              <Input value={fyForm.name} onChange={(e) => setFyForm({ ...fyForm, name: e.target.value })} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-medium">Start date *</label>
                <Input type="date" value={fyForm.start_date} onChange={(e) => setFyForm({ ...fyForm, start_date: e.target.value })} />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">End date *</label>
                <Input type="date" value={fyForm.end_date} onChange={(e) => setFyForm({ ...fyForm, end_date: e.target.value })} />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFyModalOpen(false)}>Cancel</Button>
            <Button disabled={saving} onClick={handleCreateFY}>{saving ? "Creating..." : "Create fiscal year"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={periodModalOpen} onOpenChange={setPeriodModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add accounting period</DialogTitle>
            <DialogDescription>Create a monthly window inside a fiscal year so it can be locked after GST filing.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Fiscal year *</label>
              <Select value={periodForm.fiscal_year} onValueChange={(v) => setPeriodForm({ ...periodForm, fiscal_year: v })}>
                <SelectTrigger><SelectValue placeholder="Select fiscal year" /></SelectTrigger>
                <SelectContent>
                  {fiscalYears.map((fy: any) => (
                    <SelectItem key={fy.id} value={String(fy.id)}>{fy.code}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-medium">Period # *</label>
                <Input type="number" min={1} max={13} value={periodForm.period_number} onChange={(e) => setPeriodForm({ ...periodForm, period_number: e.target.value })} />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Period name *</label>
                <Input placeholder="e.g. Apr 2026" value={periodForm.name} onChange={(e) => setPeriodForm({ ...periodForm, name: e.target.value })} />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-medium">Start date *</label>
                <Input type="date" value={periodForm.start_date} onChange={(e) => setPeriodForm({ ...periodForm, start_date: e.target.value })} />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">End date *</label>
                <Input type="date" value={periodForm.end_date} onChange={(e) => setPeriodForm({ ...periodForm, end_date: e.target.value })} />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPeriodModalOpen(false)}>Cancel</Button>
            <Button disabled={saving} onClick={handleCreatePeriod}>{saving ? "Creating..." : "Create period"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!pendingCloseTarget} onOpenChange={(o) => !o && setPendingCloseTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingCloseTarget?.kind === "fy"
                ? `Close fiscal year ${pendingCloseTarget.record.code}?`
                : `Lock accounting period ${pendingCloseTarget?.record.name}?`}
            </AlertDialogTitle>
            <AlertDialogDescription className="space-y-2">
              <span className="block">
                {pendingCloseTarget?.kind === "fy"
                  ? `Closing ${pendingCloseTarget.record.code} (${pendingCloseTarget.record.start_date} to ${pendingCloseTarget.record.end_date}) blocks all new GST Sales Invoices, Purchase Bills, Receipts, Expense Claims, and Journal Entries inside these dates.`
                  : `Locking ${pendingCloseTarget?.record.name} (${pendingCloseTarget?.record.start_date} to ${pendingCloseTarget?.record.end_date}) blocks all GL postings for dates inside this period.`}
              </span>
              {pendingCloseTarget?.record?.start_date <= new Date().toISOString().slice(0, 10) &&
              new Date().toISOString().slice(0, 10) <= pendingCloseTarget?.record?.end_date ? (
                <span className="block font-semibold text-destructive">
                  Warning: Today&apos;s date falls inside this range! Daily billing will fail until reopened.
                </span>
              ) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={async () => {
                const target = pendingCloseTarget;
                setPendingCloseTarget(null);
                if (!target) return;
                if (target.kind === "fy") {
                  await executeToggleFY(target.record);
                } else {
                  await executeTogglePeriod(target.record);
                }
              }}
            >
              {pendingCloseTarget?.kind === "fy" ? "Confirm Close Year" : "Confirm Lock Period"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
