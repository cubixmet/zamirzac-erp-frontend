import { company } from "@/config/company";
import { salesTaxRate } from "@/lib/tax-rate";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRightLeft,
  CalendarPlus,
  Check,
  Copy,
  Download,
  Eye,
  FileStack,
  Pencil,
  Plus,
  Printer,
  Search,
  Send,
  ShoppingCart,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import { KpiCard, Panel, StatusBadge, EmptyState } from "@/components/erp/primitives";
import { DataTable, DetailGrid } from "@/components/erp/DataTable";
import { ExportButtons, SectionHeader } from "@/components/erp/ModuleLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { inr } from "@/lib/format";
import { defaultTerms, type Attachment, type Line, type Quotation, type QuoteStatus } from "@/data/sales";
import { api, resolveMediaUrl } from "@/lib/api";
import { useCan } from "@/lib/access";
import { downloadAuthedFile, type PaperSize } from "@/lib/download";
import { currentUser } from "@/lib/user";
import { AttachmentPanel, DocumentEditor, DocumentSheet, Field, printDocumentSheet, Timeline, uploadSalesFiles } from "./shared";

const sum = <T,>(rows: T[], f: (r: T) => number) => rows.reduce((s, r) => s + f(r), 0);
const M = ({ children }: { children: React.ReactNode }) => <span className="text-muted-foreground">{children}</span>;
const statusTone: Record<QuoteStatus, string> = { Draft: "Draft", Sent: "info", Accepted: "Active", Rejected: "Failed", Expired: "Void", Converted: "Completed" };

export function QuoteBadge({ s }: { s: QuoteStatus }) {
  return <StatusBadge status={statusTone[s]} label={s} />;
}

interface LiveLine extends Line {
  itemId?: number;
}

export interface LiveQuotation extends Quotation {
  backendId?: number;
  customerBackendId?: number;
  customerGstin?: string | null;
  customerAddress?: string;
  customerEmail?: string;
  customerPhone?: string;
  createdAt?: string;
  updatedAt?: string;
  lines: LiveLine[];
}

interface LiveTemplateLine {
  id?: number;
  item: number;
  item_code?: string;
  item_name?: string;
  description: string;
  quantity: number;
  unit_price: number;
  discount_percentage: number;
  tax_rate: number;
}

interface LiveTemplate {
  id: number;
  code: string;
  name: string;
  description: string;
  default_terms: string;
  usage_count: number;
  is_active: boolean;
  lines: LiveTemplateLine[];
}

interface CatalogItemOption {
  id: number;
  code: string;
  name: string;
  aliases?: string;
  unit: string;
  price: number;
  tax: number;
}

function mapQuotation(q: any): LiveQuotation {
  return {
    id: q.code || `QT-${q.id}`,
    backendId: q.id,
    date: q.quotation_date,
    iso: q.quotation_date,
    validTill: q.valid_till || q.quotation_date,
    customerId: String(q.customer),
    customerBackendId: q.customer,
    customer: q.customer_name || `Customer #${q.customer}`,
    customerGstin: q.customer_gstin || null,
    customerAddress: q.customer_address || "—",
    customerEmail: q.customer_email || "",
    customerPhone: q.customer_phone || "",
    lines: (q.lines || []).map((l: any) => ({
      itemId: l.item,
      code: l.item_code || "",
      name: l.item_name || l.description || "Item",
      description: l.description || "",
      qty: Number(l.quantity) || 1,
      unit: "Nos",
      rate: Number(l.unit_price) || 0,
      defaultRate: Number(l.unit_price) || 0,
      discount: Number(l.discount_percentage) || 0,
      tax: salesTaxRate(l.tax_rate),
    })),
    total: Number(q.total_amount) || 0,
    status: q.status as QuoteStatus,
    owner: q.assigned_owner_name || "Sales Team",
    notes: q.notes || "",
    terms: q.terms || defaultTerms,
    attachments: 0,
    convertedTo: q.converted_to,
    createdAt: q.created_at,
    updatedAt: q.updated_at,
  };
}

function templateToLines(t: LiveTemplate): Line[] {
  return (t.lines || []).map((l) => ({
    code: l.item_code || String(l.item),
    name: l.item_name || l.description || "Item",
    description: l.description || "",
    qty: Number(l.quantity) || 1,
    unit: "Nos",
    rate: Number(l.unit_price) || 0,
    defaultRate: Number(l.unit_price) || 0,
    discount: Number(l.discount_percentage) || 0,
    tax: salesTaxRate(l.tax_rate),
  }));
}

