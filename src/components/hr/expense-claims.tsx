import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Camera, Check, Download, Eye, Landmark, Plus, Receipt, Ticket, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { EmptyState, KpiCard, Panel, StatusBadge } from "@/components/erp/primitives";
import { DataTable, DetailGrid } from "@/components/erp/DataTable";
import { ExportButtons, SectionHeader } from "@/components/erp/ModuleLayout";
import { Field } from "@/components/sales/shared";
import { LiveCameraCapture } from "./LiveCameraCapture";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api, resolveMediaUrl } from "@/lib/api";
import { useCan } from "@/lib/access";
import { downloadAuthedFile } from "@/lib/download";
import { inr } from "@/lib/format";
import { Person, sum } from "./common";
import { useLiveEmployees } from "./attendance-sections";

const CATEGORIES = [
  "Tea & Refreshments",
  "Local Conveyance",
  "Courier & Delivery",
  "Office Supplies",
  "Repairs & Maintenance",
  "Client Hospitality",
  "Other",
] as const;

type LiveExpenseClaim = {
  id: string;
  backendId: number;
  emp: string;
  empName: string;
  date: string;
  iso: string;
  time: string;
  category: string;
  title: string;
  amount: number;
  notes: string;
  status: "Submitted" | "Approved" | "Voucher Issued" | "Rejected" | "Paid";
  settlementMode?: "Salary Payroll" | "Instant Voucher" | undefined;
  voucherCode?: string | undefined;
  receiptUrl: string | null;
  approvedByName?: string;
  rejectionReason?: string;
  payrollRunCode?: string;
  journalEntryNumber?: string;
  paymentAccountName?: string;
};

function dataUrlToFile(dataUrl: string, filename: string): File {
  const parts = dataUrl.split(",");
  const mimeMatch = parts[0]?.match(/:(.*?);/);
  const mime = mimeMatch?.[1] || "image/jpeg";
  const bstr = atob(parts[1] || "");
  let n = bstr.length;
  const u8 = new Uint8Array(n);
  while (n--) u8[n] = bstr.charCodeAt(n);
  return new File([u8], filename, { type: mime });
}

function mapClaim(c: any): LiveExpenseClaim {
  return {
    id: c.code || `EXP-${c.id}`,
    backendId: c.id,
    emp: c.employee_code || String(c.employee),
    empName: c.employee_name || "",
    date: c.expense_date,
    iso: c.expense_date,
    time: c.expense_time ? String(c.expense_time).slice(0, 5) : "—",
    category: c.category || "Other",
    title: c.title || "Company expense",
    amount: Number(c.amount) || 0,
    notes: c.notes || "",
    status: (c.status || "Submitted") as LiveExpenseClaim["status"],
    settlementMode: c.settlement_mode || "Salary Payroll",
    voucherCode: c.voucher_code || "",
    receiptUrl: c.receipt_url ? resolveMediaUrl(c.receipt_url) : c.receipt ? resolveMediaUrl(c.receipt) : null,
    approvedByName: c.approved_by || c.approved_by_name || "",
    rejectionReason: c.rejection_reason || "",
    payrollRunCode: c.payroll_run_code || "",
    journalEntryNumber: c.journal_entry_number || "",
    paymentAccountName: c.payment_account_name || "",
  };
}

const statusBadge = (s: LiveExpenseClaim["status"]) => (
  <StatusBadge
    status={s === "Paid" ? "paid" : s === "Approved" || s === "Voucher Issued" ? "approved" : s === "Rejected" ? "rejected" : "pending"}
    label={s}
  />
);

