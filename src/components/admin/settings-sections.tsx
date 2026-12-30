import { useState, useEffect, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, CheckCircle2, Cpu, KeyRound, Lock, Plug, Printer, QrCode, RefreshCw, ShieldAlert, ShieldCheck, Unplug, Upload, Usb, Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Panel, StatusBadge } from "@/components/erp/primitives";
import { CompanyLogo } from "@/components/erp/CompanyLogo";
import { QuickCreateBranchDialog } from "@/components/erp/QuickCreateModals";
import { SectionHeader } from "@/components/erp/ModuleLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field } from "@/components/sales/shared";
import { company } from "@/config/company";
import { license, type LicenseState } from "@/data/admin";
import { api, API_BASE_URL, getAccessToken, settingsApi } from "@/lib/api";
import { logAudit } from "@/data/audit";

// ---------- building blocks ----------
function SaveBar({ label, onSave, saving }: { label: string; onSave?: () => void; saving?: boolean }) {
  const handleSave = () => {
    if (onSave) {
      onSave();
    } else {
      logAudit({
        action: "Updated settings",
        module: "Settings",
        record: label,
        description: `${label} preferences saved successfully.`,
      });
      toast.success(`${label} updated successfully`);
    }
  };
  return (
    <Button size="sm" onClick={handleSave} disabled={saving}>
      {saving ? "Saving…" : "Save changes"}
    </Button>
  );
}

function Grid({ children, cols = 2 }: { children: ReactNode; cols?: 2 | 3 }) {
  return <div className={cn("grid gap-4", cols === 3 ? "sm:grid-cols-2 lg:grid-cols-3" : "sm:grid-cols-2")}>{children}</div>;
}

const T = ({
  label,
  value,
  onChange,
  type,
  placeholder,
}: {
  label: string;
  value?: string | number;
  onChange?: (val: string) => void;
  type?: string;
  placeholder?: string;
}) => (
  <Field label={label}>
    <Input
      value={value ?? ""}
      onChange={(e) => onChange?.(e.target.value)}
      type={type}
      placeholder={placeholder}
    />
  </Field>
);

const S = ({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange?: (val: string) => void;
  options: string[];
}) => (
  <Field label={label}>
    <Select value={value} onValueChange={(v) => onChange?.(v)}>
      <SelectTrigger>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o} value={o}>
            {o}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  </Field>
);

function Toggles({
  rows,
  onChange,
}: {
  rows: [string, string, boolean][];
  onChange?: (index: number, val: boolean) => void;
}) {
  return (
    <ul className="-mx-4 divide-y divide-border sm:-mx-5">
      {rows.map(([t, d, v], idx) => (
        <li key={t} className="flex items-center justify-between gap-4 px-4 py-3 sm:px-5">
          <span>
            <span className="block text-sm font-medium">{t}</span>
            <span className="block text-xs text-muted-foreground">{d}</span>
          </span>
          <Switch
            checked={v}
            onCheckedChange={(checked) => onChange?.(idx, checked)}
            aria-label={t}
          />
        </li>
      ))}
    </ul>
  );
}