function useQuoteActions(onMutated?: () => void) {
  const nav = useNavigate();
  const [rows, setRows] = useState<LiveQuotation[]>([]);
  const [loading, setLoading] = useState(true);
  const [converting, setConverting] = useState<LiveQuotation | null>(null);
  const [convertingOrder, setConvertingOrder] = useState<LiveQuotation | null>(null);
  const [preview, setPreview] = useState<LiveQuotation | null>(null);
  const [editing, setEditing] = useState<LiveQuotation | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get<any>("/sales/quotations/?page_size=100");
      const list = Array.isArray(res) ? res : (res?.results ?? []);
      setRows(list.map(mapQuotation));
    } catch {
      // keep empty state on error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const notifyMutated = async () => {
    await load();
    onMutated?.();
  };

  const duplicate = async (q: LiveQuotation) => {
    const custId = q.customerBackendId || Number(q.customerId);
    if (!custId || Number.isNaN(custId)) {
      toast.error("Cannot duplicate: missing customer reference.");
      return;
    }
    const linesPayload = q.lines
      .filter((l) => l.itemId)
      .map((l) => ({
        item: l.itemId,
        description: l.description || l.name,
        quantity: l.qty,
        unit_price: l.rate,
        discount_percentage: l.discount,
        tax_rate: l.tax,
      }));
    if (linesPayload.length === 0) {
      toast.error("Cannot duplicate quotation with no catalog lines.");
      return;
    }
    try {
      const today = new Date().toISOString().slice(0, 10);
      const validTill = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
      const created = await api.post<any>("/sales/quotations/", {
        customer: custId,
        quotation_date: today,
        valid_till: validTill,
        terms: q.terms || defaultTerms,
        notes: q.notes || "",
        status: "Draft",
        lines: linesPayload,
      });
      toast.success(`Duplicated as ${created.code || `QT-${created.id}`} (Draft)`);
      await notifyMutated();
    } catch (err: any) {
      toast.error(err?.message || "Failed to duplicate quotation");
    }
  };

  const sendEmail = async (q: LiveQuotation) => {
    const target = q.backendId || q.id;
    try {
      await api.post<any>(`/sales/quotations/${target}/send-email/`, {});
      if (q.status === "Draft") {
        await api.patch<any>(`/sales/quotations/${target}/`, { status: "Sent" });
      }
      toast.success(`Quotation ${q.id} emailed${q.customerEmail ? ` to ${q.customerEmail}` : " to customer"}`);
      await notifyMutated();
    } catch (err: any) {
      toast.error(err?.message || "Failed to send quotation email");
    }
  };

  const updateStatus = async (q: LiveQuotation, status: QuoteStatus) => {
    const target = q.backendId || q.id;
    try {
      await api.patch<any>(`/sales/quotations/${target}/`, { status });
      toast.success(`${q.id} marked as ${status}`);
      await notifyMutated();
    } catch (err: any) {
      toast.error(err?.message || `Failed to mark ${q.id} as ${status}`);
    }
  };

  const deleteQuote = async (q: LiveQuotation) => {
    const target = q.backendId || q.id;
    try {
      await api.delete(`/sales/quotations/${target}/`);
      toast.success(`Deleted quotation ${q.id}`);
      await notifyMutated();
    } catch (err: any) {
      toast.error(err?.message || `Failed to delete ${q.id}`);
    }
  };

  const convert = (q: LiveQuotation) => setConverting(q);
  const convertToOrder = (q: LiveQuotation) => setConvertingOrder(q);

  const dialogs = (
    <>
      <AlertDialog open={!!converting} onOpenChange={(o) => !o && setConverting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Convert {converting?.id} to a sales invoice?</AlertDialogTitle>
            <AlertDialogDescription>
              A sales invoice for {converting ? inr(converting.total) : ""} will be created for {converting?.customer}. Stock and accounts are updated only by the invoice, not by the quotation.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <Button
              variant="outline"
              onClick={() => {
                if (converting) {
                  if (typeof sessionStorage !== "undefined") {
                    sessionStorage.setItem("pending_quote_convert", String(converting.backendId || converting.id));
                  }
                  setConverting(null);
                  nav({ to: "/sales/$section", params: { section: "new-invoice" } });
                }
              }}
            >
              <Pencil className="size-4 mr-1.5" /> Edit Items &amp; Bill
            </Button>
            <AlertDialogAction
              onClick={async () => {
                if (converting) {
                  try {
                    const res = await api.post<any>(`/sales/quotations/${converting.backendId || converting.id}/convert/`, {});
                    toast.success(`Quotation ${converting.id} converted — invoice ${res.code} created!`);
                    await notifyMutated();
                  } catch (err: any) {
                    toast.error(err?.message || "Failed to convert quotation");
                  }
                }
                setConverting(null);
              }}
            >
              Quick Convert As-Is
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!convertingOrder} onOpenChange={(o) => !o && setConvertingOrder(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Convert {convertingOrder?.id} to a sales order?</AlertDialogTitle>
            <AlertDialogDescription>
              A confirmed sales order for {convertingOrder ? inr(convertingOrder.total) : ""} will be created for {convertingOrder?.customer}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (convertingOrder) {
                  try {
                    const res = await api.post<any>(`/sales/quotations/${convertingOrder.backendId || convertingOrder.id}/convert-order/`, {});
                    toast.success(`Quotation ${convertingOrder.id} converted — order ${res.code} created!`);
                    await notifyMutated();
                  } catch (err: any) {
                    toast.error(err?.message || "Failed to convert quotation to order");
                  }
                }
                setConvertingOrder(null);
              }}
            >
              Convert to order
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={!!preview} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Preview {preview?.id}</DialogTitle>
            <DialogDescription>Valid till {preview?.validTill}</DialogDescription>
          </DialogHeader>
          {preview ? (
            <DocumentSheet
              title="QUOTATION"
              number={preview.id}
              date={preview.date}
              customerId={preview.customerId}
              customerInfo={{
                name: preview.customer,
                address: preview.customerAddress || "—",
                gstin: preview.customerGstin || "Unregistered",
              }}
              lines={preview.lines}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90vh] max-w-6xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit quotation {editing?.id}</DialogTitle>
            <DialogDescription>Update items, validity, or terms and save directly to the database.</DialogDescription>
          </DialogHeader>
          {editing ? (
            <DocumentEditor
              key={editing.id}
              mode="quotation"
              initial={{
                quoteId: editing.backendId || editing.id,
                quoteCode: editing.id,
                customerId: String(editing.customerBackendId || editing.customerId),
                lines: editing.lines,
                notes: editing.notes,
                terms: editing.terms,
                docDate: editing.iso,
                docDue: editing.validTill,
              }}
              onSaved={() => {
                setEditing(null);
                void notifyMutated();
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );

  return {
    rows,
    loading,
    load,
    duplicate,
    sendEmail,
    updateStatus,
    deleteQuote,
    convert,
    convertToOrder,
    setPreview,
    setEditing,
    dialogs,
    nav,
  };
}

export function QuoteDashboard() {
  const { rows } = useQuoteActions();
  const canCreate = useCan("Create", "Quotations");
  const statuses: QuoteStatus[] = ["Draft", "Sent", "Accepted", "Rejected", "Expired", "Converted"];
  const data = statuses.map((s) => ({
    s,
    count: rows.filter((q) => q.status === s).length,
    value: sum(rows.filter((q) => q.status === s), (q) => q.total),
  }));
  const decided = rows.filter((q) => ["Accepted", "Converted", "Rejected"].includes(q.status));
  const won = decided.filter((q) => q.status !== "Rejected");
  const winRate = decided.length > 0 ? Math.round((won.length / decided.length) * 100) : 0;
  const colors = [
    "var(--color-muted-foreground)",
    "var(--color-chart-2)",
    "var(--color-success)",
    "var(--color-destructive)",
    "var(--color-border-strong)",
    "var(--color-chart-1)",
  ];
  return (
    <>
      <SectionHeader
        title="Quotation dashboard"
        description="Quotations are estimates only — they never change stock or accounts."
        actions={
          canCreate ? (
            <Button size="sm" asChild>
              <Link to="/quotations/$section" params={{ section: "create" }}>
                <Plus className="size-4" /> New quotation
              </Link>
            </Button>
          ) : undefined
        }
      />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard label="Open quotations" value={String(rows.filter((q) => q.status === "Sent" || q.status === "Draft").length)} hint={inr(sum(rows.filter((q) => q.status === "Sent"), (q) => q.total)) + " awaiting reply"} />
        <KpiCard label="Accepted" value={String(rows.filter((q) => q.status === "Accepted").length)} hint="Ready to convert" tone="up" />
        <KpiCard label="Converted" value={String(rows.filter((q) => q.status === "Converted").length)} />
        <KpiCard label="Win rate" value={`${winRate}%`} hint="Accepted + converted" tone="up" />
        <KpiCard label="Expired" value={String(rows.filter((q) => q.status === "Expired").length)} tone="down" hint="Follow up or re-issue" />
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title="Value by status" className="xl:col-span-2">
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ left: -8, right: 8, top: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
                <XAxis dataKey="s" tickLine={false} axisLine={false} fontSize={12} />
                <YAxis tickFormatter={(n: number) => `₹${(n / 100000).toFixed(1)}L`} tickLine={false} axisLine={false} fontSize={12} />
                <RTooltip formatter={(v: number) => inr(v)} contentStyle={{ borderRadius: 8, fontSize: 12 }} />
                <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                  {data.map((_, i) => (
                    <Cell key={i} fill={colors[i]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        <Panel title="Accepted — awaiting conversion" bodyClassName="p-0">
          {rows.filter((q) => q.status === "Accepted").length === 0 ? (
            <div className="p-5">
              <EmptyState title="No accepted quotes waiting" description="Mark a sent quotation as Accepted to queue it for conversion." />
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {rows
                .filter((q) => q.status === "Accepted")
                .map((q) => (
                  <li key={q.id} className="flex items-center justify-between gap-2 px-4 py-3">
                    <div className="min-w-0">
                      <Link to="/quotations/view/$id" params={{ id: q.id }} className="font-medium text-accent hover:underline">
                        {q.id}
                      </Link>
                      <p className="truncate text-xs text-muted-foreground">{q.customer}</p>
                    </div>
                    <span className="text-sm font-medium tabular">{inr(q.total)}</span>
                  </li>
                ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}

export function QuoteList() {
  const a = useQuoteActions();
  const canCreate = useCan("Create", "Quotations");
  return (
    <>
      <SectionHeader
        title="Quotations"
        description="All quotations with status, validity and conversion."
        actions={
          <>
            <ExportButtons exportEndpoint="/sales/quotations/export/" filenamePrefix="quotations" moduleName="Quotations" />
            {canCreate ? (
              <Button size="sm" asChild>
                <Link to="/quotations/$section" params={{ section: "create" }}>
                  <Plus className="size-4" /> New quotation
                </Link>
              </Button>
            ) : null}
          </>
        }
      />
      <DataTable<LiveQuotation>
        rows={a.rows}
        getId={(q) => q.id}
        entity="quotation"
        removeLabel="Delete"
        onDelete={(q) => void a.deleteQuote(q)}
        search={(q) => `${q.id} ${q.customer}`}
        searchPlaceholder="Search quotation or customer"
        filters={[{ label: "Status", get: (q) => q.status }, { label: "Owners", get: (q) => q.owner }]}
        onRowClick={(q) => a.nav({ to: "/quotations/view/$id", params: { id: q.id } })}
        extraActions={[
          { label: "Preview", icon: <Eye className="size-4" />, onClick: a.setPreview },
          {
            label: "Download PDF",
            icon: <Download className="size-4" />,
            onClick: (q) => {
              const target = q.backendId || q.id;
              void downloadAuthedFile(`/sales/quotations/${target}/pdf/`, `${q.id}.pdf`, `Downloading ${q.id} PDF...`);
            },
          },
          { label: "Edit", icon: <Pencil className="size-4" />, onClick: a.setEditing, show: (q) => q.status !== "Converted" },
          { label: "Duplicate", icon: <Copy className="size-4" />, onClick: (q) => void a.duplicate(q) },
          { label: "Email customer", icon: <Send className="size-4" />, onClick: (q) => void a.sendEmail(q), show: (q) => q.status === "Draft" || q.status === "Sent" },
          { label: "Mark accepted", icon: <Check className="size-4" />, onClick: (q) => void a.updateStatus(q, "Accepted"), show: (q) => q.status === "Draft" || q.status === "Sent" },
          { label: "Mark rejected", icon: <X className="size-4" />, onClick: (q) => void a.updateStatus(q, "Rejected"), show: (q) => q.status === "Sent" || q.status === "Accepted" },
          { label: "Convert to order", icon: <ShoppingCart className="size-4" />, onClick: a.convertToOrder, show: (q) => q.status === "Accepted" || q.status === "Sent" },
          { label: "Convert to invoice", icon: <ArrowRightLeft className="size-4" />, onClick: a.convert, show: (q) => q.status === "Accepted" || q.status === "Sent" },
        ]}
        detail={(q) => (
          <DetailGrid
            items={[
              ["Customer", q.customer],
              ["Date", q.date],
              ["Valid till", q.validTill],
              ["Items", String(q.lines.length)],
              ["Total", inr(q.total)],
              ["Status", <QuoteBadge key="s" s={q.status} />],
            ]}
          />
        )}
        columns={[
          { key: "id", header: "Quotation", sort: (q) => q.id, render: (q) => <Link to="/quotations/view/$id" params={{ id: q.id }} className="font-medium text-accent hover:underline">{q.id}</Link> },
          { key: "date", header: "Date", sort: (q) => q.iso, render: (q) => <M>{q.date}</M> },
          { key: "cust", header: "Customer", sort: (q) => q.customer, render: (q) => <span className="block max-w-56 truncate">{q.customer}</span> },
          { key: "valid", header: "Valid till", className: "hidden md:table-cell", render: (q) => <M>{q.validTill}</M> },
          { key: "owner", header: "Owner", className: "hidden xl:table-cell", render: (q) => <M>{q.owner}</M> },
          { key: "total", header: "Total", align: "right", sort: (q) => q.total, render: (q) => <span className="font-medium">{inr(q.total)}</span> },
          { key: "status", header: "Status", render: (q) => <QuoteBadge s={q.status} /> },
        ]}
      />
      {a.dialogs}
    </>
  );
}

export function QuoteCreate() {
  const [templates, setTemplates] = useState<LiveTemplate[]>([]);
  const [tplId, setTplId] = useState<string>("");
  const nav = useNavigate();

  useEffect(() => {
    api.get<any>("/sales/quotation-templates/?page_size=100")
      .then((res) => {
        const list = Array.isArray(res) ? res : (res?.results ?? []);
        setTemplates(list.filter((t: LiveTemplate) => t.is_active !== false));
      })
      .catch(() => setTemplates([]));
  }, []);

  const selected = templates.find((t) => String(t.id) === tplId);
  const initial = selected
    ? {
      lines: templateToLines(selected),
      terms: selected.default_terms || defaultTerms,
    }
    : undefined;

  return (
    <>
      <SectionHeader title="Create quotation" description="Prepare an estimate for a customer. Nothing is reserved in stock and no accounting entry is made." />
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-3 text-sm">
        <FileStack className="size-4 text-accent" /> Start from template:
        {templates.length > 0 ? (
          templates.map((t) => (
            <Button key={t.id} size="sm" variant={tplId === String(t.id) ? "default" : "outline"} onClick={() => setTplId(tplId === String(t.id) ? "" : String(t.id))}>
              {t.name}
            </Button>
          ))
        ) : (
          <span className="text-xs text-muted-foreground">
            No saved templates yet — <Link to="/quotations/$section" params={{ section: "templates" }} className="text-accent underline">create one in Quotation templates</Link>.
          </span>
        )}
      </div>
      <DocumentEditor key={tplId || "blank"} mode="quotation" initial={initial} onSaved={() => nav({ to: "/quotations/$section", params: { section: "list" } })} />
    </>
  );
}

export function QuoteTemplates() {
  const [templates, setTemplates] = useState<LiveTemplate[]>([]);
  const [items, setItems] = useState<CatalogItemOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [usingTpl, setUsingTpl] = useState<LiveTemplate | null>(null);
  const [editingTpl, setEditingTpl] = useState<Partial<LiveTemplate> | null>(null);
  const [deletingTpl, setDeletingTpl] = useState<LiveTemplate | null>(null);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [tplRes, itemRes] = await Promise.all([
        api.get<any>("/sales/quotation-templates/?page_size=100"),
        api.get<any>("/catalog/items/?page_size=100"),
      ]);
      const tplList = Array.isArray(tplRes) ? tplRes : (tplRes?.results ?? []);
      const itemList = Array.isArray(itemRes) ? itemRes : (itemRes?.results ?? []);
      setTemplates(tplList);
      setItems(
        itemList.map((x: any) => ({
          id: x.id,
          code: x.code,
          name: x.name,
          aliases: x.aliases || "",
          unit: x.uom_code || "Nos",
          price: Number(x.selling_price) || 0,
          tax: salesTaxRate(x.default_tax_rate),
        })),
      );
    } catch {
      toast.error("Failed to load quotation templates");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openNewTemplate = () => {
    const first = items[0];
    setEditingTpl({
      name: "",
      description: "",
      default_terms: defaultTerms,
      is_active: true,
      lines: first
        ? [
          {
            item: first.id,
            item_code: first.code,
            item_name: first.name,
            description: "",
            quantity: 1,
            unit_price: first.price,
            discount_percentage: 0,
            tax_rate: first.tax,
          },
        ]
        : [],
    });
  };

  const saveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTpl?.name?.trim()) {
      toast.error("Template name is required");
      return;
    }
    const validLines = (editingTpl.lines || []).filter((l) => l.item && Number(l.quantity) > 0);
    if (validLines.length === 0) {
      toast.error("Add at least one item line to the template");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: editingTpl.name.trim(),
        description: editingTpl.description || "",
        default_terms: editingTpl.default_terms || defaultTerms,
        is_active: editingTpl.is_active !== false,
        lines: validLines.map((l) => ({
          item: l.item,
          description: l.description || "",
          quantity: Number(l.quantity) || 1,
          unit_price: Number(l.unit_price) || 0,
          discount_percentage: Number(l.discount_percentage) || 0,
          tax_rate: salesTaxRate(l.tax_rate),
        })),
      };
      if (editingTpl.id) {
        await api.patch(`/sales/quotation-templates/${editingTpl.id}/`, payload);
        toast.success(`Template "${payload.name}" updated`);
      } else {
        await api.post("/sales/quotation-templates/", payload);
        toast.success(`Template "${payload.name}" created`);
      }
      setEditingTpl(null);
      await loadData();
    } catch (err: any) {
      toast.error(err?.message || "Failed to save template");
    } finally {
      setSaving(false);
    }
  };

  const handleUseTemplate = async (tpl: LiveTemplate) => {
    setUsingTpl(tpl);
    try {
      await api.patch(`/sales/quotation-templates/${tpl.id}/`, {
        usage_count: (tpl.usage_count || 0) + 1,
      });
      await loadData();
    } catch {
      // non-blocking counter update
    }
  };

  return (
    <>
      <SectionHeader
        title="Quotation templates"
        description="Reusable product bundles for common school and business orders."
        actions={
          <Button size="sm" onClick={openNewTemplate}>
            <Plus className="size-4" /> New template
          </Button>
        }
      />
      {loading ? (
        <div className="p-8 text-center text-sm text-muted-foreground">Loading quotation templates...</div>
      ) : templates.length === 0 ? (
        <Panel>
          <EmptyState
            title="No quotation templates yet"
            description="Create reusable product bundles so sales staff can draft quotes in one click."
            action={
              <Button size="sm" onClick={openNewTemplate}>
                <Plus className="size-4" /> Create first template
              </Button>
            }
          />
        </Panel>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {templates.map((t) => (
            <Panel key={t.id} bodyClassName="flex h-full flex-col p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{t.name}</p>
                  <p className="text-[11px] font-mono text-muted-foreground">{t.code}</p>
                </div>
                <div className="flex gap-1">
                  <Button variant="ghost" size="icon" className="size-7" aria-label="Edit template" onClick={() => setEditingTpl(t)}>
                    <Pencil className="size-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" className="size-7 text-destructive" aria-label="Delete template" onClick={() => setDeletingTpl(t)}>
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{t.description || "—"}</p>
              <ul className="mt-3 flex-1 space-y-1 text-sm">
                {(t.lines || []).map((l, idx) => (
                  <li key={l.id ?? idx} className="flex justify-between gap-2">
                    <span className="truncate">{l.item_name || l.description}</span>
                    <span className="shrink-0 tabular text-muted-foreground">₹{Number(l.unit_price).toLocaleString("en-IN")}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex items-center justify-between">
                <span className="text-xs text-muted-foreground">Used {t.usage_count || 0} times</span>
                <Button size="sm" onClick={() => void handleUseTemplate(t)}>
                  Use template
                </Button>
              </div>
            </Panel>
          ))}
        </div>
      )}

      <Dialog open={!!usingTpl} onOpenChange={(o) => !o && setUsingTpl(null)}>
        <DialogContent className="max-h-[90vh] max-w-6xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>New quotation from template</DialogTitle>
            <DialogDescription>{usingTpl?.name}</DialogDescription>
          </DialogHeader>
          {usingTpl ? (
            <DocumentEditor
              key={usingTpl.id}
              mode="quotation"
              initial={{
                lines: templateToLines(usingTpl),
                terms: usingTpl.default_terms || defaultTerms,
              }}
              onSaved={() => setUsingTpl(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={!!editingTpl} onOpenChange={(o) => !o && setEditingTpl(null)}>
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingTpl?.id ? `Edit template ${editingTpl.code}` : "New quotation template"}</DialogTitle>
            <DialogDescription>Bundle items and default terms for quick quotation creation.</DialogDescription>
          </DialogHeader>
          {editingTpl ? (
            <form className="space-y-4" onSubmit={saveTemplate}>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Template name" required>
                  <Input
                    required
                    value={editingTpl.name || ""}
                    onChange={(e) => setEditingTpl({ ...editingTpl, name: e.target.value })}
                    placeholder="e.g. School ID Card Bundle (500 Nos)"
                  />
                </Field>
                <Field label="Description">
                  <Input
                    value={editingTpl.description || ""}
                    onChange={(e) => setEditingTpl({ ...editingTpl, description: e.target.value })}
                    placeholder="Short description shown on template card"
                  />
                </Field>
              </div>
              <Field label="Default terms & conditions">
                <Textarea
                  rows={3}
                  value={editingTpl.default_terms ?? defaultTerms}
                  onChange={(e) => setEditingTpl({ ...editingTpl, default_terms: e.target.value })}
                />
              </Field>
              <div className="max-h-72 overflow-auto rounded-md border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="min-w-52">Product</TableHead>
                      <TableHead className="w-24 text-right">Qty</TableHead>
                      <TableHead className="w-28 text-right">Rate (₹)</TableHead>
                      {company.gstRegistered ? <TableHead className="w-24 text-right">Tax %</TableHead> : null}
                      <TableHead className="w-10" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(editingTpl.lines || []).map((l, idx) => (
                      <TableRow key={idx}>
                        <TableCell>
                          <SearchableSelect
                            value={String(l.item)}
                            onValueChange={(v) => {
                              const picked = items.find((it) => String(it.id) === v);
                              const next = [...(editingTpl.lines || [])];
                              next[idx] = {
                                ...l,
                                item: Number(v),
                                item_code: picked?.code || "",
                                item_name: picked?.name || "",
                                unit_price: picked?.price ?? l.unit_price,
                                tax_rate: picked?.tax ?? l.tax_rate,
                              };
                              setEditingTpl({ ...editingTpl, lines: next });
                            }}
                            placeholder="Choose item"
                            searchPlaceholder="Search product name, alias, or code..."
                            className="h-8"
                            options={items.map((it) => ({
                              value: String(it.id),
                              label: it.name,
                              description: [it.code, it.aliases].filter(Boolean).join(" · "),
                              keywords: [it.code, it.aliases || ""].filter(Boolean),
                            }))}
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            min={1}
                            step="any"
                            className="h-8 text-right"
                            value={l.quantity}
                            onChange={(e) => {
                              const next = [...(editingTpl.lines || [])];
                              next[idx] = { ...l, quantity: Number(e.target.value) };
                              setEditingTpl({ ...editingTpl, lines: next });
                            }}
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            min={0}
                            step="any"
                            className="h-8 text-right"
                            value={l.unit_price}
                            onChange={(e) => {
                              const next = [...(editingTpl.lines || [])];
                              next[idx] = { ...l, unit_price: Number(e.target.value) };
                              setEditingTpl({ ...editingTpl, lines: next });
                            }}
                          />
                        </TableCell>
                        {company.gstRegistered ? (
                        <TableCell>
                          <Input
                            type="number"
                            min={0}
                            step="any"
                            className="h-8 text-right"
                            value={l.tax_rate}
                            onChange={(e) => {
                              const next = [...(editingTpl.lines || [])];
                              next[idx] = { ...l, tax_rate: Number(e.target.value) };
                              setEditingTpl({ ...editingTpl, lines: next });
                            }}
                          />
                        </TableCell>
                        ) : null}
                        <TableCell>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-8"
                            onClick={() =>
                              setEditingTpl({
                                ...editingTpl,
                                lines: (editingTpl.lines || []).filter((_, j) => j !== idx),
                              })
                            }
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const first = items[0];
                  if (!first) {
                    toast.error("Add products in Inventory > Products first");
                    return;
                  }
                  setEditingTpl({
                    ...editingTpl,
                    lines: [
                      ...(editingTpl.lines || []),
                      {
                        item: first.id,
                        item_code: first.code,
                        item_name: first.name,
                        description: "",
                        quantity: 1,
                        unit_price: first.price,
                        discount_percentage: 0,
                        tax_rate: first.tax,
                      },
                    ],
                  });
                }}
              >
                <Plus className="size-4" /> Add item line
              </Button>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditingTpl(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? "Saving..." : editingTpl.id ? "Save template" : "Create template"}
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deletingTpl} onOpenChange={(o) => !o && setDeletingTpl(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete template {deletingTpl?.name}?</AlertDialogTitle>
            <AlertDialogDescription>Existing quotations already created from this template will not be affected.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (!deletingTpl) return;
                try {
                  await api.delete(`/sales/quotation-templates/${deletingTpl.id}/`);
                  toast.success(`Deleted template "${deletingTpl.name}"`);
                  setDeletingTpl(null);
                  await loadData();
                } catch (err: any) {
                  toast.error(err?.message || "Failed to delete template");
                }
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function QuotePriceHistory() {
  const [rows, setRows] = useState<any[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);

  const loadHistory = useCallback((q = "") => {
    setLoading(true);
    api.get<any>(`/sales/quotations/price-history/${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`)
      .then((res) => {
        const list = Array.isArray(res) ? res : (res?.results ?? []);
        setRows(list);
      })
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadHistory("");
  }, [loadHistory]);

  return (
    <>
      <SectionHeader
        title="Quotation price history"
        description="Search past quoted prices by customer or product so you always quote consistent rates."
        actions={<ExportButtons filenamePrefix="quotation_price_history" moduleName="Quotations" />}
      />
      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-60 max-w-md">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              loadHistory(e.target.value);
            }}
            placeholder="Filter by customer, product, or quotation code..."
            className="h-9 pl-8"
          />
        </div>
      </div>
      <Panel title="Quoted rates history" description={loading ? "Loading..." : `${rows.length} record(s)`} bodyClassName="p-0">
        {rows.length === 0 ? (
          <div className="p-5">
            <EmptyState title="No quoted prices found" description="Create a quotation to start building customer item rate history." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Quotation</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Product</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Quoted Rate (₹)</TableHead>
                  <TableHead className="text-right">Disc %</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r, idx) => (
                  <TableRow key={`${r.quotation_code}-${r.item_code}-${idx}`}>
                    <TableCell className="text-muted-foreground">{r.quotation_date}</TableCell>
                    <TableCell>
                      <Link to="/quotations/view/$id" params={{ id: r.quotation_code }} className="font-medium text-accent hover:underline">
                        {r.quotation_code}
                      </Link>
                    </TableCell>
                    <TableCell>{r.customer_name}</TableCell>
                    <TableCell>
                      <span className="font-medium">{r.item_name}</span>
                      <span className="ml-1.5 text-xs text-muted-foreground">({r.item_code})</span>
                    </TableCell>
                    <TableCell className="text-right tabular">{r.quantity}</TableCell>
                    <TableCell className="text-right font-semibold tabular">{inr(Number(r.unit_price) || 0)}</TableCell>
                    <TableCell className="text-right tabular">{Number(r.discount_percentage) || 0}%</TableCell>
                    <TableCell><QuoteBadge s={(r.status || "Draft") as QuoteStatus} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Panel>
    </>
  );
}

export function QuoteDetail({ id }: { id: string }) {
  const [qData, setQData] = useState<LiveQuotation | null>(null);
  const [quoteAttachments, setQuoteAttachments] = useState<Attachment[]>([]);
  const [uploadingAtt, setUploadingAtt] = useState(false);
  const [loading, setLoading] = useState(true);
  const [paperSize, setPaperSize] = useState<PaperSize>("A4");
  const [meetingOpen, setMeetingOpen] = useState(false);
  const [meetingDate, setMeetingDate] = useState(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  const [meetingTime, setMeetingTime] = useState("10:30");
  const [meetingContact, setMeetingContact] = useState("");
  const [meetingPhone, setMeetingPhone] = useState("");
  const [meetingNote, setMeetingNote] = useState("");
  const [savingMeeting, setSavingMeeting] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<any>(`/sales/quotations/${id}/`);
      const mapped = mapQuotation(res);
      setQData(mapped);
      try {
        const [attRes, docRes] = await Promise.all([
          api.get<any>(`/sales/attachments/?quotation=${res.id}&page_size=100`).catch(() => []),
          api.get<any>(`/documents/?record=${encodeURIComponent(mapped.id)}&page_size=100`).catch(() => []),
        ]);
        const attList = Array.isArray(attRes) ? attRes : (attRes?.results ?? []);
        const docList = Array.isArray(docRes) ? docRes : (docRes?.results ?? []);
        const docUrlByName = new Map<string, string>();
        for (const d of docList) {
          if (d?.name && d?.file) {
            const url = resolveMediaUrl(d.file);
            if (url) docUrlByName.set(String(d.name), url);
          }
        }
        setQuoteAttachments(
          attList.map((x: any) => ({
            id: String(x.id),
            name: x.name,
            type: (x.file_type || "PDF") as Attachment["type"],
            size: x.file_size || "—",
            uploaded: x.created_at ? new Date(x.created_at).toLocaleDateString() : "—",
            by: x.uploaded_by || currentUser.name,
            record: x.record_ref || mapped.id,
            category: x.category || "Quotation",
            customer: x.customer_name || mapped.customer,
            fileUrl: docUrlByName.get(String(x.name)),
          })),
        );
      } catch {
        setQuoteAttachments([]);
      }
    } catch {
      setQData(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  const a = useQuoteActions(() => {
    void loadDetail();
  });

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  if (loading) {
    return <div className="p-8 text-center text-sm text-muted-foreground">Loading quotation...</div>;
  }
  const q = qData;
  if (!q) {
    return (
      <EmptyState
        title="Quotation not found"
        description={`No quotation ${id}.`}
        action={
          <Button asChild variant="outline">
            <Link to="/quotations/$section" params={{ section: "list" }}>
              Back to quotations
            </Link>
          </Button>
        }
      />
    );
  }

  const formatTimestamp = (isoTs?: string, fallbackDate?: string) => {
    if (!isoTs) return fallbackDate || "—";
    const d = new Date(isoTs);
    return Number.isNaN(d.getTime()) ? (fallbackDate || "—") : d.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
  };

  const hist = [
    { id: "1", kind: "Quotation", when: formatTimestamp(q.createdAt, q.date), text: `${q.id} created`, by: q.owner },
    ...(q.status !== "Draft"
      ? [{ id: "2", kind: "Email", when: formatTimestamp(q.updatedAt, q.date), text: `Shared with ${q.customerEmail || q.customer}`, by: q.owner }]
      : []),
    ...(["Accepted", "Converted"].includes(q.status)
      ? [{ id: "3", kind: "Call", when: formatTimestamp(q.updatedAt, q.date), text: `${q.customer} confirmed acceptance`, by: q.owner }]
      : []),
    ...(q.status === "Converted" && q.convertedTo
      ? [{ id: "4", kind: "Sale", when: formatTimestamp(q.updatedAt, q.date), text: `Converted to ${q.convertedTo}`, by: q.owner }]
      : []),
    ...(q.status === "Rejected"
      ? [{ id: "5", kind: "Note", when: formatTimestamp(q.updatedAt, q.date), text: "Quotation marked Rejected", by: q.owner }]
      : []),
  ].reverse();

  const handleUploadAttachments = async (files: FileList) => {
    if (!q.backendId) return;
    setUploadingAtt(true);
    try {
      await uploadSalesFiles(Array.from(files), {
        category: "Quotation",
        recordRef: q.id,
        customerId: q.customerBackendId || null,
        quotationId: q.backendId,
        customerName: q.customer,
      });
      toast.success(`Attached ${files.length} file(s) to ${q.id}`);
      await loadDetail();
    } catch (err: any) {
      toast.error(err?.message || "Failed to save attachment");
    } finally {
      setUploadingAtt(false);
    }
  };

  const handleScheduleMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meetingDate || !q.customer) return;
    const contactName = meetingContact.trim() || q.customer;
    const phone = (meetingPhone.trim() || q.customerPhone || "").trim();
    if (!phone) {
      toast.error("Contact phone number is required");
      return;
    }
    setSavingMeeting(true);
    try {
      await api.post("/sales/follow-ups/", {
        customer: q.customer,
        quotation: q.backendId || null,
        contact: contactName,
        contact_phone: phone,
        follow_up_type: "Meeting",
        scheduled_date: meetingDate,
        scheduled_time: meetingTime ? `${meetingTime}:00` : null,
        notes: meetingNote.trim() || `Follow-up meeting for quotation ${q.id}`,
        status: "Scheduled",
      });
      toast.success(`Meeting scheduled for ${meetingDate}${meetingTime ? ` at ${meetingTime}` : ""}`);
      setMeetingOpen(false);
      setMeetingNote("");
    } catch (err: any) {
      toast.error(err?.message || "Failed to schedule meeting");
    } finally {
      setSavingMeeting(false);
    }
  };

  const handleDeleteAttachment = async (attId: string) => {
    try {
      await api.delete(`/sales/attachments/${attId}/`);
      toast.success("Attachment removed");
      await loadDetail();
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete attachment");
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/quotations/$section" params={{ section: "list" }} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-3" /> Quotations
          </Link>
          <h1 className="mt-1 flex items-center gap-3 text-xl font-semibold sm:text-2xl">
            {q.id} <QuoteBadge s={q.status} />
          </h1>
          <p className="text-sm text-muted-foreground">
            {q.customer} · valid till {q.validTill}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-border bg-muted/40 p-0.5 text-xs">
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
          <Button variant="outline" size="sm" onClick={() => a.setPreview(q)}>
            <Eye className="size-4" /> Preview
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              printDocumentSheet({
                title: "QUOTATION",
                number: q.id,
                date: q.date,
                partyName: q.customer,
                partyAddress: q.customerAddress || "",
                partyGstin: q.customerGstin || "",
                lines: q.lines,
                paper: paperSize,
                attachments: quoteAttachments,
                extraMeta: [["Valid Till", q.validTill], ["Status", q.status]],
              })
            }
          >
            <Printer className="size-4" /> Print ({paperSize})
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void downloadAuthedFile(`/sales/quotations/${q.backendId || q.id}/pdf/?paper=${paperSize.toLowerCase()}`, `${q.id}_${paperSize}.pdf`, `Downloading ${q.id} (${paperSize}) PDF...`)}
          >
            <Download className="size-4" /> PDF ({paperSize})
          </Button>
          <Button variant="outline" size="sm" onClick={() => setMeetingOpen(true)}>
            <CalendarPlus className="size-4" /> Schedule Meeting
          </Button>
          {q.status !== "Converted" ? (
            <Button variant="outline" size="sm" onClick={() => a.setEditing(q)}>
              <Pencil className="size-4" /> Edit
            </Button>
          ) : null}
          {q.status === "Draft" || q.status === "Sent" ? (
            <Button variant="outline" size="sm" onClick={() => void a.sendEmail(q)}>
              <Send className="size-4" /> Email
            </Button>
          ) : null}
          {q.status === "Draft" || q.status === "Sent" ? (
            <Button variant="outline" size="sm" onClick={() => void a.updateStatus(q, "Accepted")}>
              <Check className="size-4" /> Accept
            </Button>
          ) : null}
          {q.status === "Sent" || q.status === "Accepted" ? (
            <Button variant="outline" size="sm" onClick={() => void a.updateStatus(q, "Rejected")}>
              <X className="size-4" /> Reject
            </Button>
          ) : null}
          <Button variant="outline" size="sm" onClick={() => void a.duplicate(q)}>
            <Copy className="size-4" /> Duplicate
          </Button>
          {q.status === "Accepted" || q.status === "Sent" ? (
            <>
              <Button variant="outline" size="sm" onClick={() => a.convertToOrder(q)}>
                <ShoppingCart className="size-4" /> To Order
              </Button>
              <Button size="sm" onClick={() => a.convert(q)}>
                <ArrowRightLeft className="size-4" /> To Invoice
              </Button>
            </>
          ) : null}
          {q.status === "Converted" && q.convertedTo ? (
            <Button size="sm" variant="secondary" disabled>
              Converted to {q.convertedTo}
            </Button>
          ) : null}
        </div>
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <DocumentSheet
            title="QUOTATION"
            number={q.id}
            date={q.date}
            customerId={q.customerId}
            customerInfo={{
              name: q.customer,
              address: q.customerAddress || "—",
              gstin: q.customerGstin || "Unregistered",
            }}
            lines={q.lines}
            attachments={quoteAttachments}
            extra={
              <div className="sm:text-right">
                <p className="text-xs text-muted-foreground">Validity</p>
                <p>Valid till {q.validTill}</p>
                <p>Prepared by {q.owner}</p>
              </div>
            }
          />
          <div className="grid gap-4 md:grid-cols-2">
            <Panel title="Notes">
              <p className="text-sm text-muted-foreground">{q.notes || "No notes."}</p>
            </Panel>
            <Panel title="Terms & conditions">
              <p className="whitespace-pre-line text-sm text-muted-foreground">{q.terms}</p>
            </Panel>
          </div>
          <AttachmentPanel items={quoteAttachments} compact uploading={uploadingAtt} onUpload={handleUploadAttachments} onDelete={handleDeleteAttachment} />
        </div>
        <div className="space-y-4">
          <Panel title="Customer">
            <Link to="/crm/customer/$id" params={{ id: q.customerId }} className="font-medium hover:text-accent">
              {q.customer}
            </Link>
            <p className="text-sm text-muted-foreground">{q.customerEmail || q.customerAddress || "—"}</p>
          </Panel>
          <Panel title="History">
            <Timeline items={hist} />
          </Panel>
        </div>
      </div>
      {a.dialogs}
      <Dialog open={meetingOpen} onOpenChange={setMeetingOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Schedule follow-up meeting</DialogTitle>
            <DialogDescription>Set a reminder for {q.customer} regarding {q.id}.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleScheduleMeeting} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Contact person" required>
                <Input value={meetingContact} onChange={(e) => setMeetingContact(e.target.value)} placeholder={q.customer} className="h-9" />
              </Field>
              <Field label="Phone number" required>
                <Input value={meetingPhone || q.customerPhone || ""} onChange={(e) => setMeetingPhone(e.target.value)} placeholder="+91 98460 00000" required className="h-9" />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Meeting date" required>
                <Input type="date" value={meetingDate} onChange={(e) => setMeetingDate(e.target.value)} required className="h-9" />
              </Field>
              <Field label="Time">
                <Input type="time" value={meetingTime} onChange={(e) => setMeetingTime(e.target.value)} className="h-9" />
              </Field>
            </div>
            <Field label="Meeting notes / agenda">
              <Textarea rows={3} value={meetingNote} onChange={(e) => setMeetingNote(e.target.value)} placeholder={`Review quotation ${q.id} with customer`} />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setMeetingOpen(false)} disabled={savingMeeting}>Cancel</Button>
              <Button type="submit" disabled={savingMeeting}>{savingMeeting ? "Scheduling..." : "Save meeting"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
