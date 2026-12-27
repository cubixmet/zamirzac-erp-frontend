import { parseTaxRate } from "@/lib/tax-rate";
import { useEffect, useState } from "react";
import { GstinInsight } from "./GstinInsight";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

function extractApiError(err: any, fallback: string): string {
  if (err?.fieldErrors && typeof err.fieldErrors === "object") {
    const entries = Object.entries(err.fieldErrors).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v}`);
    if (entries.length) return entries.join("; ");
  }
  return err?.message || fallback;
}

const CUSTOMER_TYPES = ["Business", "School", "College", "Institution", "Distributor", "Individual"] as const;

export function QuickCreateCustomerDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (created: any) => void;
}) {
  const [groups, setGroups] = useState<string[]>(["General"]);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [customerType, setCustomerType] = useState<string>("Business");
  const [customerGroup, setCustomerGroup] = useState<string>("General");
  const [contactPerson, setContactPerson] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [gstin, setGstin] = useState("");
  const [creditLimit, setCreditLimit] = useState("");

  useEffect(() => {
    if (!open) return;
    api.get<any>("/parties/customer-groups/?page_size=100")
      .then((res) => {
        const list = Array.isArray(res) ? res : (res?.results ?? []);
        const names = list.map((g: any) => g.name).filter(Boolean);
        if (names.length) {
          setGroups(Array.from(new Set(["General", ...names])));
        }
      })
      .catch(() => {});
  }, [open]);

  const reset = () => {
    setName("");
    setCustomerType("Business");
    setCustomerGroup("General");
    setContactPerson("");
    setPhone("");
    setEmail("");
    setAddress("");
    setGstin("");
    setCreditLimit("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      toast.error("Customer name is required");
      return;
    }
    const cleanGstin = gstin.trim().toUpperCase();
    if (cleanGstin && cleanGstin.length !== 15) {
      toast.error("GSTIN must be exactly 15 characters long (or leave blank for unregistered customers).");
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, any> = {
        name: cleanName,
        customer_type: customerType || "Business",
        customer_group: customerGroup || "General",
        contact_person: contactPerson.trim(),
        phone: phone.trim(),
        email: email.trim(),
        address: address.trim(),
        credit_limit: String(Number(creditLimit) || 0),
      };
      if (cleanGstin) payload["gstin"] = cleanGstin;
      const created = await api.post<any>("/parties/customers/", payload);
      toast.success(`Customer ${created?.name || cleanName} created`);
      reset();
      onCreated(created);
      onOpenChange(false);
    } catch (err: any) {
      toast.error(extractApiError(err, "Failed to create customer"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New customer</DialogTitle>
          <DialogDescription>Add a customer record directly without leaving this page.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm sm:col-span-2">
              <span className="text-xs font-medium text-foreground/80">Customer name <span className="text-destructive">*</span></span>
              <Input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Company or institution name" className="h-9" />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-xs font-medium text-foreground/80">Type</span>
              <Select value={customerType} onValueChange={setCustomerType}>
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>{CUSTOMER_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
              </Select>
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-xs font-medium text-foreground/80">Group</span>
              <Select value={customerGroup} onValueChange={setCustomerGroup}>
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>{groups.map((g) => <SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent>
              </Select>
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-xs font-medium text-foreground/80">Contact person</span>
              <Input value={contactPerson} onChange={(e) => setContactPerson(e.target.value)} className="h-9" />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-xs font-medium text-foreground/80">Phone</span>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} className="h-9" />
            </label>
            <label className="grid gap-1 text-sm sm:col-span-2">
              <span className="text-xs font-medium text-foreground/80">Email</span>
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="h-9" />
            </label>
            <label className="grid gap-1 text-sm sm:col-span-2">
              <span className="text-xs font-medium text-foreground/80">Address</span>
              <Input value={address} onChange={(e) => setAddress(e.target.value)} className="h-9" />
            </label>
            <label className="grid gap-1 text-sm sm:col-span-2">
              <span className="text-xs font-medium text-foreground/80">GSTIN</span>
              <Input value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} placeholder="Optional 15-char GSTIN" className="h-9 uppercase font-mono" />
              <GstinInsight
                gstin={gstin}
                onRemoteFetched={(remote) => {
                  if (!name.trim() && (remote.trade_name || remote.legal_name)) {
                    setName(remote.trade_name || remote.legal_name || "");
                  }
                  if (!address.trim() && remote.address) setAddress(remote.address);
                }}
              />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-xs font-medium text-foreground/80">Credit limit (₹)</span>
              <Input type="number" min={0} value={creditLimit} onChange={(e) => setCreditLimit(e.target.value)} className="h-9" />
            </label>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? "Creating..." : "Create customer"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const SUPPLIER_CATEGORIES = ["Raw Material", "Packaging", "Consumables", "Services", "Logistics", "General"] as const;

export function QuickCreateSupplierDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (created: any) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Raw Material");
  const [contactPerson, setContactPerson] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("Kerala");
  const [gstin, setGstin] = useState("");
  const [paymentTerms, setPaymentTerms] = useState("Net 30");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      toast.error("Supplier name is required");
      return;
    }
    const cleanGstin = gstin.trim().toUpperCase();
    if (cleanGstin && cleanGstin.length !== 15) {
      toast.error("GSTIN must be 15 characters or blank.");
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, any> = {
        name: cleanName,
        category,
        contact_person: contactPerson.trim(),
        phone: phone.trim(),
        email: email.trim(),
        address: address.trim(),
        city: city.trim(),
        state: state.trim(),
        payment_terms: paymentTerms.trim() || "Net 30",
      };
      if (cleanGstin) payload["gstin"] = cleanGstin;
      const created = await api.post<any>("/parties/suppliers/", payload);
      toast.success(`Supplier ${created?.name || cleanName} created`);
      setName("");
      setContactPerson("");
      setPhone("");
      setEmail("");
      setAddress("");
      setCity("");
      setGstin("");
      onCreated(created);
      onOpenChange(false);
    } catch (err: any) {
      toast.error(extractApiError(err, "Failed to create supplier"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New supplier</DialogTitle>
          <DialogDescription>Add a vendor directly without leaving this screen.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm sm:col-span-2">
              <span className="text-xs font-medium text-foreground/80">Supplier name <span className="text-destructive">*</span></span>
              <Input value={name} onChange={(e) => setName(e.target.value)} required className="h-9" />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-xs font-medium text-foreground/80">Category</span>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>{SUPPLIER_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
              </Select>
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-xs font-medium text-foreground/80">Payment terms</span>
              <Input value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)} className="h-9" />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-xs font-medium text-foreground/80">Contact person</span>
              <Input value={contactPerson} onChange={(e) => setContactPerson(e.target.value)} className="h-9" />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-xs font-medium text-foreground/80">Phone</span>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} className="h-9" />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-xs font-medium text-foreground/80">Email</span>
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="h-9" />
            </label>
            <label className="grid gap-1 text-sm sm:col-span-2">
              <span className="text-xs font-medium text-foreground/80">GSTIN</span>
              <Input value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} placeholder="Optional 15-char GSTIN" className="h-9 uppercase font-mono" />
              <GstinInsight
                gstin={gstin}
                onDecoded={(info) => {
                  if (info.state_name && state === "Kerala") {
                    setState(info.state_name);
                  }
                }}
                onRemoteFetched={(remote) => {
                  if (!name.trim() && (remote.trade_name || remote.legal_name)) {
                    setName(remote.trade_name || remote.legal_name || "");
                  }
                  if (!address.trim() && remote.address) setAddress(remote.address);
                  if (!city.trim() && remote.city) setCity(remote.city);
                  if (remote.state) setState(remote.state);
                }}
              />
            </label>
            <label className="grid gap-1 text-sm sm:col-span-2">
              <span className="text-xs font-medium text-foreground/80">Address</span>
              <Input value={address} onChange={(e) => setAddress(e.target.value)} className="h-9" />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-xs font-medium text-foreground/80">City</span>
              <Input value={city} onChange={(e) => setCity(e.target.value)} className="h-9" />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-xs font-medium text-foreground/80">State</span>
              <Input value={state} onChange={(e) => setState(e.target.value)} className="h-9" />
            </label>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? "Creating..." : "Create supplier"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function QuickCreateCategoryDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (created: any) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      toast.error("Category name is required");
      return;
    }
    const slug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `cat-${Date.now()}`;
    setSaving(true);
    try {
      const created = await api.post<any>("/catalog/categories/", {
        name: cleanName,
        slug,
        description: description.trim(),
        is_active: true,
      });
      toast.success(`Category ${created?.name || cleanName} created`);
      setName("");
      setDescription("");
      onCreated(created);
      onOpenChange(false);
    } catch (err: any) {
      toast.error(extractApiError(err, "Failed to create category"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New category</DialogTitle>
          <DialogDescription>Create an inventory item category.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <label className="grid gap-1 text-sm">
            <span className="text-xs font-medium text-foreground/80">Category name <span className="text-destructive">*</span></span>
            <Input value={name} onChange={(e) => setName(e.target.value)} required placeholder="e.g. Lanyards, Smart Cards" className="h-9" />
          </label>
          <label className="grid gap-1 text-sm">
            <span className="text-xs font-medium text-foreground/80">Description</span>
            <Input value={description} onChange={(e) => setDescription(e.target.value)} className="h-9" />
          </label>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? "Creating..." : "Create category"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function QuickCreateUomDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (created: any) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = code.trim();
    const cleanName = name.trim();
    if (!cleanCode || !cleanName) {
      toast.error("UOM code and name are required");
      return;
    }
    setSaving(true);
    try {
      const created = await api.post<any>("/catalog/uoms/", {
        code: cleanCode,
        name: cleanName,
        is_active: true,
      });
      toast.success(`Unit ${created?.code || cleanCode} created`);
      setCode("");
      setName("");
      onCreated(created);
      onOpenChange(false);
    } catch (err: any) {
      toast.error(extractApiError(err, "Failed to create unit of measure"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New unit of measure</DialogTitle>
          <DialogDescription>Add a unit like Nos, Box, Roll, Kg, or Sheet.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <label className="grid gap-1 text-sm">
            <span className="text-xs font-medium text-foreground/80">Code <span className="text-destructive">*</span></span>
            <Input value={code} onChange={(e) => setCode(e.target.value)} required placeholder="e.g. Box" className="h-9" />
          </label>
          <label className="grid gap-1 text-sm">
            <span className="text-xs font-medium text-foreground/80">Full name <span className="text-destructive">*</span></span>
            <Input value={name} onChange={(e) => setName(e.target.value)} required placeholder="e.g. Carton Box" className="h-9" />
          </label>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? "Creating..." : "Create UOM"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function QuickCreateProductDialog({
  open,
  onOpenChange,
  onCreated,
  defaultType = "Finished Good",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (created: any) => void;
  defaultType?: "Finished Good" | "Raw Material" | "Consumable" | "Service";
}) {
  const [categories, setCategories] = useState<any[]>([]);
  const [uoms, setUoms] = useState<any[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [catOpen, setCatOpen] = useState(false);
  const [uomOpen, setUomOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [itemType, setItemType] = useState<string>(defaultType);
  const [categoryId, setCategoryId] = useState<string>("");
  const [uomId, setUomId] = useState<string>("");
  const [purchasePrice, setPurchasePrice] = useState("0");
  const [sellingPrice, setSellingPrice] = useState("0");
  const [taxRate, setTaxRate] = useState("18");
  const [hsnCode, setHsnCode] = useState("");
  const [aliases, setAliases] = useState("");
  const [minAlert, setMinAlert] = useState("10");
  const [reorderQty, setReorderQty] = useState("0");
  const [autoReorder, setAutoReorder] = useState(false);
  const [openingStock, setOpeningStock] = useState("0");
  const [openingBranch, setOpeningBranch] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);

  useEffect(() => {
    if (!open) return;
    setItemType(defaultType);
    Promise.all([
      api.get<any>("/catalog/categories/?page_size=200").catch(() => []),
      api.get<any>("/catalog/uoms/?page_size=200").catch(() => []),
      api.get<any>("/branches/?page_size=100").catch(() => []),
    ]).then(([cRes, uRes, bRes]) => {
      const cList = Array.isArray(cRes) ? cRes : (cRes?.results ?? []);
      const uList = Array.isArray(uRes) ? uRes : (uRes?.results ?? []);
      const bList = Array.isArray(bRes) ? bRes : (bRes?.results ?? []);
      setCategories(cList);
      setUoms(uList);
      setBranches(bList);
      if (cList.length && !categoryId) setCategoryId(String(cList[0].id));
      if (uList.length && !uomId) setUomId(String(uList[0].id));
      if (bList.length && !openingBranch) setOpeningBranch(String(bList[0].id));
    });
  }, [open, defaultType]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !name.trim() || !categoryId || !uomId) {
      toast.error("Code, Name, Category and UOM are required");
      return;
    }
    setSaving(true);
    try {
      let created: any;
      const numOpening = Number(openingStock) || 0;
      if (imageFile) {
        const fd = new FormData();
        fd.append("code", code.trim().toUpperCase());
        fd.append("name", name.trim());
        fd.append("item_type", itemType);
        fd.append("category", categoryId);
        fd.append("uom", uomId);
        fd.append("purchase_price", String(Number(purchasePrice) || 0));
        fd.append("selling_price", String(Number(sellingPrice) || 0));
        fd.append("default_tax_rate", String(parseTaxRate(taxRate)));
        if (hsnCode.trim()) fd.append("hsn_code", hsnCode.trim().toUpperCase());
        if (aliases.trim()) fd.append("aliases", aliases.trim());
        fd.append("min_stock_alert", String(Number(minAlert) || 0));
        fd.append("reorder_quantity", String(Number(reorderQty) || 0));
        fd.append("auto_reorder_enabled", autoReorder ? "true" : "false");
        if (numOpening > 0) {
          fd.append("opening_stock", String(numOpening));
          if (openingBranch) fd.append("opening_branch", openingBranch);
        }
        fd.append("image", imageFile);
        created = await api.post<any>("/catalog/items/", fd);
      } else {
        const payload: Record<string, any> = {
          code: code.trim().toUpperCase(),
          name: name.trim(),
          item_type: itemType,
          category: Number(categoryId),
          uom: Number(uomId),
          purchase_price: String(Number(purchasePrice) || 0),
          selling_price: String(Number(sellingPrice) || 0),
          default_tax_rate: parseTaxRate(taxRate),
          hsn_code: hsnCode.trim().toUpperCase(),
          aliases: aliases.trim(),
          min_stock_alert: Number(minAlert) || 0,
          reorder_quantity: Number(reorderQty) || 0,
          auto_reorder_enabled: autoReorder,
        };
        if (numOpening > 0) {
          payload["opening_stock"] = String(numOpening);
          if (openingBranch) payload["opening_branch"] = openingBranch;
        }
        created = await api.post<any>("/catalog/items/", payload);
      }
      toast.success(`Item ${created?.code || code.trim().toUpperCase()} created`);
      setCode("");
      setName("");
      setHsnCode("");
      setAliases("");
      setReorderQty("0");
      setAutoReorder(false);
      setOpeningStock("0");
      setImageFile(null);
      onCreated(created);
      onOpenChange(false);
    } catch (err: any) {
      toast.error(extractApiError(err, "Failed to create item"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>New product / item</DialogTitle>
            <DialogDescription>Add an item with tax rate, opening stock, and optional photo.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-sm">
                <span className="text-xs font-medium text-foreground/80">Item code / SKU <span className="text-destructive">*</span></span>
                <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} required placeholder="e.g. FG-CARD-10" className="h-9 uppercase" />
              </label>
              <label className="grid gap-1 text-sm">
                <span className="text-xs font-medium text-foreground/80">Item type</span>
                <Select value={itemType} onValueChange={setItemType}>
                  <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {["Finished Good", "Raw Material", "Consumable", "Service"].map((t) => (
                      <SelectItem key={t} value={t}>{t}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>
              <label className="grid gap-1 text-sm sm:col-span-2">
                <span className="text-xs font-medium text-foreground/80">Item name <span className="text-destructive">*</span></span>
                <Input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Product name" className="h-9" />
              </label>
              <label className="grid gap-1 text-sm sm:col-span-2">
                <span className="text-xs font-medium text-foreground/80">Alternate names / Aliases (comma separated)</span>
                <Input value={aliases} onChange={(e) => setAliases(e.target.value)} placeholder="e.g. CR80 Card, Blank PVC Card, 0.76mm Card" className="h-9" />
              </label>
              <div className="grid gap-1 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-foreground/80">Category <span className="text-destructive">*</span></span>
                  <button type="button" onClick={() => setCatOpen(true)} className="inline-flex items-center gap-0.5 text-[11px] font-medium text-primary hover:underline">
                    <Plus className="size-3" /> Add new
                  </button>
                </div>
                <Select value={categoryId} onValueChange={setCategoryId}>
                  <SelectTrigger className="h-9"><SelectValue placeholder="Select category" /></SelectTrigger>
                  <SelectContent>{categories.map((c) => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="grid gap-1 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-foreground/80">Unit (UOM) <span className="text-destructive">*</span></span>
                  <button type="button" onClick={() => setUomOpen(true)} className="inline-flex items-center gap-0.5 text-[11px] font-medium text-primary hover:underline">
                    <Plus className="size-3" /> Add new
                  </button>
                </div>
                <Select value={uomId} onValueChange={setUomId}>
                  <SelectTrigger className="h-9"><SelectValue placeholder="Select unit" /></SelectTrigger>
                  <SelectContent>{uoms.map((u) => <SelectItem key={u.id} value={String(u.id)}>{u.code} — {u.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <label className="grid gap-1 text-sm">
                <span className="text-xs font-medium text-foreground/80">Purchase price (₹)</span>
                <Input type="number" step="any" min={0} value={purchasePrice} onChange={(e) => setPurchasePrice(e.target.value)} className="h-9" />
              </label>
              <label className="grid gap-1 text-sm">
                <span className="text-xs font-medium text-foreground/80">Selling price (₹)</span>
                <Input type="number" step="any" min={0} value={sellingPrice} onChange={(e) => setSellingPrice(e.target.value)} className="h-9" />
              </label>
              <label className="grid gap-1 text-sm">
                <span className="text-xs font-medium text-foreground/80">GST rate (%)</span>
                <Select value={taxRate} onValueChange={setTaxRate}>
                  <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>{["0", "5", "12", "18", "28"].map((r) => <SelectItem key={r} value={r}>{r}%</SelectItem>)}</SelectContent>
                </Select>
              </label>
              <label className="grid gap-1 text-sm">
                <span className="text-xs font-medium text-foreground/80">HSN / SAC Code</span>
                <Input
                  value={hsnCode}
                  onChange={(e) => setHsnCode(e.target.value.toUpperCase())}
                  placeholder={itemType === "Service" ? "e.g. 9989 (SAC)" : "e.g. 3926 (HSN)"}
                  className="h-9 uppercase font-mono"
                />
              </label>
              <label className="grid gap-1 text-sm">
                <span className="text-xs font-medium text-foreground/80">Low-stock alert qty</span>
                <Input type="number" step="any" min={0} value={minAlert} onChange={(e) => setMinAlert(e.target.value)} className="h-9" />
              </label>
              <label className="grid gap-1 text-sm">
                <span className="text-xs font-medium text-foreground/80">Default reorder qty</span>
                <Input type="number" step="any" min={0} value={reorderQty} onChange={(e) => setReorderQty(e.target.value)} placeholder="Auto PO qty" className="h-9" />
              </label>
              <label className="flex items-center gap-2 text-sm sm:col-span-2">
                <input type="checkbox" checked={autoReorder} onChange={(e) => setAutoReorder(e.target.checked)} className="size-4 rounded border-border" />
                <span className="text-xs font-medium text-foreground/80">Enable automatic low-stock purchase alert &amp; reorder suggestion</span>
              </label>
              <label className="grid gap-1 text-sm">
                <span className="text-xs font-medium text-foreground/80">Opening stock qty</span>
                <Input type="number" step="any" min={0} value={openingStock} onChange={(e) => setOpeningStock(e.target.value)} className="h-9" />
              </label>
              <label className="grid gap-1 text-sm">
                <span className="text-xs font-medium text-foreground/80">Opening branch / warehouse</span>
                <Select value={openingBranch} onValueChange={setOpeningBranch}>
                  <SelectTrigger className="h-9"><SelectValue placeholder="Default HQ" /></SelectTrigger>
                  <SelectContent>{branches.map((b) => <SelectItem key={b.id} value={String(b.id)}>{b.name}</SelectItem>)}</SelectContent>
                </Select>
              </label>
              <label className="grid gap-1 text-sm sm:col-span-2">
                <span className="text-xs font-medium text-foreground/80">Product image (optional)</span>
                <Input type="file" accept="image/*" onChange={(e) => setImageFile(e.target.files?.[0] || null)} className="h-9" />
              </label>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
              <Button type="submit" disabled={saving}>{saving ? "Creating..." : "Create item"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <QuickCreateCategoryDialog
        open={catOpen}
        onOpenChange={setCatOpen}
        onCreated={(c) => {
          setCategories((prev) => [...prev, c]);
          if (c?.id) setCategoryId(String(c.id));
        }}
      />
      <QuickCreateUomDialog
        open={uomOpen}
        onOpenChange={setUomOpen}
        onCreated={(u) => {
          setUoms((prev) => [...prev, u]);
          if (u?.id) setUomId(String(u.id));
        }}
      />
    </>
  );
}

export function QuickCreateTransporterDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (created: any) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [code, setCode] = useState(`TRN-${Math.floor(100 + Math.random() * 899)}`);
  const [name, setName] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [phone, setPhone] = useState("");
  const [gstin, setGstin] = useState("");
  const [vehicleTypes, setVehicleTypes] = useState("Van / Tempo");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Transporter name is required");
      return;
    }
    setSaving(true);
    try {
      const created = await api.post<any>("/parties/transporters/", {
        code: (code.trim() || `TRN-${Date.now().toString().slice(-4)}`).toUpperCase(),
        name: name.trim(),
        contact_person: contactPerson.trim(),
        phone: phone.trim(),
        gstin: gstin.trim().toUpperCase(),
        vehicle_types: vehicleTypes.trim(),
        status: "Active",
      });
      toast.success(`Transporter ${created?.name || name} added`);
      setName("");
      setContactPerson("");
      setPhone("");
      setGstin("");
      setCode(`TRN-${Math.floor(100 + Math.random() * 899)}`);
      onCreated(created);
      onOpenChange(false);
    } catch (err: any) {
      toast.error(extractApiError(err, "Failed to create transporter"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New transporter / courier</DialogTitle>
          <DialogDescription>Add a transport partner for dispatch tracking.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">
              <span className="text-xs font-medium text-foreground/80">Code <span className="text-destructive">*</span></span>
              <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} required className="h-9 uppercase" />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-xs font-medium text-foreground/80">Transporter name <span className="text-destructive">*</span></span>
              <Input value={name} onChange={(e) => setName(e.target.value)} required placeholder="e.g. DTDC / Kerala Parcel" className="h-9" />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-xs font-medium text-foreground/80">Contact person</span>
              <Input value={contactPerson} onChange={(e) => setContactPerson(e.target.value)} className="h-9" />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-xs font-medium text-foreground/80">Phone</span>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} className="h-9" />
            </label>
            <label className="grid gap-1 text-sm sm:col-span-2">
              <span className="text-xs font-medium text-foreground/80">GSTIN</span>
              <Input value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} className="h-9 uppercase font-mono" />
              <GstinInsight
                gstin={gstin}
                onRemoteFetched={(remote) => {
                  if (!name.trim() && (remote.trade_name || remote.legal_name)) {
                    setName(remote.trade_name || remote.legal_name || "");
                  }
                }}
              />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-xs font-medium text-foreground/80">Vehicle types</span>
              <Input value={vehicleTypes} onChange={(e) => setVehicleTypes(e.target.value)} className="h-9" />
            </label>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? "Adding..." : "Add transporter"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function QuickCreateBranchDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (created: any) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [branchType, setBranchType] = useState("DEPOT");
  const [city, setCity] = useState("");
  const [state, setState] = useState("Kerala");
  const [address, setAddress] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Branch / warehouse name is required");
      return;
    }
    setSaving(true);
    try {
      const created = await api.post<any>("/branches/", {
        code: code.trim().toUpperCase(),
        name: name.trim(),
        branch_type: branchType,
        city: city.trim(),
        state: state.trim(),
        address: address.trim(),
      });
      toast.success(`Branch ${created?.name || name} created`);
      setCode("");
      setName("");
      setCity("");
      setAddress("");
      onCreated(created);
      onOpenChange(false);
    } catch (err: any) {
      toast.error(extractApiError(err, "Failed to create branch"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New branch / warehouse</DialogTitle>
          <DialogDescription>Add a storage or branch location.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">
              <span className="text-xs font-medium text-foreground/80">Name <span className="text-destructive">*</span></span>
              <Input value={name} onChange={(e) => setName(e.target.value)} required placeholder="e.g. Kochi Store" className="h-9" />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-xs font-medium text-foreground/80">Code (optional)</span>
              <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Auto-generated" className="h-9 uppercase" />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-xs font-medium text-foreground/80">Type</span>
              <Select value={branchType} onValueChange={setBranchType}>
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {[
                    { value: "HQ", label: "Headquarters" },
                    { value: "MANUFACTURING", label: "Manufacturing Unit" },
                    { value: "DEPOT", label: "Depot / Sales Warehouse" },
                    { value: "SALES_OFFICE", label: "Sales Office" },
                  ].map((t) => (
                    <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-xs font-medium text-foreground/80">City</span>
              <Input value={city} onChange={(e) => setCity(e.target.value)} className="h-9" />
            </label>
            <label className="grid gap-1 text-sm sm:col-span-2">
              <span className="text-xs font-medium text-foreground/80">Address</span>
              <Input value={address} onChange={(e) => setAddress(e.target.value)} className="h-9" />
            </label>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? "Creating..." : "Create branch"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