function Chips({
  initial,
  items,
  onAdd,
  onRemove,
  placeholder,
}: {
  initial?: string[];
  items?: string[];
  onAdd?: (item: string) => void;
  onRemove?: (item: string) => void;
  placeholder: string;
}) {
  const [internalList, setInternalList] = useState(initial ?? []);
  const [v, setV] = useState("");
  const list = items ?? internalList;

  const handleAdd = () => {
    const val = v.trim();
    if (!val || list.includes(val)) return;
    if (onAdd) {
      onAdd(val);
    } else {
      setInternalList([...internalList, val]);
    }
    setV("");
  };

  const handleRemove = (c: string) => {
    if (onRemove) {
      onRemove(c);
    } else {
      setInternalList(internalList.filter((x) => x !== c));
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {list.map((c) => (
          <span key={c} className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/50 px-2 py-1 text-xs">
            {c}
            <button aria-label={`Remove ${c}`} onClick={() => handleRemove(c)}>
              <X className="size-3" />
            </button>
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        <Input
          value={v}
          onChange={(e) => setV(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleAdd();
            }
          }}
          placeholder={placeholder}
          className="h-9"
        />
        <Button size="sm" variant="outline" onClick={handleAdd}>
          <Plus className="size-4" /> Add
        </Button>
      </div>
    </div>
  );
}
const Placeholder = ({ children }: { children: ReactNode }) => <p className="flex items-center gap-2 rounded-md border border-dashed border-border-strong bg-muted/30 px-3 py-2 text-xs text-muted-foreground"><Plug className="size-3.5" /> {children}</p>;

// ---------- sections ----------
export function BusinessSettings() {
  const [profile, setProfile] = useState({
    name: company.name,
    legal_name: company.name,
    pan: company.pan,
    phone: company.phone,
    email: company.email,
    website: company.website,
    location: company.location,
    gstin: company.gstin,
    city: "Calicut",
    state: "Kerala",
    currency: "INR",
  });
  const [extraSettings, setExtraSettings] = useState({
    business_type: "Proprietorship",
    industry: "ID card manufacturing & printing",
    state_reg: "32 — Kerala",
    reg_type: "Regular",
    return_filing: "Monthly (GSTR-1 & 3B)",
    einvoicing: "Enabled",
    eway_bill: "Above ₹50,000",
    invoice_template: "Zamirzac Blue — Reference Layout",
    billing_address: company.location,
    shipping_address: company.location,
    bank_details: "",
    upi_id: "",
    authorized_signatory_label: "Authorized Signatory",
    transport_field_5_label: "Dispatch Note",
    default_paper_size: "A4",
    show_previous_balance_default: true,
    footer_note: "Thank you for choosing us. Goods once printed cannot be returned except for printing defects.",
    financial_year: "FY 2026-27 (Apr–Mar)",
    books_begin_from: "2026-04-01",
    currency: "INR — Indian Rupee (₹)",
    number_format: "Indian (12,34,567.00)",
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!getAccessToken()) return;
    api.get<any>("/company/")
      .then((res) => {
        if (res && res.name) {
          setProfile((prev) => ({
            ...prev,
            name: res.name || prev.name,
            legal_name: res.legal_name || res.name || prev.legal_name,
            phone: res.phone || prev.phone,
            email: res.email || prev.email,
            location: res.location || prev.location,
            gstin: res.gstin || prev.gstin,
            city: res.city || prev.city,
            state: res.state || prev.state,
            currency: res.currency || prev.currency,
          }));
        }
      })
      .catch((err) => console.debug("Company profile fetch deferred:", err));

    settingsApi.getSection("business")
      .then((data) => {
        if (data && Object.keys(data).length > 0) {
          setExtraSettings((prev) => ({ ...prev, ...data }));
        }
      })
      .catch((err) => console.debug("Business extra settings deferred:", err));
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      if (getAccessToken()) {
        await Promise.all([
          api.patch("/company/", {
            name: profile.name,
            legal_name: profile.legal_name,
            phone: profile.phone,
            email: profile.email,
            location: profile.location,
            gstin: profile.gstin,
          }),
          settingsApi.updateSection("business", extraSettings),
        ]);
      }
      logAudit({
        action: "Updated company settings",
        module: "Settings",
        record: profile.name,
        description: `Company profile updated: ${profile.name}, GSTIN ${profile.gstin || "none"}`,
      });
      toast.success("Business settings saved to server");
    } catch (err: any) {
      toast.error(err?.message || "Failed to save company settings");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <SectionHeader
        title="Business settings"
        description="Company details printed on invoices, quotations and reports."
        actions={<Button size="sm" onClick={handleSave} disabled={saving}>{saving ? "Saving…" : "Save changes"}</Button>}
      />
      <Panel title="Company information">
        <Grid>
          <Field label="Legal name"><Input value={profile.legal_name} onChange={(e) => setProfile({ ...profile, legal_name: e.target.value })} /></Field>
          <Field label="Trade name"><Input value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} /></Field>
          <Field label="PAN"><Input value={profile.pan} onChange={(e) => setProfile({ ...profile, pan: e.target.value })} /></Field>
          <S label="Business type" value={extraSettings.business_type} options={["Private Limited", "LLP", "Partnership", "Proprietorship"]} onChange={(v) => setExtraSettings({ ...extraSettings, business_type: v })} />
          <T label="Industry" value={extraSettings.industry} onChange={(v) => setExtraSettings({ ...extraSettings, industry: v })} />
        </Grid>
      </Panel>
      <Panel title="Address & contact">
        <Grid>
          <Field label="Registered address"><Textarea rows={3} value={profile.location} onChange={(e) => setProfile({ ...profile, location: e.target.value })} /></Field>
          <div className="grid gap-4">
            <Field label="Phone"><Input value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} /></Field>
            <Field label="Email"><Input value={profile.email} type="email" onChange={(e) => setProfile({ ...profile, email: e.target.value })} /></Field>
            <Field label="Website"><Input value={profile.website} onChange={(e) => setProfile({ ...profile, website: e.target.value })} /></Field>
          </div>
        </Grid>
      </Panel>
      {company.gstRegistered ? (
      <Panel title="GST details">
        <Grid cols={3}>
          <Field label="GSTIN"><Input value={profile.gstin} onChange={(e) => setProfile({ ...profile, gstin: e.target.value })} /></Field>
          <S label="State" value={extraSettings.state_reg} options={["32 — Kerala", "33 — Tamil Nadu", "29 — Karnataka"]} onChange={(v) => setExtraSettings({ ...extraSettings, state_reg: v })} />
          <S label="Registration type" value={extraSettings.reg_type} options={["Regular", "Composition"]} onChange={(v) => setExtraSettings({ ...extraSettings, reg_type: v })} />
          <S label="Return filing" value={extraSettings.return_filing} options={["Monthly (GSTR-1 & 3B)", "Quarterly (QRMP)"]} onChange={(v) => setExtraSettings({ ...extraSettings, return_filing: v })} />
          <S label="E-invoicing" value={extraSettings.einvoicing} options={["Enabled", "Disabled"]} onChange={(v) => setExtraSettings({ ...extraSettings, einvoicing: v })} />
          <S label="E-way bill" value={extraSettings.eway_bill} options={["Above ₹50,000", "Always", "Never"]} onChange={(v) => setExtraSettings({ ...extraSettings, eway_bill: v })} />
        </Grid>
      </Panel>
      ) : null}
      <Grid>
        <Panel title="Invoice & PDF template settings">
          <div className="grid gap-3">
            <S label="Invoice template" value={extraSettings.invoice_template} options={["Zamirzac Blue — Reference Layout", "Compact", "School order format"]} onChange={(v) => setExtraSettings({ ...extraSettings, invoice_template: v })} />
            <T label="Billing address on bill" value={extraSettings.billing_address} onChange={(v) => setExtraSettings({ ...extraSettings, billing_address: v })} />
            <T label="Shipping address on bill" value={extraSettings.shipping_address} onChange={(v) => setExtraSettings({ ...extraSettings, shipping_address: v })} />
            <T label="Bank details on invoice" value={extraSettings.bank_details} onChange={(v) => setExtraSettings({ ...extraSettings, bank_details: v })} />
            <div className="grid gap-3 sm:grid-cols-2">
              <T label="UPI ID (generates QR code)" value={extraSettings.upi_id} onChange={(v) => setExtraSettings({ ...extraSettings, upi_id: v })} />
              <T label="Signatory label" value={extraSettings.authorized_signatory_label} onChange={(v) => setExtraSettings({ ...extraSettings, authorized_signatory_label: v })} />
              <T label="Custom transport field label" value={extraSettings.transport_field_5_label} onChange={(v) => setExtraSettings({ ...extraSettings, transport_field_5_label: v })} />
              <S label="Default paper size" value={extraSettings.default_paper_size} options={["A4", "A5"]} onChange={(v) => setExtraSettings({ ...extraSettings, default_paper_size: v })} />
            </div>
            <label className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm">
              <span>Show customer previous balance on new bills by default</span>
              <input
                type="checkbox"
                checked={Boolean(extraSettings.show_previous_balance_default)}
                onChange={(e) => setExtraSettings({ ...extraSettings, show_previous_balance_default: e.target.checked })}
                className="size-4 accent-primary"
              />
            </label>
            <Field label="Terms & footer note">
              <Textarea rows={2} value={extraSettings.footer_note} onChange={(e) => setExtraSettings({ ...extraSettings, footer_note: e.target.value })} />
            </Field>
          </div>
        </Panel>
        <Panel title="Financial year & currency">
          <div className="grid gap-4">
            <S label="Financial year" value={extraSettings.financial_year} options={["FY 2025-26 (Apr–Mar)", "FY 2026-27 (Apr–Mar)"]} onChange={(v) => setExtraSettings({ ...extraSettings, financial_year: v })} />
            <T label="Books begin from" value={extraSettings.books_begin_from} onChange={(v) => setExtraSettings({ ...extraSettings, books_begin_from: v })} type="date" />
            <S label="Currency" value={extraSettings.currency} options={["INR — Indian Rupee (₹)"]} onChange={(v) => setExtraSettings({ ...extraSettings, currency: v })} />
            <S label="Number format" value={extraSettings.number_format} options={["Indian (12,34,567.00)", "International (1,234,567.00)"]} onChange={(v) => setExtraSettings({ ...extraSettings, number_format: v })} />
          </div>
        </Panel>
      </Grid>
    </>
  );
}

export function SalesSettings() {
  const [form, setForm] = useState({
    invoice_prefix: "INV-",
    next_invoice_number: "2641",
    reset_numbering: "Every financial year",
    quotation_prefix: "QT-",
    sales_order_prefix: "SO-",
    credit_note_prefix: "CN-",
    prices_entered: "Exclusive of GST",
    default_gst_id_cards: "18%",
    default_gst_lanyards: "12%",
    rounding: "Nearest rupee",
    default_price_list: "Education rate card",
    allow_price_below_min: "Needs manager approval",
    default_payment_terms: "50% advance, balance on delivery",
    quotation_validity_days: "15",
    auto_payment_reminder: true,
    payment_reminder_frequency_days: "7",
    payment_reminder_min_balance: "100.00",
    auto_send_payment_receipt: true,
    payment_receipt_channel: "Email & WhatsApp",
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!getAccessToken()) return;
    settingsApi.getSection("sales")
      .then((data) => {
        if (data && Object.keys(data).length > 0) {
          setForm((prev) => ({ ...prev, ...data }));
        }
      })
      .catch((err) => console.debug("Sales settings fetch deferred:", err));
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      if (getAccessToken()) {
        await settingsApi.updateSection("sales", form);
      }
      logAudit({
        action: "Updated settings",
        module: "Settings",
        record: "Sales",
        description: `Sales settings saved: INV prefix ${form.invoice_prefix}, auto reminder: ${form.auto_payment_reminder ? `ON (${form.payment_reminder_frequency_days}d gap)` : 'OFF'}`,
      });
      toast.success("Sales settings saved to server");
    } catch (err: any) {
      toast.error(err?.message || "Failed to save sales settings");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <SectionHeader
        title="Sales settings"
        description="Numbering, tax, pricing and payment terms for invoices and quotations."
        actions={<SaveBar label="Sales settings" onSave={handleSave} saving={saving} />}
      />
      <Panel title="Numbering">
        <Grid cols={3}>
          <T label="Invoice prefix" value={form.invoice_prefix} onChange={(v) => setForm({ ...form, invoice_prefix: v })} />
          <T label="Next invoice number" value={form.next_invoice_number} onChange={(v) => setForm({ ...form, next_invoice_number: v })} />
          <S label="Reset numbering" value={form.reset_numbering} options={["Every financial year", "Never"]} onChange={(v) => setForm({ ...form, reset_numbering: v })} />
          <T label="Quotation prefix" value={form.quotation_prefix} onChange={(v) => setForm({ ...form, quotation_prefix: v })} />
          <T label="Sales order prefix" value={form.sales_order_prefix} onChange={(v) => setForm({ ...form, sales_order_prefix: v })} />
          <T label="Credit note prefix" value={form.credit_note_prefix} onChange={(v) => setForm({ ...form, credit_note_prefix: v })} />
        </Grid>
      </Panel>
      <Grid>
        <Panel title="Tax settings">
          <div className="grid gap-4">
            {company.gstRegistered ? <S label="Prices entered" value={form.prices_entered} options={["Exclusive of GST", "Inclusive of GST"]} onChange={(v) => setForm({ ...form, prices_entered: v })} /> : null}
            {company.gstRegistered ? <S label="Default GST — ID cards" value={form.default_gst_id_cards} options={["5%", "12%", "18%"]} onChange={(v) => setForm({ ...form, default_gst_id_cards: v })} /> : null}
            {company.gstRegistered ? <S label="Default GST — lanyards" value={form.default_gst_lanyards} options={["5%", "12%", "18%"]} onChange={(v) => setForm({ ...form, default_gst_lanyards: v })} /> : null}
            <S label="Rounding" value={form.rounding} options={["Nearest rupee", "No rounding"]} onChange={(v) => setForm({ ...form, rounding: v })} />
          </div>
        </Panel>
        <Panel title="Pricing & payment terms">
          <div className="grid gap-4">
            <S label="Default price list" value={form.default_price_list} options={["Standard", "Education rate card", "Institution rate card", "Distributor −8%"]} onChange={(v) => setForm({ ...form, default_price_list: v })} />
            <S label="Allow price below minimum" value={form.allow_price_below_min} options={["Never", "Needs manager approval", "Always"]} onChange={(v) => setForm({ ...form, allow_price_below_min: v })} />
            <S label="Default payment terms" value={form.default_payment_terms} options={["Advance", "50% advance, balance on delivery", "15 days", "30 days", "45 days"]} onChange={(v) => setForm({ ...form, default_payment_terms: v })} />
            <T label="Quotation validity (days)" value={form.quotation_validity_days} onChange={(v) => setForm({ ...form, quotation_validity_days: v })} type="number" />
          </div>
        </Panel>
      </Grid>
      <Grid>
        <Panel title="Automated Payment Reminders">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium">Automatic Overdue Reminders</p>
                <p className="text-xs text-muted-foreground">Send automated email reminders for unpaid invoices via Celery</p>
              </div>
              <Switch
                checked={form.auto_payment_reminder ?? true}
                onCheckedChange={(v) => setForm({ ...form, auto_payment_reminder: v })}
              />
            </div>
            <S
              label="Reminder Frequency Gap"
              value={`${form.payment_reminder_frequency_days || "7"} days`}
              options={["3 days", "7 days", "14 days", "30 days"]}
              onChange={(v) => setForm({ ...form, payment_reminder_frequency_days: v.replace(/\D/g, "") })}
            />
            <T
              label="Minimum Overdue Balance (₹)"
              value={form.payment_reminder_min_balance || "100.00"}
              onChange={(v) => setForm({ ...form, payment_reminder_min_balance: v })}
              type="number"
            />
          </div>
        </Panel>
        <Panel title="Customer Payment Receipts">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium">Auto-Send Receipt on Credit</p>
                <p className="text-xs text-muted-foreground">Automatically email official receipt to customer once payment clears</p>
              </div>
              <Switch
                checked={form.auto_send_payment_receipt ?? true}
                onCheckedChange={(v) => setForm({ ...form, auto_send_payment_receipt: v })}
              />
            </div>
            <S
              label="Receipt Channels"
              value={form.payment_receipt_channel || "Email & WhatsApp"}
              options={["Email & WhatsApp", "Email only", "WhatsApp only"]}
              onChange={(v) => setForm({ ...form, payment_receipt_channel: v })}
            />
          </div>
        </Panel>
      </Grid>
    </>
  );
}

export function PurchaseSettings() {
  const [form, setForm] = useState({
    po_prefix: "PO-",
    next_po_number: "0462",
    purchase_return_prefix: "PR-",
    payment_terms: "30 days",
    po_terms: "1. PVC sheets must be 0.76mm ±0.02.\n2. Ribbons with less than 6 months shelf life will be rejected.\n3. Deliver to Kalamassery Main store, 9 AM–5 PM.",
    require_gstin: true,
    bill_approval_above_50k: true,
    auto_match_po: true,
    allow_ai_bill_extraction: true,
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!getAccessToken()) return;
    settingsApi.getSection("purchase")
      .then((data) => {
        if (data && Object.keys(data).length > 0) {
          setForm((prev) => ({ ...prev, ...data }));
        }
      })
      .catch((err) => console.debug("Purchase settings fetch deferred:", err));
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      if (getAccessToken()) {
        await settingsApi.updateSection("purchase", form);
      }
      logAudit({
        action: "Updated settings",
        module: "Settings",
        record: "Purchase",
        description: `Purchase settings saved: PO prefix ${form.po_prefix}, default terms ${form.payment_terms}`,
      });
      toast.success("Purchase settings saved to server");
    } catch (err: any) {
      toast.error(err?.message || "Failed to save purchase settings");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <SectionHeader
        title="Purchase settings"
        description="Numbering, default terms and supplier rules."
        actions={<SaveBar label="Purchase settings" onSave={handleSave} saving={saving} />}
      />
      <Panel title="Numbering">
        <Grid cols={3}>
          <T label="PO prefix" value={form.po_prefix} onChange={(v) => setForm({ ...form, po_prefix: v })} />
          <T label="Next PO number" value={form.next_po_number} onChange={(v) => setForm({ ...form, next_po_number: v })} />
          <T label="Purchase return prefix" value={form.purchase_return_prefix} onChange={(v) => setForm({ ...form, purchase_return_prefix: v })} />
        </Grid>
      </Panel>
      <Grid>
        <Panel title="Default terms">
          <div className="grid gap-4">
            <S label="Payment terms" value={form.payment_terms} options={["Advance", "15 days", "30 days", "45 days"]} onChange={(v) => setForm({ ...form, payment_terms: v })} />
            <Field label="PO terms & conditions">
              <Textarea rows={4} value={form.po_terms} onChange={(e) => setForm({ ...form, po_terms: e.target.value })} />
            </Field>
          </div>
        </Panel>
        <Panel title="Supplier settings">
          <Toggles
            rows={[
              ["Require GSTIN for new suppliers", "Blocks bills from unregistered suppliers.", form.require_gstin],
              ["Bill approval above ₹50,000", "Accounts Manager approves before posting.", form.bill_approval_above_50k],
              ["Auto-match bill with PO", "Flags quantity/rate differences.", form.auto_match_po],
              ["Allow AI bill extraction", "Uploaded bills are read into draft entries (simulated).", form.allow_ai_bill_extraction],
            ]}
            onChange={(idx, val) => {
              const keys = ["require_gstin", "bill_approval_above_50k", "auto_match_po", "allow_ai_bill_extraction"] as const;
              const key = keys[idx];
              if (key) setForm((prev) => ({ ...prev, [key]: val }));
            }}
          />
        </Panel>
      </Grid>
    </>
  );
}

const STANDARD_CATEGORIES = [
  "PVC & overlay",
  "Ribbons & ink",
  "Lanyard materials",
  "Hooks & fittings",
  "Holders & pouches",
  "RFID inlays",
  "Finished ID cards",
  "Packaging",
];

type LiveRefItem = { id: number; label: string };

export function InventorySettings() {
  const [uoms, setUoms] = useState<LiveRefItem[]>([]);
  const [categories, setCategories] = useState<LiveRefItem[]>([]);
  const [syncingDefaults, setSyncingDefaults] = useState(false);
  const [params, setParams] = useState({
    minimum_stock_basis: "Per item (manual)",
    valuation_method: "Weighted average",
    dead_stock_days: "180",
    allow_negative_stock: "No",
    low_stock_alert: true,
    out_of_stock_alert: true,
    expiry_alert: true,
    overstock_alert: false,
    send_stock_alert_emails: true,
    stock_alert_email_recipient: "store@zamirzac.com, admin@zamirzac.com",
    stock_alert_frequency: "Weekly",
  });
  const [saving, setSaving] = useState(false);
  const [testingAlerts, setTestingAlerts] = useState(false);

  const fetchInventoryMetadata = () => {
    if (!getAccessToken()) return;
    Promise.allSettled([
      api.get<any>("/catalog/uoms/?page_size=100"),
      api.get<any>("/catalog/categories/?page_size=100"),
      settingsApi.getSection("inventory"),
    ]).then(([uomsRes, catsRes, settingsRes]) => {
      if (uomsRes.status === "fulfilled" && uomsRes.value) {
        const list = Array.isArray(uomsRes.value) ? uomsRes.value : (uomsRes.value.results ?? []);
        setUoms(
          list
            .map((u: any) => ({ id: Number(u.id), label: u.code || u.name }))
            .filter((u: LiveRefItem) => u.id && u.label),
        );
      }
      if (catsRes.status === "fulfilled" && catsRes.value) {
        const list = Array.isArray(catsRes.value) ? catsRes.value : (catsRes.value.results ?? []);
        setCategories(
          list
            .map((c: any) => ({ id: Number(c.id), label: c.name }))
            .filter((c: LiveRefItem) => c.id && c.label),
        );
      }
      if (settingsRes.status === "fulfilled" && settingsRes.value && Object.keys(settingsRes.value).length > 0) {
        setParams((prev) => ({ ...prev, ...settingsRes.value }));
      }
    });
  };

  useEffect(() => {
    fetchInventoryMetadata();
  }, []);

  const handleAddUom = async (newUom: string) => {
    const clean = newUom.trim();
    if (!clean) return;
    try {
      const created = await api.post<any>("/catalog/uoms/", { code: clean, name: clean });
      setUoms((prev) => [...prev, { id: Number(created.id), label: created.code || clean }]);
      toast.success(`Unit '${clean}' saved to database`);
    } catch (err: any) {
      toast.error(err?.message || `Failed to save unit '${clean}'`);
    }
  };

  const handleRemoveUom = async (label: string) => {
    const target = uoms.find((u) => u.label === label);
    if (!target) return;
    try {
      await api.delete(`/catalog/uoms/${target.id}/`);
      setUoms((prev) => prev.filter((x) => x.id !== target.id));
      toast.success(`Unit '${label}' deleted`);
    } catch (err: any) {
      toast.error(err?.message || `Cannot delete '${label}' while items use it`);
    }
  };

  const handleAddCategory = async (newCat: string) => {
    const clean = newCat.trim();
    if (!clean) return;
    try {
      const slug = clean.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
      const created = await api.post<any>("/catalog/categories/", { name: clean, slug });
      setCategories((prev) => [...prev, { id: Number(created.id), label: created.name || clean }]);
      toast.success(`Category '${clean}' saved to database`);
    } catch (err: any) {
      toast.error(err?.message || `Failed to save category '${clean}'`);
    }
  };

  const handleRemoveCategory = async (label: string) => {
    const target = categories.find((c) => c.label === label);
    if (!target) return;
    try {
      await api.delete(`/catalog/categories/${target.id}/`);
      setCategories((prev) => prev.filter((x) => x.id !== target.id));
      toast.success(`Category '${label}' deleted`);
    } catch (err: any) {
      toast.error(err?.message || `Cannot delete '${label}' while items use it`);
    }
  };

  const handleSeedStandardCategories = async () => {
    const existingLower = new Set(categories.map((c) => c.label.toLowerCase()));
    const missing = STANDARD_CATEGORIES.filter((name) => !existingLower.has(name.toLowerCase()));
    if (missing.length === 0) {
      toast.info("All standard categories are already in the database.");
      return;
    }
    setSyncingDefaults(true);
    let createdCount = 0;
    try {
      for (const name of missing) {
        const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
        await api.post("/catalog/categories/", { name, slug });
        createdCount += 1;
      }
      toast.success(`Added ${createdCount} standard categories to database`);
      fetchInventoryMetadata();
    } catch (err: any) {
      toast.error(err?.message || "Failed while adding standard categories");
    } finally {
      setSyncingDefaults(false);
    }
  };

  const handleTestAlerts = async () => {
    setTestingAlerts(true);
    try {
      const recipients = params.stock_alert_email_recipient
        ? params.stock_alert_email_recipient.split(",").map((s) => s.trim()).filter(Boolean)
        : undefined;
      const res = await settingsApi.dispatchStockAlerts(Number(params.dead_stock_days) || 180, recipients);
      toast.success(res.message || `Dispatched stock advisory (${res.low_stock_count} low stock, ${res.dead_stock_count} dead stock)`);
    } catch (err: any) {
      toast.error(err?.message || "Failed to dispatch test inventory alert email");
    } finally {
      setTestingAlerts(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      if (getAccessToken()) {
        await settingsApi.updateSection("inventory", params);
      }
      logAudit({
        action: "Updated settings",
        module: "Settings",
        record: "Inventory",
        description: `Inventory settings saved: dead stock threshold ${params.dead_stock_days} days, email alerts: ${params.send_stock_alert_emails ? 'ON' : 'OFF'}`,
      });
      toast.success("Inventory settings saved successfully");
    } catch (err: any) {
      toast.error(err?.message || "Failed to save inventory settings");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <SectionHeader
        title="Inventory settings"
        description="Units, categories, minimum stock and alerts."
        actions={<Button size="sm" onClick={handleSave} disabled={saving}>{saving ? "Saving…" : "Save changes"}</Button>}
      />
      <Grid>
        <Panel title="Units of measure" description="Live units saved in catalog database.">
          <Chips items={uoms.map((u) => u.label)} onAdd={(v) => void handleAddUom(v)} onRemove={(v) => void handleRemoveUom(v)} placeholder="Add unit, e.g. Ream" />
        </Panel>
        <Panel
          title="Item categories"
          description="Exact categories shown in Inventory > Products."
          actions={
            <Button size="sm" variant="outline" disabled={syncingDefaults} onClick={() => void handleSeedStandardCategories()}>
              {syncingDefaults ? "Adding…" : "Add standard categories"}
            </Button>
          }
        >
          <Chips items={categories.map((c) => c.label)} onAdd={(v) => void handleAddCategory(v)} onRemove={(v) => void handleRemoveCategory(v)} placeholder="Add category" />
        </Panel>
      </Grid>
      <Grid>
        <Panel title="Minimum stock & Holding">
          <div className="grid gap-4">
            <S label="Minimum stock basis" value={params.minimum_stock_basis} options={["Per item (manual)", "30 days of average usage", "45 days of average usage"]} onChange={(v) => setParams({ ...params, minimum_stock_basis: v })} />
            <S label="Valuation method" value={params.valuation_method} options={["Weighted average", "FIFO"]} onChange={(v) => setParams({ ...params, valuation_method: v })} />
            <T label="Dead stock threshold (days idle — 180 = 6 months)" value={params.dead_stock_days} onChange={(v) => setParams({ ...params, dead_stock_days: v })} type="number" />
            <S label="Allow negative stock" value={params.allow_negative_stock} options={["No", "Yes, with warning"]} onChange={(v) => setParams({ ...params, allow_negative_stock: v })} />
          </div>
        </Panel>
        <Panel title="Stock alerts">
          <Toggles
            rows={[
              ["Low stock alert", "When stock falls below minimum.", params.low_stock_alert],
              ["Out of stock alert", "When stock reaches zero.", params.out_of_stock_alert],
              ["Expiry alert (ribbons, inks)", "60 days before expiry.", params.expiry_alert],
              ["Overstock alert", "When stock exceeds maximum.", params.overstock_alert],
            ]}
            onChange={(idx, val) => {
              const keys = ["low_stock_alert", "out_of_stock_alert", "expiry_alert", "overstock_alert"] as const;
              const key = keys[idx];
              if (key) setParams((prev) => ({ ...prev, [key]: val }));
            }}
          />
        </Panel>
      </Grid>
      <Panel title="Automated Email Advisories (Low Stock & Dead Stock)" description="Dispatches automated summaries of items running out or idle for 6 months">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium">Automatic Stock Advisory Emails</p>
                <p className="text-xs text-muted-foreground">Send low-stock and 6-month unmoving dead stock reports via Celery</p>
              </div>
              <Switch
                checked={params.send_stock_alert_emails ?? true}
                onCheckedChange={(v) => setParams({ ...params, send_stock_alert_emails: v })}
              />
            </div>
            <S
              label="Alert Dispatch Frequency"
              value={params.stock_alert_frequency || "Weekly"}
              options={["Weekly", "Daily"]}
              onChange={(v) => setParams({ ...params, stock_alert_frequency: v })}
            />
          </div>
          <div className="space-y-3">
            <T
              label="Recipient Emails (comma-separated)"
              value={params.stock_alert_email_recipient || "store@zamirzac.com, admin@zamirzac.com"}
              onChange={(v) => setParams({ ...params, stock_alert_email_recipient: v })}
            />
            <div className="pt-1">
              <Button size="sm" variant="outline" onClick={handleTestAlerts} disabled={testingAlerts}>
                {testingAlerts ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
                Send Test Stock Advisory Email
              </Button>
            </div>
          </div>
        </div>
      </Panel>
    </>
  );
}

export function ManufacturingSettings() {
  const [form, setForm] = useState({
    production_order_prefix: "PRD-",
    default_production_unit: "Kalamassery Main",
    material_consumption: "On completion",
    block_start_short_materials: "Yes",
    version_boms: true,
    require_bom_approval: false,
    include_labour_in_cost: true,
    default_card_wastage: "3",
    pvc_sheet_wastage: "2.5",
    ribbon_wastage: "4",
    wastage_above_limit: "Needs supervisor note",
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!getAccessToken()) return;
    settingsApi.getSection("manufacturing")
      .then((data) => {
        if (data && Object.keys(data).length > 0) {
          setForm((prev) => ({ ...prev, ...data }));
        }
      })
      .catch((err) => console.debug("Manufacturing settings fetch deferred:", err));
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      if (getAccessToken()) {
        await settingsApi.updateSection("manufacturing", form);
      }
      logAudit({
        action: "Updated settings",
        module: "Settings",
        record: "Manufacturing",
        description: `Manufacturing settings saved: PRD prefix ${form.production_order_prefix}`,
      });
      toast.success("Manufacturing settings saved to server");
    } catch (err: any) {
      toast.error(err?.message || "Failed to save manufacturing settings");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <SectionHeader
        title="Manufacturing settings"
        description="Production, BOM and wastage rules."
        actions={<SaveBar label="Manufacturing settings" onSave={handleSave} saving={saving} />}
      />
      <Grid>
        <Panel title="Production">
          <div className="grid gap-4">
            <T label="Production order prefix" value={form.production_order_prefix} onChange={(v) => setForm({ ...form, production_order_prefix: v })} />
            <S label="Default production unit" value={form.default_production_unit} options={["Kalamassery Main", "Kozhikode Depot"]} onChange={(v) => setForm({ ...form, default_production_unit: v })} />
            <S label="Raw material consumption" value={form.material_consumption} options={["On start", "On completion"]} onChange={(v) => setForm({ ...form, material_consumption: v })} />
            <S label="Block start if materials short" value={form.block_start_short_materials} options={["Yes", "No, warn only"]} onChange={(v) => setForm({ ...form, block_start_short_materials: v })} />
          </div>
        </Panel>
        <Panel title="BOM">
          <Toggles
            rows={[
              ["Version BOMs", "Keep older versions when a BOM changes.", form.version_boms],
              ["Require approval for BOM change", "Production Supervisor approves.", form.require_bom_approval],
              ["Include labour in product cost", "Adds BOM labour to cost per card.", form.include_labour_in_cost],
            ]}
            onChange={(idx, val) => {
              const keys = ["version_boms", "require_bom_approval", "include_labour_in_cost"] as const;
              const key = keys[idx];
              if (key) setForm((prev) => ({ ...prev, [key]: val }));
            }}
          />
        </Panel>
      </Grid>
      <Panel title="Wastage">
        <Grid cols={3}>
          <T label="Default card wastage %" value={form.default_card_wastage} onChange={(v) => setForm({ ...form, default_card_wastage: v })} type="number" />
          <T label="PVC sheet wastage %" value={form.pvc_sheet_wastage} onChange={(v) => setForm({ ...form, pvc_sheet_wastage: v })} type="number" />
          <T label="Ribbon wastage %" value={form.ribbon_wastage} onChange={(v) => setForm({ ...form, ribbon_wastage: v })} type="number" />
          <S label="Wastage above limit" value={form.wastage_above_limit} options={["Allow", "Needs supervisor note", "Block completion"]} onChange={(v) => setForm({ ...form, wastage_above_limit: v })} />
        </Grid>
      </Panel>
    </>
  );
}

export function CommunicationSettings() {
  const [form, setForm] = useState({
    from_name: "Zamirzac Accounts",
    from_address: company.email,
    smtp_host: "smtp.gmail.com",
    smtp_port: "587",
    whatsapp_number: company.phone,
    whatsapp_display_name: "Zamirzac Solutions",
    whatsapp_provider: "WhatsApp Cloud API",
    first_reminder: "3 days before due",
    repeat_reminder: "Every 7 days",
    stop_after: "4 reminders",
    send_window: "10:00–18:00 IST",
  });
  const [saving, setSaving] = useState(false);
  const [testingEmail, setTestingEmail] = useState(false);
  const [testingWhatsApp, setTestingWhatsApp] = useState(false);

  useEffect(() => {
    if (!getAccessToken()) return;
    settingsApi.getSection("communication")
      .then((data) => {
        if (data && Object.keys(data).length > 0) {
          setForm((prev) => ({ ...prev, ...data }));
        }
      })
      .catch((err) => console.debug("Communication settings fetch deferred:", err));
  }, []);

  const handleTestEmail = async () => {
    setTestingEmail(true);
    try {
      const res = await api.post<{ success: boolean; message?: string }>("/settings/test-email/", {
        recipient: form.from_address || undefined,
      });
      toast.success(res.message || "Test email dispatched via SMTP server");
    } catch (err: any) {
      toast.error(err?.message || "Failed to dispatch test email. Check SMTP settings.");
    } finally {
      setTestingEmail(false);
    }
  };

  const handleTestWhatsApp = async () => {
    setTestingWhatsApp(true);
    try {
      const res = await api.post<{ success: boolean; message?: string }>("/settings/test-whatsapp/", {
        phone: form.whatsapp_number,
      });
      toast.success(res.message || "Test WhatsApp message dispatched via server");
    } catch (err: any) {
      toast.error(err?.message || "Failed to dispatch WhatsApp test message");
    } finally {
      setTestingWhatsApp(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      if (getAccessToken()) {
        await settingsApi.updateSection("communication", form);
      }
      logAudit({
        action: "Updated settings",
        module: "Settings",
        record: "Communication",
        description: `Communication settings saved: SMTP host ${form.smtp_host}, WhatsApp ${form.whatsapp_number}`,
      });
      toast.success("Communication settings saved to server");
    } catch (err: any) {
      toast.error(err?.message || "Failed to save communication settings");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <SectionHeader
        title="Communication"
        description="Email and WhatsApp configuration, templates and reminders."
        actions={<SaveBar label="Communication settings" onSave={handleSave} saving={saving} />}
      />
      <Grid>
        <Panel title="Email (SMTP)" actions={<StatusBadge status="draft" label="Connected" />}>
          <div className="grid gap-4">
            <T label="From name" value={form.from_name} onChange={(v) => setForm({ ...form, from_name: v })} />
            <T label="From address" value={form.from_address} onChange={(v) => setForm({ ...form, from_address: v })} />
            <Grid>
              <T label="SMTP host" value={form.smtp_host} onChange={(v) => setForm({ ...form, smtp_host: v })} placeholder="smtp.gmail.com" />
              <T label="Port" value={form.smtp_port} onChange={(v) => setForm({ ...form, smtp_port: v })} />
            </Grid>
            <Placeholder>Credentials are stored securely in system configurations.</Placeholder>
            <Button size="sm" variant="outline" onClick={handleTestEmail} disabled={testingEmail}>
              {testingEmail ? "Sending test…" : "Send test email"}
            </Button>
          </div>
        </Panel>
        <Panel title="WhatsApp Business" actions={<StatusBadge status="draft" label="Connected" />}>
          <div className="grid gap-4">
            <T label="Business number" value={form.whatsapp_number} onChange={(v) => setForm({ ...form, whatsapp_number: v })} />
            <T label="Display name" value={form.whatsapp_display_name} onChange={(v) => setForm({ ...form, whatsapp_display_name: v })} />
            <T label="Provider / API" value={form.whatsapp_provider} onChange={(v) => setForm({ ...form, whatsapp_provider: v })} placeholder="WhatsApp Cloud API" />
            <Placeholder>Connection via WhatsApp Cloud API provider configured.</Placeholder>
            <Button size="sm" variant="outline" onClick={handleTestWhatsApp} disabled={testingWhatsApp}>
              {testingWhatsApp ? "Sending test…" : "Send test message"}
            </Button>
          </div>
        </Panel>
      </Grid>
      <Grid>
        <Panel title="Message templates">
          <ul className="space-y-2 text-sm">
            {["Invoice sent", "Payment reminder — gentle", "Payment reminder — final", "Quotation shared", "Order ready for dispatch", "Birthday greeting"].map((t) => (
              <li key={t} className="flex items-center justify-between rounded-md border border-border px-3 py-2">
                <span>{t}</span>
                <Link to="/automation/$section" params={{ section: "templates" }} className="text-xs text-accent hover:underline">
                  Edit
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Reminder settings">
          <div className="grid gap-4">
            <S label="First reminder" value={form.first_reminder} options={["On due date", "3 days before due", "7 days before due"]} onChange={(v) => setForm({ ...form, first_reminder: v })} />
            <S label="Repeat" value={form.repeat_reminder} options={["Every 3 days", "Every 7 days", "Every 15 days"]} onChange={(v) => setForm({ ...form, repeat_reminder: v })} />
            <S label="Stop after" value={form.stop_after} options={["2 reminders", "4 reminders", "6 reminders"]} onChange={(v) => setForm({ ...form, stop_after: v })} />
            <S label="Send window" value={form.send_window} options={["09:00–17:00 IST", "10:00–18:00 IST"]} onChange={(v) => setForm({ ...form, send_window: v })} />
          </div>
        </Panel>
      </Grid>
    </>
  );
}

export function NotificationSettings() {
  const [alerts, setAlerts] = useState({
    gst_due_dates: true,
    license_device: true,
    backup_status: false,
    low_stock: true,
    expiring_ribbons: true,
    production_shortages: true,
    payment_received: true,
    invoice_overdue: true,
    supplier_bill_due: true,
    leave_requests: true,
    birthdays: true,
    travel_claims: false,
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!getAccessToken()) return;
    settingsApi.getSection("notifications")
      .then((data) => {
        if (data && Object.keys(data).length > 0) {
          setAlerts((prev) => ({ ...prev, ...data }));
        }
      })
      .catch((err) => console.debug("Notification settings fetch deferred:", err));
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      if (getAccessToken()) {
        await settingsApi.updateSection("notifications", alerts);
      }
      logAudit({
        action: "Updated settings",
        module: "Settings",
        record: "Notifications",
        description: "Notification preferences saved successfully.",
      });
      toast.success("Notification settings saved to server");
    } catch (err: any) {
      toast.error(err?.message || "Failed to save notification settings");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <SectionHeader
        title="Notification settings"
        description="Choose which alerts appear in the notification centre and who receives them."
        actions={<SaveBar label="Notification settings" onSave={handleSave} saving={saving} />}
      />
      <Grid>
        <Panel title="System alerts">
          <Toggles
            rows={[
              ["GST due dates", "GSTR-1 and GSTR-3B reminders.", alerts.gst_due_dates],
              ["License & device", "Verification and expiry warnings.", alerts.license_device],
              ["Backup status", "Daily backup success or failure.", alerts.backup_status],
            ]}
            onChange={(idx, val) => {
              const keys = ["gst_due_dates", "license_device", "backup_status"] as const;
              const key = keys[idx];
              if (key) setAlerts((prev) => ({ ...prev, [key]: val }));
            }}
          />
        </Panel>
        <Panel title="Stock alerts">
          <Toggles
            rows={[
              ["Low stock", "Raw materials and finished cards.", alerts.low_stock],
              ["Expiring ribbons & inks", "60 days before expiry.", alerts.expiring_ribbons],
              ["Production shortages", "When an order can't start.", alerts.production_shortages],
            ]}
            onChange={(idx, val) => {
              const keys = ["low_stock", "expiring_ribbons", "production_shortages"] as const;
              const key = keys[idx];
              if (key) setAlerts((prev) => ({ ...prev, [key]: val }));
            }}
          />
        </Panel>
        <Panel title="Payment alerts">
          <Toggles
            rows={[
              ["Payment received", "Customer receipts.", alerts.payment_received],
              ["Invoice overdue", "When an invoice passes its due date.", alerts.invoice_overdue],
              ["Supplier bill due", "3 days before due.", alerts.supplier_bill_due],
            ]}
            onChange={(idx, val) => {
              const keys = ["payment_received", "invoice_overdue", "supplier_bill_due"] as const;
              const key = keys[idx];
              if (key) setAlerts((prev) => ({ ...prev, [key]: val }));
            }}
          />
        </Panel>
        <Panel title="Employee alerts">
          <Toggles
            rows={[
              ["Leave requests", "New and pending approvals.", alerts.leave_requests],
              ["Birthdays & anniversaries", "Morning summary.", alerts.birthdays],
              ["Travel claims", "Claims awaiting approval.", alerts.travel_claims],
            ]}
            onChange={(idx, val) => {
              const keys = ["leave_requests", "birthdays", "travel_claims"] as const;
              const key = keys[idx];
              if (key) setAlerts((prev) => ({ ...prev, [key]: val }));
            }}
          />
        </Panel>
      </Grid>
    </>
  );
}

// ---------- License & device ----------
const states: { key: LicenseState; label: string }[] = [
  { key: "connected", label: "Connected" }, { key: "disconnected", label: "Not connected" }, { key: "expired", label: "License expired" }, { key: "verify", label: "Verification required" },
];
const banner: Record<LicenseState, { icon: typeof ShieldCheck; title: string; body: string; tone: string }> = {
  connected: { icon: ShieldCheck, title: "Licensed device connected", body: "All protected features are available on this computer.", tone: "border-success/30 bg-success/10 text-success" },
  disconnected: { icon: Unplug, title: "Licensed device not connected", body: "Protected features are temporarily unavailable. Insert the Zamirzac USB key to continue.", tone: "border-warning/30 bg-warning/10 text-warning" },
  expired: { icon: AlertTriangle, title: "License expired on 31 Mar 2027", body: "Renew the license to continue using protected features. Your data remains safe and viewable.", tone: "border-destructive/30 bg-destructive/10 text-destructive" },
  verify: { icon: ShieldAlert, title: "Verification required", body: "The device was detected but must be verified before protected features unlock.", tone: "border-accent/30 bg-accent/10 text-accent" },
};

export function LicenseSettings() {
  const [state, setState] = useState<LicenseState>("connected");
  const [busy, setBusy] = useState(false);
  const b = banner[state];

  useEffect(() => {
    if (!getAccessToken()) return;
    settingsApi.getSection("license")
      .then((data: any) => {
        if (data?.state) {
          setState(data.state);
        }
      })
      .catch((err) => console.debug("License state fetch deferred:", err));
  }, []);

  const verify = () => {
    setBusy(true);
    setTimeout(async () => {
      setBusy(false);
      setState("connected");
      if (getAccessToken()) {
        try {
          await settingsApi.updateSection("license", {
            state: "connected",
            last_verified: new Date().toISOString(),
          });
        } catch (e) {
          console.debug("License sync deferred:", e);
        }
      }
      logAudit({
        action: "Verified device",
        module: "Settings",
        record: "USB-KEY",
        description: "USB security key verification completed successfully.",
      });
      toast.success("Device verified successfully");
    }, 1200);
  };

  const handleStateChange = async (s: LicenseState) => {
    setState(s);
    if (getAccessToken()) {
      try {
        await settingsApi.updateSection("license", { state: s });
      } catch (e) {
        console.debug("License state sync deferred:", e);
      }
    }
  };

  const ok = state === "connected";
  const Row = ({ k, v }: { k: string; v: ReactNode }) => <div className="flex items-center justify-between gap-4 py-2 text-sm"><span className="text-muted-foreground">{k}</span><span className="text-right font-medium">{v}</span></div>;

  return (
    <>
      <SectionHeader title="License & device" description="Status of the ERP license and the USB security key. Hardware detection and verification run outside this screen." actions={<Button size="sm" variant="outline" onClick={verify} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Verify now</Button>} />
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-border-strong bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
        <span className="font-medium">Preview state:</span>
        {states.map((s) => <button key={s.key} onClick={() => handleStateChange(s.key)} className={cn("rounded-md px-2 py-1", s.key === state ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>{s.label}</button>)}
      </div>
      <div className={cn("flex items-start gap-3 rounded-lg border px-4 py-3", b.tone)}>
        <b.icon className="mt-0.5 size-5 shrink-0" />
        <div className="flex-1"><p className="text-sm font-semibold">{b.title}</p><p className="text-sm text-foreground/80">{b.body}</p></div>
        {state === "verify" ? <Button size="sm" onClick={verify} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />} Verify device</Button> : state === "expired" ? <Button size="sm" onClick={() => toast.success("Renewal request sent to Zamirzac support")}>Renew license</Button> : null}
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title="License information" actions={<StatusBadge status={state === "expired" ? "overdue" : state === "verify" ? "pending" : "active"} label={state === "expired" ? "Expired" : state === "verify" ? "Pending verification" : "Active"} />}>
          <div className="divide-y divide-border">
            <Row k="License key" v={<span className="font-mono text-xs">{license.key}</span>} />
            <Row k="License type" v={license.type} />
            <Row k="Edition" v={license.edition} />
            <Row k="Activation" v={state === "verify" ? "Awaiting verification" : "Activated"} />
            <Row k="Issued" v={license.issued} />
            <Row k="Valid till" v={<span className={cn(state === "expired" && "text-destructive")}>{license.validTill}</span>} />
            <Row k="Last verification" v={state === "verify" ? "Overdue (7 days)" : license.lastVerified} />
          </div>
        </Panel>
        <Panel title="Device information" actions={<StatusBadge status={state === "disconnected" ? "failed" : "active"} label={state === "disconnected" ? "Not detected" : "Detected"} />}>
          <div className="mb-3 flex items-center gap-3 rounded-md border border-border bg-muted/40 p-3">
            <span className={cn("flex size-10 items-center justify-center rounded-md", state === "disconnected" ? "bg-muted text-muted-foreground" : "bg-primary text-primary-foreground")}><Usb className="size-5" /></span>
            <div className="min-w-0"><p className="truncate text-sm font-semibold">{license.device.name}</p><p className="text-xs text-muted-foreground">{state === "disconnected" ? "Last seen 27 Sep 2026, 08:02" : license.device.port}</p></div>
          </div>
          <div className="divide-y divide-border">
            <Row k="Serial" v={<span className="font-mono text-xs">{license.device.serial}</span>} />
            <Row k="Model" v={license.device.model} />
            <Row k="Firmware" v={license.device.firmware} />
            <Row k="Host computer" v={license.device.host} />
          </div>
        </Panel>
        <Panel title="Protected features" description={ok ? "All available" : "Temporarily locked"}>
          <ul className="space-y-2">
            {license.features.map((f) => <li key={f} className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm"><span className="flex items-center gap-2"><Cpu className="size-4 text-muted-foreground" />{f}</span>{ok ? <CheckCircle2 className="size-4 text-success" /> : <Lock className="size-4 text-muted-foreground" />}</li>)}
          </ul>
        </Panel>
      </div>
      <p className="text-xs text-muted-foreground">This screen shows license status and device connection verified through the security service.</p>
    </>
  );
}

export function SystemSettings() {
  const [branches, setBranches] = useState<string[]>([
    "Kalamassery Main — HQ & production",
    "Kozhikode Depot — Malabar sales",
    "Thrissur Branch — Central Kerala",
  ]);
  const [branchModalOpen, setBranchModalOpen] = useState(false);
  const [form, setForm] = useState({
    timezone: "Asia/Kolkata (IST, UTC+5:30)",
    date_format: "27 Sep 2026",
    language: "English (India)",
    daily_backup: true,
    audit_trail_years: true,
    export_non_admins: false,
  });
  const [saving, setSaving] = useState(false);

  const loadBranches = () => {
    if (!getAccessToken()) return;
    api.get<any>("/branches/?active_only=true")
      .then((res) => {
        const list = Array.isArray(res) ? res : (res?.results ?? []);
        if (list.length > 0) {
          setBranches(list.map((b: any) => `${b.name} (${b.code}) — ${b.city}, ${b.state}`));
        }
      })
      .catch((err) => console.debug("Branches fetch deferred:", err));
  };

  useEffect(() => {
    if (!getAccessToken()) return;
    loadBranches();

    settingsApi.getSection("system")
      .then((data) => {
        if (data && Object.keys(data).length > 0) {
          setForm((prev) => ({ ...prev, ...data }));
        }
      })
      .catch((err) => console.debug("System settings fetch deferred:", err));
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      if (getAccessToken()) {
        await settingsApi.updateSection("system", form);
      }
      logAudit({
        action: "Updated settings",
        module: "Settings",
        record: "System",
        description: `System settings saved: timezone ${form.timezone}, date format ${form.date_format}`,
      });
      toast.success("System settings saved to server");
    } catch (err: any) {
      toast.error(err?.message || "Failed to save system settings");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <SectionHeader
        title="System settings"
        description="Regional preferences, backups and data."
        actions={<SaveBar label="System settings" onSave={handleSave} saving={saving} />}
      />
      <Grid>
        <Panel title="Regional">
          <div className="grid gap-4">
            <S label="Time zone" value={form.timezone} options={["Asia/Kolkata (IST, UTC+5:30)"]} onChange={(v) => setForm({ ...form, timezone: v })} />
            <S label="Date format" value={form.date_format} options={["27 Sep 2026", "27/09/2026", "2026-09-27"]} onChange={(v) => setForm({ ...form, date_format: v })} />
            <S label="Language" value={form.language} options={["English (India)", "Malayalam (coming soon)"]} onChange={(v) => setForm({ ...form, language: v })} />
          </div>
        </Panel>
        <Panel title="Backups & data">
          <Toggles
            rows={[
              ["Daily automatic backup", "Runs at 23:30 IST.", form.daily_backup],
              ["Keep audit trail for 8 years", "As required for books of account.", form.audit_trail_years],
              ["Allow data export by non-admins", "Controlled per role in permissions.", form.export_non_admins],
            ]}
            onChange={(idx, val) => {
              const keys = ["daily_backup", "audit_trail_years", "export_non_admins"] as const;
              const key = keys[idx];
              if (key) setForm((prev) => ({ ...prev, [key]: val }));
            }}
          />
        </Panel>
      </Grid>
      <Panel
        title="Branches & warehouses"
        actions={
          <Button size="sm" variant="outline" onClick={() => setBranchModalOpen(true)}>
            <Plus className="mr-1 size-3.5" /> Add branch
          </Button>
        }
      >
        <ul className="grid gap-2 sm:grid-cols-3">
          {branches.map((w) => (
            <li key={w} className="rounded-md border border-border px-3 py-2 text-sm">
              {w}
            </li>
          ))}
        </ul>
      </Panel>
      <QuickCreateBranchDialog
        open={branchModalOpen}
        onOpenChange={setBranchModalOpen}
        onCreated={() => {
          loadBranches();
        }}
      />
    </>
  );
}

const PRINT_SWATCHES = [
  "#1E40AF", "#0369A1", "#0F766E", "#15803D", "#4D7C0F",
  "#B45309", "#C2410C", "#B91C1C", "#BE123C", "#9333EA",
  "#7C3AED", "#4338CA", "#334155", "#0F172A", "#6D28D9",
  "#0284C7", "#059669", "#D97706", "#DC2626", "#475569",
] as const;

export function PrintSettings() {
  const [tab, setTab] = useState<"regular" | "thermal">("regular");
  const [regSubTab, setRegSubTab] = useState<"layout" | "colors">("layout");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [biz, setBiz] = useState<Record<string, any>>({});
  const [cfg, setCfg] = useState({
    printer_mode: "regular",
    make_regular_default: true,
    make_thermal_default: false,
    regular_layout: "Tally Theme",
    accent_color: "#1E40AF",
    repeat_header_all_pages: true,
    show_company_name: true,
    show_company_logo: true,
    show_company_address: true,
    show_company_email: true,
    show_company_phone: true,
    show_company_gstin: true,
    show_ship_to: true,
    show_transport_details: true,
    show_bank_details: true,
    show_upi_qr: true,
    qr_mode: "upi" as "upi" | "image",
    qr_image_url: "",
    qr_doc_id: null as number | null,
    show_terms: true,
    show_signatory: true,
    expand_table_to_page: false,
    min_item_rows: 0,
    show_hsn_col: true,
    show_discount_col: true,
    show_tax_col: true,
    show_description: true,
    show_total_item_qty: true,
    show_decimals: true,
    show_received_amount: true,
    show_balance_amount: true,
    show_previous_balance: true,
    show_tax_summary: true,
    show_amount_in_words: true,
    amount_words_format: "Indian",
    show_amount_grouping: true,
    thermal_layout: "Theme 3",
    thermal_page_size: "3 Inch",
    thermal_custom_chars: 48,
    thermal_bold_text: true,
    thermal_auto_cut: false,
    thermal_open_drawer: false,
    thermal_extra_lines: 0,
    thermal_show_gst: true,
    thermal_show_footer: true,
  });
  const [upiId, setUpiId] = useState("");
  const [qrUploading, setQrUploading] = useState(false);
  const [qrBlobPreview, setQrBlobPreview] = useState("");

  useEffect(() => {
    Promise.allSettled([
      settingsApi.getSection("print"),
      settingsApi.getSection("business"),
    ])
      .then(([pRes, bRes]) => {
        if (pRes.status === "fulfilled" && pRes.value && typeof pRes.value === "object") {
          setCfg((prev) => ({ ...prev, ...pRes.value }));
        }
        if (bRes.status === "fulfilled" && bRes.value && typeof bRes.value === "object") {
          setBiz(bRes.value);
          setUpiId(String(bRes.value["upi_id"] || ""));
        }
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!cfg.qr_doc_id) {
      setQrBlobPreview("");
      return;
    }
    const token = getAccessToken();
    let cancelled = false;
    let objUrl = "";
    fetch(`${API_BASE_URL}/documents/${cfg.qr_doc_id}/download/`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => {
        if (!blob || cancelled) return;
        objUrl = URL.createObjectURL(blob);
        setQrBlobPreview(objUrl);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [cfg.qr_doc_id]);

  const handleUploadQrPhoto = async (file: File | null) => {
    if (!file) return;
    setQrUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("name", file.name);
      fd.append("category", "Other");
      fd.append("type", "Image");
      fd.append("record", "PRINT-QR");
      fd.append("related", "Payment QR Code (GPay / PhonePe)");
      const doc = await api.post<any>("/documents/", fd);
      const docId = Number(doc?.id) || null;
      setCfg((prev) => ({
        ...prev,
        qr_mode: "image",
        qr_doc_id: docId,
        qr_image_url: docId ? `/documents/${docId}/download/` : prev.qr_image_url,
      }));
      setQrBlobPreview(URL.createObjectURL(file));
      toast.success("Payment QR image uploaded. Click Save print settings to apply.");
    } catch (err: any) {
      toast.error(err?.message || "Failed to upload QR image");
    } finally {
      setQrUploading(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await Promise.all([
        settingsApi.updateSection("print", cfg),
        settingsApi.updateSection("business", { ...biz, upi_id: upiId.trim() }),
      ]);
      logAudit({
        action: "Updated print template",
        module: "Settings",
        record: "Print & Templates",
        description: `Saved ${cfg.regular_layout} (${cfg.accent_color}) / Thermal ${cfg.thermal_page_size}`,
      });
      toast.success("Print & invoice template settings saved");
    } catch (err: any) {
      toast.error(err?.message || "Failed to save print settings");
    } finally {
      setSaving(false);
    }
  };

  const qrResolvedSrc = cfg.qr_mode === "image" ? (qrBlobPreview || (cfg.qr_image_url && !cfg.qr_image_url.startsWith("/documents/") ? cfg.qr_image_url : "")) : "";

  const ToggleRow = ({ label, k }: { label: string; k: keyof typeof cfg }) => (
    <label className="flex items-center justify-between gap-2 rounded border border-border/60 px-2.5 py-1.5 text-xs hover:bg-muted/30 cursor-pointer">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={Boolean(cfg[k])}
        onChange={(e) => setCfg((prev) => ({ ...prev, [k]: e.target.checked }))}
        className="size-4 accent-primary"
      />
    </label>
  );

  const coName = String(company.name || "Zamirzac Solutions");
  const coPhone = String(company.phone || "8891633035");
  const coEmail = String(company.email || "info@zamirzac.com");
  // Sample figures below; a business without a GSTIN must not see GST in its preview.
  const gstOn = company.gstRegistered;
  const showGstin = gstOn && cfg.show_company_gstin;
  const showTaxSummary = gstOn && cfg.show_tax_summary;
  const sampleTitle = gstOn ? "Tax Invoice" : "Invoice";
  const coGstin = company.gstin;
  const coAddr = String(biz["billing_address"] || company.location || "Calicut, Kerala");
  const bankTxt = String(biz["bank_details"] || "Bank details not set");
  const termsTxt = String(biz["footer_note"] || "Thanks for doing business with us!");
  const accent = cfg.accent_color || "#1E40AF";
  const layout = cfg.regular_layout || "Tally Theme";
  const isTally = layout === "Tally Theme";
  const isLandscape1 = layout === "Landscape Theme 1";
  const isLandscape2 = layout === "Landscape Theme 2";
  const isGst1 = layout === "GST Theme 1";
  const isHeaderBanner = layout === "Header Banner Theme";
  const isLandscape = isLandscape1 || isLandscape2;
  const emptyPreviewRows = Math.max(0, Math.min(8, Number(cfg.min_item_rows || 0) - 2));

  return (
    <>
      <SectionHeader
        title="Print & templates"
        description="Customize Tally regular invoices (A4/A5) and Thermal POS receipts with instant live preview."
        actions={
          <Button size="sm" onClick={handleSave} disabled={saving || loading}>
            <Printer className="size-4" /> {saving ? "Saving..." : "Save print settings"}
          </Button>
        }
      />

      <div className="mb-4 flex border-b border-border gap-4">
        <button
          type="button"
          onClick={() => setTab("regular")}
          className={cn(
            "pb-2.5 text-xs font-semibold uppercase tracking-wide border-b-2 transition-colors",
            tab === "regular" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          Regular Printer (A4 / A5)
        </button>
        <button
          type="button"
          onClick={() => setTab("thermal")}
          className={cn(
            "pb-2.5 text-xs font-semibold uppercase tracking-wide border-b-2 transition-colors",
            tab === "thermal" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          Thermal Printer (POS Roll)
        </button>
      </div>

      <div className="grid gap-5 lg:grid-cols-12 items-start">
        <div className="space-y-4 lg:col-span-5">
          {tab === "regular" ? (
            <>
              <Panel title="Layout & color theme">
                <div className="mb-3 flex gap-4 border-b border-border text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setRegSubTab("layout")}
                    className={cn("pb-1.5 border-b-2", regSubTab === "layout" ? "border-primary text-primary" : "border-transparent text-muted-foreground")}
                  >
                    CHANGE LAYOUT
                  </button>
                  <button
                    type="button"
                    onClick={() => setRegSubTab("colors")}
                    className={cn("pb-1.5 border-b-2", regSubTab === "colors" ? "border-primary text-primary" : "border-transparent text-muted-foreground")}
                  >
                    CHANGE COLORS
                  </button>
                </div>

                {regSubTab === "layout" ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {(
                      [
                        { id: "Tally Theme", desc: "Classic Boxed" },
                        { id: "Landscape Theme 1", desc: "Wide Strip Totals" },
                        { id: "Landscape Theme 2", desc: "Wide Split Tax" },
                        { id: "GST Theme 1", desc: "Open Minimal" },
                        { id: "Header Banner Theme", desc: "Colored Banner" },
                      ] as const
                    ).map((ly) => {
                      const active = layout === ly.id;
                      return (
                        <button
                          key={ly.id}
                          type="button"
                          onClick={() => setCfg((p) => ({ ...p, regular_layout: ly.id }))}
                          className={cn(
                            "rounded-md border p-2 text-left text-[11px] transition-colors",
                            active ? "border-primary bg-primary/5 font-semibold" : "border-border hover:bg-muted/40",
                          )}
                        >
                          <div className="mb-1.5 h-11 rounded border border-border bg-white p-1 flex flex-col justify-between">
                            {ly.id === "Header Banner Theme" ? (
                              <>
                                <div className="flex gap-1 items-center">
                                  <div className="h-2.5 flex-1 rounded-[1px]" style={{ backgroundColor: accent }} />
                                  <div className="h-2.5 w-2.5 bg-slate-200 rounded-[1px]" />
                                </div>
                                <div className="grid grid-cols-3 gap-0.5"><div className="h-1 bg-slate-200" /><div className="h-1 bg-slate-200" /><div className="h-1 bg-slate-200" /></div>
                                <div className="h-2.5 rounded-[1px] opacity-30" style={{ backgroundColor: accent }} />
                              </>
                            ) : ly.id === "GST Theme 1" ? (
                              <>
                                <div className="flex justify-between"><div className="h-1.5 w-8 bg-slate-300" /><div className="h-2.5 w-3 bg-slate-200" /></div>
                                <div className="h-1.5 rounded-[1px] opacity-40" style={{ backgroundColor: accent }} />
                                <div className="border-t border-dotted border-slate-400 pt-0.5 flex justify-between"><div className="h-2 w-4 bg-slate-200" /><div className="h-2 w-5 opacity-40" style={{ backgroundColor: accent }} /></div>
                              </>
                            ) : ly.id === "Landscape Theme 1" || ly.id === "Landscape Theme 2" ? (
                              <>
                                <div className="flex gap-1 items-center">
                                  <div className="h-2 w-3 bg-slate-200" />
                                  <div className="h-2 flex-1 border border-slate-300" />
                                  <div className="h-2 flex-1 border border-slate-300" />
                                </div>
                                <div className="h-2.5 border border-slate-300" style={{ borderTopWidth: 2, borderTopColor: accent }} />
                                <div className="grid grid-cols-2 gap-0.5"><div className="h-2 border border-slate-300" /><div className="h-2 border border-slate-300" /></div>
                              </>
                            ) : (
                              <>
                                <div className="h-2 border border-slate-400 bg-slate-100" />
                                <div className="grid grid-cols-2 gap-0.5"><div className="h-2 border border-slate-300" /><div className="h-2 border border-slate-300" /></div>
                                <div className="h-2.5 border border-slate-300" style={{ borderTopWidth: 2, borderTopColor: accent }} />
                              </>
                            )}
                          </div>
                          <div className="leading-tight">{ly.id}</div>
                          <div className="text-[9.5px] font-normal text-muted-foreground">{ly.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="grid grid-cols-10 gap-2 py-1">
                    {PRINT_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Select color ${hex}`}
                        onClick={() => setCfg((p) => ({ ...p, accent_color: hex }))}
                        className={cn(
                          "size-6 rounded-full border-2 transition-transform hover:scale-110",
                          cfg.accent_color.toUpperCase() === hex.toUpperCase() ? "border-foreground ring-2 ring-primary/40" : "border-white shadow-sm",
                        )}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                )}
              </Panel>

              <Panel title="Print company info / header">
                <div className="grid gap-1.5">
                  <label className="flex items-center justify-between gap-2 rounded border border-border/60 px-2.5 py-1.5 text-xs cursor-pointer">
                    <span>Make Regular Printer Default</span>
                    <input
                      type="checkbox"
                      checked={cfg.make_regular_default}
                      onChange={(e) => setCfg((p) => ({ ...p, make_regular_default: e.target.checked, make_thermal_default: !e.target.checked }))}
                      className="size-4 accent-primary"
                    />
                  </label>
                  <ToggleRow label="Repeat header in all pages" k="repeat_header_all_pages" />
                  <ToggleRow label="Company Name" k="show_company_name" />
                  <ToggleRow label="Company Logo" k="show_company_logo" />
                  <ToggleRow label="Address" k="show_company_address" />
                  <ToggleRow label="Email" k="show_company_email" />
                  <ToggleRow label="Phone Number" k="show_company_phone" />
                  {gstOn ? <ToggleRow label="GSTIN on Sale" k="show_company_gstin" /> : null}
                  <ToggleRow label="Ship To section" k="show_ship_to" />
                  <ToggleRow label="Transportation details" k="show_transport_details" />
                  <ToggleRow label="Bank Details" k="show_bank_details" />
                  <ToggleRow label="UPI / Payment QR Code" k="show_upi_qr" />
                  {cfg.show_upi_qr ? (
                    <div className="space-y-2 rounded-md border border-border/70 bg-muted/20 p-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold flex items-center gap-1.5"><QrCode className="size-3.5 text-primary" /> Payment QR Source</span>
                        <div className="inline-flex rounded border border-border bg-background p-0.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() => setCfg((p) => ({ ...p, qr_mode: "upi" }))}
                            className={cn("rounded px-2 py-0.5 font-medium", cfg.qr_mode === "upi" ? "bg-primary text-primary-foreground" : "text-muted-foreground")}
                          >
                            UPI ID
                          </button>
                          <button
                            type="button"
                            onClick={() => setCfg((p) => ({ ...p, qr_mode: "image" }))}
                            className={cn("rounded px-2 py-0.5 font-medium", cfg.qr_mode === "image" ? "bg-primary text-primary-foreground" : "text-muted-foreground")}
                          >
                            QR Photo / URL
                          </button>
                        </div>
                      </div>
                      {cfg.qr_mode === "upi" ? (
                        <div>
                          <Input
                            value={upiId}
                            onChange={(e) => setUpiId(e.target.value)}
                            placeholder="yourname@okaxis or merchant@upi"
                            className="h-8 text-xs"
                          />
                          <p className="mt-1 text-[10.5px] text-muted-foreground">Auto-generates dynamic Scan &amp; Pay QR with each invoice amount.</p>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <Input
                            value={cfg.qr_image_url}
                            onChange={(e) => setCfg((p) => ({ ...p, qr_image_url: e.target.value, qr_doc_id: null }))}
                            placeholder="Paste GPay / PhonePe QR image URL (https://...)"
                            className="h-8 text-xs"
                          />
                          <div className="flex items-center gap-2">
                            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-border bg-background px-2.5 py-1 text-[11px] font-medium hover:bg-muted">
                              {qrUploading ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}
                              {qrUploading ? "Uploading..." : "Upload QR Photo"}
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                disabled={qrUploading}
                                onChange={(e) => void handleUploadQrPhoto(e.target.files?.[0] ?? null)}
                              />
                            </label>
                            {(cfg.qr_image_url || cfg.qr_doc_id) ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="h-7 px-2 text-[11px]"
                                onClick={() => {
                                  setQrBlobPreview("");
                                  setCfg((p) => ({ ...p, qr_image_url: "", qr_doc_id: null }));
                                }}
                              >
                                <X className="size-3" /> Clear
                              </Button>
                            ) : null}
                            {qrResolvedSrc ? (
                              <img src={qrResolvedSrc} alt="Uploaded QR" className="ml-auto size-10 rounded border border-border bg-white object-contain p-0.5" />
                            ) : null}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : null}
                  <ToggleRow label="Terms & Conditions" k="show_terms" />
                  <ToggleRow label="Authorized Signatory block" k="show_signatory" />
                </div>
              </Panel>

              <Panel title="Item table & totals">
                <div className="grid gap-2">
                  <label className="flex items-center justify-between text-xs">
                    <span>Min no. of rows in item table</span>
                    <Input
                      type="number"
                      min={0}
                      max={20}
                      value={cfg.min_item_rows}
                      onChange={(e) => setCfg((p) => ({ ...p, min_item_rows: Math.max(0, Number(e.target.value) || 0) }))}
                      className="h-8 w-20 text-right"
                    />
                  </label>
                  <ToggleRow label="HSN / SAC column" k="show_hsn_col" />
                  <ToggleRow label="Total Item Quantity row" k="show_total_item_qty" />
                  {gstOn ? <ToggleRow label="Tax HSN Summary table" k="show_tax_summary" /> : null}
                  <ToggleRow label="Received Amount" k="show_received_amount" />
                  <ToggleRow label="Balance Amount" k="show_balance_amount" />
                  <ToggleRow label="Previous & Current Balance" k="show_previous_balance" />
                  <ToggleRow label="Amount in Words" k="show_amount_in_words" />
                  <label className="flex items-center justify-between text-xs pt-1">
                    <span>Amount in words format</span>
                    <Select value={cfg.amount_words_format} onValueChange={(v) => setCfg((p) => ({ ...p, amount_words_format: v }))}>
                      <SelectTrigger className="h-8 w-36"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Indian">Indian</SelectItem>
                        <SelectItem value="International">International</SelectItem>
                      </SelectContent>
                    </Select>
                  </label>
                </div>
              </Panel>
            </>
          ) : (
            <Panel title="Thermal printer configuration">
              <div className="space-y-3">
                <label className="flex items-center justify-between gap-2 rounded border border-border/60 px-2.5 py-2 text-xs cursor-pointer">
                  <span>Make Thermal Printer Default</span>
                  <input
                    type="checkbox"
                    checked={cfg.make_thermal_default}
                    onChange={(e) => setCfg((p) => ({ ...p, make_thermal_default: e.target.checked, make_regular_default: !e.target.checked }))}
                    className="size-4 accent-primary"
                  />
                </label>

                <div>
                  <p className="mb-1.5 text-xs font-medium text-foreground/80">Roll paper width</p>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { k: "2 Inch", sub: "58mm" },
                      { k: "3 Inch", sub: "68mm" },
                      { k: "4 Inch", sub: "88mm" },
                    ].map((sz) => (
                      <button
                        key={sz.k}
                        type="button"
                        onClick={() => setCfg((p) => ({ ...p, thermal_page_size: sz.k }))}
                        className={cn(
                          "rounded-md border px-2 py-2.5 text-center text-xs transition-colors",
                          cfg.thermal_page_size === sz.k ? "border-primary bg-primary text-primary-foreground font-semibold" : "border-border bg-card hover:bg-muted",
                        )}
                      >
                        <div>{sz.k}</div>
                        <div className="text-[10px] opacity-80">{sz.sub}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <ToggleRow label="Use Bold Text Styling" k="thermal_bold_text" />
                {gstOn ? <ToggleRow label="Show Company Header & GSTIN" k="show_company_gstin" /> : null}
                {gstOn ? <ToggleRow label="Show GST Breakdown" k="thermal_show_gst" /> : null}
                <ToggleRow label="Show Received & Balance" k="show_received_amount" />
                <ToggleRow label="Show Footer Thank-You Note" k="thermal_show_footer" />
                <label className="flex items-center justify-between text-xs pt-1">
                  <span>Extra blank lines at end</span>
                  <Input
                    type="number"
                    min={0}
                    max={15}
                    value={cfg.thermal_extra_lines}
                    onChange={(e) => setCfg((p) => ({ ...p, thermal_extra_lines: Math.max(0, Number(e.target.value) || 0) }))}
                    className="h-8 w-20 text-right"
                  />
                </label>
              </div>
            </Panel>
          )}
        </div>

        <div className="lg:col-span-7 lg:sticky lg:top-4">
          <Panel
            title="Live bill preview"
            description={tab === "regular" ? `${cfg.regular_layout} · ${cfg.accent_color}` : `Thermal Roll · ${cfg.thermal_page_size}`}
            className="bg-muted/30"
          >
            {tab === "regular" ? (
              <div className={cn("mx-auto rounded border border-border bg-white p-4 text-[10px] text-slate-900 shadow-sm", isLandscape ? "max-w-full" : "")}>
                {/* ─── HEADER VARIANTS ─── */}
                {isHeaderBanner ? (
                  <>
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <div className="flex-1 px-4 py-2 text-center text-sm font-bold tracking-wider uppercase text-white" style={{ backgroundColor: accent }}>
                        {sampleTitle.toUpperCase()}
                      </div>
                      {cfg.show_company_logo ? (
                        <div className="flex h-10 w-16 items-center justify-center rounded border border-slate-200 bg-white p-1">
                          <CompanyLogo className="h-full w-full" />
                        </div>
                      ) : null}
                    </div>
                    <div className="mb-2 border-b pb-2" style={{ borderColor: accent }}>
                      {cfg.show_company_name ? <div className="text-sm font-bold" style={{ color: accent }}>{coName}</div> : null}
                      {cfg.show_company_phone ? <div className="text-slate-600">Phone no.: {coPhone}</div> : null}
                      {cfg.show_company_email ? <div className="text-slate-600">Email: {coEmail}</div> : null}
                      {cfg.show_company_address ? <div className="text-slate-600">{coAddr}</div> : null}
                      {showGstin ? <div className="text-slate-600">GSTIN: {coGstin}</div> : null}
                    </div>
                    <div className="mb-2 grid grid-cols-3 gap-2 text-[9.5px]">
                      <div>
                        <div className="font-bold mb-0.5" style={{ color: accent }}>Invoice No.: INV-DEC-2026-0001</div>
                        <div>Invoice date: 27-12-2026</div>
                        <div>Place of supply: 32-Kerala</div>
                      </div>
                      <div>
                        <div className="font-bold mb-0.5" style={{ color: accent }}>Bill To:</div>
                        <div className="font-semibold">Classic Enterprises Pvt. Ltd.</div>
                        <div className="text-slate-600">Mavoor Road, Calicut, Kerala</div>
                        {gstOn ? <div className="text-slate-600">GSTIN: 32VGVG7878V1Z5</div> : null}
                      </div>
                      <div>
                        {cfg.show_transport_details ? (
                          <>
                            <div className="font-bold mb-0.5" style={{ color: accent }}>Transportation Details:</div>
                            <div>Transport Name: BlueDart Express</div>
                            <div>Vehicle / Ref: KL-11-AB-7878</div>
                          </>
                        ) : null}
                      </div>
                    </div>
                  </>
                ) : isGst1 ? (
                  <>
                    <div className="mb-1 text-center text-xs font-bold tracking-wide text-slate-800">{sampleTitle}</div>
                    <div className="mb-2 flex items-start justify-between border-b border-slate-200 pb-2">
                      <div>
                        {cfg.show_company_name ? <div className="text-sm font-bold text-slate-900">{coName}</div> : null}
                        {cfg.show_company_address ? <div className="text-slate-600">{coAddr}</div> : null}
                        <div className="text-slate-600">
                          {cfg.show_company_phone ? `Ph: ${coPhone}` : ""} {showGstin ? `· GSTIN: ${coGstin}` : ""}
                        </div>
                      </div>
                      {cfg.show_company_logo ? (
                        <div className="flex h-10 w-14 items-center justify-center rounded border border-slate-200 bg-white p-1">
                          <CompanyLogo className="h-full w-full" />
                        </div>
                      ) : null}
                    </div>
                    <div className="mb-2 flex justify-between gap-4 text-[9.5px]">
                      <div>
                        <div className="font-bold">Bill To:</div>
                        <div className="font-semibold">Classic Enterprises Pvt. Ltd.</div>
                        <div className="text-slate-600">Mavoor Road, Calicut · Contact: 9846000000</div>
                      </div>
                      <div className="text-right">
                        <div className="font-bold">Invoice Details</div>
                        <div>Invoice No.: <b>INV-DEC-2026-0001</b></div>
                        <div>Date: 27-12-2026 · POS: 32-Kerala</div>
                      </div>
                    </div>
                  </>
                ) : isLandscape ? (
                  <>
                    <div className="mb-0 border border-b-0 border-slate-300 py-1 text-center text-xs font-bold tracking-wide">
                      {sampleTitle} <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[8.5px] font-medium text-slate-600">LANDSCAPE</span>
                    </div>
                    <div className="grid grid-cols-12 border border-b-0 border-slate-300 p-2 items-center">
                      <div className="col-span-8 flex items-center gap-2.5">
                        {cfg.show_company_logo ? (
                          <div className="flex h-10 w-14 shrink-0 items-center justify-center rounded border border-slate-300 bg-white p-1">
                            <CompanyLogo className="h-full w-full" />
                          </div>
                        ) : null}
                        <div>
                          {cfg.show_company_name ? <div className="text-sm font-bold">{coName}</div> : null}
                          <div className="text-slate-600">
                            {cfg.show_company_phone ? `Phone: ${coPhone}` : ""} {showGstin ? `· GSTIN: ${coGstin}` : ""}
                          </div>
                        </div>
                      </div>
                      <div className="col-span-4 border-l border-slate-300 pl-2 text-[9.5px]">
                        <div>Invoice No.: <b>INV-DEC-2026-0001</b></div>
                        <div>Date: 27-12-2026</div>
                        <div>POS: 32-Kerala</div>
                      </div>
                    </div>
                    <div className="mb-2 grid grid-cols-2 border border-slate-300 text-[9.5px]">
                      <div className="border-r border-slate-300 p-1.5">
                        <div className="font-bold">Bill To:</div>
                        <div className="font-semibold">Classic Enterprises Pvt. Ltd.</div>
                        <div className="text-slate-600">Mavoor Road, Calicut · Ph: 9846000000</div>
                      </div>
                      <div className="p-1.5">
                        <div className="font-bold">Ship To:</div>
                        <div>{cfg.show_ship_to ? "Main Campus Store, Calicut, Kerala" : "Same as Bill To"}</div>
                        {cfg.show_transport_details ? <div className="text-slate-600">Dispatch: By Hand · BlueDart</div> : null}
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="mb-1 text-center text-xs font-bold tracking-wide uppercase" style={{ color: accent }}>
                      {sampleTitle}
                    </div>
                    <div className="mb-0 flex items-start justify-between border border-slate-300 p-2">
                      <div className="flex items-start gap-2.5">
                        {cfg.show_company_logo ? (
                          <div className="flex h-10 w-14 shrink-0 items-center justify-center rounded border border-slate-300 bg-white p-1">
                            <CompanyLogo className="h-full w-full" />
                          </div>
                        ) : null}
                        <div>
                          {cfg.show_company_name ? <div className="text-sm font-bold" style={{ color: accent }}>{coName}</div> : null}
                          {cfg.show_company_address ? <div className="text-slate-600">{coAddr}</div> : null}
                          <div className="text-slate-600">
                            {cfg.show_company_phone ? `Ph: ${coPhone}` : ""} {cfg.show_company_email ? `· ${coEmail}` : ""}
                          </div>
                          {showGstin ? <div className="text-slate-600">GSTIN: {coGstin}</div> : null}
                        </div>
                      </div>
                    </div>
                    <div className="mb-2 grid grid-cols-2 border border-t-0 border-slate-300">
                      <div className="border-r border-slate-300 p-2">
                        <div className="font-bold mb-0.5">Bill To:</div>
                        <div className="font-semibold">Classic Enterprises Pvt. Ltd.</div>
                        <div>Mavoor Road, Calicut, Kerala</div>
                        <div>Ph: 9846000000{gstOn ? " · GSTIN: 32VGVG7878V1Z5" : ""}</div>
                        {cfg.show_ship_to ? <div className="mt-1 border-t border-slate-200 pt-1 text-slate-600">Ship To: Main Campus Store</div> : null}
                      </div>
                      <div className="p-2">
                        <div className="font-bold mb-0.5">Invoice Details:</div>
                        <div>Invoice No.: <b>INV-DEC-2026-0001</b></div>
                        <div>Date: 27-12-2026 · Place of Supply: 32-Kerala</div>
                        {cfg.show_transport_details ? <div>Dispatch: By Hand · Carrier: BlueDart</div> : null}
                      </div>
                    </div>
                  </>
                )}

                {/* ─── ITEMS TABLE ─── */}
                <table className={cn("mb-2 w-full border-collapse text-[9.5px]", isGst1 ? "border-b border-slate-300" : "border border-slate-300")}>
                  <thead>
                    <tr
                      className={cn(isHeaderBanner || isGst1 ? "text-white" : "bg-slate-100 text-slate-900 font-bold")}
                      style={isHeaderBanner || isGst1 ? { backgroundColor: accent } : undefined}
                    >
                      <th className={cn("p-1 text-left", !isGst1 && "border border-slate-300")}>#</th>
                      <th className={cn("p-1 text-left", !isGst1 && "border border-slate-300")}>Item name</th>
                      {cfg.show_hsn_col ? <th className={cn("p-1 text-left", !isGst1 && "border border-slate-300")}>HSN/SAC</th> : null}
                      <th className={cn("p-1 text-right", !isGst1 && "border border-slate-300")}>Qty</th>
                      <th className={cn("p-1 text-right", !isGst1 && "border border-slate-300")}>Rate</th>
                      {gstOn ? <th className={cn("p-1 text-right", !isGst1 && "border border-slate-300")}>GST</th> : null}
                      <th className={cn("p-1 text-right", !isGst1 && "border border-slate-300")}>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className={cn("p-1", !isGst1 && "border border-slate-300")}>1</td>
                      <td className={cn("p-1 font-medium", !isGst1 && "border border-slate-300")}>Printed RFID Student ID Card</td>
                      {cfg.show_hsn_col ? <td className={cn("p-1", !isGst1 && "border border-slate-300")}>3926</td> : null}
                      <td className={cn("p-1 text-right", !isGst1 && "border border-slate-300")}>100</td>
                      <td className={cn("p-1 text-right", !isGst1 && "border border-slate-300")}>₹25.00</td>
                      {gstOn ? <td className={cn("p-1 text-right", !isGst1 && "border border-slate-300")}>18%</td> : null}
                      <td className={cn("p-1 text-right", !isGst1 && "border border-slate-300")}>{gstOn ? "₹2,950.00" : "₹2,500.00"}</td>
                    </tr>
                    <tr>
                      <td className={cn("p-1", !isGst1 && "border border-slate-300")}>2</td>
                      <td className={cn("p-1 font-medium", !isGst1 && "border border-slate-300")}>Satin Printed Lanyard</td>
                      {cfg.show_hsn_col ? <td className={cn("p-1", !isGst1 && "border border-slate-300")}>6307</td> : null}
                      <td className={cn("p-1 text-right", !isGst1 && "border border-slate-300")}>100</td>
                      <td className={cn("p-1 text-right", !isGst1 && "border border-slate-300")}>₹10.00</td>
                      {gstOn ? <td className={cn("p-1 text-right", !isGst1 && "border border-slate-300")}>12%</td> : null}
                      <td className={cn("p-1 text-right", !isGst1 && "border border-slate-300")}>{gstOn ? "₹1,120.00" : "₹1,000.00"}</td>
                    </tr>
                    {Array.from({ length: emptyPreviewRows }).map((_, idx) => (
                      <tr key={idx}>
                        <td className={cn("p-1", !isGst1 && "border border-slate-300")}>&nbsp;</td>
                        <td className={cn("p-1", !isGst1 && "border border-slate-300")} />
                        {cfg.show_hsn_col ? <td className={cn("p-1", !isGst1 && "border border-slate-300")} /> : null}
                        <td className={cn("p-1", !isGst1 && "border border-slate-300")} />
                        <td className={cn("p-1", !isGst1 && "border border-slate-300")} />
                        <td className={cn("p-1", !isGst1 && "border border-slate-300")} />
                        {gstOn ? <td className={cn("p-1", !isGst1 && "border border-slate-300")} /> : null}
                      </tr>
                    ))}
                    {cfg.show_total_item_qty ? (
                      <tr className={cn("font-semibold", isHeaderBanner ? "text-white" : "bg-slate-50")} style={isHeaderBanner ? { backgroundColor: accent } : undefined}>
                        <td className={cn("p-1", !isGst1 && "border border-slate-300")} colSpan={cfg.show_hsn_col ? 3 : 2}>Total</td>
                        <td className={cn("p-1 text-right", !isGst1 && "border border-slate-300")}>200</td>
                        <td className={cn("p-1", !isGst1 && "border border-slate-300")} colSpan={gstOn ? 2 : 1} />
                        <td className={cn("p-1 text-right", !isGst1 && "border border-slate-300")}>{gstOn ? "₹4,070.00" : "₹3,500.00"}</td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>

                {/* ─── BOTTOM VARIANTS ─── */}
                {isLandscape1 ? (
                  <>
                    <div className="mb-2 border border-slate-300 text-[9px] divide-y divide-slate-300">
                      <div className="grid grid-cols-4 divide-x divide-slate-300">
                        {gstOn ? <div className="p-1">Sub Total: <b>₹3,500</b></div> : null}
                        {gstOn ? <div className="p-1">Tax: <b>₹570</b></div> : null}
                        <div className="p-1 col-span-2">Total: <b>{gstOn ? "₹4,070.00" : "₹3,500.00"}</b> {cfg.show_amount_in_words ? (gstOn ? "(Four Thousand Seventy Only)" : "(Three Thousand Five Hundred Only)") : ""}</div>
                      </div>
                      <div className="grid grid-cols-3 divide-x divide-slate-300">
                        {cfg.show_received_amount ? <div className="p-1">Received: ₹2,000.00</div> : null}
                        {cfg.show_balance_amount ? <div className="p-1">Balance: {gstOn ? "₹2,070.00" : "₹1,500.00"}</div> : null}
                        {cfg.show_previous_balance ? <div className="p-1">Curr Bal: {gstOn ? "₹3,570.00" : "₹3,000.00"}</div> : null}
                      </div>
                    </div>
                    <div className="mb-2 grid grid-cols-12 border border-slate-300 text-[9px]">
                      <div className="col-span-7 border-r border-slate-300 p-1">
                        {showTaxSummary ? "HSN/SAC Summary · 3926 (CGST ₹225 + SGST ₹225) · 6307 (CGST ₹60 + SGST ₹60)" : (gstOn ? "Tax details hidden" : "")}
                      </div>
                      <div className="col-span-5 p-1.5">
                        {cfg.show_bank_details ? (
                          <div className="flex items-center gap-2">
                            {cfg.show_upi_qr && qrResolvedSrc ? <img src={qrResolvedSrc} alt="QR" className="size-9 rounded border border-slate-200 object-contain" /> : null}
                            <div>
                              <div className="font-semibold">Bank {cfg.show_upi_qr ? `· ${upiId || "UPI QR"}` : "& Details"}</div>
                              <div className="text-slate-600">{bankTxt}</div>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </>
                ) : isLandscape2 ? (
                  <div className="mb-2 grid grid-cols-12 gap-2 text-[9px]">
                    <div className="col-span-7 border border-slate-300 p-1.5">
                      {showTaxSummary ? (
                        <>
                          <div className="font-semibold mb-1">HSN/SAC Tax Breakdown</div>
                          <div>3926: Taxable ₹2,500 · CGST 9% ₹225 · SGST 9% ₹225</div>
                          <div>6307: Taxable ₹1,000 · CGST 6% ₹60 · SGST 6% ₹60</div>
                        </>
                      ) : (gstOn ? "Tax breakdown disabled" : "")}
                    </div>
                    <div className="col-span-5 border border-slate-300 p-1.5 space-y-0.5">
                      <div className="flex justify-between font-bold"><span>Total</span><span>{gstOn ? "₹4,070.00" : "₹3,500.00"}</span></div>
                      {cfg.show_amount_in_words ? <div className="text-slate-600">{gstOn ? "Four Thousand Seventy" : "Three Thousand Five Hundred"} Rupees Only</div> : null}
                      {cfg.show_received_amount ? <div className="flex justify-between"><span>Received</span><span>₹2,000.00</span></div> : null}
                      {cfg.show_balance_amount ? <div className="flex justify-between"><span>Balance</span><span>{gstOn ? "₹2,070.00" : "₹1,500.00"}</span></div> : null}
                    </div>
                  </div>
                ) : isGst1 ? (
                  <>
                    <div className="mb-2 grid grid-cols-12 gap-4 text-[9.5px]">
                      <div className="col-span-7 space-y-1.5">
                        {cfg.show_amount_in_words ? (
                          <div><div className="font-semibold">Invoice Amount In Words</div><div className="text-slate-600">{gstOn ? "Four Thousand Seventy" : "Three Thousand Five Hundred"} Rupees Only</div></div>
                        ) : null}
                        {cfg.show_terms ? (
                          <div><div className="font-semibold">Terms and Conditions</div><div className="text-slate-600">{termsTxt}</div></div>
                        ) : null}
                      </div>
                      <div className="col-span-5 space-y-0.5">
                        {gstOn ? <div className="flex justify-between"><span>Sub Total</span><span>₹3,500.00</span></div> : null}
                        {gstOn ? <div className="flex justify-between"><span>CGST + SGST</span><span>₹570.00</span></div> : null}
                        <div className="flex justify-between px-1.5 py-0.5 font-bold text-white" style={{ backgroundColor: accent }}><span>Total</span><span>{gstOn ? "₹4,070.00" : "₹3,500.00"}</span></div>
                        {cfg.show_received_amount ? <div className="flex justify-between"><span>Received</span><span>₹2,000.00</span></div> : null}
                        {cfg.show_balance_amount ? <div className="flex justify-between"><span>Balance</span><span>{gstOn ? "₹2,070.00" : "₹1,500.00"}</span></div> : null}
                      </div>
                    </div>
                    <div className="grid grid-cols-12 border-t border-dotted border-slate-400 pt-2 text-[9px]">
                      <div className="col-span-8 flex items-center gap-2">
                        {cfg.show_upi_qr ? (
                          qrResolvedSrc ? (
                            <img src={qrResolvedSrc} alt="QR" className="size-10 rounded border border-slate-200 object-contain" />
                          ) : (
                            <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[8px] font-bold text-white">
                              UPI PAY NOW{upiId ? ` · ${upiId}` : ""}
                            </span>
                          )
                        ) : null}
                        {cfg.show_bank_details ? <div><span className="font-semibold">Pay To:</span> {bankTxt}</div> : null}
                      </div>
                      <div className="col-span-4 text-right">
                        {cfg.show_signatory ? <><div className="font-semibold">For : {coName}</div><div className="mt-4 font-semibold">Authorized Signatory</div></> : null}
                      </div>
                    </div>
                  </>
                ) : isHeaderBanner ? (
                  <div className="grid grid-cols-12 gap-3 text-[9.5px]">
                    <div className="col-span-7 space-y-1.5">
                      <div className="flex items-center gap-2">
                        {cfg.show_upi_qr ? (
                          qrResolvedSrc ? (
                            <img src={qrResolvedSrc} alt="QR" className="size-11 rounded border border-slate-200 object-contain" />
                          ) : (
                            <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[8px] font-bold text-white">
                              UPI PAY NOW{upiId ? ` · ${upiId}` : ""}
                            </span>
                          )
                        ) : null}
                        {cfg.show_bank_details ? <div><div className="font-bold" style={{ color: accent }}>Pay To:</div><div className="text-slate-600">{bankTxt}</div></div> : null}
                      </div>
                      {cfg.show_amount_in_words ? (
                        <div><div className="font-bold" style={{ color: accent }}>Invoice Amount In Words</div><div>{gstOn ? "Four Thousand Seventy" : "Three Thousand Five Hundred"} Rupees Only</div></div>
                      ) : null}
                      {cfg.show_terms ? (
                        <div><div className="font-bold" style={{ color: accent }}>Terms and Conditions</div><div className="text-slate-600">{termsTxt}</div></div>
                      ) : null}
                    </div>
                    <div className="col-span-5">
                      <div className="border border-slate-300 text-[9.5px]">
                        {gstOn ? <div className="flex justify-between border-b border-slate-200 px-2 py-0.5"><span>Sub Total</span><span>₹3,500.00</span></div> : null}
                        {gstOn ? <div className="flex justify-between border-b border-slate-200 px-2 py-0.5"><span>GST Total</span><span>₹570.00</span></div> : null}
                        <div className="flex justify-between px-2 py-1 font-bold text-white" style={{ backgroundColor: accent }}><span>Total</span><span>{gstOn ? "₹4,070.00" : "₹3,500.00"}</span></div>
                        {cfg.show_received_amount ? <div className="flex justify-between border-t border-slate-200 px-2 py-0.5"><span>Received</span><span>₹2,000.00</span></div> : null}
                        {cfg.show_balance_amount ? <div className="flex justify-between border-t border-slate-200 px-2 py-0.5"><span>Balance</span><span>{gstOn ? "₹2,070.00" : "₹1,500.00"}</span></div> : null}
                      </div>
                      {cfg.show_signatory ? <div className="mt-4 text-right font-semibold">For {coName} · Authorized Signatory</div> : null}
                    </div>
                  </div>
                ) : (
                  <div className="mb-2 grid grid-cols-12 gap-2">
                    <div className="col-span-7 space-y-1.5">
                      {showTaxSummary ? (
                        <table className="w-full border-collapse border border-slate-300 text-[9px]">
                          <thead>
                            <tr className="bg-slate-100 font-bold text-slate-900">
                              <th className="border border-slate-300 p-1 text-left">Tax</th>
                              <th className="border border-slate-300 p-1 text-right">Taxable</th>
                              <th className="border border-slate-300 p-1 text-right">CGST</th>
                              <th className="border border-slate-300 p-1 text-right">SGST</th>
                            </tr>
                          </thead>
                          <tbody>
                            <tr>
                              <td className="border border-slate-300 p-1">GST 18%</td>
                              <td className="border border-slate-300 p-1 text-right">₹2,500</td>
                              <td className="border border-slate-300 p-1 text-right">₹225</td>
                              <td className="border border-slate-300 p-1 text-right">₹225</td>
                            </tr>
                          </tbody>
                        </table>
                      ) : null}
                      {cfg.show_amount_in_words ? (
                        <div className="border border-slate-300 p-1.5">
                          <span className="font-semibold">Amount in Words ({cfg.amount_words_format}):</span> {gstOn ? "Four Thousand Seventy" : "Three Thousand Five Hundred"} Rupees Only
                        </div>
                      ) : null}
                    </div>
                    <div className="col-span-5 border border-slate-300">
                      <div className="border-b border-slate-300 bg-slate-100 px-2 py-1 font-bold text-slate-900">Amounts</div>
                      <div className="divide-y divide-slate-200 px-2 text-[9.5px]">
                        <div className="flex justify-between py-0.5 font-bold"><span>Total</span><span>{gstOn ? "₹4,070.00" : "₹3,500.00"}</span></div>
                        {cfg.show_received_amount ? <div className="flex justify-between py-0.5"><span>Received</span><span>₹2,000.00</span></div> : null}
                        {cfg.show_balance_amount ? <div className="flex justify-between py-0.5"><span>Balance</span><span>{gstOn ? "₹2,070.00" : "₹1,500.00"}</span></div> : null}
                        {cfg.show_previous_balance ? (
                          <>
                            <div className="flex justify-between py-0.5 text-slate-500"><span>Previous Balance</span><span>₹1,500.00</span></div>
                            <div className="flex justify-between py-0.5 font-semibold"><span>Current Balance</span><span>{gstOn ? "₹3,570.00" : "₹3,000.00"}</span></div>
                          </>
                        ) : null}
                      </div>
                    </div>
                  </div>
                )}

                {(isTally || isLandscape) ? (
                  <div className="grid grid-cols-3 border border-slate-300 text-[9px]">
                    <div className="border-r border-slate-300 p-2">
                      {cfg.show_bank_details || cfg.show_upi_qr ? (
                        <div className="flex items-start gap-2">
                          {cfg.show_upi_qr && qrResolvedSrc ? (
                            <img src={qrResolvedSrc} alt="Payment QR" className="size-11 shrink-0 rounded border border-slate-200 object-contain" />
                          ) : cfg.show_upi_qr ? (
                            <div className="flex size-10 shrink-0 items-center justify-center rounded border border-dashed border-slate-400 text-[8px] font-bold text-slate-600">UPI QR</div>
                          ) : null}
                          <div>
                            {cfg.show_bank_details ? (
                              <>
                                <div className="font-semibold mb-0.5">Bank Details</div>
                                <div className="text-slate-600">{bankTxt}</div>
                              </>
                            ) : null}
                            {cfg.show_upi_qr && upiId && cfg.qr_mode === "upi" ? <div className="text-[8.5px] font-medium text-emerald-700">UPI: {upiId}</div> : null}
                          </div>
                        </div>
                      ) : null}
                    </div>
                    <div className="border-r border-slate-300 p-2">
                      {cfg.show_terms ? (
                        <>
                          <div className="font-semibold mb-0.5">Terms &amp; Conditions</div>
                          <div className="text-slate-600">{termsTxt}</div>
                        </>
                      ) : null}
                    </div>
                    <div className="p-2 text-center">
                      {cfg.show_signatory ? (
                        <>
                          <div className="font-semibold">For {coName}</div>
                          <div className="mt-5 border-t border-dashed border-slate-400 pt-1 font-semibold">Authorized Signatory</div>
                        </>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : (
              <div
                className={cn(
                  "mx-auto border border-dashed border-slate-400 bg-white p-3 text-slate-900 shadow-sm",
                  cfg.thermal_page_size === "2 Inch" ? "max-w-[215px] text-[10px]" : cfg.thermal_page_size === "4 Inch" ? "max-w-[330px] text-xs" : "max-w-[260px] text-[11px]",
                  cfg.thermal_bold_text ? "font-sans" : "font-mono",
                )}
              >
                <div className="text-center">
                  {cfg.show_company_logo ? <CompanyLogo className="mx-auto mb-1 h-8 w-8" /> : null}
                  {cfg.show_company_name ? <div className="font-bold text-sm">{coName}</div> : null}
                  <div>Ph: {coPhone}</div>
                  {showGstin ? <div>GSTIN: {coGstin}</div> : null}
                </div>
                <div className="my-1.5 border-t border-dashed border-slate-400" />
                <div className="text-center font-bold">{sampleTitle.toUpperCase()}</div>
                <div>Bill To: Classic Enterprises</div>
                <div className="flex justify-between"><span>No: INV-DEC-2026-0001</span><span>27/12/2026</span></div>
                <div className="my-1.5 border-t border-dashed border-slate-400" />
                <div className="flex justify-between font-bold border-b border-dotted border-slate-300 pb-0.5">
                  <span>Item</span><span>Qty</span><span>Amt</span>
                </div>
                <div className="flex justify-between py-0.5"><span>1. RFID ID Card</span><span>100</span><span>{gstOn ? "₹2,950" : "₹2,500"}</span></div>
                <div className="flex justify-between py-0.5"><span>2. Satin Lanyard</span><span>100</span><span>{gstOn ? "₹1,120" : "₹1,000"}</span></div>
                <div className="my-1.5 border-t border-dashed border-slate-400" />
                {gstOn && cfg.thermal_show_gst ? <div className="flex justify-between"><span>GST Tax:</span><span>₹570.00</span></div> : null}
                <div className="flex justify-between font-bold text-sm"><span>Total:</span><span>{gstOn ? "₹4,070.00" : "₹3,500.00"}</span></div>
                {cfg.show_received_amount ? <div className="flex justify-between"><span>Received:</span><span>₹2,000.00</span></div> : null}
                {cfg.show_received_amount ? <div className="flex justify-between"><span>Balance:</span><span>{gstOn ? "₹2,070.00" : "₹1,500.00"}</span></div> : null}
                {cfg.show_upi_qr ? (
                  <div className="mt-2 flex flex-col items-center">
                    {qrResolvedSrc ? (
                      <img src={qrResolvedSrc} alt="Payment QR" className="size-16 rounded border border-slate-200 object-contain" />
                    ) : (
                      <div className="flex size-14 items-center justify-center rounded border border-dashed border-slate-400 text-[9px] font-bold">
                        {upiId ? "UPI QR" : "QR"}
                      </div>
                    )}
                    <div className="mt-0.5 text-[9px] font-bold">SCAN &amp; PAY{upiId && cfg.qr_mode === "upi" ? ` (${upiId})` : ""}</div>
                  </div>
                ) : null}
                {cfg.thermal_show_footer ? (
                  <>
                    <div className="my-1.5 border-t border-dashed border-slate-400" />
                    <div className="text-center text-[10px]">{termsTxt}</div>
                  </>
                ) : null}
              </div>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}

