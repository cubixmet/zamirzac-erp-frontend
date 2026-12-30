import { parseTaxRate } from "@/lib/tax-rate";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowDown, ArrowDownRight, ArrowUpRight, CheckCircle2, Factory, Layers, NotebookPen, Pencil, Play, Plus, Trash2, XCircle } from "lucide-react";
import { OrderHandoverModal, RichTextEditor, RichTextPreview } from "@/components/erp/RichTextEditor";
import { toast } from "sonner";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import { cn } from "@/lib/utils";
import { EmptyState, KpiCard, Panel, StatusBadge } from "@/components/erp/primitives";
import { DataTable, DetailGrid } from "@/components/erp/DataTable";
import { ExportButtons, SectionHeader } from "@/components/erp/ModuleLayout";
import { Field } from "@/components/sales/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { inr } from "@/lib/format";
import { itemName, type Bom, type BomLine, type Item, type ProductionOrder } from "@/data/ops";
import { useOps } from "@/data/ops-store";
import { api } from "@/lib/api";
import { useCan } from "@/lib/access";
import { TypeBadge, axis, qty, short, sum, tip } from "./common";

const M = ({ children }: { children: React.ReactNode }) => <span className="text-muted-foreground">{children}</span>;

type LiveMfgItem = Item & { backendId?: number };
type LiveBom = Bom & { backendId?: number; productName?: string; notes?: string };
type LiveOrder = ProductionOrder & {
  backendId?: number;
  productId?: number;
  productName?: string;
  bomId?: number | null;
  lines?: any[];
  branchId?: number | null;
  salesOrderId?: number | null;
  salesOrderCode?: string;
  customerId?: number | null;
  handoverDoc?: string;
  handoverCount?: number;
};

const unwrap = (res: any): any[] => (Array.isArray(res) ? res : (res?.results ?? []));

function mapApiItem(i: any): LiveMfgItem {
  return {
    backendId: i.id,
    code: i.code,
    name: i.name,
    aliases: i.aliases || "",
    type: (i.item_type || "Raw Material") as Item["type"],
    category: i.category_name || "General",
    unit: i.uom_code || "Nos",
    purchase: Number(i.purchase_price) || 0,
    sell: Number(i.selling_price) || 0,
    minSell: Number(i.min_selling_price) || 0,
    tax: parseTaxRate(i.default_tax_rate),
    min: Number(i.min_stock_alert) || 0,
    max: Number(i.max_stock_level) || 0,
    stock: Number(i.current_stock ?? 0),
    warehouse: "Kalamassery",
    status: i.status === "Inactive" ? "Inactive" : "Active",
    salesFreq: 0,
    salesQty: 0,
    purchaseQty: 0,
    productionQty: 0,
    lastMovedDays: 0,
    ageDays: 0,
  };
}

