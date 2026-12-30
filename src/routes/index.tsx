import { AppLink } from "@/components/erp/AppLink";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowDownRight, ArrowUpRight, BellRing, Check, Download, Plus, TriangleAlert } from "lucide-react";
import { api } from "@/lib/api";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart,
  ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis,
} from "recharts";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader, Panel, StatusBadge } from "@/components/erp/primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { inr } from "@/lib/format";
import { downloadTabularExport } from "@/lib/download";
import { APP_TITLE } from "@/config/company";
import { CalendarCheck, ClipboardCheck, ReceiptText, UsersRound } from "lucide-react";
import { appealsStore, useStoreValue } from "@/data/self-attendance";
import { companyConfig as company } from "@/config/company";
import { DashboardAttendanceWidget } from "@/components/dashboard/AttendanceWidget";
import { OrderTrackerTrigger } from "@/components/erp/OrderTrackerDrawer";
import { fetchNotifications } from "@/components/admin/center-sections";
import { useCan } from "@/lib/access";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: `Dashboard — ${APP_TITLE}` },
      { name: "description", content: "Sales, purchases, receivables, payables, cash, bank and profit for Zamirzac Solutions in one ERP dashboard." },
      { property: "og:title", content: `Dashboard — ${APP_TITLE}` },
      { property: "og:description", content: "Sales, purchases, receivables, payables, cash, bank and profit in one ERP dashboard." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Dashboard,
});

type Period = "today" | "week" | "month" | "last_month" | "month_pick" | "year" | "custom";
const periodLabel: Record<Period, string> = {
  today: "Today",
  week: "This week",
  month: "This month",
  last_month: "Last month",
  month_pick: "Select month",
  year: "This year",
  custom: "Custom",
};

interface DashboardSummary {
  period: string;
  totals: {
    sales: number;
    purchase: number;
    purchases?: number;
    receivables: number;
    payables: number;
    cash_balance: number;
    bank_balance: number;
    profit: number;
    net_profit?: number;
  };
  recent_sales: Array<{
    id: string;
    party: string;
    date: string;
    total: number;
    status: string;
  }>;
  recent_purchases: Array<{
    id: string;
    party: string;
    date: string;
    total: number;
    status: string;
  }>;
  low_stock: Array<{
    sku: string;
    item: string;
    qty: number;
    reorder: number;
    warehouse: string;
  }>;
  due_followups?: Array<{
    id: string;
    backend_id: number;
    customer: string;
    contact: string;
    contact_phone: string;
    type: string;
    date: string;
    time: string;
    assigned: string;
    notes: string;
    status: string;
    is_overdue: boolean;
  }>;
  series: Array<{
    label: string;
    sales: number;
    purchase: number;
    revenue: number;
    expenses: number;
    profit: number;
    receivable: number;
    payable: number;
  }>;
  outstanding_invoices?: Array<{
    id: string;
    party: string;
    place: string;
    due: number;
    days: number;
  }>;
  recent_payments?: Array<{
    id: string;
    party: string;
    mode: string;
    amount: number;
    status: string;
  }>;
  activities?: Array<{
    who: string;
    what: string;
    when: string;
  }>;
}

const compact = (n: number) => (Math.abs(n) >= 100000 ? `₹${(n / 100000).toFixed(1)}L` : `₹${Math.round(n / 1000)}k`);
const tip = { borderRadius: 8, border: "1px solid var(--color-border)", fontSize: 12 };
const axis = { tickLine: false, axisLine: false, fontSize: 12 } as const;