export function ExpenseClaims() {
  const { employees, getEmp } = useLiveEmployees();
  const canCreate = useCan("Create", "Attendance") || useCan("Create", "Employees") || useCan("Create", "Payroll") || useCan("Create", "Accounting");
  const canApprove = useCan("Approve", "Payroll") || useCan("Approve", "Employees") || useCan("Approve", "Accounting");

  const [claims, setClaims] = useState<LiveExpenseClaim[]>([]);
  const [loading, setLoading] = useState(true);
  const [openNew, setOpenNew] = useState(false);
  const [previewClaim, setPreviewClaim] = useState<LiveExpenseClaim | null>(null);
  const [rejectTarget, setRejectTarget] = useState<LiveExpenseClaim | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [payTarget, setPayTarget] = useState<LiveExpenseClaim | null>(null);
  const [payAccounts, setPayAccounts] = useState<{ id: number; label: string }[]>([]);
  const [selectedPayAccount, setSelectedPayAccount] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);

  // Create form state
  const [empCode, setEmpCode] = useState("");
  const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expTime, setExpTime] = useState(() => new Date().toTimeString().slice(0, 5));
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [showCamera, setShowCamera] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const loadClaims = useCallback(() => {
    setLoading(true);
    api
      .get<any>("/hr/expense-claims/", { page_size: 200 })
      .then((res) => {
        const list = Array.isArray(res) ? res : res?.results ?? [];
        setClaims(list.map(mapClaim));
      })
      .catch(() => setClaims([]))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadClaims();
  }, [loadClaims]);

  useEffect(() => {
    if (!canApprove) return;
    Promise.allSettled([
      api.get<any>("/finance/cash-accounts/?page_size=50"),
      api.get<any>("/finance/bank-accounts/?page_size=50"),
    ]).then(([cashRes, bankRes]) => {
      const opts: { id: number; label: string }[] = [];
      const seen = new Set<number>();
      const pushList = (raw: any, kind: string) => {
        const list = Array.isArray(raw) ? raw : raw?.results ?? [];
        for (const item of list) {
          const glId = Number(item.gl_account);
          if (glId && !seen.has(glId)) {
            seen.add(glId);
            opts.push({
              id: glId,
              label: `${item.name || item.bank_name || kind} (${kind})`,
            });
          }
        }
      };
      if (cashRes.status === "fulfilled") pushList(cashRes.value, "Cash");
      if (bankRes.status === "fulfilled") pushList(bankRes.value, "Bank");
      setPayAccounts(opts);
      if (opts[0]) setSelectedPayAccount(String(opts[0].id));
    });
  }, [canApprove]);

  useEffect(() => {
    if (!empCode && employees.length > 0) {
      setEmpCode(employees[0]?.id ?? "");
    }
  }, [employees, empCode]);

  const resetForm = () => {
    setTitle("");
    setAmount("");
    setNotes("");
    setReceiptFile(null);
    setReceiptPreview(null);
    setShowCamera(false);
    setExpDate(new Date().toISOString().slice(0, 10));
    setExpTime(new Date().toTimeString().slice(0, 5));
    if (fileRef.current) fileRef.current.value = "";
  };

  const handleFilePick = (f: File | undefined) => {
    if (!f) return;
    setReceiptFile(f);
    if (f.type.startsWith("image/")) {
      setReceiptPreview(URL.createObjectURL(f));
    } else {
      setReceiptPreview(null);
    }
  };

  const handleSubmitClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmt = Number(amount);
    if (!title.trim()) {
      toast.error("Enter what was purchased or paid for.");
      return;
    }
    if (!Number.isFinite(numAmt) || numAmt <= 0) {
      toast.error("Enter a valid expense amount greater than ₹0.");
      return;
    }

    const matchedEmp = employees.find((x) => x.id === empCode || String((x as any).pk) === empCode);
    const fd = new FormData();
    if (matchedEmp && (matchedEmp as any).pk) {
      fd.append("employee", String((matchedEmp as any).pk));
    }
    fd.append("expense_date", expDate);
    if (expTime) fd.append("expense_time", expTime);
    fd.append("category", category);
    fd.append("title", title.trim());
    fd.append("amount", numAmt.toFixed(2));
    if (notes.trim()) fd.append("notes", notes.trim());
    if (receiptFile) fd.append("receipt", receiptFile);

    setSubmitting(true);
    try {
      const created = await api.post<any>("/hr/expense-claims/", fd);
      toast.success(`Expense claim ${created?.code || "submitted"} saved`);
      resetForm();
      setOpenNew(false);
      loadClaims();
    } catch (err: any) {
      toast.error(err?.message || "Failed to submit expense claim");
    } finally {
      setSubmitting(false);
    }
  };

  const handleApprove = async (c: LiveExpenseClaim) => {
    setBusyId(c.backendId);
    try {
      await api.post(`/hr/expense-claims/${c.backendId}/approve/`, {});
      toast.success(`${c.id} approved — added to monthly payroll reimbursement`);
      loadClaims();
    } catch (err: any) {
      toast.error(err?.message || "Could not approve expense claim");
    } finally {
      setBusyId(null);
    }
  };

  const handleIssueVoucher = async (c: LiveExpenseClaim) => {
    setBusyId(c.backendId);
    try {
      const res = await api.post<any>(`/hr/expense-claims/${c.backendId}/issue-voucher/`, {});
      toast.success(`Instant Voucher ${res?.voucher_code || ""} issued for ${c.id} (Cash payout pending)`);
      loadClaims();
    } catch (err: any) {
      toast.error(err?.message || "Could not issue voucher");
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectTarget) return;
    setBusyId(rejectTarget.backendId);
    try {
      await api.post(`/hr/expense-claims/${rejectTarget.backendId}/reject/`, {
        reason: rejectReason.trim(),
      });
      toast.success(`${rejectTarget.id} rejected`);
      setRejectTarget(null);
      setRejectReason("");
      loadClaims();
    } catch (err: any) {
      toast.error(err?.message || "Could not reject expense claim");
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmPayNow = async () => {
    if (!payTarget) return;
    setBusyId(payTarget.backendId);
    try {
      const res = await api.post<any>(`/hr/expense-claims/${payTarget.backendId}/pay-now/`, {
        payment_account: selectedPayAccount ? Number(selectedPayAccount) : undefined,
      });
      toast.success(
        res?.journal_entry_number
          ? `${payTarget.id} paid — GL Entry ${res.journal_entry_number} posted`
          : `${payTarget.id} paid and posted to Accounting`,
      );
      setPayTarget(null);
      loadClaims();
    } catch (err: any) {
      toast.error(err?.message || "Could not process direct payout");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (c: LiveExpenseClaim) => {
    try {
      await api.delete(`/hr/expense-claims/${c.backendId}/`);
      loadClaims();
      return true;
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete claim");
      return false;
    }
  };

  const submittedAmt = useMemo(() => sum(claims.filter((c) => c.status === "Submitted"), (c) => c.amount), [claims]);
  const approvedAmt = useMemo(() => sum(claims.filter((c) => c.status === "Approved"), (c) => c.amount), [claims]);
  const voucherAmt = useMemo(() => sum(claims.filter((c) => c.status === "Voucher Issued"), (c) => c.amount), [claims]);
  const paidAmt = useMemo(() => sum(claims.filter((c) => c.status === "Paid"), (c) => c.amount), [claims]);

  return (
    <>
      <SectionHeader
        title="Company expense claims"
        description="Out-of-pocket bills paid by staff for company needs (tea, stationery, courier, repairs) — verified and paid inside monthly payroll."
        actions={
          <>
            <ExportButtons exportEndpoint="/hr/expense-claims/export/" filenamePrefix="expense_claims" moduleName="Employees" />
            {canCreate ? (
              <Button size="sm" onClick={() => setOpenNew(true)}>
                <Plus className="size-4" /> Claim company expense
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-4">
        <KpiCard label="Pending review" value={inr(submittedAmt)} hint={`${claims.filter((c) => c.status === "Submitted").length} submitted`} />
        <KpiCard label="Queued for salary" value={inr(approvedAmt)} hint="Auto-added to Draft payroll" tone="up" />
        <KpiCard label="Voucher issued (unpaid)" value={inr(voucherAmt)} hint={`${claims.filter((c) => c.status === "Voucher Issued").length} awaiting cash`} />
        <KpiCard label="Settled / Paid" value={inr(paidAmt)} hint={`${claims.filter((c) => c.status === "Paid").length} settled`} />
      </div>

      {!loading && claims.length === 0 ? (
        <Panel>
          <EmptyState
            title="No expense claims yet"
            description="When an employee pays from pocket for office tea, urgent courier, auto or local purchase, click 'Claim company expense' with bill photo."
          />
        </Panel>
      ) : (
        <DataTable
          rows={claims}
          getId={(c) => c.id}
          entity="expense claim"
          search={(c) => `${c.id} ${c.title} ${c.category} ${c.empName || getEmp(c.emp)?.name || c.emp}`}
          date={(c) => c.iso}
          filters={[
            { label: "Status", get: (c) => c.status },
            { label: "Category", get: (c) => c.category },
          ]}
          removeLabel="Delete"
          onDelete={handleDelete}
          extraActions={[
            {
              label: "View bill photo",
              icon: <Eye className="size-4" />,
              show: (c) => Boolean(c.receiptUrl),
              onClick: (c) => setPreviewClaim(c),
            },
            {
              label: "Approve for Month-End Salary",
              icon: <Check className="size-4" />,
              show: (c) => canApprove && c.status === "Submitted" && busyId !== c.backendId,
              onClick: (c) => void handleApprove(c),
            },
            {
              label: "Issue Instant Voucher",
              icon: <Ticket className="size-4" />,
              show: (c) => canApprove && c.status === "Submitted" && busyId !== c.backendId,
              onClick: (c) => void handleIssueVoucher(c),
            },
            {
              label: "Pay Now / Mark Voucher Paid (Cash/Bank)",
              icon: <Landmark className="size-4" />,
              show: (c) => canApprove && ["Submitted", "Approved", "Voucher Issued"].includes(c.status) && !c.payrollRunCode && busyId !== c.backendId,
              onClick: (c) => setPayTarget(c),
            },
            {
              label: "Download Claim Voucher (A4)",
              icon: <Download className="size-4" />,
              show: (c) => ["Approved", "Voucher Issued", "Paid"].includes(c.status),
              onClick: (c) => void downloadAuthedFile(`/hr/expense-claims/${c.backendId}/voucher-pdf/?paper=a4`, `${c.voucherCode || c.id}_voucher.pdf`, `Downloading ${c.voucherCode || c.id} voucher...`),
            },
            {
              label: "Reject",
              icon: <X className="size-4" />,
              show: (c) => canApprove && c.status === "Submitted" && busyId !== c.backendId,
              onClick: (c) => {
                setRejectTarget(c);
                setRejectReason("");
              },
            },
          ]}
          detail={(c) => (
            <div className="space-y-4">
              <DetailGrid
                items={[
                  ["Claim ID", c.id],
                  ["Voucher No.", c.voucherCode || "—"],
                  ["Settlement Mode", c.settlementMode || "Salary Payroll"],
                  ["Employee", c.empName || getEmp(c.emp)?.name || c.emp],
                  ["Date & Time", `${c.date}${c.time !== "—" ? ` at ${c.time}` : ""}`],
                  ["Category", c.category],
                  ["Item / Reason", c.title],
                  ["Amount", inr(c.amount)],
                  ["Status", statusBadge(c.status)],
                  ["Settlement Ref", c.journalEntryNumber ? `${c.journalEntryNumber} (${c.paymentAccountName || "Paid directly"})` : c.payrollRunCode || (c.status === "Approved" ? "Queued for next salary payroll" : c.status === "Voucher Issued" ? "Voucher handed to employee — mark Paid on cash settlement" : "—")],
                  ["Reviewed By", c.approvedByName || "—"],
                  ["Notes", c.notes || "—"],
                  ...(c.rejectionReason ? [["Rejection Reason", c.rejectionReason] as [string, string]] : []),
                ]}
              />
              {c.receiptUrl ? (
                <div className="rounded-md border border-border bg-muted/20 p-3">
                  <p className="mb-2 text-xs font-medium text-muted-foreground">Attached Bill / Receipt</p>
                  <img
                    src={c.receiptUrl}
                    alt={c.id}
                    className="max-h-72 rounded border border-border object-contain cursor-pointer"
                    onClick={() => setPreviewClaim(c)}
                  />
                </div>
              ) : null}
            </div>
          )}
          columns={[
            {
              key: "id",
              header: "Claim",
              sort: (c) => c.id,
              render: (c) => (
                <div className="flex items-center gap-2.5">
                  {c.receiptUrl ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPreviewClaim(c);
                      }}
                      className="size-9 shrink-0 overflow-hidden rounded border border-border bg-muted/30"
                      title="View bill photo"
                    >
                      <img src={c.receiptUrl} alt={c.id} className="size-full object-cover" />
                    </button>
                  ) : (
                    <span className="flex size-9 shrink-0 items-center justify-center rounded border border-dashed border-border text-muted-foreground">
                      <Receipt className="size-4" />
                    </span>
                  )}
                  <div>
                    <p className="font-mono text-xs font-medium">{c.id}</p>
                    <p className="text-[11px] text-muted-foreground">{c.date} {c.time !== "—" ? `· ${c.time}` : ""}</p>
                  </div>
                </div>
              ),
            },
            {
              key: "emp",
              header: "Employee",
              sort: (c) => c.empName || c.emp,
              render: (c) => <Person e={getEmp(c.emp)} sub={c.category} />,
            },
            {
              key: "title",
              header: "Expense item",
              render: (c) => (
                <div className="max-w-56">
                  <p className="truncate font-medium">{c.title}</p>
                  {c.notes ? <p className="truncate text-xs text-muted-foreground">{c.notes}</p> : null}
                </div>
              ),
            },
            {
              key: "amt",
              header: "Amount",
              align: "right",
              sort: (c) => c.amount,
              render: (c) => <span className="font-semibold tabular">{inr(c.amount)}</span>,
            },
            {
              key: "st",
              header: "Status",
              render: (c) => (
                <div>
                  {statusBadge(c.status)}
                  {c.journalEntryNumber ? (
                    <p className="mt-0.5 text-[10px] font-mono text-muted-foreground">{c.journalEntryNumber}</p>
                  ) : c.payrollRunCode ? (
                    <p className="mt-0.5 text-[10px] text-muted-foreground">{c.payrollRunCode}</p>
                  ) : null}
                </div>
              ),
            },
          ]}
        />
      )}

      <Dialog open={openNew} onOpenChange={(o) => { if (!o) { setOpenNew(false); setShowCamera(false); } }}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Claim company expense</DialogTitle>
            <DialogDescription>
              Submit out-of-pocket expenses (tea, local transport, supplies) with bill photo for approval and payroll reimbursement.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmitClaim} className="space-y-3">
            {employees.length > 1 ? (
              <Field label="Employee">
                <Select value={empCode} onValueChange={setEmpCode}>
                  <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {employees.map((e) => (
                      <SelectItem key={e.id} value={e.id}>{e.name} ({e.id})</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            ) : null}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Date" required>
                <Input type="date" value={expDate} onChange={(e) => setExpDate(e.target.value)} required className="h-9" />
              </Field>
              <Field label="Time">
                <Input type="time" value={expTime} onChange={(e) => setExpTime(e.target.value)} className="h-9" />
              </Field>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Category" required>
                <Select value={category} onValueChange={setCategory}>
                  <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Amount (₹)" required>
                <Input type="number" min={1} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="e.g. 180" required className="h-9" />
              </Field>
            </div>
            <Field label="What was bought / paid for?" required>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Evening tea & snacks for factory staff" required className="h-9" />
            </Field>
            <Field label="Details / bill notes">
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Shop name, people count or remark" />
            </Field>

            <div className="space-y-2 rounded-md border border-border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium">Bill / Receipt Photo</span>
                <div className="flex gap-2">
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*,.pdf"
                    hidden
                    onChange={(e) => handleFilePick(e.target.files?.[0])}
                  />
                  <Button type="button" size="sm" variant="outline" onClick={() => fileRef.current?.click()}>
                    <Upload className="size-3.5" /> Upload bill
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => setShowCamera((s) => !s)}>
                    <Camera className="size-3.5" /> {showCamera ? "Hide camera" : "Take photo"}
                  </Button>
                </div>
              </div>

              {showCamera ? (
                <LiveCameraCapture
                  autoStart
                  onCapture={(b64) => {
                    const f = dataUrlToFile(b64, `bill_${Date.now()}.jpg`);
                    setReceiptFile(f);
                    setReceiptPreview(b64);
                    setShowCamera(false);
                    toast.success("Bill photo captured");
                  }}
                  onCancel={() => setShowCamera(false)}
                />
              ) : null}

              {receiptPreview ? (
                <div className="relative w-fit rounded border border-border p-1">
                  <img src={receiptPreview} alt="Receipt preview" className="max-h-40 rounded object-contain" />
                  <button
                    type="button"
                    onClick={() => {
                      setReceiptFile(null);
                      setReceiptPreview(null);
                    }}
                    className="mt-1 inline-flex items-center gap-1 text-[11px] text-destructive"
                  >
                    <Trash2 className="size-3" /> Remove photo
                  </button>
                </div>
              ) : receiptFile ? (
                <p className="text-xs text-muted-foreground">Attached: {receiptFile.name}</p>
              ) : (
                <p className="text-xs text-muted-foreground">Optional but recommended so Accounts/HR can verify before payroll approval.</p>
              )}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpenNew(false)} disabled={submitting}>Cancel</Button>
              <Button type="submit" disabled={submitting}>{submitting ? "Submitting..." : "Submit claim"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!previewClaim} onOpenChange={(o) => !o && setPreviewClaim(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{previewClaim?.id} · {previewClaim?.title}</DialogTitle>
            <DialogDescription>
              {previewClaim?.empName || previewClaim?.emp} · {previewClaim?.date} · {previewClaim ? inr(previewClaim.amount) : ""}
            </DialogDescription>
          </DialogHeader>
          {previewClaim?.receiptUrl ? (
            <div className="flex justify-center rounded-md border border-border bg-muted/20 p-3">
              <img src={previewClaim.receiptUrl} alt={previewClaim.id} className="max-h-[65vh] rounded object-contain" />
            </div>
          ) : null}
          <DialogFooter>
            {canApprove && previewClaim?.status === "Submitted" ? (
              <Button
                onClick={() => {
                  const target = previewClaim;
                  setPreviewClaim(null);
                  if (target) void handleApprove(target);
                }}
              >
                <Check className="size-4" /> Approve for payroll
              </Button>
            ) : null}
            <Button variant="outline" onClick={() => setPreviewClaim(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!rejectTarget} onOpenChange={(o) => !o && setRejectTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Reject {rejectTarget?.id}?</DialogTitle>
            <DialogDescription>Optionally tell the employee why this expense bill cannot be approved.</DialogDescription>
          </DialogHeader>
          <Input value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="Reason (e.g. unclear bill photo / duplicate)" />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectTarget(null)}>Cancel</Button>
            <Button variant="destructive" onClick={handleConfirmReject} disabled={busyId === rejectTarget?.backendId}>
              Reject claim
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!payTarget} onOpenChange={(o) => !o && setPayTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Pay {payTarget?.id} now ({payTarget ? inr(payTarget.amount) : ""})</DialogTitle>
            <DialogDescription>
              Settles this approved bill directly from Petty Cash or Bank and immediately posts a Payment Journal Entry (5310 Expense Reimbursements). It will not be added again in Monthly Payroll.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">Pay from Cash / Bank Account</label>
            <Select value={selectedPayAccount} onValueChange={setSelectedPayAccount}>
              <SelectTrigger className="h-9">
                <SelectValue placeholder="Default Cash in Hand (1110)" />
              </SelectTrigger>
              <SelectContent>
                {payAccounts.map((acc) => (
                  <SelectItem key={acc.id} value={String(acc.id)}>
                    {acc.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPayTarget(null)}>Cancel</Button>
            <Button onClick={handleConfirmPayNow} disabled={busyId === payTarget?.backendId}>
              {busyId === payTarget?.backendId ? "Posting..." : "Confirm Payout & Post Entry"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