function mapApiBom(b: any): LiveBom {
  return {
    id: b.code || `BOM-${b.id}`,
    backendId: b.id,
    product: b.finished_good_code || "",
    productName: b.finished_good_name || b.finished_good_code || "",
    version: b.version || "v1",
    output: Number(b.output_quantity) || 1,
    labour: Number(b.labour_cost) || 0,
    updated: b.updated_at ? new Date(b.updated_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "Recent",
    status: b.status as Bom["status"],
    notes: b.notes || "",
    lines: (b.lines || []).map((l: any) => ({
      code: l.component_code || "",
      qty: Number(l.quantity) || 1,
      wastage: Number(l.wastage_percentage) || 0,
      notes: l.notes || "",
    })),
  };
}

function mapApiOrder(o: any): LiveOrder {
  return {
    id: o.code || `PRD-${o.id}`,
    backendId: o.id,
    product: o.product_code || "",
    productId: o.product,
    productName: o.product_name || o.product_code || "",
    bomId: o.bom ?? null,
    branchId: o.branch ?? null,
    salesOrderId: o.sales_order ?? null,
    salesOrderCode: o.sales_order_code || "",
    customerId: o.customer ?? null,
    handoverDoc: o.handover_doc || "",
    handoverCount: Number(o.handover_notes_count) || 0,
    planned: Number(o.planned_quantity) || 0,
    produced: Number(o.produced_quantity) || 0,
    wastage: Number(o.wastage_quantity) || 0,
    date: o.order_date,
    iso: o.order_date,
    assigned: o.assigned_to_name || "Production Team",
    status: o.status as ProductionOrder["status"],
    customer: o.customer_name || o.purpose_notes || "Stock replenishment",
    notes: o.notes || "",
    batch: o.batch_number || "—",
    lines: o.lines || [],
  };
}

function resolveProductName(code: string, explicitName: string | undefined, items: LiveMfgItem[]): string {
  if (explicitName && explicitName !== code) return explicitName;
  const found = items.find((i) => i.code === code);
  if (found?.name) return found.name;
  const fallback = itemName(code);
  return fallback !== code ? fallback : (explicitName || code);
}

const requirement = (b: Bom, planned: number, items: Item[]) =>
  b.lines.map((l) => {
    const it = items.find((i) => i.code === l.code) || {
      code: l.code,
      name: l.code,
      type: "Raw Material" as const,
      stock: 0,
      unit: "Nos",
      category: "Materials",
      purchase: 0,
      sell: 0,
      min: 0,
      lead: 0,
      location: "Main",
      hsn: "",
      tax: 18,
    };
    const net = (planned * l.qty) / Math.max(1, b.output);
    const req = Math.round(net * (1 + l.wastage / 100) * 1000) / 1000;
    return {
      ...l,
      item: it,
      net,
      req,
      available: it.stock,
      short: Math.max(0, Math.round((req - it.stock) * 1000) / 1000),
    };
  });

const bomCost = (b: Bom, items: Item[]) =>
  b.lines.reduce(
    (s, l) => s + (items.find((i) => i.code === l.code)?.purchase ?? 0) * l.qty * (1 + l.wastage / 100),
    0,
  ) / Math.max(1, b.output) +
  b.labour;

export function MfgDashboard() {
  const { items: mockItems } = useOps();
  const canCreate = useCan("Create", "Manufacturing");
  const [items, setItems] = useState<LiveMfgItem[]>([]);
  const [boms, setBoms] = useState<LiveBom[]>([]);
  const [production, setProduction] = useState<LiveOrder[]>([]);

  useEffect(() => {
    Promise.all([
      api.get<any>("/manufacturing/orders/?page_size=100"),
      api.get<any>("/catalog/items/?page_size=100"),
      api.get<any>("/catalog/boms/?status=Active&page_size=100"),
    ])
      .then(([ordersRes, itemsRes, bomsRes]) => {
        setProduction(unwrap(ordersRes).map(mapApiOrder));
        setItems(unwrap(itemsRes).map(mapApiItem));
        setBoms(unwrap(bomsRes).map(mapApiBom));
      })
      .catch(() => {});
  }, []);

  const activeItems = items.length > 0 ? items : (mockItems as LiveMfgItem[]);
  const done = production.filter((p) => p.status === "Completed");
  const byProd = Object.values(
    done.reduce<Record<string, { name: string; v: number }>>((a, p) => {
      const label = short(resolveProductName(p.product, p.productName, activeItems)).slice(0, 20);
      (a[p.product] ??= { name: label, v: 0 }).v += p.produced;
      return a;
    }, {}),
  );
  const blocked = production.filter((p) => {
    const b = boms.find((bm) => bm.product === p.product);
    return (p.status === "Planned" || p.status === "Draft") && b && requirement(b, p.planned, activeItems).some((r) => r.short > 0);
  });

  return (
    <>
      <SectionHeader
        title="Manufacturing dashboard"
        description="Live production orders, output, wastage and active batches · Kalamassery unit"
        actions={
          canCreate ? (
            <Button size="sm" asChild>
              <Link to="/manufacturing/$section" params={{ section: "new-order" }}>
                <Plus className="size-4" /> New production order
              </Link>
            </Button>
          ) : undefined
        }
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        <KpiCard label="In production" value={String(production.filter((p) => p.status === "In Production").length)} />
        <KpiCard label="Planned" value={String(production.filter((p) => p.status === "Planned").length)} />
        <KpiCard label="Completed" value={String(done.length)} tone="up" hint={`${qty(sum(done, (p) => p.produced))} units`} />
        <KpiCard label="Wastage" value={`${((sum(done, (p) => p.wastage) / Math.max(1, sum(done, (p) => p.planned))) * 100).toFixed(1)}%`} hint="Of planned quantity" />
        <KpiCard label="Material shortages" value={String(blocked.length)} tone={blocked.length ? "down" : undefined} hint="Orders short of stock" />
        <KpiCard label="Active BOMs" value={String(boms.filter((b) => b.status === "Active").length)} />
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title="Units produced by product" className="xl:col-span-2">
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byProd}>
                <CartesianGrid vertical={false} stroke="var(--color-border)" />
                <XAxis dataKey="name" {...axis} fontSize={11} />
                <YAxis {...axis} />
                <RTooltip contentStyle={tip} />
                <Bar dataKey="v" name="Units" fill="var(--color-chart-1)" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        <Panel title="Live orders" bodyClassName="p-0">
          <ul className="divide-y divide-border">
            {production
              .filter((p) => p.status === "In Production" || p.status === "Planned")
              .slice(0, 6)
              .map((p) => (
                <li key={p.id} className="px-4 py-2.5 text-sm">
                  <div className="flex justify-between gap-2">
                    <span className="truncate font-medium">{short(resolveProductName(p.product, p.productName, activeItems))}</span>
                    <StatusBadge status={p.status} />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {p.id} · {qty(p.planned)} units · {p.customer}
                  </p>
                  {p.status === "In Production" ? (
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                      <div className="h-full bg-accent" style={{ width: `${p.planned > 0 ? (p.produced / p.planned) * 100 : 0}%` }} />
                    </div>
                  ) : null}
                </li>
              ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}

export function FinishedProducts() {
  const { items: mockItems } = useOps();
  const [items, setItems] = useState<LiveMfgItem[]>([]);
  const [boms, setBoms] = useState<LiveBom[]>([]);

  useEffect(() => {
    Promise.all([
      api.get<any>("/catalog/items/?page_size=100"),
      api.get<any>("/catalog/boms/?status=Active&page_size=100"),
    ])
      .then(([itemsRes, bomsRes]) => {
        setItems(unwrap(itemsRes).map(mapApiItem));
        setBoms(unwrap(bomsRes).map(mapApiBom));
      })
      .catch(() => {});
  }, []);

  const activeItems = items.length > 0 ? items : (mockItems as LiveMfgItem[]);
  const fg = activeItems.filter((i) => i.type === "Finished Good");

  return (
    <>
      <SectionHeader title="Finished products" description="Manufactured products with their bill of materials and cost." />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {fg.map((i) => {
          const b = boms.find((bm) => bm.product === i.code);
          const cost = b ? bomCost(b, activeItems) : 0;
          return (
            <Panel key={i.code}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{i.name}</p>
                  <p className="font-mono text-xs text-muted-foreground">{i.code}</p>
                </div>
                <TypeBadge type={i.type} />
              </div>
              <dl className="mt-4 grid grid-cols-3 gap-2 text-sm">
                <div>
                  <dt className="text-xs text-muted-foreground">Stock</dt>
                  <dd className={cn("font-semibold tabular", i.stock < i.min && "text-destructive")}>{qty(i.stock)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Unit cost</dt>
                  <dd className="font-semibold tabular">₹{cost.toFixed(2)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Sells at</dt>
                  <dd className="font-semibold tabular">₹{i.sell}</dd>
                </div>
              </dl>
              <p className="mt-3 text-xs text-muted-foreground">
                {b
                  ? `${b.id} ${b.version} · ${b.lines.length} components · margin ${i.sell > 0 ? (((i.sell - cost) / i.sell) * 100).toFixed(0) : 0}%`
                  : "No BOM defined"}
              </p>
            </Panel>
          );
        })}
      </div>
    </>
  );
}

export function MfgRawMaterials() {
  const { items: mockItems } = useOps();
  const [items, setItems] = useState<LiveMfgItem[]>([]);
  const [boms, setBoms] = useState<LiveBom[]>([]);

  useEffect(() => {
    Promise.all([
      api.get<any>("/catalog/items/?type=Raw Material&page_size=100"),
      api.get<any>("/catalog/boms/?status=Active&page_size=100"),
    ])
      .then(([itemsRes, bomsRes]) => {
        setItems(unwrap(itemsRes).map(mapApiItem));
        setBoms(unwrap(bomsRes).map(mapApiBom));
      })
      .catch(() => {});
  }, []);

  const activeItems = items.length > 0 ? items : (mockItems as LiveMfgItem[]);
  const rows = activeItems.filter((i) => i.type === "Raw Material");

  const getUsedIn = (code: string) => {
    const matched = boms.filter((b) => b.lines.some((l) => l.code === code));
    return matched.length > 0
      ? matched.map((b) => short(b.productName || resolveProductName(b.product, b.productName, activeItems))).join(", ")
      : "—";
  };

  return (
    <>
      <SectionHeader
        title="Raw materials"
        description="Materials consumed by production and where they are used."
        actions={<ExportButtons filenamePrefix="mfg_raw_materials" moduleName="Manufacturing" />}
      />
      <DataTable
        rows={rows}
        getId={(i) => i.code}
        entity="material"
        search={(i) => `${i.code} ${i.name}`}
        removeLabel={null}
        filters={[{ label: "Categories", get: (i) => i.category }]}
        columns={[
          {
            key: "name",
            header: "Material",
            sort: (i) => i.name,
            render: (i) => (
              <div>
                <p className="font-medium">{i.name}</p>
                <p className="font-mono text-xs text-muted-foreground">{i.code}</p>
              </div>
            ),
          },
          { key: "used", header: "Used in", render: (i) => <M>{getUsedIn(i.code)}</M> },
          { key: "cost", header: "Cost", align: "right", render: (i) => `₹${i.purchase} / ${i.unit}` },
          {
            key: "stock",
            header: "Stock",
            align: "right",
            sort: (i) => i.stock,
            render: (i) => <span className={cn(i.stock < i.min && "font-medium text-destructive")}>{qty(i.stock, i.unit)}</span>,
          },
          { key: "min", header: "Minimum", align: "right", render: (i) => qty(i.min) },
        ]}
      />
    </>
  );
}

export function BillOfMaterials() {
  const { items: mockItems } = useOps();
  const canCreate = useCan("Create", "Manufacturing");
  const canEdit = useCan("Edit", "Manufacturing");
  const canDelete = useCan("Delete", "Manufacturing");
  const [boms, setBoms] = useState<LiveBom[]>([]);
  const [liveItems, setLiveItems] = useState<LiveMfgItem[]>([]);
  const [edit, setEdit] = useState<LiveBom | null>(null);
  const [deleting, setDeleting] = useState<LiveBom | null>(null);
  const [open, setOpen] = useState<string>("");

  const fetchBoms = () => {
    api.get<any>("/catalog/boms/?page_size=100")
      .then((res) => {
        const mapped = unwrap(res).map(mapApiBom);
        setBoms(mapped);
        if (mapped[0] && !open) setOpen(mapped[0].id);
      })
      .catch(() => {});
  };

  useEffect(() => {
    fetchBoms();
    api.get<any>("/catalog/items/?page_size=100")
      .then((res) => setLiveItems(unwrap(res).map(mapApiItem)))
      .catch(() => {});
  }, []);

  const activeItems = liveItems.length > 0 ? liveItems : (mockItems as LiveMfgItem[]);

  const save = async (b: LiveBom) => {
    try {
      const matchedFG = activeItems.find((i) => i.code === b.product);
      if (!matchedFG?.backendId) {
        toast.error("Please select a valid finished product from the catalog");
        return;
      }
      const linePayloads = b.lines.map((l) => {
        const comp = activeItems.find((m) => m.code === l.code);
        if (!comp?.backendId) {
          throw new Error(`Component item '${l.code || "unselected"}' is missing from the catalog.`);
        }
        return {
          component_item: comp.backendId,
          quantity: Number(l.qty) || 1,
          wastage_percentage: Number(l.wastage) || 0,
          notes: l.notes || "",
        };
      });

      const payload: any = {
        finished_good: matchedFG.backendId,
        version: (b.version || "v1").trim(),
        output_quantity: Number(b.output) || 1,
        labour_cost: Number(b.labour) || 0,
        status: b.status || "Active",
        notes: b.notes || "",
        lines: linePayloads,
      };
      if (b.backendId && b.id) {
        payload.code = b.id;
      }

      if (b.backendId) {
        await api.put(`/catalog/boms/${b.backendId}/`, payload);
        toast.success(`BOM ${b.id} updated`);
      } else {
        const res = await api.post<any>("/catalog/boms/", payload);
        toast.success(`BOM ${res.code || "created"} saved`);
      }
      setEdit(null);
      fetchBoms();
    } catch (err: any) {
      toast.error(err?.message || "Failed to save BOM");
    }
  };

  const confirmDelete = async () => {
    if (!deleting?.backendId) return;
    try {
      await api.delete(`/catalog/boms/${deleting.backendId}/`);
      toast.success(`BOM ${deleting.id} deleted`);
      setDeleting(null);
      fetchBoms();
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete BOM");
    }
  };

  const finishedGoods = activeItems.filter((i) => i.type === "Finished Good");
  const materials = activeItems.filter((i) => i.type !== "Service");

  return (
    <>
      <SectionHeader
        title="Bill of materials"
        description="Components, quantities and wastage required to make one unit of each finished product."
        actions={
          canCreate ? (
            <Button
              size="sm"
              onClick={() => {
                const defaultFg =
                  finishedGoods.find((f) => !boms.some((bm) => bm.product === f.code))?.code ??
                  finishedGoods[0]?.code ??
                  "";
                setEdit({
                  id: "",
                  product: defaultFg,
                  version: "v1",
                  output: 1,
                  labour: 0,
                  updated: "Recent",
                  status: "Active",
                  notes: "",
                  lines: [],
                });
              }}
            >
              <Plus className="size-4" /> New BOM
            </Button>
          ) : undefined
        }
      />
      <div className="space-y-3">
        {boms.map((b) => {
          const fg = activeItems.find((i) => i.code === b.product) || {
            name: b.productName || b.product,
            unit: "Nos",
          };
          const isOpen = open === b.id;
          return (
            <Panel key={b.id} bodyClassName="p-0">
              <button className="flex w-full flex-wrap items-center gap-3 px-5 py-3 text-left" onClick={() => setOpen(isOpen ? "" : b.id)}>
                <Factory className="size-5 text-accent" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{fg.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {b.id} · {b.version} · {b.lines.length} components · updated {b.updated}
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-sm font-medium tabular">
                    Cost ₹{bomCost(b, activeItems).toFixed(2)}/{fg.unit}
                  </span>
                  <p className="text-[11px] text-muted-foreground">
                    Mat ₹{(bomCost(b, activeItems) - (b.labour || 0)).toFixed(2)} + Labour ₹{(b.labour || 0).toFixed(2)}/{fg.unit}
                  </p>
                </div>
                <StatusBadge status={b.status} />
              </button>
              {isOpen ? (
                <div className="border-t border-border p-5">
                  <div className="flex flex-col gap-0 pl-1">
                    <div className="inline-flex w-fit items-center gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-1.5 text-sm font-medium text-primary">
                      {fg.name} <M>× {b.output}</M>
                    </div>
                    {b.lines.map((l) => {
                      const it = activeItems.find((i) => i.code === l.code) || {
                        name: l.code,
                        type: "Raw Material" as const,
                        unit: "Nos",
                      };
                      return (
                        <div key={l.code} className="ml-4 flex items-stretch">
                          <span className="w-6 border-b border-l border-border" style={{ height: 22 }} />
                          <div className="mt-2 flex flex-1 flex-wrap items-center gap-x-4 gap-y-1 rounded-md border border-border px-3 py-2 text-sm">
                            <span className="min-w-52 flex-1 font-medium">{it.name}</span>
                            <TypeBadge type={it.type} />
                            <span className="tabular">{qty(l.qty, it.unit)}</span>
                            <span className="text-xs text-muted-foreground">+{l.wastage}% wastage</span>
                            {l.notes ? <span className="w-full text-xs text-muted-foreground">{l.notes}</span> : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-4 flex justify-end gap-2">
                    {canDelete && b.backendId ? (
                      <Button variant="outline" size="sm" className="text-destructive" onClick={() => setDeleting(b)}>
                        <Trash2 className="size-4" /> Delete BOM
                      </Button>
                    ) : null}
                    {canEdit ? (
                      <Button variant="outline" size="sm" onClick={() => setEdit(b)}>
                        <Pencil className="size-4" /> Edit BOM
                      </Button>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </Panel>
          );
        })}
      </div>
      {edit ? <BomEditor bom={edit} materials={materials} finished={finishedGoods} onClose={() => setEdit(null)} onSave={save} /> : null}
      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.id}?</AlertDialogTitle>
            <AlertDialogDescription>This removes the bill of materials recipe. Production orders already linked will fail deletion.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={confirmDelete}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function BomEditor({ bom, materials, finished, onClose, onSave }: { bom: LiveBom; materials: LiveMfgItem[]; finished: LiveMfgItem[]; onClose: () => void; onSave: (b: LiveBom) => void }) {
  const [b, setB] = useState(bom);
  const upd = (i: number, p: Partial<BomLine>) => setB({ ...b, lines: b.lines.map((l, j) => (j === i ? { ...l, ...p } : l)) });
  const opts = materials.filter((m) => m.code !== b.product);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>{b.id || "New bill of materials"}</DialogTitle>
          <DialogDescription>Quantities are per {b.output} unit(s) of the finished product.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-5">
          <div className="sm:col-span-2">
            <Field label="Finished product" required>
              <SearchableSelect
                value={b.product}
                onValueChange={(v) => setB({ ...b, product: v })}
                placeholder="Select finished good"
                searchPlaceholder="Search finished product, alias, SKU..."
                options={finished.map((f) => ({
                  value: f.code,
                  label: f.name,
                  description: [f.code, f.aliases].filter(Boolean).join(" · "),
                  keywords: [f.code, f.aliases || ""].filter(Boolean),
                }))}
              />
            </Field>
          </div>
          <Field label="Version" required>
            <Input value={b.version} onChange={(e) => setB({ ...b, version: e.target.value })} placeholder="v1" />
          </Field>
          <Field label="Output qty" required>
            <Input type="number" min={1} value={b.output} onChange={(e) => setB({ ...b, output: Math.max(1, Number(e.target.value)) })} />
          </Field>
          <Field label="Status">
            <Select value={b.status} onValueChange={(v) => setB({ ...b, status: v as Bom["status"] })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="Active">Active</SelectItem>
                <SelectItem value="Draft">Draft</SelectItem>
              </SelectContent>
            </Select>
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Labour / overhead per output unit (₹)">
            <Input type="number" min={0} step="any" value={b.labour} onChange={(e) => setB({ ...b, labour: Math.max(0, Number(e.target.value)) })} />
            <p className="mt-1 text-[11px] text-muted-foreground">
              Added per 1 {finished.find((f) => f.code === b.product)?.unit || "unit"} produced (not split by output qty).
            </p>
          </Field>
          <Field label="Notes">
            <Input value={b.notes || ""} onChange={(e) => setB({ ...b, notes: e.target.value })} placeholder="Recipe notes" />
          </Field>
        </div>
        <div className="max-h-80 overflow-auto rounded-md border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="min-w-56">Material / component</TableHead>
                <TableHead className="w-28 text-right">Qty required</TableHead>
                <TableHead className="w-16">Unit</TableHead>
                <TableHead className="w-24 text-right">Wastage %</TableHead>
                <TableHead>Notes</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {b.lines.map((l, i) => (
                <TableRow key={i}>
                  <TableCell>
                    <SearchableSelect
                      value={l.code}
                      onValueChange={(v) => upd(i, { code: v })}
                      placeholder="Choose component"
                      searchPlaceholder="Search material name, alias, SKU..."
                      className="h-8"
                      options={opts.map((m) => ({
                        value: m.code,
                        label: m.name,
                        description: [m.code, m.aliases].filter(Boolean).join(" · "),
                        keywords: [m.code, m.aliases || ""].filter(Boolean),
                      }))}
                    />
                  </TableCell>
                  <TableCell><Input type="number" min={0.001} step="0.001" value={l.qty} onChange={(e) => upd(i, { qty: Number(e.target.value) })} className="h-8 text-right" /></TableCell>
                  <TableCell className="text-muted-foreground">{materials.find((m) => m.code === l.code)?.unit}</TableCell>
                  <TableCell><Input type="number" min={0} step="any" value={l.wastage} onChange={(e) => upd(i, { wastage: Number(e.target.value) })} className="h-8 text-right" /></TableCell>
                  <TableCell><Input value={l.notes} onChange={(e) => upd(i, { notes: e.target.value })} className="h-8" placeholder="Optional" /></TableCell>
                  <TableCell><Button variant="ghost" size="icon" className="size-8" aria-label="Remove" onClick={() => setB({ ...b, lines: b.lines.filter((_, j) => j !== i) })}><Trash2 className="size-4" /></Button></TableCell>
                </TableRow>
              ))}
              {b.lines.length === 0 ? <TableRow><TableCell colSpan={6} className="py-6 text-center text-sm text-muted-foreground">No components yet. Add the first material.</TableCell></TableRow> : null}
            </TableBody>
          </Table>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="w-fit"
          disabled={opts.length === 0}
          onClick={() => {
            const firstOpt = opts[0];
            if (!firstOpt) {
              toast.error("No raw material components exist in the catalog yet.");
              return;
            }
            setB({ ...b, lines: [...b.lines, { code: firstOpt.code, qty: 1, wastage: 0, notes: "" }] });
          }}
        >
          <Plus className="size-4" /> Add component
        </Button>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!b.lines.length || !b.product} onClick={() => onSave({ ...b, updated: "Recent" })}>Save BOM</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RequirementPreview({
  product,
  productName,
  planned,
  lines,
  bom,
  items,
}: {
  product: string;
  productName?: string;
  planned: number;
  lines?: any[] | undefined;
  bom?: LiveBom;
  items: LiveMfgItem[];
}) {
  const hasBackendLines = Array.isArray(lines) && lines.length > 0;
  if (!bom && !hasBackendLines) {
    return (
      <Panel>
        <p className="text-sm text-muted-foreground">
          No active bill of materials found for this product. Create a BOM first before planning production.
        </p>
      </Panel>
    );
  }

  const reqs = hasBackendLines
    ? lines!.map((l: any) => {
        const it = items.find((i) => i.code === l.item_code) || {
          code: l.item_code,
          name: l.item_name || l.item_code,
          type: "Raw Material" as const,
          stock: 0,
          unit: l.item_unit || "Nos",
        };
        const req = Number(l.planned_quantity) || 0;
        const avail = it.stock;
        const perUnitQty = Number(l.bom_quantity || 0) || (planned > 0 ? Math.round((req / planned) * 1000) / 1000 : req);
        return {
          code: l.item_code,
          item: it,
          qty: perUnitQty,
          unit: l.item_unit || "Nos",
          wastage: Number(l.wastage_percentage) || 0,
          net: req,
          req,
          available: avail,
          short: Math.max(0, Math.round((req - avail) * 1000) / 1000),
        };
      })
    : requirement(bom!, planned, items);

  const shortCount = reqs.filter((r) => r.short > 0).length;
  const Stage = ({ n, label }: { n: number; label: string }) => (
    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
      <span className="flex size-5 items-center justify-center rounded-full bg-primary text-[11px] text-primary-foreground">{n}</span>
      {label}
    </div>
  );

  return (
    <Panel title="Material requirement preview" description={bom ? `Based on ${bom.id} ${bom.version}` : "Based on allocated order recipe"}>
      <div className="space-y-3">
        <Stage n={1} label="Production quantity" />
        <div className="rounded-md border border-primary/30 bg-primary/5 px-4 py-3">
          <span className="text-2xl font-semibold tabular text-primary">{qty(planned)}</span>{" "}
          <M>× {resolveProductName(product, productName, items)}</M>
        </div>
        <ArrowDown className="mx-auto size-4 text-muted-foreground" />
        <Stage n={2} label="Required materials → 3 Available stock → 4 Shortage" />
        <div className="grid gap-2">
          {reqs.map((r) => {
            const pct = Math.min(100, (r.available / Math.max(r.req, 0.0001)) * 100);
            return (
              <div
                key={r.code}
                className={cn(
                  "grid items-center gap-3 rounded-md border px-3 py-2.5 text-sm sm:grid-cols-[1.6fr_1fr_1fr_1fr]",
                  r.short > 0 ? "border-destructive/40 bg-destructive/5" : "border-border",
                )}
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{r.item.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {r.qty} {r.item.unit}/unit · +{r.wastage}% wastage
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Required</p>
                  <p className="font-semibold tabular">{qty(r.req, r.item.unit)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Available</p>
                  <p className="tabular">{qty(r.available, r.item.unit)}</p>
                  <div className="mt-1 h-1 overflow-hidden rounded-full bg-muted">
                    <div className={cn("h-full", r.short ? "bg-destructive" : "bg-success")} style={{ width: `${pct}%` }} />
                  </div>
                </div>
                <div>
                  {r.short > 0 ? <StatusBadge status="shortage" label={`Short ${qty(r.short, r.item.unit)}`} /> : <StatusBadge status="healthy" label="Available" />}
                </div>
              </div>
            );
          })}
        </div>
        <ArrowDown className="mx-auto size-4 text-muted-foreground" />
        <Stage n={5} label="Production confirmation" />
        <div
          className={cn(
            "rounded-md border px-4 py-3 text-sm",
            shortCount ? "border-destructive/40 bg-destructive/5 text-destructive" : "border-success/30 bg-success/10 text-success",
          )}
        >
          {shortCount
            ? `${shortCount} material(s) short. Raise a purchase order or reduce the quantity before starting production.`
            : "All materials available. This order can go into production."}
        </div>
      </div>
    </Panel>
  );
}

export function NewProductionOrder() {
  const nav = useNavigate();
  const canCreate = useCan("Create", "Manufacturing");
  const [itemsList, setItemsList] = useState<LiveMfgItem[]>([]);
  const [bomsList, setBomsList] = useState<LiveBom[]>([]);
  const [branches, setBranches] = useState<{ id: number; name: string }[]>([]);
  const [salesOrders, setSalesOrders] = useState<{ id: number; code: string; customer_name: string; handover_doc?: string }[]>([]);
  const [salesOrderId, setSalesOrderId] = useState("none");
  const [userOptions, setUserOptions] = useState<{ id: number; name: string; department?: string }[]>([]);
  const [product, setProduct] = useState("");
  const [selectedBomId, setSelectedBomId] = useState("");
  const [branchId, setBranchId] = useState("");
  const [planned, setPlanned] = useState(1000);
  const [assignedId, setAssignedId] = useState("");
  const [purpose, setPurpose] = useState("Stock replenishment");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState("");
  const [handoverDoc, setHandoverDoc] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    Promise.all([
      api.get<any>("/catalog/items/?page_size=100"),
      api.get<any>("/catalog/boms/?status=Active&page_size=100"),
      api.get<any>("/users/assignable/").catch(() => []),
      api.get<any>("/branches/?active_only=true&page_size=100").catch(() => []),
      api.get<any>("/sales/orders/?page_size=100").catch(() => []),
    ])
      .then(([itemsRes, bomsRes, usersRes, branchesRes, soRes]) => {
        const mappedItems = unwrap(itemsRes).map(mapApiItem);
        const mappedBoms = unwrap(bomsRes).map(mapApiBom);
        const usersData = unwrap(usersRes);
        const branchData = unwrap(branchesRes);
        const soData = unwrap(soRes);

        setItemsList(mappedItems);
        setBomsList(mappedBoms);
        setSalesOrders(
          soData
            .filter((s: any) => !["Cancelled", "Invoiced"].includes(s.status))
            .map((s: any) => ({
              id: Number(s.id),
              code: s.code || `SO-${s.id}`,
              customer_name: s.customer_name || "Customer",
              handover_doc: s.handover_doc || "",
            })),
        );
        setBranches(branchData.map((b: any) => ({ id: b.id, name: b.name })));
        if (branchData[0]) setBranchId(String(branchData[0].id));

        const mappedUsers = usersData.map((u: any) => ({
          id: Number(u.id),
          name: u.name || `User ${u.id}`,
          department: u.department || "",
        }));
        setUserOptions(mappedUsers);
        if (mappedUsers[0]) setAssignedId(String(mappedUsers[0].id));

        const firstFg = mappedItems.find((i) => i.type === "Finished Good");
        if (firstFg) setProduct(firstFg.code);
      })
      .catch(() => {});
  }, []);

  const finishedOptions = itemsList.filter((i) => i.type === "Finished Good");
  const productBoms = useMemo(() => bomsList.filter((b) => b.product === product), [bomsList, product]);

  useEffect(() => {
    const firstBom = productBoms[0];
    setSelectedBomId(firstBom?.backendId ? String(firstBom.backendId) : "");
  }, [product, productBoms]);

  const activeBom = productBoms.find((b) => String(b.backendId) === selectedBomId) ?? productBoms[0];

  const save = async (status: ProductionOrder["status"]) => {
    if (planned <= 0) {
      toast.error("Enter a valid production quantity");
      return;
    }
    const matchedProduct = itemsList.find((i) => i.code === product);
    if (!matchedProduct?.backendId) {
      toast.error("Please select a valid finished product");
      return;
    }

    setSubmitting(true);
    try {
      const payload: any = {
        product: matchedProduct.backendId,
        bom: activeBom?.backendId || null,
        planned_quantity: planned,
        order_date: date,
        status: status === "Planned" ? "Planned" : "Draft",
        notes,
        handover_doc: handoverDoc,
        purpose_notes: purpose.trim() || "Stock replenishment",
      };
      if (branchId) payload.branch = Number(branchId);
      if (assignedId) payload.assigned_to = Number(assignedId);
      if (salesOrderId && salesOrderId !== "none") payload.sales_order = Number(salesOrderId);

      const res = await api.post<any>("/manufacturing/orders/", payload);
      toast.success(`Production order ${res.code || "PRD"} saved as ${status}`);
      nav({ to: "/manufacturing/$section", params: { section: "orders" } });
    } catch (err: any) {
      toast.error(err?.message || "Failed to create production order");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <SectionHeader
        title="New production order"
        description="Create a production order against BOM recipe. Snapshots material requirements automatically."
        actions={
          canCreate ? (
            <>
              <Button variant="outline" size="sm" disabled={submitting} onClick={() => save("Draft")}>
                Save draft
              </Button>
              <Button size="sm" disabled={submitting} onClick={() => save("Planned")}>
                Plan production
              </Button>
            </>
          ) : undefined
        }
      />
      <div className="grid gap-4 xl:grid-cols-5">
        <Panel title="Order" className="xl:col-span-2">
          <div className="grid gap-4">
            <Field label="Finished product" required>
              <SearchableSelect
                value={product}
                onValueChange={setProduct}
                placeholder="Select finished good"
                searchPlaceholder="Search finished product, alias, SKU..."
                options={finishedOptions.map((f) => ({
                  value: f.code,
                  label: f.name,
                  description: [f.code, f.aliases].filter(Boolean).join(" · "),
                  keywords: [f.code, f.aliases || ""].filter(Boolean),
                }))}
              />
            </Field>
            {productBoms.length > 0 && (
              <Field label="BOM Version">
                <Select value={selectedBomId} onValueChange={setSelectedBomId}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {productBoms.map((b) => (
                      <SelectItem key={String(b.backendId)} value={String(b.backendId)}>
                        {b.id} ({b.version})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Production quantity" required>
                <Input type="number" min={1} value={planned} onChange={(e) => setPlanned(Math.max(1, Number(e.target.value)))} />
              </Field>
              <Field label="Production date">
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Assigned to">
                <SearchableSelect
                  value={assignedId}
                  onValueChange={setAssignedId}
                  placeholder="Select assignee"
                  searchPlaceholder="Search staff member or dept..."
                  options={userOptions.map((u) => ({
                    value: String(u.id),
                    label: `${u.name}${u.department ? ` (${u.department})` : ""}`,
                    keywords: [u.name, u.department || ""].filter(Boolean),
                  }))}
                />
              </Field>
              {branches.length > 0 && (
                <Field label="Branch / Unit">
                  <Select value={branchId} onValueChange={setBranchId}>
                    <SelectTrigger><SelectValue placeholder="Select branch" /></SelectTrigger>
                    <SelectContent>
                      {branches.map((b) => (
                        <SelectItem key={b.id} value={String(b.id)}>{b.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              )}
            </div>
            {salesOrders.length > 0 && (
              <Field label="Link Sales Order (optional)">
                <SearchableSelect
                  value={salesOrderId}
                  onValueChange={(val) => {
                    setSalesOrderId(val);
                    const matched = salesOrders.find((s) => String(s.id) === val);
                    if (matched) {
                      setPurpose(`${matched.code} · ${matched.customer_name}`);
                      if (matched.handover_doc && !handoverDoc.trim()) {
                        setHandoverDoc(matched.handover_doc);
                      }
                    }
                  }}
                  placeholder="Standalone / Stock run"
                  searchPlaceholder="Search sales order code or customer..."
                  options={[
                    { value: "none", label: "Standalone / Stock run" },
                    ...salesOrders.map((s) => ({
                      value: String(s.id),
                      label: `${s.code} · ${s.customer_name}`,
                      keywords: [s.code, s.customer_name].filter(Boolean),
                    })),
                  ]}
                />
              </Field>
            )}
            <Field label="Purpose / Order Ref">
              <Input value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="e.g. Stock replenishment or Customer PO" />
            </Field>
            <Field label="Quick Notes">
              <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Use St. Thomas HSS artwork v2" />
            </Field>
            <Field label="Rich-Text Design & Job Handover Brief">
              <RichTextEditor
                value={handoverDoc}
                onChange={setHandoverDoc}
                minHeightClass="min-h-24"
                placeholder="Format card specs, colours, lanyard sizes, proof URLs, pending steps so the next designer/operator knows everything..."
              />
            </Field>
          </div>
        </Panel>
        <div className="xl:col-span-3">
          <RequirementPreview
            product={product}
            productName={finishedOptions.find((f) => f.code === product)?.name || product}
            planned={planned}
            {...(activeBom ? { bom: activeBom } : {})}
            items={itemsList}
          />
        </div>
      </div>
    </>
  );
}

export function ProductionOrders() {
  const canCreate = useCan("Create", "Manufacturing");
  const canEditMfg = useCan("Edit", "Manufacturing");
  const canDeleteMfg = useCan("Delete", "Manufacturing");
  const nav = useNavigate();
  const [items, setItems] = useState<LiveMfgItem[]>([]);
  const [boms, setBoms] = useState<LiveBom[]>([]);
  const [orders, setOrders] = useState<LiveOrder[]>([]);
  const [view, setView] = useState<LiveOrder | null>(null);
  const [complete, setComplete] = useState<LiveOrder | null>(null);
  const [cancel, setCancel] = useState<LiveOrder | null>(null);
  const [handoverTarget, setHandoverTarget] = useState<LiveOrder | null>(null);

  const fetchAll = () => {
    Promise.all([
      api.get<any>("/manufacturing/orders/?page_size=100"),
      api.get<any>("/catalog/items/?page_size=100"),
      api.get<any>("/catalog/boms/?status=Active&page_size=100"),
    ])
      .then(([ordersRes, itemsRes, bomsRes]) => {
        setOrders(unwrap(ordersRes).map(mapApiOrder));
        setItems(unwrap(itemsRes).map(mapApiItem));
        setBoms(unwrap(bomsRes).map(mapApiBom));
      })
      .catch(() => {});
  };

  useEffect(() => {
    fetchAll();
  }, []);

  const setStatus = async (p: LiveOrder, status: ProductionOrder["status"]) => {
    try {
      const targetId = p.backendId || p.id;
      await api.patch(`/manufacturing/orders/${targetId}/`, { status });
      toast.success(`${p.id} moved to ${status}`);
      fetchAll();
    } catch (err: any) {
      toast.error(err?.message || `Failed to update status to ${status}`);
    }
  };

  const handleDeleteOrder = async (p: LiveOrder) => {
    if (p.status === "In Production" || p.status === "Completed") {
      toast.error(`Cannot delete order ${p.id} while in '${p.status}' state.`);
      return false;
    }
    const targetId = p.backendId || p.id;
    await api.delete(`/manufacturing/orders/${targetId}/`);
    fetchAll();
    return true;
  };

  const hasShortage = (p: LiveOrder) => {
    if (Array.isArray(p.lines) && p.lines.length > 0) {
      return p.lines.some((l: any) => {
        const req = Number(l.planned_quantity) || 0;
        const avail = items.find((i) => i.code === l.item_code)?.stock ?? 0;
        return req > avail;
      });
    }
    const b = boms.find((bm) => bm.product === p.product);
    return b ? requirement(b, p.planned, items).some((r) => r.short > 0) : false;
  };

  return (
    <>
      <SectionHeader
        title="Production orders"
        description="Draft → Planned → In Production → Completed"
        actions={
          <>
            <ExportButtons exportEndpoint="/manufacturing/orders/export/" filenamePrefix="production_orders" moduleName="Manufacturing" />
            {canCreate ? (
              <Button size="sm" onClick={() => nav({ to: "/manufacturing/$section", params: { section: "new-order" } })}>
                <Plus className="size-4" /> New order
              </Button>
            ) : null}
          </>
        }
      />
      <div className="grid gap-3 sm:grid-cols-5">
        {(["Draft", "Planned", "In Production", "Completed", "Cancelled"] as const).map((s) => (
          <KpiCard key={s} label={s} value={String(orders.filter((p) => p.status === s).length)} />
        ))}
      </div>
      <DataTable
        rows={orders}
        getId={(p) => p.id}
        entity="production order"
        search={(p) => `${p.id} ${resolveProductName(p.product, p.productName, items)} ${p.assigned} ${p.customer}`}
        date={(p) => p.iso}
        onRowClick={setView}
        removeLabel={canDeleteMfg ? "Delete" : null}
        onDelete={handleDeleteOrder}
        filters={[
          { label: "Statuses", get: (p) => p.status },
          { label: "Assigned", get: (p) => p.assigned },
        ]}
        detail={(p) => (
          <DetailGrid
            items={[
              ["Product", resolveProductName(p.product, p.productName, items)],
              ["Planned", qty(p.planned)],
              ["Produced", qty(p.produced)],
              ["Wastage", qty(p.wastage)],
              ["Date", p.date],
              ["Assigned", p.assigned],
              ["For", p.customer],
              ["Batch", p.batch],
              ["Status", p.status],
            ]}
          />
        )}
        extraActions={[
          {
            label: "Job handover notes",
            icon: <NotebookPen className="size-4 text-accent" />,
            show: (p) => !!p.backendId,
            onClick: setHandoverTarget,
          },
          { label: "Plan", show: (p) => canEditMfg && p.status === "Draft", onClick: (p) => setStatus(p, "Planned") },
          {
            label: "Start production",
            icon: <Play className="size-4" />,
            show: (p) => canEditMfg && p.status === "Planned",
            onClick: (p) => {
              if (hasShortage(p)) toast.error("Materials short — resolve shortages first");
              else setStatus(p, "In Production");
            },
          },
          { label: "Complete production", icon: <CheckCircle2 className="size-4" />, show: (p) => canEditMfg && p.status === "In Production", onClick: setComplete },
          { label: "Cancel order", icon: <XCircle className="size-4" />, show: (p) => canEditMfg && p.status !== "Completed" && p.status !== "Cancelled", onClick: setCancel },
        ]}
        columns={[
          { key: "id", header: "Order", sort: (p) => p.id, render: (p) => <span className="font-medium text-accent">{p.id}</span> },
          { key: "date", header: "Date", sort: (p) => p.iso, render: (p) => p.date },
          {
            key: "prod",
            header: "Finished product",
            sort: (p) => resolveProductName(p.product, p.productName, items),
            render: (p) => (
              <div>
                <p>{short(resolveProductName(p.product, p.productName, items))}</p>
                <p className="text-xs text-muted-foreground">{p.customer}</p>
              </div>
            ),
          },
          { key: "plan", header: "Planned", align: "right", sort: (p) => p.planned, render: (p) => qty(p.planned) },
          { key: "done", header: "Produced", align: "right", render: (p) => (p.produced ? qty(p.produced) : <M>—</M>) },
          { key: "as", header: "Assigned", render: (p) => p.assigned },
          { key: "st", header: "Status", render: (p) => <StatusBadge status={p.status} /> },
        ]}
      />
      <Dialog open={!!view} onOpenChange={(o) => !o && setView(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>
              {view?.id} · {view ? resolveProductName(view.product, view.productName, items) : ""}
            </DialogTitle>
            <DialogDescription>
              {view?.customer} · assigned to {view?.assigned}
            </DialogDescription>
          </DialogHeader>
          {view ? (
            <div className="max-h-[60vh] space-y-3 overflow-auto">
              <DetailGrid
                items={[
                  ["Status", <StatusBadge key="s" status={view.status} />],
                  ["Planned", qty(view.planned)],
                  ["Produced", qty(view.produced)],
                  ["Wastage", qty(view.wastage)],
                  ["Production date", view.date],
                  ["Batch", view.batch],
                  ...(view.salesOrderCode ? [["Linked Sales Order", view.salesOrderCode] as [string, string]] : []),
                ]}
              />
              {view.notes ? (
                <p className="text-sm">
                  <M>Notes:</M> {view.notes}
                </p>
              ) : null}
              <div className="rounded-md border border-border p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Design &amp; Production Handover Brief ({view.handoverCount || 0} logs)
                  </p>
                  {view.backendId ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setHandoverTarget(view);
                        setView(null);
                      }}
                    >
                      <NotebookPen className="mr-1 size-3.5" /> Open Handover Log
                    </Button>
                  ) : null}
                </div>
                <RichTextPreview html={view.handoverDoc} />
              </div>
              {(() => {
                const matchedBom = boms.find((bm) => bm.product === view.product);
                return (
                  <RequirementPreview
                    product={view.product}
                    productName={view.productName || view.product}
                    planned={view.planned}
                    lines={view.lines}
                    {...(matchedBom ? { bom: matchedBom } : {})}
                    items={items}
                  />
                );
              })()}
            </div>
          ) : null}
          <DialogFooter>
            {canEditMfg && view?.status === "In Production" ? (
              <Button
                onClick={() => {
                  setComplete(view);
                  setView(null);
                }}
              >
                <CheckCircle2 className="size-4" /> Complete production
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {complete ? (
        <CompletionDialog
          order={complete}
          items={items}
          boms={boms}
          onClose={() => setComplete(null)}
          onCompleted={fetchAll}
        />
      ) : null}
      <AlertDialog open={!!cancel} onOpenChange={(o) => !o && setCancel(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel {cancel?.id}?</AlertDialogTitle>
            <AlertDialogDescription>No stock will be consumed. The order stays in history as cancelled.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep order</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (cancel) void setStatus(cancel, "Cancelled");
                setCancel(null);
              }}
            >
              Cancel order
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {handoverTarget?.backendId ? (
        <OrderHandoverModal
          open={!!handoverTarget}
          onOpenChange={(open) => !open && setHandoverTarget(null)}
          kind="production_order"
          orderId={handoverTarget.backendId}
          orderCode={handoverTarget.id}
          subtitle={`${resolveProductName(handoverTarget.product, handoverTarget.productName, items)} · ${handoverTarget.customer}`}
          canEdit={canEditMfg || canCreate}
          onSaved={fetchAll}
        />
      ) : null}
    </>
  );
}

function CompletionDialog({
  order,
  items,
  boms,
  onClose,
  onCompleted,
}: {
  order: LiveOrder;
  items: LiveMfgItem[];
  boms: LiveBom[];
  onClose: () => void;
  onCompleted?: () => void;
}) {
  const b = boms.find((bm) => bm.product === order.product);
  const reqs = useMemo(() => (b ? requirement(b, order.planned, items) : []), [b, order, items]);

  const hasBackendLines = Array.isArray(order.lines) && order.lines.length > 0;
  const linesToRender = useMemo(() => {
    if (hasBackendLines) {
      return order.lines!.map((l: any) => {
        const bomLine = b?.lines.find((bl) => bl.code === l.item_code);
        const wastagePct = Number(l.wastage_percentage) || 0;
        const plannedQty = Number(l.planned_quantity) || 0;
        const net = bomLine && b ? (order.planned * bomLine.qty) / Math.max(1, b.output) : plannedQty / (1 + wastagePct / 100);
        return {
          code: l.item_code,
          name: l.item_name || l.item_code,
          unit: l.item_unit || "Nos",
          req: plannedQty,
          net,
          wastage: wastagePct,
          itemId: l.item,
          available: items.find((i) => i.code === l.item_code)?.stock ?? 0,
        };
      });
    }
    return reqs.map((r) => ({
      code: r.code,
      name: r.item.name,
      unit: r.item.unit,
      req: r.req,
      net: r.net,
      wastage: r.wastage,
      itemId: (r.item as any).backendId ?? (r.item as any).id,
      available: r.available,
    }));
  }, [hasBackendLines, order.lines, order.planned, b, reqs, items]);

  const [actual, setActual] = useState<Record<string, number>>(() =>
    Object.fromEntries(linesToRender.map((r) => [r.code, r.req])),
  );
  const [produced, setProduced] = useState(order.planned);
  const [wastageQty, setWastageQty] = useState(0);
  const [reserveExcessQty, setReserveExcessQty] = useState(0);
  const [reserveBoxLoc, setReserveBoxLoc] = useState("");
  const [reserveNotes, setReserveNotes] = useState("");
  const [result, setResult] = useState<{ before: Record<string, number>; after: Record<string, number> } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const fg = items.find((i) => i.code === order.product) || {
    code: order.product,
    name: order.productName || order.product,
    stock: 0,
    unit: "Nos",
  };

  const confirm = async () => {
    setSubmitting(true);
    try {
      const targetId = order.backendId || order.id;
      const beforeMap = Object.fromEntries([[fg.code, fg.stock], ...linesToRender.map((r) => [r.code, r.available])]);
      const payload: any = {
        produced_quantity: produced,
        wastage_quantity: wastageQty,
      };
      if (reserveExcessQty > 0 && reserveBoxLoc.trim()) {
        payload.reserve_excess_quantity = reserveExcessQty;
        payload.reserve_storage_location = reserveBoxLoc.trim();
        payload.reserve_notes = reserveNotes.trim();
      }

      const consumptions = linesToRender
        .filter((l) => l.itemId)
        .map((l) => ({
          item: l.itemId,
          actual_quantity: actual[l.code] ?? l.req,
        }));
      if (consumptions.length > 0) payload.consumptions = consumptions;

      await api.post(`/manufacturing/orders/${targetId}/complete/`, payload);
      const freshItemsRes = await api.get<any>("/catalog/items/?page_size=100").catch(() => null);
      const freshItems = freshItemsRes ? unwrap(freshItemsRes).map(mapApiItem) : [];
      const afterMap: Record<string, number> = {
        [fg.code]: freshItems.find((i) => i.code === fg.code)?.stock ?? fg.stock + produced,
        ...Object.fromEntries(
          linesToRender.map((r) => [
            r.code,
            freshItems.find((i) => i.code === r.code)?.stock ?? Math.max(0, r.available - (actual[r.code] ?? r.req)),
          ]),
        ),
      };

      setResult({ before: beforeMap, after: afterMap });
      toast.success(`${order.id} completed — ${qty(produced)} units recorded`);
      onCompleted?.();
    } catch (err: any) {
      toast.error(err?.message || "Failed to record production completion");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{result ? "Production completed" : `Complete ${order.id}`}</DialogTitle>
          <DialogDescription>
            {fg.name} · batch {order.batch}
          </DialogDescription>
        </DialogHeader>
        {result ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4">
              <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-destructive">
                <ArrowDownRight className="size-4" /> Raw materials consumed
              </p>
              <ul className="space-y-1.5 text-sm">
                {linesToRender.map((r) => (
                  <li key={r.code} className="flex justify-between gap-2">
                    <span className="truncate">{short(r.name)}</span>
                    <span className="shrink-0 tabular">
                      <M>{qty(result.before[r.code] ?? 0)}</M> → <b>{qty(result.after[r.code] ?? 0)}</b>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-lg border border-success/30 bg-success/10 p-4">
              <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-success">
                <ArrowUpRight className="size-4" /> Finished goods produced
              </p>
              <p className="text-sm">{fg.name}</p>
              <p className="mt-2 text-2xl font-semibold tabular">
                <span className="text-base font-normal text-muted-foreground">{qty(result.before[fg.code] ?? 0)} →</span>{" "}
                {qty(result.after[fg.code] ?? 0)}
              </p>
              <p className="text-xs text-muted-foreground">
                +{qty(produced)} {fg.unit} · batch {order.batch}
              </p>
            </div>
          </div>
        ) : (
          <div className="max-h-[60vh] space-y-4 overflow-auto">
            <div>
              <p className="mb-2 text-sm font-semibold">Materials consumed</p>
              <div className="rounded-md border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Material</TableHead>
                      <TableHead className="text-right">Required</TableHead>
                      <TableHead className="w-32 text-right">Actual used</TableHead>
                      <TableHead className="text-right">Extra variance</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {linesToRender.map((r) => {
                      const a = actual[r.code] ?? r.req;
                      const variance = a - r.net;
                      return (
                        <TableRow key={r.code}>
                          <TableCell>{r.name}</TableCell>
                          <TableCell className="text-right tabular">{qty(r.req, r.unit)}</TableCell>
                          <TableCell>
                            <Input
                              type="number"
                              step="0.001"
                              min={0}
                              value={a}
                              onChange={(e) => setActual({ ...actual, [r.code]: Number(e.target.value) })}
                              className={cn("h-8 text-right", a > r.available && "border-destructive")}
                            />
                          </TableCell>
                          <TableCell className={cn("text-right tabular", variance > r.net * (r.wastage / 100) + 0.0001 && "text-destructive")}>
                            {qty(Math.max(0, Math.round(variance * 1000) / 1000))}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </div>
            <div>
              <p className="mb-2 text-sm font-semibold">Finished goods produced</p>
              <div className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-4">
                <div>
                  <M>Product</M>
                  <p className="text-sm font-medium">{short(fg.name)}</p>
                </div>
                <Field label="Good quantity" required>
                  <Input
                    type="number"
                    min={0}
                    value={produced}
                    onChange={(e) => {
                      const v = Math.max(0, Number(e.target.value));
                      setProduced(v);
                      setWastageQty(Math.max(0, order.planned - v));
                    }}
                  />
                </Field>
                <Field label="Wastage / Scrap qty">
                  <Input
                    type="number"
                    min={0}
                    value={wastageQty}
                    onChange={(e) => setWastageQty(Math.max(0, Number(e.target.value)))}
                  />
                </Field>
                <div>
                  <M>Batch</M>
                  <p className="font-mono text-sm">{order.batch}</p>
                </div>
              </div>
            </div>
            {(order.customerId || order.salesOrderId) ? (
              <div className="rounded-md border border-dashed border-border bg-muted/20 p-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Optional: Store extra / buffer units in Customer Reserve Box
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="Extra buffer qty (stored)">
                    <Input
                      type="number"
                      min={0}
                      value={reserveExcessQty}
                      onChange={(e) => setReserveExcessQty(Math.max(0, Number(e.target.value)))}
                      placeholder="e.g. 100"
                    />
                  </Field>
                  <Field label="Box / Rack location">
                    <Input
                      value={reserveBoxLoc}
                      onChange={(e) => setReserveBoxLoc(e.target.value)}
                      placeholder="e.g. Rack A2 · Box #14"
                    />
                  </Field>
                  <Field label="Reserve remarks">
                    <Input
                      value={reserveNotes}
                      onChange={(e) => setReserveNotes(e.target.value)}
                      placeholder="Extra buffer cards"
                    />
                  </Field>
                </div>
              </div>
            ) : null}
          </div>
        )}
        <DialogFooter>
          {result ? (
            <>
              <Button variant="outline" asChild>
                <Link to="/inventory/$section" params={{ section: "movements" }}>
                  View stock movements
                </Link>
              </Button>
              <Button onClick={onClose}>Done</Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button disabled={submitting || produced <= 0} onClick={confirm}>
                <CheckCircle2 className="size-4" /> {submitting ? "Recording..." : "Confirm completion"}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ProductionHistory() {
  const [items, setItems] = useState<LiveMfgItem[]>([]);
  const [boms, setBoms] = useState<LiveBom[]>([]);
  const [rows, setRows] = useState<LiveOrder[]>([]);

  useEffect(() => {
    Promise.all([
      api.get<any>("/manufacturing/orders/?page_size=100"),
      api.get<any>("/catalog/items/?page_size=100"),
      api.get<any>("/catalog/boms/?page_size=100"),
    ])
      .then(([ordersRes, itemsRes, bomsRes]) => {
        setItems(unwrap(itemsRes).map(mapApiItem));
        setBoms(unwrap(bomsRes).map(mapApiBom));
        const filtered = unwrap(ordersRes).filter((o: any) => o.status === "Completed" || o.status === "Cancelled");
        setRows(filtered.map(mapApiOrder));
      })
      .catch(() => {});
  }, []);

  return (
    <>
      <SectionHeader
        title="Production history"
        description="Completed and cancelled production with yield and wastage."
        actions={<ExportButtons exportEndpoint="/manufacturing/orders/export/?status__in=Completed,Cancelled" filenamePrefix="production_history" moduleName="Manufacturing" />}
      />
      {rows.length === 0 ? (
        <Panel>
          <EmptyState
            title="No completed or cancelled orders yet"
            description="Orders move to History once marked Completed or Cancelled in Manufacturing → Production Orders."
          />
        </Panel>
      ) : null}
      <DataTable
        rows={rows}
        getId={(p) => p.id}
        entity="production record"
        search={(p) => `${p.id} ${resolveProductName(p.product, p.productName, items)} ${p.batch}`}
        date={(p) => p.iso}
        removeLabel={null}
        filters={[{ label: "Statuses", get: (p) => p.status }]}
        columns={[
          { key: "id", header: "Order", sort: (p) => p.id, render: (p) => <span className="font-medium">{p.id}</span> },
          { key: "date", header: "Date", sort: (p) => p.iso, render: (p) => p.date },
          { key: "prod", header: "Product", render: (p) => short(resolveProductName(p.product, p.productName, items)) },
          { key: "batch", header: "Batch", render: (p) => <span className="font-mono text-xs">{p.batch}</span> },
          { key: "plan", header: "Planned", align: "right", render: (p) => qty(p.planned) },
          { key: "done", header: "Produced", align: "right", sort: (p) => p.produced, render: (p) => qty(p.produced) },
          {
            key: "yield",
            header: "Yield",
            align: "right",
            sort: (p) => (p.planned > 0 ? p.produced / p.planned : 0),
            render: (p) => (p.produced ? `${((p.produced / Math.max(1, p.planned)) * 100).toFixed(1)}%` : <M>—</M>),
          },
          { key: "as", header: "By", render: (p) => p.assigned },
          { key: "st", header: "Status", render: (p) => <StatusBadge status={p.status} /> },
        ]}
        detail={(p) => {
          const b = boms.find((bm) => bm.product === p.product);
          return (
            <DetailGrid
              items={[
                ["Product", resolveProductName(p.product, p.productName, items)],
                ["Batch", p.batch],
                ["Planned", qty(p.planned)],
                ["Produced", qty(p.produced)],
                ["Wastage", qty(p.wastage)],
                ["Customer / purpose", p.customer],
                ["Assigned", p.assigned],
                ["Estimated cost", inr(p.produced * (b ? bomCost(b, items) : 0))],
              ]}
            />
          );
        }}
      />
    </>
  );
}

export function MfgOperations() {
  const canEditMfg = useCan("Edit", "Manufacturing");
  const [orders, setOrders] = useState<LiveOrder[]>([]);
  const [items, setItems] = useState<LiveMfgItem[]>([]);

  const fetchOperations = () => {
    Promise.all([
      api.get<any>("/manufacturing/orders/?page_size=100"),
      api.get<any>("/catalog/items/?page_size=100"),
    ])
      .then(([ordersRes, itemsRes]) => {
        setOrders(unwrap(ordersRes).map(mapApiOrder));
        setItems(unwrap(itemsRes).map(mapApiItem));
      })
      .catch(() => {});
  };

  useEffect(() => {
    fetchOperations();
  }, []);

  const quickMove = async (o: LiveOrder, status: "In Production" | "Completed") => {
    if (!o.backendId) return;
    try {
      if (status === "In Production") {
        await api.patch(`/manufacturing/orders/${o.backendId}/`, { status: "In Production" });
      } else {
        await api.post(`/manufacturing/orders/${o.backendId}/complete/`, {
          produced_quantity: o.planned,
          wastage_quantity: 0,
        });
      }
      toast.success(`${o.id} updated to ${status}`);
      fetchOperations();
    } catch (err: any) {
      toast.error(err?.message || "Failed to update order status");
    }
  };

  const inProduction = orders.filter((o) => o.status === "In Production");
  const planned = orders.filter((o) => o.status === "Planned");
  const completed = orders.filter((o) => o.status === "Completed");

  return (
    <>
      <SectionHeader
        title="Manufacturing operations"
        description="Live shop floor batch execution, stages, and work order transitions."
        actions={<ExportButtons exportEndpoint="/manufacturing/orders/export/" filenamePrefix="mfg_operations" moduleName="Manufacturing" />}
      />
      <div className="grid gap-3 sm:grid-cols-4">
        <KpiCard label="Active batches" value={String(inProduction.length)} tone="up" hint="Running on shop floor" />
        <KpiCard label="Queued runs" value={String(planned.length)} hint="Planned / awaiting start" />
        <KpiCard label="Completed runs" value={String(completed.length)} />
        <KpiCard label="Total batch units" value={qty(sum(inProduction, (o) => o.planned))} hint="Units in progress" />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title="Production work centers & stages" className="xl:col-span-2">
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-lg border border-border p-4">
              <Layers className="mt-0.5 size-5 text-accent" />
              <div>
                <p className="font-semibold">Station 1: Raw Material Preparation &amp; Allocation</p>
                <p className="text-xs text-muted-foreground">Checks BOM recipes and verifies PVC cores, overlay films and lanyards before dispatching to lines.</p>
                <p className="mt-2 text-xs font-medium text-primary">{planned.length} order(s) queued for allocation</p>
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-lg border border-primary/40 bg-primary/5 p-4">
              <Factory className="mt-0.5 size-5 text-primary" />
              <div>
                <p className="font-semibold">Station 2: Thermal Printing &amp; Lamination Press</p>
                <p className="text-xs text-muted-foreground">High-precision digital card printing, hot-press lamination and die-cutting.</p>
                <p className="mt-2 text-xs font-medium text-accent">{inProduction.length} active batch run(s) executing</p>
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-lg border border-border p-4">
              <CheckCircle2 className="mt-0.5 size-5 text-success" />
              <div>
                <p className="font-semibold">Station 3: Quality Inspection &amp; Finished Goods Staging</p>
                <p className="text-xs text-muted-foreground">Scrap quantification, barcode verification, and lot packaging.</p>
                <p className="mt-2 text-xs font-medium text-success">{completed.length} completed batch runs closed</p>
              </div>
            </div>
          </div>
        </Panel>

        <Panel title="Active shop floor batches" bodyClassName="p-0">
          {inProduction.length === 0 ? (
            <div className="p-6 text-center text-sm text-muted-foreground">No active batch runs executing right now.</div>
          ) : (
            <ul className="divide-y divide-border">
              {inProduction.map((o) => (
                <li key={o.id} className="p-4 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-accent">{o.id}</span>
                    <StatusBadge status={o.status} />
                  </div>
                  <p className="mt-1 font-semibold">{short(resolveProductName(o.product, o.productName, items))}</p>
                  <p className="text-xs text-muted-foreground">
                    Batch: {o.batch} · {qty(o.planned)} units
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">Assigned to: {o.assigned}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="Shop floor execution schedule" bodyClassName="p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Order</TableHead>
              <TableHead>Batch</TableHead>
              <TableHead>Product</TableHead>
              <TableHead>Date</TableHead>
              <TableHead className="text-right">Planned qty</TableHead>
              <TableHead>Supervisor</TableHead>
              <TableHead>Execution status</TableHead>
              {canEditMfg ? <TableHead className="text-right">Action</TableHead> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {orders.slice(0, 20).map((o) => (
              <TableRow key={o.id}>
                <TableCell className="font-medium text-accent">{o.id}</TableCell>
                <TableCell className="font-mono text-xs">{o.batch}</TableCell>
                <TableCell>{short(resolveProductName(o.product, o.productName, items))}</TableCell>
                <TableCell className="text-muted-foreground">{o.date}</TableCell>
                <TableCell className="text-right tabular font-medium">{qty(o.planned)}</TableCell>
                <TableCell>{o.assigned}</TableCell>
                <TableCell><StatusBadge status={o.status} /></TableCell>
                {canEditMfg ? (
                  <TableCell className="text-right">
                    {o.status === "Planned" ? (
                      <Button size="sm" variant="outline" onClick={() => void quickMove(o, "In Production")}>
                        Start
                      </Button>
                    ) : o.status === "In Production" ? (
                      <Button size="sm" variant="outline" onClick={() => void quickMove(o, "Completed")}>
                        Complete
                      </Button>
                    ) : null}
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Panel>
    </>
  );
}