function Dashboard() {
  const [period, setPeriod] = useState<Period>("month");
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [fromDate, setFromDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
  });
  const [toDate, setToDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [liveData, setLiveData] = useState<DashboardSummary | null>(null);

  const canViewAccounting = useCan("View", "Accounting");
  const canViewSales = useCan("View", "Sales");
  const canViewPurchase = useCan("View", "Purchase");
  const canViewInventory = useCan("View", "Inventory");
  const canViewCrm = useCan("View", "CRM");
  const canViewFinance = canViewAccounting || canViewSales;
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const params: Record<string, string> = { period };
    if (period === "month_pick") {
      params["period"] = "month";
      params["month"] = selectedMonth;
    } else if (period === "custom") {
      params["from_date"] = fromDate;
      params["to_date"] = toDate;
    }
    api.get<DashboardSummary>("/dashboard/summary/", params)
      .then((res) => {
        if (!cancelled && res) {
          setLiveData(res);
        }
      })
      .catch((err) => {
        console.debug("Dashboard summary live fetch fallback:", err);
      });
    return () => {
      cancelled = true;
    };
  }, [period, selectedMonth, fromDate, toDate, reloadTick]);

  const dueFollowUps = useMemo(() => {
    const raw = liveData?.due_followups ?? [];
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const nowHHMM = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    return raw.map((fu) => {
      const overdueNow = fu.is_overdue || fu.date < todayIso || (fu.date === todayIso && (!fu.time || fu.time <= nowHHMM));
      return { ...fu, overdueNow };
    });
  }, [liveData?.due_followups]);
  const dueNowCount = dueFollowUps.filter((f) => f.overdueNow).length;

  const markFollowUpDone = async (id: string, customer: string) => {
    try {
      await api.patch(`/sales/follow-ups/${id}/mark-complete/`, {});
      toast.success(`Follow-up for ${customer} completed`);
      setReloadTick((t) => t + 1);
      void fetchNotifications(true, true);
    } catch (err: any) {
      toast.error(err?.message || "Failed to mark follow-up complete");
    }
  };

  const activePeriodHint =
    period === "month_pick"
      ? selectedMonth
      : period === "custom"
      ? `${fromDate} to ${toDate}`
      : periodLabel[period];

  const data = (liveData?.series && liveData.series.length > 0) ? liveData.series : [];

  const totals = {
    sales: liveData?.totals?.sales ?? 0,
    purchase: liveData?.totals?.purchase ?? liveData?.totals?.purchases ?? 0,
    profit: liveData?.totals?.profit ?? liveData?.totals?.net_profit ?? 0,
  };

  const kpis = [
    {
      label: "Total Sales",
      value: totals.sales,
      delta: 0,
      to: canViewSales ? ("/sales/$section" as const) : null,
      params: { section: "invoices" },
    },
    {
      label: "Total Purchases",
      value: totals.purchase,
      delta: 0,
      to: canViewPurchase ? ("/purchase/$section" as const) : null,
      params: { section: "bills" },
    },
    {
      label: "Receivables",
      value: liveData?.totals?.receivables ?? 0,
      delta: 0,
      hint: "Customer balance",
      to: canViewAccounting ? ("/accounting/$section" as const) : canViewSales ? ("/sales/$section" as const) : null,
      params: canViewAccounting ? { section: "customer-ledger" } : { section: "invoices" },
    },
    {
      label: "Payables",
      value: liveData?.totals?.payables ?? 0,
      delta: 0,
      hint: "Supplier dues",
      to: canViewAccounting ? ("/accounting/$section" as const) : canViewPurchase ? ("/purchase/$section" as const) : null,
      params: canViewAccounting ? { section: "supplier-ledger" } : { section: "bills" },
    },
    {
      label: "Cash Balance",
      value: liveData?.totals?.cash_balance ?? 0,
      delta: 0,
      hint: "Cash accounts",
      to: canViewAccounting ? ("/accounting/$section" as const) : null,
      params: { section: "cash-bank" },
    },
    {
      label: "Bank Balance",
      value: liveData?.totals?.bank_balance ?? 0,
      delta: 0,
      hint: "Bank accounts",
      to: canViewAccounting ? ("/accounting/$section" as const) : null,
      params: { section: "cash-bank" },
    },
    {
      label: "Net Profit",
      value: totals.profit,
      delta: 0,
      to: canViewAccounting ? ("/accounting/$section" as const) : null,
      params: { section: "profit-loss" },
    },
  ];

  return (
    <AppShell title="Dashboard" breadcrumbs={["Dashboard"]}>
      <PageHeader
        title="Business overview"
        description={`${company.name}, ${company.city} · Live operations · ${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <OrderTrackerTrigger variant="dashboard" />
            {(canViewCrm || canViewSales) && dueFollowUps.length > 0 && (
              <Link
                to="/crm/$section"
                params={{ section: "follow-ups" }}
                className={
                  dueNowCount > 0
                    ? "inline-flex items-center gap-1.5 rounded-md border border-amber-600 bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition-opacity hover:opacity-90"
                    : "inline-flex items-center gap-1.5 rounded-md border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/15"
                }
              >
                <BellRing className="size-3.5" />
                {dueNowCount > 0 ? `Follow-ups Due (${dueNowCount})` : `Today's Follow-ups (${dueFollowUps.length})`}
              </Link>
            )}
            {(canViewInventory || canViewFinance) && (liveData?.low_stock ?? []).length > 0 && (
              <Link
                to="/inventory/$section"
                params={{ section: "low-stock" }}
                className="inline-flex items-center gap-1.5 rounded-md border border-destructive bg-destructive px-3 py-1.5 text-xs font-semibold text-destructive-foreground shadow-sm transition-opacity hover:opacity-90"
              >
                <TriangleAlert className="size-3.5" />
                Low Stock Alert ({(liveData?.low_stock ?? []).length})
              </Link>
            )}
            {canViewFinance ? (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    void downloadTabularExport({
                      module: "Reports",
                      format: "pdf",
                      title: "Business Overview Summary",
                      subtitle: `${company.name} · ${activePeriodHint}`,
                      headers: ["Metric", "Amount", "Context"],
                      rows: kpis.map((item) => [item.label, inr(item.value), item.hint || "Live ERP"]),
                      filename: `business_overview_${new Date().toISOString().slice(0, 10)}`,
                    })
                  }
                >
                  <Download className="size-4" /> Download PDF
                </Button>
                <Button size="sm" asChild><Link to="/sales/$section" params={{ section: "new-invoice" }}><Plus className="size-4" /> New invoice</Link></Button>
              </>
            ) : (
              <Button size="sm" asChild><Link to="/attendance/$section" params={{ section: "mark" }}><CalendarCheck className="size-4" /> Mark attendance</Link></Button>
            )}
          </div>
        }
      />

      <MobileQuickActions />

      <DashboardAttendanceWidget />

      {(canViewCrm || canViewSales) && dueFollowUps.length > 0 ? (
        <Panel
          title="Scheduled & Due Follow-ups"
          description="Meetings, calls and client reminders scheduled for today or overdue"
          className={dueNowCount > 0 ? "border-amber-500/60 bg-amber-500/[0.04]" : "border-primary/30 bg-primary/[0.02]"}
          actions={
            <Link to="/crm/$section" params={{ section: "follow-ups" }} className="text-xs font-medium text-primary hover:underline">
              Open CRM Follow-ups
            </Link>
          }
        >
          <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
            {dueFollowUps.slice(0, 6).map((fu) => (
              <div
                key={fu.id}
                className={
                  fu.overdueNow
                    ? "flex items-start justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/[0.04] p-3"
                    : "flex items-start justify-between gap-2 rounded-lg border border-border bg-card p-3"
                }
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-sm font-semibold">{fu.customer}</span>
                    <StatusBadge
                      status={fu.overdueNow ? "overdue" : "info"}
                      label={fu.overdueNow ? "Due / Overdue" : `Today ${fu.time || ""}`.trim()}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {fu.type} · {fu.contact || "Contact"}{fu.contact_phone ? ` (${fu.contact_phone})` : ""} · {fu.date}{fu.time ? ` ${fu.time}` : ""}
                  </p>
                  {fu.notes ? <p className="line-clamp-2 text-xs text-foreground/80">{fu.notes}</p> : null}
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 shrink-0 px-2 text-xs"
                  onClick={() => void markFollowUpDone(fu.id, fu.customer)}
                >
                  <Check className="mr-1 size-3" /> Done
                </Button>
              </div>
            ))}
          </div>
        </Panel>
      ) : null}

      {canViewFinance && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <ToggleGroup type="single" value={period} onValueChange={(v) => v && setPeriod(v as Period)} variant="outline" size="sm" className="w-full flex-wrap justify-start sm:w-auto">
              {(Object.keys(periodLabel) as Period[]).map((p) => <ToggleGroupItem key={p} value={p} className="px-2.5 sm:px-3">{periodLabel[p]}</ToggleGroupItem>)}
            </ToggleGroup>
            {period === "month_pick" ? (
              <Input
                type="month"
                value={selectedMonth}
                onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
                className="h-8 w-full sm:w-44"
                aria-label="Select month"
              />
            ) : null}
            {period === "custom" ? (
              <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                <Input type="date" value={fromDate} onChange={(e) => e.target.value && setFromDate(e.target.value)} className="h-8 min-w-0 flex-1 sm:w-38 sm:flex-none" aria-label="From date" />
                <span className="text-xs text-muted-foreground">to</span>
                <Input type="date" value={toDate} onChange={(e) => e.target.value && setToDate(e.target.value)} className="h-8 min-w-0 flex-1 sm:w-38 sm:flex-none" aria-label="To date" />
              </div>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-7">
            {kpis.map((k) => {
              const up = k.delta >= 0;
              const card = (
                <Panel
                  bodyClassName="p-4"
                  className={k.to ? "h-full transition-colors hover:border-primary/40 hover:bg-muted/20" : "h-full"}
                >
                  <div className="flex items-center justify-between gap-1">
                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{k.label}</p>
                    {k.to ? <ArrowUpRight className="size-3.5 text-muted-foreground/70" /> : null}
                  </div>
                  <p className="mt-2 text-lg font-semibold tabular text-foreground">{inr(k.value)}</p>
                  <div className="mt-1.5 flex items-center justify-between text-xs">
                    <span className={up ? "inline-flex items-center gap-1 font-medium text-success" : "inline-flex items-center gap-1 font-medium text-destructive"}>
                      {up ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}{Math.abs(k.delta)}%
                    </span>
                    <span className="text-muted-foreground">{k.hint ?? activePeriodHint}</span>
                  </div>
                </Panel>
              );
              return k.to ? (
                <Link key={k.label} to={k.to} params={k.params as any} className="block rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {card}
                </Link>
              ) : (
                <div key={k.label}>{card}</div>
              );
            })}
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <ChartPanel title="Sales trend" description={activePeriodHint} className="xl:col-span-2">
              <AreaChart data={data} margin={{ left: -8, right: 8, top: 8 }}>
                <defs>
                  <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--color-chart-2)" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="var(--color-chart-2)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
                <XAxis dataKey="label" {...axis} /><YAxis tickFormatter={compact} {...axis} />
                <RTooltip formatter={(v: number) => inr(v)} contentStyle={tip} />
                <Area type="monotone" dataKey="sales" name="Sales" stroke="var(--color-chart-2)" strokeWidth={2} fill="url(#salesFill)" />
              </AreaChart>
            </ChartPanel>
            <ChartPanel title="Purchase trend" description={activePeriodHint}>
              <BarChart data={data} margin={{ left: -8, right: 8, top: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
                <XAxis dataKey="label" {...axis} /><YAxis tickFormatter={compact} {...axis} />
                <RTooltip formatter={(v: number) => inr(v)} contentStyle={tip} />
                <Bar dataKey="purchase" name="Purchases" fill="var(--color-chart-1)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ChartPanel>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <ChartPanel title="Revenue vs expenses">
              <LineChart data={data} margin={{ left: -8, right: 8, top: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
                <XAxis dataKey="label" {...axis} /><YAxis tickFormatter={compact} {...axis} />
                <RTooltip formatter={(v: number) => inr(v)} contentStyle={tip} />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="revenue" name="Revenue" stroke="var(--color-chart-2)" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="expenses" name="Expenses" stroke="var(--color-chart-4)" strokeWidth={2} dot={false} />
              </LineChart>
            </ChartPanel>
            <ChartPanel title="Receivables vs payables">
              <BarChart data={data} margin={{ left: -8, right: 8, top: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
                <XAxis dataKey="label" {...axis} /><YAxis tickFormatter={compact} {...axis} />
                <RTooltip formatter={(v: number) => inr(v)} contentStyle={tip} />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="receivable" name="Receivables" fill="var(--color-chart-2)" radius={[3, 3, 0, 0]} />
                <Bar dataKey="payable" name="Payables" fill="var(--color-chart-1)" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ChartPanel>
            <ChartPanel title="Profit">
              <BarChart data={data} margin={{ left: -8, right: 8, top: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
                <XAxis dataKey="label" {...axis} /><YAxis tickFormatter={compact} {...axis} />
                <RTooltip formatter={(v: number) => inr(v)} contentStyle={tip} />
                <Bar dataKey="profit" name="Net profit" radius={[3, 3, 0, 0]}>
                  {data.map((d) => <Cell key={d.label} fill={d.profit >= 0 ? "var(--color-success)" : "var(--color-destructive)"} />)}
                </Bar>
              </BarChart>
            </ChartPanel>
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <MiniTable title="Recent sales" link={<Link to="/sales/$section" params={{ section: "invoices" }}>View all</Link>}
              rows={(liveData?.recent_sales ?? []).map((r) => ({ id: r.id, a: r.party, b: r.date, amt: r.total, status: r.status }))} />
            <MiniTable title="Recent purchases" link={<Link to="/purchase/$section" params={{ section: "bills" }}>View all</Link>}
              rows={(liveData?.recent_purchases ?? []).map((r) => ({ id: r.id, a: r.party, b: r.date, amt: r.total, status: r.status }))} />
            <MiniTable title="Recent payments" link={<Link to="/accounting/$section" params={{ section: "payments" }}>View all</Link>}
              rows={(liveData?.recent_payments ?? []).map((p) => ({ id: p.id, a: p.party, b: p.mode, amt: p.amount, status: p.status }))} />
          </div>
        </>
      )}

      <div className={`grid gap-4 ${canViewFinance ? "xl:grid-cols-3" : "grid-cols-1 md:grid-cols-2"}`}>
        {canViewFinance && (
          <Panel title="Outstanding invoices" description="Receivables ageing">
            {(liveData?.outstanding_invoices ?? []).length > 0 ? (
              <ul className="divide-y divide-border">
                {(liveData?.outstanding_invoices ?? []).map((o) => (
                  <li key={o.id} className="flex items-center justify-between py-2.5 first:pt-0">
                    <div><p className="text-sm font-medium">{o.party}</p><p className="text-xs text-muted-foreground">{o.id} · {o.place}</p></div>
                    <div className="text-right">
                      <p className="tabular text-sm font-semibold">{inr(o.due)}</p>
                      <p className={o.days > 30 ? "text-xs font-medium text-destructive" : "text-xs text-muted-foreground"}>{o.days} days overdue</p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="py-6 text-center text-xs text-muted-foreground">No outstanding invoices due.</div>
            )}
          </Panel>
        )}
        {(canViewInventory || canViewFinance) && (
          <Panel
            title="Low-stock alerts"
            className={(liveData?.low_stock ?? []).length > 0 ? "border-destructive/50 bg-destructive/[0.03]" : ""}
            actions={
              <Link
                to="/inventory/$section"
                params={{ section: "low-stock" }}
                className={
                  (liveData?.low_stock ?? []).length > 0
                    ? "inline-flex items-center gap-1.5 rounded-full bg-destructive px-2.5 py-0.5 text-xs font-semibold text-destructive-foreground"
                    : "inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground"
                }
              >
                <TriangleAlert className="size-3.5" /> {(liveData?.low_stock ?? []).length} items
              </Link>
            }
          >
            {(liveData?.low_stock ?? []).length > 0 ? (
              <ul className="space-y-3.5">
                {(liveData?.low_stock ?? []).map((s) => (
                  <li key={s.sku}>
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium text-destructive">{s.item}</span>
                      <span className="tabular font-semibold text-destructive">{s.qty} / {s.reorder}</span>
                    </div>
                    <Progress value={s.reorder > 0 ? (s.qty / s.reorder) * 100 : 0} className="mt-1.5 h-1.5 [&>div]:bg-destructive" />
                    <p className="mt-1 text-xs text-muted-foreground">{s.sku} · {s.warehouse}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="py-6 text-center text-xs text-muted-foreground">No low stock items. All inventory levels optimal.</div>
            )}
          </Panel>
        )}
        <Panel title="Activity" bodyClassName="p-0">
          <div className="border-b border-border px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Live Audit Log</div>
          {(liveData?.activities ?? []).length > 0 ? (
            <ol className="space-y-3 px-4 py-3">
              {(liveData?.activities ?? []).map((a, i) => <Feed key={i} who={a.who} what={a.what} when={a.when} />)}
            </ol>
          ) : (
            <div className="py-6 text-center text-xs text-muted-foreground">No recent system activity recorded.</div>
          )}
        </Panel>
      </div>
    </AppShell>
  );
}

function ChartPanel({ title, description, className, children }: { title: string; description?: string | undefined; className?: string | undefined; children: ReactNode }) {
  return (
    <Panel title={title} {...(description ? { description } : {})} {...(className ? { className } : {})}>
      <div className="h-60"><ResponsiveContainer width="100%" height="100%">{children as React.ReactElement}</ResponsiveContainer></div>
    </Panel>
  );
}

function MiniTable({ title, link, rows }: { title: string; link: ReactNode; rows: { id: string; a: string; b: string; amt: number; status: string }[] }) {
  return (
    <Panel title={title} bodyClassName="p-0" actions={<Button variant="ghost" size="sm" asChild>{link}</Button>}>
      <Table>
        <TableHeader><TableRow><TableHead>Reference</TableHead><TableHead className="text-right">Amount</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.id}>
              <TableCell><div className="font-medium">{r.id}</div><div className="max-w-40 truncate text-xs text-muted-foreground">{r.a} · {r.b}</div></TableCell>
              <TableCell className="text-right tabular">{inr(r.amt)}</TableCell>
              <TableCell><StatusBadge status={r.status} /></TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Panel>
  );
}

function Feed({ who, what, when }: { who: string; what: string; when: string }) {
  return (
    <li className="flex gap-3">
      <span className="mt-1.5 size-2 shrink-0 rounded-full bg-accent" />
      <div className="text-sm"><p><span className="font-medium">{who}</span> {what}</p><p className="text-xs text-muted-foreground">{when}</p></div>
    </li>
  );
}

function MobileQuickActions() {
  const pending = useStoreValue(appealsStore).filter((a) => a.status === "Pending").length;
  const tiles = [
    { href: "/attendance/mark", label: "Mark attendance", icon: CalendarCheck },
    { href: "/sales/new-invoice", label: "New invoice", icon: ReceiptText },
    { href: "/crm/customers", label: "Find customer", icon: UsersRound },
    { href: "/attendance/appeals", label: `Approvals${pending ? ` (${pending})` : ""}`, icon: ClipboardCheck },
  ];
  return (
    <div className="grid grid-cols-2 gap-2 min-[380px]:grid-cols-4 md:hidden">
      {tiles.map((t) => (
        <AppLink key={t.href} href={t.href} className="flex min-h-20 flex-col items-center justify-center gap-1.5 rounded-lg border border-border bg-card p-2 text-center text-[11px] font-medium leading-tight active:bg-muted">
          <span className="flex size-9 items-center justify-center rounded-md bg-primary/10 text-primary"><t.icon className="size-5" /></span>
          {t.label}
        </AppLink>
      ))}
    </div>
  );
}
