import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowUpRight, ClipboardList, Factory, NotebookPen, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";
import { useCan } from "@/lib/access";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge } from "@/components/erp/primitives";
import { inr } from "@/lib/format";

export type TrackerRow = {
  uid: string;
  kind: "sales_order" | "production_order";
  id: number;
  code: string;
  customer_name: string;
  date: string;
  due_date: string;
  total_amount: number;
  status: string;
  has_handover_doc: boolean;
  latest_handover: { stage: string; author_name: string; created_at: string | null } | null;
  linked_production: { id: number; code: string; status: string; product_name: string }[];
  can_edit: boolean;
  route: string;
  allowed_statuses: string[];
};

export function OrderTrackerTrigger({ variant = "header" }: { variant?: "header" | "dashboard" }) {
  const canSales = useCan("View", "Sales");
  const canMfg = useCan("View", "Manufacturing");
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<TrackerRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState("");
  const [statusTab, setStatusTab] = useState("all");
  const [updatingUid, setUpdatingUid] = useState<string | null>(null);
  const nav = useNavigate();

  const visible = canSales || canMfg;

  const fetchTracker = () => {
    if (!visible) return;
    setLoading(true);
    api.get<{ results: TrackerRow[] }>("/dashboard/order-tracker/")
      .then((res) => {
        setRows(res?.results || []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (visible) fetchTracker();
  }, [visible]);

  useEffect(() => {
    if (open && visible) fetchTracker();
  }, [open]);

  const activeCount = useMemo(
    () => rows.filter((r) => !["Delivered", "Invoiced", "Completed", "Cancelled"].includes(r.status)).length,
    [rows],
  );

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusTab !== "all" && r.status !== statusTab) return false;
      if (!query) return true;
      return (
        r.code.toLowerCase().includes(query) ||
        r.customer_name.toLowerCase().includes(query) ||
        r.linked_production.some((p) => p.code.toLowerCase().includes(query) || p.product_name.toLowerCase().includes(query))
      );
    });
  }, [rows, q, statusTab]);

  const handleStatusChange = async (row: TrackerRow, nextStatus: string) => {
    if (nextStatus === row.status) return;
    setUpdatingUid(row.uid);
    try {
      await api.post("/dashboard/order-tracker/update-status/", {
        kind: row.kind,
        id: row.id,
        status: nextStatus,
      });
      toast.success(`${row.code} moved to ${nextStatus}`);
      fetchTracker();
    } catch (err: any) {
      toast.error(err?.error?.message || err?.message || "Failed to update order status");
    } finally {
      setUpdatingUid(null);
    }
  };

  const openOrderPage = (row: TrackerRow) => {
    setOpen(false);
    if (row.kind === "sales_order") {
      nav({ to: "/sales/$section", params: { section: "orders" } });
    } else {
      nav({ to: "/manufacturing/$section", params: { section: "orders" } });
    }
  };

  if (!visible) return null;

  const statusTabs = ["all", "Confirmed", "In production", "Planned", "In Production", "Ready to dispatch", "Delivered", "Completed"];
  const presentTabs = statusTabs.filter((t) => t === "all" || rows.some((r) => r.status === t));

  return (
    <>
      <Button
        size="sm"
        variant={variant === "dashboard" ? "outline" : "outline"}
        onClick={() => setOpen(true)}
        className="gap-1.5"
        title="View & update live status of all Sales & Production orders"
      >
        <ClipboardList className="size-4 text-accent" />
        <span className={variant === "header" ? "hidden md:inline" : ""}>Order tracker</span>
        <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[11px] font-semibold text-primary tabular">
          {activeCount}
        </span>
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-hidden flex flex-col">
          <DialogHeader>
            <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
              <div>
                <DialogTitle className="flex items-center gap-2">
                  <ClipboardList className="size-5 text-accent" />
                  Live Order Status Tracker
                </DialogTitle>
                <DialogDescription>
                  Track where every customer &amp; production order stands, update stages, or jump directly to the order page.
                </DialogDescription>
              </div>
              <Button size="sm" variant="outline" onClick={fetchTracker} disabled={loading}>
                <RefreshCw className={cn("mr-1 size-3.5", loading && "animate-spin")} />
                Refresh
              </Button>
            </div>
          </DialogHeader>

          <div className="space-y-3 border-b border-border pb-3">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search order code (SO- / PRD-), school/customer name, or product..."
                className="h-9 pl-8"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {presentTabs.map((tab) => {
                const count = tab === "all" ? rows.length : rows.filter((r) => r.status === tab).length;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setStatusTab(tab)}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                      statusTab === tab
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {tab === "all" ? "All orders" : tab} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 space-y-2.5 overflow-y-auto pr-1">
            {filtered.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                {loading ? "Loading live orders..." : "No matching active orders found."}
              </div>
            ) : (
              filtered.map((row) => (
                <div
                  key={row.uid}
                  className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openOrderPage(row)}
                        className="inline-flex items-center gap-1 font-mono text-sm font-semibold text-accent hover:underline"
                        title="Open this order page"
                      >
                        {row.code}
                        <ArrowUpRight className="size-3.5" />
                      </button>
                      <StatusBadge status={row.status} />
                      <span className="text-sm font-medium text-foreground">{row.customer_name}</span>
                      <span className="text-xs text-muted-foreground">
                        · {row.kind === "sales_order" ? inr(row.total_amount) : `${row.total_amount} units`}
                        {row.due_date ? ` · Due ${row.due_date}` : ` · ${row.date}`}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      {row.linked_production.map((po) => (
                        <span key={po.id} className="inline-flex items-center gap-1 rounded bg-muted px-2 py-0.5 font-medium text-foreground">
                          <Factory className="size-3 text-accent" />
                          {po.code}: {po.status}
                        </span>
                      ))}
                      {row.has_handover_doc || row.latest_handover ? (
                        <span className="inline-flex items-center gap-1 rounded bg-blue-500/10 px-2 py-0.5 text-blue-700 dark:text-blue-300">
                          <NotebookPen className="size-3" />
                          {row.latest_handover
                            ? `${row.latest_handover.stage} note by ${row.latest_handover.author_name}`
                            : "Master spec documented"}
                        </span>
                      ) : (
                        <span className="text-[11px] italic text-muted-foreground/80">No handover notes yet</span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {row.can_edit && row.allowed_statuses.length > 1 ? (
                      <Select
                        value={row.status}
                        disabled={updatingUid === row.uid}
                        onValueChange={(val) => void handleStatusChange(row, val)}
                      >
                        <SelectTrigger className="h-8 w-44 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {row.allowed_statuses.map((s) => (
                            <SelectItem key={s} value={s} disabled={row.kind === "production_order" && s === "Completed"}>
                              {row.kind === "production_order" && s === "Completed" ? "Complete via Orders page" : s}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : null}
                    <Button size="sm" variant="outline" onClick={() => openOrderPage(row)}>
                      Open
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
