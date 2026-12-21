import { isValidElement, useEffect, useRef, useState, type ReactNode } from "react";
import { Download, Eye, EyeOff, FileArchive, FileImage, FileSpreadsheet, FileText, Lock, Paperclip, Plus, Printer, RotateCcw, Send, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { api, isNonGstMode, settingsApi } from "@/lib/api";
import { cn } from "@/lib/utils";
import { EmptyState, Panel } from "@/components/erp/primitives";
import { QuickCreateCustomerDialog, QuickCreateProductDialog, QuickCreateTransporterDialog } from "@/components/erp/QuickCreateModals";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { escapeHtml, inr } from "@/lib/format";
import { downloadAuthedFile, downloadTabularExport, openPrintHtml, type PaperSize } from "@/lib/download";
import { currentUser } from "@/lib/user";
import { defaultTerms, lineAmount, lineTax, totals, customers, products, type Attachment, type Line } from "@/data/sales";

import { companyConfig as company } from "@/config/company";
import { CompanyLogo } from "@/components/erp/CompanyLogo";

export const inr2 = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

export function inrWords(amount: number): string {
  const ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seven", "Eighty", "Ninety"];
  const convert = (num: number): string => {
    if (num < 20) return ones[num] || "";
    if (num < 100) return `${tens[Math.floor(num / 10)]}${num % 10 ? " " + ones[num % 10] : ""}`.trim();
    if (num < 1000) return `${ones[Math.floor(num / 100)]} Hundred${num % 100 ? " " + convert(num % 100) : ""}`.trim();
    if (num < 100000) return `${convert(Math.floor(num / 1000))} Thousand${num % 1000 ? " " + convert(num % 1000) : ""}`.trim();
    if (num < 10000000) return `${convert(Math.floor(num / 100000))} Lakh${num % 100000 ? " " + convert(num % 100000) : ""}`.trim();
    return `${convert(Math.floor(num / 10000000))} Crore${num % 10000000 ? " " + convert(num % 10000000) : ""}`.trim();
  };
  const whole = Math.floor(Math.abs(amount));
  const paise = Math.round((Math.abs(amount) - whole) * 100);
  const parts = whole === 0 ? "Zero Rupees" : `${convert(whole)} Rupees`;
  return paise > 0 ? `${parts} and ${convert(paise)} Paise Only` : `${parts} Only`;
}

export async function uploadSalesFiles(
  files: File[],
  opts: { category: string; recordRef: string; customerId?: number | null; quotationId?: number | null; invoiceId?: number | null; customerName?: string },
): Promise<void> {
  const docCategory =
    opts.category === "Invoice" || opts.category === "Sales"
      ? "Sales"
      : opts.category === "Quotation" || opts.category === "Quotations"
      ? "Quotations"
      : opts.category === "Customer" || opts.category === "Customers"
      ? "Customers"
      : opts.category === "Purchases" || opts.category === "Purchase Bill"
      ? "Purchases"
      : "Other";

  for (const f of files) {
    const ext = f.name.split(".").pop()?.toLowerCase() ?? "";
    const fileType = ext === "pdf" ? "PDF" : ["jpg", "jpeg", "png", "webp", "gif"].includes(ext) ? "Image" : ["xls", "xlsx", "csv"].includes(ext) ? "Excel" : ext === "zip" ? "ZIP" : "Word";
    const fd = new FormData();
    fd.append("file", f);
    fd.append("name", f.name);
    fd.append("type", fileType);
    fd.append("category", docCategory);
    fd.append("record", opts.recordRef);
    fd.append("related", opts.customerName || opts.recordRef);
    try {
      await api.post("/documents/", fd);
    } catch (err: any) {
      if (err?.status !== 403) {
        toast.error(err?.message || `Failed to upload file ${f.name}`);
      }
    }
    await api.post("/sales/attachments/", {
      name: f.name,
      file_type: fileType,
      file_size: `${Math.max(0.1, f.size / 1048576).toFixed(1)} MB`,
      category: opts.category,
      customer: opts.customerId || null,
      quotation: opts.quotationId || null,
      invoice: opts.invoiceId || null,
      record_ref: opts.recordRef,
      uploaded_by: currentUser.name,
    });
  }
}

const typeIcon = { PDF: FileText, Image: FileImage, Excel: FileSpreadsheet, Word: FileText, ZIP: FileArchive } as const;

export function AttachmentPanel({
  items: initial,
  title = "Attachments",
  compact,
  onUpload,
  onDelete,
  uploading = false,
}: {
  items: Attachment[];
  title?: string;
  compact?: boolean;
  onUpload?: (files: FileList) => Promise<void> | void;
  onDelete?: (id: string) => Promise<void> | void;
  uploading?: boolean;
}) {
  const [items, setItems] = useState(initial);
  const [preview, setPreview] = useState<Attachment | null>(null);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setItems(initial);
  }, [initial]);

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    if (onUpload) {
      await onUpload(files);
      if (ref.current) ref.current.value = "";
      return;
    }
    const added = Array.from(files).map((f, i): Attachment => {
      const ext = f.name.split(".").pop()?.toLowerCase() ?? "";
      const type: Attachment["type"] = ext === "pdf" ? "PDF" : ["jpg", "jpeg", "png", "webp"].includes(ext) ? "Image" : ["xls", "xlsx", "csv"].includes(ext) ? "Excel" : ext === "zip" ? "ZIP" : "Word";
      return { id: `NEW-${Date.now()}-${i}`, name: f.name, type, size: `${(f.size / 1048576).toFixed(1)} MB`, uploaded: "Today", by: currentUser.name, record: "—", category: "Uploaded", customer: "—" };
    });
    setItems((x) => [...added, ...x]);
    toast.success(`${added.length} file(s) attached (kept in this session only)`);
    if (ref.current) ref.current.value = "";
  };

  const handleDownload = (a: Attachment) => {
    if (a.docId) {
      void downloadAuthedFile(`/documents/${a.docId}/download/`, a.name, `Downloading ${a.name}...`);
      return;
    }
    if (a.fileUrl) {
      const link = document.createElement("a");
      link.href = a.fileUrl;
      link.download = a.name;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      toast.success(`Opening ${a.name}`);
      return;
    }
    toast.error(`No uploaded binary file stored for "${a.name}".`);
  };

  return (
    <Panel title={title} description={`${items.length} file(s)`} bodyClassName="p-0"
      actions={<><input ref={ref} type="file" multiple hidden onChange={(e) => onFiles(e.target.files)} /><Button size="sm" variant="outline" disabled={uploading} onClick={() => ref.current?.click()}><Upload className="size-4 mr-1.5" /> {uploading ? "Uploading..." : "Attach files"}</Button></>}>
      {items.length === 0 ? <div className="p-5"><EmptyState title="No attachments yet" description="Attach order letters, ID-card data, approvals or compliance proofs." /></div> : (
        <Table>
          <TableHeader><TableRow><TableHead>File name</TableHead><TableHead>Type</TableHead>{compact ? null : <TableHead className="hidden md:table-cell">Category</TableHead>}<TableHead className="hidden sm:table-cell">Uploaded</TableHead><TableHead className="hidden lg:table-cell">By</TableHead><TableHead className="w-28 text-right">Actions</TableHead></TableRow></TableHeader>
          <TableBody>
            {items.map((a) => {
              const Icon = typeIcon[a.type] || FileText;
              return (
                <TableRow key={a.id}>
                  <TableCell>
                    <div className="flex items-center gap-2.5">
                      {a.type === "Image" && a.fileUrl ? (
                        <button
                          type="button"
                          onClick={() => setPreview(a)}
                          className="shrink-0 overflow-hidden rounded border border-border bg-muted/30 transition-opacity hover:opacity-80"
                          title={`Click to view ${a.name}`}
                        >
                          <img src={a.fileUrl} alt={a.name} className="size-10 object-cover" />
                        </button>
                      ) : (
                        <Icon className="size-4 shrink-0 text-accent" />
                      )}
                      <div className="min-w-0">
                        <p className="max-w-64 truncate font-medium">{a.name}</p>
                        <p className="text-xs text-muted-foreground">{a.size}{a.record !== "—" ? ` · ${a.record}` : ""}</p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{a.type}</TableCell>
                  {compact ? null : <TableCell className="hidden md:table-cell text-muted-foreground">{a.category}</TableCell>}
                  <TableCell className="hidden sm:table-cell text-muted-foreground">{a.uploaded}</TableCell>
                  <TableCell className="hidden lg:table-cell text-muted-foreground">{a.by}</TableCell>
                  <TableCell className="text-right">
                    <Button variant="ghost" size="icon" className="size-8" aria-label="Preview" onClick={() => setPreview(a)}><Eye className="size-4" /></Button>
                    <Button variant="ghost" size="icon" className="size-8" aria-label="Download" onClick={() => handleDownload(a)}><Download className="size-4" /></Button>
                    <Button variant="ghost" size="icon" className="size-8 text-destructive" aria-label="Remove" onClick={async () => {
                      if (onDelete) {
                        await onDelete(a.id);
                      } else {
                        setItems((x) => x.filter((y) => y.id !== a.id));
                        toast.success("Attachment removed");
                      }
                    }}><Trash2 className="size-4" /></Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
      <Dialog open={!!preview} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col">
          <DialogHeader><DialogTitle className="truncate pr-6">{preview?.name}</DialogTitle><DialogDescription>{preview?.type} · {preview?.size} · uploaded {preview?.uploaded} by {preview?.by}</DialogDescription></DialogHeader>
          <div className="flex-1 min-h-[300px] flex items-center justify-center rounded-md border border-border bg-muted/20 overflow-hidden">
            {preview?.fileUrl ? (
              preview.type === "Image" ? (
                <img src={preview.fileUrl} alt={preview.name} className="max-h-[60vh] max-w-full rounded object-contain p-2" />
              ) : preview.type === "PDF" ? (
                <iframe src={preview.fileUrl} title={preview.name} className="w-full h-[60vh] border-0" />
              ) : (
                <div className="flex flex-col items-center gap-3 p-6 text-center text-muted-foreground">
                  {(() => { const I = typeIcon[preview.type] || FileText; return <I className="size-16 text-primary" />; })()}
                  <p className="text-sm font-medium">{preview.name}</p>
                  <Button size="sm" onClick={() => handleDownload(preview)}><Download className="size-4 mr-1.5" /> Download to view</Button>
                </div>
              )
            ) : (
              <div className="flex aspect-[4/3] flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
                {preview ? (() => { const I = typeIcon[preview.type] || FileText; return <I className="size-10 text-accent" />; })() : null}
                Document attached in session.
              </div>
            )}
          </div>
          <DialogFooter><Button onClick={() => preview && handleDownload(preview)}><Download className="size-4 mr-1.5" /> Download</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}

export function DocumentEditor({ mode, initial, onSaved }: {
  mode: "invoice" | "quotation";
  initial?: { quoteId?: number | string; quoteCode?: string; convertFromQuote?: boolean; customerId?: string; lines?: Line[]; notes?: string; terms?: string; docDate?: string; docDue?: string } | undefined;
  onSaved?: (() => void) | undefined;
}) {
  const [customerList, setCustomerList] = useState<any[]>([]);
  const [productList, setProductList] = useState<any[]>([]);
  const [transporterList, setTransporterList] = useState<any[]>([]);
  const [bizSettings, setBizSettings] = useState<Record<string, any>>({});
  const [priceHistory, setPriceHistory] = useState<any[]>([]);
  const [showPastPrices, setShowPastPrices] = useState(true);

  const [customerId, setCustomerId] = useState<string>(initial?.customerId ?? "");
  const [lines, setLines] = useState<Line[]>(initial?.lines ?? []);
  const [canEdit, setCanEdit] = useState(true);
  const [received, setReceived] = useState(0);
  const [preview, setPreview] = useState(false);
  const [paperSize, setPaperSize] = useState<PaperSize>("A4");
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  const [custModalOpen, setCustModalOpen] = useState(false);
  const [prodModalOpen, setProdModalOpen] = useState(false);
  const [transModalOpen, setTransModalOpen] = useState(false);
  const [queuedFiles, setQueuedFiles] = useState<File[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const todayStr = new Date().toISOString().slice(0, 10);
  const defaultDue = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const [docDate, setDocDate] = useState(initial?.docDate || todayStr);
  const [docDue, setDocDue] = useState(initial?.docDue || defaultDue);
  const [poRef, setPoRef] = useState("");
  const [notesVal, setNotesVal] = useState(initial?.notes ?? "");
  const [termsVal, setTermsVal] = useState(initial?.terms ?? defaultTerms);

  // Invoice delivery & tracking & previous balance toggle
  const [orderSource, setOrderSource] = useState("");
  const [deliveryMode, setDeliveryMode] = useState("By Hand");
  const [transporterId, setTransporterId] = useState("");
  const [transportName, setTransportName] = useState("");
  const [deliveryPerson, setDeliveryPerson] = useState("");
  const [deliveryPersonPhone, setDeliveryPersonPhone] = useState("");
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [deliveryDate, setDeliveryDate] = useState("");
  const [deliveryLocation, setDeliveryLocation] = useState("");
  const [trackingRef, setTrackingRef] = useState("");
  const [shipToAddress, setShipToAddress] = useState("");
  const [paymentMode, setPaymentMode] = useState("Cash");
  const [extraField5, setExtraField5] = useState("");
  const [showPreviousBalance, setShowPreviousBalance] = useState(true);

  useEffect(() => {
    if (initial?.customerId) setCustomerId(initial.customerId);
    if (initial?.lines?.length) setLines(initial.lines);
    if (initial?.notes !== undefined) setNotesVal(initial.notes);
    if (initial?.terms !== undefined) setTermsVal(initial.terms);
    if (initial?.docDate) setDocDate(initial.docDate);
    if (initial?.docDue) setDocDue(initial.docDue);
  }, [initial?.quoteId, initial?.customerId]);

  useEffect(() => {
    let isMounted = true;
    Promise.all([
      api.get<any>("/parties/customers/?page_size=200"),
      api.get<any>("/catalog/items/?page_size=200"),
      api.get<any>("/parties/transporters/?page_size=100").catch(() => []),
      settingsApi.getSection("business").catch(() => ({})),
    ])
      .then(([custRes, itemsRes, transRes, biz]) => {
        if (!isMounted) return;
        const cList = Array.isArray(custRes) ? custRes : (custRes?.results ?? []);
        const mappedCusts = cList.map((c: any) => ({
          id: String(c.id),
          name: c.name,
          code: c.code,
          type: c.customer_type || "Business",
          contact: c.contact_person || c.name,
          phone: c.phone || "—",
          email: c.email || "—",
          city: c.city || "Kerala",
          district: c.state || "Kerala",
          address: c.address || c.billing_address || `${c.city || ""}, ${c.state || "Kerala"}`.trim(),
          gstin: c.gstin || null,
          group: c.customer_group || "General",
          creditLimit: Number(c.credit_limit) || 0,
          outstanding: Number(c.outstanding_balance) || 0,
        }));
        setCustomerList(mappedCusts);
        if (!initial?.customerId && mappedCusts.length > 0) {
          setCustomerId((prev) => prev || mappedCusts[0]!.id);
        }

        const iList = Array.isArray(itemsRes) ? itemsRes : (itemsRes?.results ?? []);
        const mappedItems = iList.map((item: any) => ({
          id: item.id,
          code: item.code,
          name: item.name,
          unit: item.uom_code || "Nos",
          price: Number(item.selling_price) || 0,
          tax: Number(item.default_tax_rate) || 18,
          hsn: item.hsn_code || "3926",
        }));
        setProductList(mappedItems);

        const tList = Array.isArray(transRes) ? transRes : (transRes?.results ?? []);
        setTransporterList(tList);

        if (biz && typeof biz === "object") {
          const bizObj = biz as Record<string, any>;
          setBizSettings(bizObj);
          if (bizObj["default_paper_size"] === "A5") setPaperSize("A5");
          if (typeof bizObj["show_previous_balance_default"] === "boolean") {
            setShowPreviousBalance(bizObj["show_previous_balance_default"]);
          }
          if (!initial?.terms && bizObj["footer_note"]) {
            setTermsVal(String(bizObj["footer_note"]));
          }
        }

        if ((!initial?.lines || initial.lines.length === 0) && mappedItems.length > 0) {
          setLines((prev) => {
            if (prev.length > 0) return prev;
            const first = mappedItems[0]!;
            return [{
              code: first.code,
              name: first.name,
              description: "",
              qty: 1,
              unit: first.unit,
              rate: first.price,
              defaultRate: first.price,
              discount: 0,
              tax: first.tax,
            }];
          });
        }
      })
      .catch((err) => {
        console.error("Failed to load customer or item list:", err);
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [initial?.customerId]);

  useEffect(() => {
    if (!customerId) {
      setPriceHistory([]);
      return;
    }
    api.get<any>(`/sales/quotations/price-history/?customer=${customerId}`)
      .then((res) => {
        const list = Array.isArray(res) ? res : (res?.results ?? []);
        setPriceHistory(list);
      })
      .catch(() => setPriceHistory([]));
  }, [customerId]);

  const c = customerList.find((x) => String(x.id) === String(customerId)) ?? customerList[0] ?? customers[0];
  const activeProducts = productList.length > 0 ? productList : products;
  const t = totals(lines, received);
  const upd = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)));
  const setProduct = (i: number, code: string) => {
    const p = activeProducts.find((x) => x.code === code);
    if (p) {
      upd(i, { code, name: p.name, unit: p.unit, rate: p.price, defaultRate: p.price, tax: p.tax });
    }
  };
  const addLine = () => {
    const p = activeProducts[0];
    if (p) {
      setLines((ls) => [...ls, {
        code: p.code,
        name: p.name,
        description: "",
        qty: 1,
        unit: p.unit,
        rate: p.price,
        defaultRate: p.price,
        discount: 0,
        tax: p.tax,
      }]);
    } else {
      setLines((ls) => [...ls, {
        code: "",
        name: "Item",
        description: "",
        qty: 1,
        unit: "Nos",
        rate: 0,
        defaultRate: 0,
        discount: 0,
        tax: 18,
      }]);
    }
  };
  const label = mode === "invoice" ? "invoice" : "quotation";

  const save = async (isDraft: boolean, sendAfterSave = false) => {
    try {
      setSaving(true);
      const custObj = customerList.find((x) => String(x.id) === String(customerId));
      const custBackendId = custObj ? Number(custObj.id) : Number(customerId);
      if (!custBackendId || isNaN(custBackendId)) {
        toast.error("Please select a valid customer from the database before saving");
        return;
      }

      if (!lines.length || !lines.some((l) => l.qty > 0)) {
        toast.error("Please add at least one item line with quantity > 0");
        return;
      }

      const linesPayload = lines.map((l, idx) => {
        const prod =
          productList.find((p) => p.code === l.code) ||
          productList.find((p) => p.name.toLowerCase() === l.name.toLowerCase()) ||
          productList[0];
        const itemId = Number((prod as any)?.id);
        if (!itemId || isNaN(itemId)) {
          throw new Error(`Item on line ${idx + 1} (${l.name || l.code}) is not registered in the database catalog.`);
        }
        const nonGst = mode === "invoice" && isNonGstMode();
        return {
          item: itemId,
          description: l.description || l.name || prod?.name || "Item",
          quantity: Number(l.qty) || 1,
          unit_price: Number(l.rate) || 0,
          discount_percentage: Number(l.discount) || 0,
          tax_rate: nonGst ? 0 : Number(l.tax) || 18,
        };
      });

      if (mode === "invoice") {
        const nonGst = isNonGstMode();
        const deliveryFields = {
          order_source: orderSource.trim(),
          delivery_mode: deliveryMode,
          transporter: transporterId ? Number(transporterId) : null,
          transport_name: transportName.trim(),
          delivery_person: deliveryPerson.trim(),
          delivery_person_phone: deliveryPersonPhone.trim(),
          vehicle_number: vehicleNumber.trim(),
          ...(deliveryDate ? { delivery_date: deliveryDate } : {}),
          delivery_location: deliveryLocation.trim(),
          tracking_ref: trackingRef.trim(),
          ship_to_address: shipToAddress.trim() || c?.address || "",
          payment_mode: paymentMode,
          extra_field_5: extraField5.trim(),
          show_previous_balance: showPreviousBalance,
        };

        let created: any;
        if (initial?.quoteId && initial?.convertFromQuote) {
          created = await api.post<any>(`/sales/quotations/${initial.quoteId}/convert/`, {
            due_date: docDue,
            customer_po_ref: poRef,
            notes: notesVal,
            lines: linesPayload,
            ...deliveryFields,
          });
        } else {
          const payload = {
            customer: custBackendId,
            ...(initial?.quoteId ? { quotation: Number(initial.quoteId) } : {}),
            invoice_date: docDate,
            due_date: docDue,
            customer_po_ref: poRef,
            notes: notesVal,
            status: isDraft ? "Draft" : (received >= t.grand ? "Paid" : received > 0 ? "Partial" : "Pending"),
            received_amount: Number(received) || 0,
            is_non_gst: nonGst,
            lines: linesPayload,
            ...deliveryFields,
          };
          created = await api.post<any>("/sales/invoices/", payload);
        }

        if (queuedFiles.length && created?.id) {
          await uploadSalesFiles(queuedFiles, {
            category: "Invoice",
            recordRef: created.code || `INV-${created.id}`,
            customerId: custBackendId,
            invoiceId: created.id,
            customerName: c?.name,
          });
          setQueuedFiles([]);
        }

        if (sendAfterSave && created?.id) {
          try {
            await api.post<any>(`/sales/invoices/${created.id}/send-email/`, {});
            toast.success(`Invoice ${created.code || "INV"} saved and emailed!`);
          } catch (mailErr: any) {
            toast.warning(mailErr?.message || `Invoice ${created.code || "INV"} saved, but email failed.`);
          }
        } else {
          toast.success(
            isDraft
              ? `Draft ${nonGst ? "Non-GST " : ""}invoice saved`
              : `${nonGst ? "Non-GST invoice" : "Invoice"} ${created.code || (nonGst ? "NG" : "INV")} saved to database!`,
          );
        }
        onSaved?.();
      } else {
        const payload = {
          customer: custBackendId,
          quotation_date: docDate,
          valid_till: docDue,
          terms: termsVal,
          notes: notesVal,
          status: isDraft ? "Draft" : "Sent",
          lines: linesPayload,
        };
        const saved = initial?.quoteId
          ? await api.patch<any>(`/sales/quotations/${initial.quoteId}/`, payload)
          : await api.post<any>("/sales/quotations/", payload);
        if (queuedFiles.length && saved?.id) {
          await uploadSalesFiles(queuedFiles, {
            category: "Quotation",
            recordRef: saved.code || `QT-${saved.id}`,
            customerId: custBackendId,
            quotationId: saved.id,
            customerName: c?.name,
          });
          setQueuedFiles([]);
        }
        if (sendAfterSave && saved?.id) {
          try {
            await api.post<any>(`/sales/quotations/${saved.id}/send-email/`, {});
            toast.success(`Quotation ${saved.code || "QT"} saved and emailed to customer!`);
          } catch (mailErr: any) {
            toast.warning(mailErr?.message || `Quotation ${saved.code || "QT"} saved, but email could not be sent.`);
          }
        } else {
          toast.success(
            isDraft
              ? "Draft quotation saved"
              : `Quotation ${saved.code || "QT"} ${initial?.quoteId ? "updated" : "saved to database"}!`,
          );
        }
        onSaved?.();
      }
    } catch (err: any) {
      const errorMsg =
        err?.fieldErrors
          ? Object.entries(err.fieldErrors)
            .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v}`)
            .join("; ")
          : err?.message || "Failed to save document";
      toast.error(errorMsg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title="Customer" className="xl:col-span-2">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-foreground/80">Customer <span className="text-destructive">*</span></span>
                  <button
                    type="button"
                    onClick={() => setCustModalOpen(true)}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium text-primary hover:bg-primary/10"
                  >
                    <Plus className="size-3.5" /> Add customer
                  </button>
                </div>
                {customerList.length > 0 ? (
                  <Select value={String(customerId)} onValueChange={setCustomerId}>
                    <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                    <SelectContent>{customerList.map((x) => <SelectItem key={x.id} value={String(x.id)}>{x.name} ({x.code || x.id})</SelectItem>)}</SelectContent>
                  </Select>
                ) : (
                  <div className="rounded-md border border-input bg-muted/40 px-3 py-2 text-xs text-muted-foreground">{loading ? "Loading customer list..." : "No customers available in CRM. Click '+ Add customer' above."}</div>
                )}
              </div>
              {c ? (
                <div className="rounded-md bg-muted/50 p-3 text-sm">
                  <div className="flex items-center justify-between">
                    <p className="font-medium">{c.contact}</p>
                    {c.outstanding > 0 ? (
                      <span className="text-xs font-semibold text-warning-foreground">Prev Bal: {inr2(c.outstanding)}</span>
                    ) : null}
                  </div>
                  <p className="text-muted-foreground">{c.phone} · {c.email}</p>
                </div>
              ) : null}
            </div>
            <div className="space-y-2 text-sm">
              <p className="text-xs font-medium text-muted-foreground">Billing address</p>
              {c ? (
                <>
                  <p>{c.name}<br />{c.address}<br />{c.district && c.district !== "—" ? `${c.district} District` : ""}</p>
                  <p className="text-xs font-medium text-muted-foreground pt-1">GST</p>
                  <p className="font-mono text-xs">{c.gstin ?? "Unregistered (B2C)"} · Place of supply: {c.gstin?.startsWith("33") ? "Tamil Nadu (33)" : "Kerala (32)"}</p>
                </>
              ) : (
                <p className="text-xs text-muted-foreground">{loading ? "Loading..." : "Please select or create a customer."}</p>
              )}
            </div>
          </div>
        </Panel>
        <Panel title={mode === "invoice" ? "Invoice details" : "Quotation details"}>
          <div className="grid grid-cols-2 gap-3">
            <Field label={mode === "invoice" ? "Invoice no." : "Quotation no."}><Input className="h-9 text-muted-foreground bg-muted" readOnly value={initial?.quoteCode || "Auto-generated"} /></Field>
            <Field label="Date" required><Input className="h-9" type="date" value={docDate} onChange={(e) => setDocDate(e.target.value)} /></Field>
            <Field label={mode === "invoice" ? "Due date" : "Valid till"}><Input className="h-9" type="date" value={docDue} onChange={(e) => setDocDue(e.target.value)} /></Field>
            <Field label={mode === "invoice" ? "Customer PO" : "Salesperson"}><Input className="h-9" value={poRef} onChange={(e) => setPoRef(e.target.value)} placeholder={mode === "invoice" ? "PO reference" : currentUser.name} /></Field>
          </div>
        </Panel>
      </div>

      <Panel title="Products & services" bodyClassName="p-0"
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="outline" size="sm" onClick={() => setProdModalOpen(true)}>
              <Plus className="size-3.5" /> New product
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setShowPastPrices((v) => !v)}
              title="Toggle last quoted rate hint"
            >
              {showPastPrices ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />} Past rate
            </Button>
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <Lock className="size-3.5" /> Price override
              <Switch checked={canEdit} onCheckedChange={setCanEdit} aria-label="Allow price override" />
            </label>
          </div>
        }>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow>
              <TableHead className="min-w-56">Product</TableHead><TableHead className="min-w-40">Description</TableHead><TableHead className="w-24 text-right">Qty</TableHead><TableHead className="w-16">Unit</TableHead>
              <TableHead className="w-36 text-right">Rate (₹)</TableHead><TableHead className="w-20 text-right">Disc %</TableHead><TableHead className="w-20 text-right">Tax %</TableHead><TableHead className="w-32 text-right">Amount</TableHead><TableHead className="w-10" />
            </TableRow></TableHeader>
            <TableBody>
              {lines.map((l, i) => {
                const changed = l.rate !== l.defaultRate;
                return (
                  <TableRow key={i} className="align-top">
                    <TableCell>
                      <select value={l.code} onChange={(e) => setProduct(i, e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm">
                        {activeProducts.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
                      </select>
                    </TableCell>
                    <TableCell><Input className="h-9" value={l.description} onChange={(e) => upd(i, { description: e.target.value })} placeholder="Optional" /></TableCell>
                    <TableCell><Input className="h-9 text-right" type="number" min={0} value={l.qty} onChange={(e) => upd(i, { qty: Number(e.target.value) })} /></TableCell>
                    <TableCell className="pt-4 text-muted-foreground">{l.unit}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        {canEdit ? (
                          <Input className={cn("h-9 text-right", changed && "border-warning bg-warning/10")} type="number" min={0} value={l.rate} onChange={(e) => upd(i, { rate: Number(e.target.value) })} aria-label="Selling price" />
                        ) : (
                          <Tooltip><TooltipTrigger asChild><div className="flex h-9 w-full items-center justify-end gap-1 rounded-md border border-input bg-muted px-2 text-sm tabular"><Lock className="size-3 text-muted-foreground" />{l.rate}</div></TooltipTrigger><TooltipContent>You need price-override permission to change this</TooltipContent></Tooltip>
                        )}
                        {changed && canEdit ? <Button variant="ghost" size="icon" className="size-7 shrink-0" aria-label="Reset to default price" onClick={() => upd(i, { rate: l.defaultRate })}><RotateCcw className="size-3.5" /></Button> : null}
                      </div>
                      <p className={cn("mt-1 text-right text-[11px]", changed ? "text-warning-foreground" : "text-muted-foreground")}>Default ₹{l.defaultRate}{changed ? ` · ${l.rate > l.defaultRate ? "+" : ""}${(((l.rate - l.defaultRate) / (l.defaultRate || 1)) * 100).toFixed(1)}%` : ""}</p>
                      {showPastPrices && (() => {
                        const match = priceHistory.find((h) => h.item_code === l.code || h.item_name === l.name);
                        if (!match) return null;
                        return (
                          <p className="mt-0.5 text-right text-[10.5px] font-medium text-primary">
                            Last quoted ({match.quotation_code}): ₹{Number(match.unit_price).toFixed(2)}
                          </p>
                        );
                      })()}
                    </TableCell>
                    <TableCell><Input className="h-9 text-right" type="number" min={0} max={100} value={l.discount} onChange={(e) => upd(i, { discount: Number(e.target.value) })} /></TableCell>
                    <TableCell>
                      <select value={l.tax} onChange={(e) => upd(i, { tax: Number(e.target.value) })} className="h-9 w-full rounded-md border border-input bg-background px-1 text-right text-sm">
                        {[0, 5, 12, 18, 28].map((r) => <option key={r} value={r}>{r}</option>)}
                      </select>
                    </TableCell>
                    <TableCell className="pt-4 text-right font-medium tabular">{inr2(lineAmount(l))}</TableCell>
                    <TableCell><Button variant="ghost" size="icon" className="size-8" aria-label="Remove line" disabled={lines.length === 1} onClick={() => setLines(lines.filter((_, k) => k !== i))}><Trash2 className="size-4" /></Button></TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
        <div className="border-t border-border p-3"><Button variant="ghost" size="sm" onClick={addLine}><Plus className="size-4" /> Add line</Button></div>
      </Panel>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          {mode === "quotation" ? (
            <Panel title="Notes & terms">
              <div className="grid gap-3 md:grid-cols-2">
                <Field label="Notes to customer"><Textarea rows={5} value={notesVal} onChange={(e) => setNotesVal(e.target.value)} placeholder="e.g. Includes one free design revision" /></Field>
                <Field label="Terms & conditions"><Textarea rows={5} value={termsVal} onChange={(e) => setTermsVal(e.target.value)} /></Field>
              </div>
            </Panel>
          ) : (
            <Panel title="Notes"><Textarea rows={3} value={notesVal} onChange={(e) => setNotesVal(e.target.value)} placeholder="Thank you for your business." /></Panel>
          )}
          {mode === "invoice" ? (
            <Panel title="Transportation & dispatch tracking">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="Delivery mode">
                  <Select value={deliveryMode} onValueChange={setDeliveryMode}>
                    <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {["By Hand", "Courier", "Transport", "Self Pickup"].map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Order source">
                  <Input className="h-9" value={orderSource} onChange={(e) => setOrderSource(e.target.value)} placeholder="e.g. WhatsApp / Walk-in / Phone" />
                </Field>
                <div className="grid gap-1.5 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-foreground/80">Transporter / Courier</span>
                    <button type="button" onClick={() => setTransModalOpen(true)} className="inline-flex items-center gap-0.5 text-[11px] font-medium text-primary hover:underline">
                      <Plus className="size-3" /> Add new
                    </button>
                  </div>
                  <Select
                    value={transporterId || "none"}
                    onValueChange={(v) => {
                      const val = v === "none" ? "" : v;
                      setTransporterId(val);
                      const tr = transporterList.find((x) => String(x.id) === val);
                      if (tr) setTransportName(tr.name || "");
                    }}
                  >
                    <SelectTrigger className="h-9"><SelectValue placeholder="Select or type below" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None / Manual entry</SelectItem>
                      {transporterList.map((tr) => <SelectItem key={tr.id} value={String(tr.id)}>{tr.name} ({tr.code})</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <Field label="Transport / Courier name">
                  <Input className="h-9" value={transportName} onChange={(e) => setTransportName(e.target.value)} placeholder="Carrier or service name" />
                </Field>
                <Field label="Person name (handover / driver)">
                  <Input className="h-9" value={deliveryPerson} onChange={(e) => setDeliveryPerson(e.target.value)} placeholder="Name of carrier / staff" />
                </Field>
                <Field label="Person phone">
                  <Input className="h-9" value={deliveryPersonPhone} onChange={(e) => setDeliveryPersonPhone(e.target.value)} placeholder="Contact phone" />
                </Field>
                <Field label="Destination / delivery place">
                  <Input className="h-9" value={deliveryLocation} onChange={(e) => setDeliveryLocation(e.target.value)} placeholder="Where goods are going" />
                </Field>
                <Field label="Vehicle number">
                  <Input className="h-9" value={vehicleNumber} onChange={(e) => setVehicleNumber(e.target.value)} placeholder="KL-11-AB-1234" />
                </Field>
                <Field label="Delivery date">
                  <Input className="h-9" type="date" value={deliveryDate} onChange={(e) => setDeliveryDate(e.target.value)} />
                </Field>
                <Field label="Tracking / LR no.">
                  <Input className="h-9" value={trackingRef} onChange={(e) => setTrackingRef(e.target.value)} placeholder="AWB / LR number" />
                </Field>
                <Field label="Payment mode">
                  <Select value={paymentMode} onValueChange={setPaymentMode}>
                    <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {["Cash", "UPI", "Bank Transfer", "Cheque", "Credit"].map((pm) => <SelectItem key={pm} value={pm}>{pm}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label={String(bizSettings["transport_field_5_label"] || "Dispatch note")}>
                  <Input className="h-9" value={extraField5} onChange={(e) => setExtraField5(e.target.value)} placeholder="Custom dispatch field" />
                </Field>
                <div className="sm:col-span-2 lg:col-span-3">
                  <Field label="Ship-to address (if different from billing)">
                    <Input className="h-9" value={shipToAddress} onChange={(e) => setShipToAddress(e.target.value)} placeholder="Optional delivery street address" />
                  </Field>
                </div>
              </div>
            </Panel>
          ) : null}
          <Panel
            title="Images & attachments"
            description="Attach sample photos, artwork, PO copy, or drawings directly when saving"
            actions={
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  hidden
                  onChange={(e) => {
                    if (e.target.files?.length) {
                      setQueuedFiles((prev) => [...prev, ...Array.from(e.target.files!)]);
                    }
                    if (fileInputRef.current) fileInputRef.current.value = "";
                  }}
                />
                <Button type="button" size="sm" variant="outline" onClick={() => fileInputRef.current?.click()}>
                  <Upload className="size-4 mr-1.5" /> Add image / file
                </Button>
              </>
            }
          >
            {queuedFiles.length === 0 ? (
              <p className="text-xs text-muted-foreground">No files queued yet. Click &ldquo;Add image / file&rdquo; to upload along with this {label}.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {queuedFiles.map((f, idx) => (
                  <div key={`${f.name}-${idx}`} className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-2.5 py-1.5 text-xs">
                    <FileImage className="size-3.5 text-primary" />
                    <span className="max-w-48 truncate font-medium">{f.name}</span>
                    <button
                      type="button"
                      className="text-destructive hover:underline"
                      onClick={() => setQueuedFiles((prev) => prev.filter((_, k) => k !== idx))}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>
        <Panel title="Summary">
          <dl className="space-y-2 text-sm">
            <Row k="Subtotal" v={inr2(t.gross)} />
            <Row k="Discount" v={`− ${inr2(t.discount)}`} />
            <Row k="Taxable value" v={inr2(t.sub)} />
            <Row k={c?.gstin?.startsWith("33") ? "IGST" : "CGST + SGST"} v={inr2(t.tax)} />
            <Row k="Round off" v={inr2(t.grand - t.sub - t.tax)} />
            <div className="flex justify-between border-t border-border pt-2 text-base font-semibold"><dt>Grand total</dt><dd className="tabular">{inr(t.grand)}</dd></div>
            {mode === "invoice" ? (
              <>
                <div className="flex items-center justify-between gap-3 pt-2"><dt className="text-muted-foreground">Amount received</dt><dd><Input type="number" min={0} className="h-8 w-32 text-right" value={received} onChange={(e) => setReceived(Number(e.target.value))} /></dd></div>
                <div className={cn("flex justify-between rounded-md px-2 py-1.5 font-semibold", t.balance > 0 ? "bg-warning/15" : "bg-success/10 text-success")}><dt>Balance due</dt><dd className="tabular">{inr(t.balance)}</dd></div>
                <label className="flex items-center justify-between rounded-md border border-border bg-muted/30 px-2.5 py-2 text-xs">
                  <span className="font-medium">Show Previous Balance on Bill</span>
                  <Switch checked={showPreviousBalance} onCheckedChange={setShowPreviousBalance} />
                </label>
                {showPreviousBalance && c ? (
                  <div className="rounded-md bg-muted/40 px-2.5 py-1.5 text-xs space-y-0.5">
                    <div className="flex justify-between"><span className="text-muted-foreground">Previous balance</span><span className="tabular">{inr2(c.outstanding || 0)}</span></div>
                    <div className="flex justify-between font-semibold"><span>Current total balance</span><span className="tabular">{inr2((c.outstanding || 0) + Math.max(0, t.balance))}</span></div>
                  </div>
                ) : null}
              </>
            ) : <p className="pt-2 text-xs text-muted-foreground">Quotations do not affect stock or accounts until converted to a sale.</p>}
          </dl>
          <div className="mt-4 flex items-center justify-between rounded-md border border-border bg-muted/30 px-2.5 py-1.5 text-xs">
            <span className="font-medium text-muted-foreground">Print Paper</span>
            <div className="inline-flex rounded border border-border bg-background p-0.5">
              {(["A4", "A5"] as PaperSize[]).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setPaperSize(sz)}
                  className={cn("rounded px-2 py-0.5 font-semibold", paperSize === sz ? "bg-primary text-primary-foreground" : "text-muted-foreground")}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button variant="outline" disabled={saving} onClick={() => save(true)}>Save draft</Button>
            <Button disabled={saving} onClick={() => save(false)}>{saving ? "Saving..." : initial?.convertFromQuote ? "Create Invoice" : `Save ${label}`}</Button>
            <Button variant="outline" size="sm" onClick={() => setPreview(true)}><Eye className="size-4" /> Preview</Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                printDocumentSheet({
                  title: mode === "invoice" ? (isNonGstMode() ? "INVOICE" : "TAX INVOICE") : "QUOTATION",
                  number: initial?.quoteCode || (mode === "invoice" ? "INV-DRAFT" : "QT-DRAFT"),
                  date: docDate,
                  partyName: c?.name || "Customer",
                  partyAddress: c?.address || "",
                  partyPhone: c?.phone || "",
                  partyGstin: c?.gstin || "",
                  shipToAddress: shipToAddress || c?.address || "",
                  lines,
                  ...(mode === "invoice" ? { received } : {}),
                  paper: paperSize,
                  showPreviousBalance,
                  previousBalance: c?.outstanding || 0,
                  paymentMode,
                  transportDetails: {
                    orderSource,
                    deliveryMode,
                    transportName,
                    deliveryPerson,
                    deliveryPersonPhone,
                    vehicleNumber,
                    deliveryLocation,
                    trackingRef,
                    extraField5,
                  },
                  bizSettings,
                  extraMeta: [
                    [mode === "invoice" ? "Due Date" : "Valid Till", docDue],
                    ["PO Ref", poRef || "—"],
                  ],
                })
              }
            >
              <Printer className="size-4" /> Print ({paperSize})
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                void downloadTabularExport({
                  module: mode === "invoice" ? "Sales" : "Quotations",
                  format: "pdf",
                  paper: paperSize,
                  title: `${mode === "invoice" ? "Invoice" : "Quotation"} Draft — ${c?.name || "Customer"}`,
                  subtitle: `Date: ${docDate} · Grand Total: ${inr2(t.grand)}`,
                  headers: ["Item", "Qty", "Rate", "Disc %", "Tax %", "Line Total"],
                  rows: lines.map((l) => [l.name || l.description || "Item", l.qty, l.rate, l.discount, l.tax, Math.round(lineAmount(l) * (1 + l.tax / 100) * 100) / 100]),
                  filename: `${mode}_draft_${docDate}`,
                })
              }
            >
              <Download className="size-4" /> PDF ({paperSize})
            </Button>
            <Button variant="outline" size="sm" disabled={saving} onClick={() => save(false, true)}><Send className="size-4" /> {saving ? "Sending..." : "Save & Email"}</Button>
          </div>
        </Panel>
      </div>

      <Dialog open={preview} onOpenChange={setPreview}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle className="capitalize">{label} preview</DialogTitle><DialogDescription>How the customer will see this document ({paperSize})</DialogDescription></DialogHeader>
          <DocumentSheet
            title={mode === "invoice" ? (isNonGstMode() ? "INVOICE" : "TAX INVOICE") : "QUOTATION"}
            number={initial?.quoteCode || (mode === "invoice" ? "INV-NEW" : "QT-NEW")}
            date={docDate}
            customerId={String(customerId)}
            {...(c ? { customerInfo: { name: c.name, address: c.address, gstin: c.gstin, phone: c.phone } } : {})}
            lines={lines}
            received={mode === "invoice" ? received : undefined}
            shipToAddress={shipToAddress || c?.address || ""}
            showPreviousBalance={mode === "invoice" ? showPreviousBalance : false}
            previousBalance={c?.outstanding || 0}
            paymentMode={paymentMode}
            transportDetails={{
              orderSource,
              deliveryMode,
              transportName,
              deliveryPerson,
              deliveryPersonPhone,
              vehicleNumber,
              deliveryLocation,
              trackingRef,
              extraField5,
            }}
            bizSettings={bizSettings}
            extraMeta={[
              [mode === "invoice" ? "Due Date" : "Valid Till", docDue],
              ["PO Ref", poRef || "—"],
            ]}
          />
        </DialogContent>
      </Dialog>

      <QuickCreateCustomerDialog
        open={custModalOpen}
        onOpenChange={setCustModalOpen}
        onCreated={(created) => {
          const mapped = {
            id: String(created.id),
            name: created.name,
            code: created.code,
            type: created.customer_type || "Business",
            contact: created.contact_person || created.name,
            phone: created.phone || "—",
            email: created.email || "—",
            city: created.city || "Kerala",
            district: created.state || "Kerala",
            address: created.address || `${created.city || ""}, ${created.state || "Kerala"}`.trim(),
            gstin: created.gstin || null,
            group: created.customer_group || "General",
            creditLimit: Number(created.credit_limit) || 0,
            outstanding: Number(created.outstanding_balance) || 0,
          };
          setCustomerList((prev) => [mapped, ...prev]);
          setCustomerId(mapped.id);
        }}
      />

      <QuickCreateProductDialog
        open={prodModalOpen}
        onOpenChange={setProdModalOpen}
        onCreated={(item) => {
          const mapped = {
            id: item.id,
            code: item.code,
            name: item.name,
            unit: item.uom_code || "Nos",
            price: Number(item.selling_price) || 0,
            tax: Number(item.default_tax_rate) || 18,
            hsn: item.hsn_code || "3926",
          };
          setProductList((prev) => [...prev, mapped]);
          setLines((prev) => [
            ...prev,
            {
              code: mapped.code,
              name: mapped.name,
              description: "",
              qty: 1,
              unit: mapped.unit,
              rate: mapped.price,
              defaultRate: mapped.price,
              discount: 0,
              tax: mapped.tax,
            },
          ]);
        }}
      />

      <QuickCreateTransporterDialog
        open={transModalOpen}
        onOpenChange={setTransModalOpen}
        onCreated={(tr) => {
          setTransporterList((prev) => [...prev, tr]);
          if (tr?.id) {
            setTransporterId(String(tr.id));
            setTransportName(tr.name || "");
          }
        }}
      />
    </div>
  );
}

export type TransportDetailsPrint = {
  orderSource?: string;
  deliveryMode?: string;
  transportName?: string;
  deliveryPerson?: string;
  deliveryPersonPhone?: string;
  vehicleNumber?: string;
  deliveryLocation?: string;
  trackingRef?: string;
  extraField5?: string;
};

export function printDocumentSheet(opts: {
  title: string;
  number: string;
  date: string;
  partyName: string;
  partyAddress?: string;
  partyPhone?: string;
  partyGstin?: string;
  shipToAddress?: string;
  lines: Line[];
  received?: number | undefined;
  extraMeta?: [string, string][];
  paper?: PaperSize;
  showPreviousBalance?: boolean;
  previousBalance?: number;
  paymentMode?: string;
  transportDetails?: TransportDetailsPrint;
  bizSettings?: Record<string, any>;
  attachments?: Attachment[];
}) {
  const t = totals(opts.lines, opts.received ?? 0);
  const rawSum = t.sub + t.tax;
  const roundOff = t.grand - rawSum;
  const inter = (opts.partyGstin || "").trim().length >= 2 && !(opts.partyGstin || "").startsWith(company.stateCode);
  const biz = opts.bizSettings || {};
  const billingAddr = String(biz["billing_address"] || company.location || "");
  const shippingAddr = String(biz["shipping_address"] || billingAddr);
  const bankDetails = String(biz["bank_details"] || "Federal Bank · A/c XXXX4821 · IFSC FDRL0001021");
  const upiId = String(biz["upi_id"] || "");
  const footerNote = String(biz["footer_note"] || defaultTerms);
  const sigLabel = String(biz["authorized_signatory_label"] || "Authorized Signatory");
  const tr = opts.transportDetails || {};

  const rowsHtml = opts.lines
    .map((l, idx) => {
      const taxable = lineAmount(l);
      const taxAmt = lineTax(l);
      const lineTotal = taxable + taxAmt;
      const halfTax = taxAmt / 2;
      return `<tr>
        <td class="num">${idx + 1}</td>
        <td><strong>${escapeHtml(l.name || "Item")}</strong>${l.description ? `<br/><span class="muted">${escapeHtml(l.description)}</span>` : ""}</td>
        <td class="num">${escapeHtml((l as any).hsn || "3926")}</td>
        <td class="num">${escapeHtml(l.qty)}</td>
        <td>${escapeHtml(l.unit || "Nos")}</td>
        <td class="num">${escapeHtml(inr2(l.rate))}</td>
        <td class="num">${l.discount ? `${escapeHtml(l.discount)}%` : "—"}</td>
        <td class="num">${escapeHtml(inr2(taxable))}</td>
        ${inter
          ? `<td class="num">${escapeHtml(inr2(taxAmt))} (${escapeHtml(l.tax)}%)</td>`
          : `<td class="num">${escapeHtml(inr2(halfTax))}</td><td class="num">${escapeHtml(inr2(halfTax))}</td>`}
        <td class="num" style="font-weight:600;">${escapeHtml(inr2(lineTotal))}</td>
      </tr>`;
    })
    .join("");

  const transportLines = [
    tr.deliveryMode ? `Mode: ${escapeHtml(tr.deliveryMode)}` : "",
    tr.orderSource ? `Source: ${escapeHtml(tr.orderSource)}` : "",
    tr.transportName ? `Carrier: ${escapeHtml(tr.transportName)}` : "",
    tr.deliveryPerson ? `Person: ${escapeHtml(tr.deliveryPerson)}${tr.deliveryPersonPhone ? ` (${escapeHtml(tr.deliveryPersonPhone)})` : ""}` : "",
    tr.deliveryLocation ? `Dest: ${escapeHtml(tr.deliveryLocation)}` : "",
    tr.vehicleNumber ? `Vehicle: ${escapeHtml(tr.vehicleNumber)}` : "",
    tr.trackingRef ? `Ref: ${escapeHtml(tr.trackingRef)}` : "",
    tr.extraField5 ? `${escapeHtml(String(biz["transport_field_5_label"] || "Note"))}: ${escapeHtml(tr.extraField5)}` : "",
  ].filter(Boolean);

  const metaHtml = (opts.extraMeta || [])
    .map(([k, v]) => `<div><strong>${escapeHtml(k)}:</strong> ${escapeHtml(v)}</div>`)
    .join("");

  const prevBal = Number(opts.previousBalance || 0);
  const balDue = opts.received !== undefined ? Math.max(0, t.grand - opts.received) : t.grand;
  const currBal = prevBal + balDue;

  const body = `
    <div style="text-align:center;font-size:15px;font-weight:800;color:#1e40af;letter-spacing:0.06em;margin-bottom:6px;text-transform:uppercase;">${escapeHtml(opts.title)}</div>
    <div style="border:1.5px solid #1e40af;border-radius:4px;overflow:hidden;">
      <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-bottom:1px solid #cbd5e1;background:#eff6ff;">
        <div>
          <div style="font-size:16px;font-weight:800;color:#1e40af;">${escapeHtml(company.name)}</div>
          <div class="muted"><strong>Billing:</strong> ${escapeHtml(billingAddr)}</div>
          <div class="muted"><strong>Shipping:</strong> ${escapeHtml(shippingAddr)}</div>
          <div class="muted">Ph: ${escapeHtml(company.phone)} · Email: ${escapeHtml(company.email)} · GSTIN: <strong>${escapeHtml(company.gstin)}</strong></div>
        </div>
        <div style="text-align:right;">
          <div style="font-size:13px;font-weight:700;color:#1e40af;">${escapeHtml(opts.number)}</div>
          <div class="muted">Date: ${escapeHtml(opts.date)}</div>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1.1fr 1fr 1fr 0.9fr;border-bottom:1px solid #cbd5e1;font-size:10.5px;">
        <div style="padding:8px;border-right:1px solid #cbd5e1;">
          <div style="font-weight:700;color:#1e40af;margin-bottom:2px;">Bill To</div>
          <div style="font-weight:700;">${escapeHtml(opts.partyName)}</div>
          ${opts.partyAddress ? `<div>${escapeHtml(opts.partyAddress)}</div>` : ""}
          ${opts.partyPhone ? `<div class="muted">Ph: ${escapeHtml(opts.partyPhone)}</div>` : ""}
          ${opts.partyGstin ? `<div class="muted">GSTIN: ${escapeHtml(opts.partyGstin)}</div>` : ""}
        </div>
        <div style="padding:8px;border-right:1px solid #cbd5e1;">
          <div style="font-weight:700;color:#1e40af;margin-bottom:2px;">Ship To</div>
          <div>${escapeHtml(opts.shipToAddress || opts.partyAddress || opts.partyName)}</div>
        </div>
        <div style="padding:8px;border-right:1px solid #cbd5e1;">
          <div style="font-weight:700;color:#1e40af;margin-bottom:2px;">Transportation Details</div>
          ${transportLines.length ? transportLines.map((x) => `<div>${x}</div>`).join("") : '<div class="muted">Standard dispatch</div>'}
        </div>
        <div style="padding:8px;">
          <div style="font-weight:700;color:#1e40af;margin-bottom:2px;">Document Details</div>
          <div><strong>No:</strong> ${escapeHtml(opts.number)}</div>
          <div><strong>Date:</strong> ${escapeHtml(opts.date)}</div>
          ${metaHtml}
        </div>
      </div>

      <table style="margin-bottom:0;font-size:10px;">
        <thead>
          <tr>
            <th class="num">#</th>
            <th>Item name</th>
            <th class="num">HSN</th>
            <th class="num">Qty</th>
            <th>Unit</th>
            <th class="num">Price/Unit</th>
            <th class="num">Disc</th>
            <th class="num">Taxable</th>
            ${inter ? '<th class="num">IGST</th>' : '<th class="num">CGST</th><th class="num">SGST</th>'}
            <th class="num">Total</th>
          </tr>
        </thead>
        <tbody>${rowsHtml || '<tr><td colspan="11">No line items</td></tr>'}</tbody>
      </table>

      <div style="display:grid;grid-template-columns:1.3fr 1fr;border-top:1px solid #1e40af;">
        <div style="padding:8px 10px;border-right:1px solid #cbd5e1;font-size:10.5px;">
          <div><strong>Amount in Words:</strong><br/>${escapeHtml(inrWords(t.grand))}</div>
          ${opts.paymentMode ? `<div style="margin-top:6px;"><strong>Payment Mode:</strong> ${escapeHtml(opts.paymentMode)}</div>` : ""}
        </div>
        <div style="font-size:10.5px;">
          <div class="totals-row"><span>Sub Total</span><span class="num">${escapeHtml(inr2(t.sub))}</span></div>
          <div class="totals-row"><span>Total Tax</span><span class="num">${escapeHtml(inr2(t.tax))}</span></div>
          <div class="totals-row"><span>Round off</span><span class="num">${escapeHtml(inr2(roundOff))}</span></div>
          <div class="totals-row grand"><span>Total</span><span class="num">${escapeHtml(inr(t.grand))}</span></div>
          ${opts.received !== undefined ? `<div class="totals-row"><span>Received</span><span class="num">${escapeHtml(inr(opts.received))}</span></div><div class="totals-row"><span>Balance</span><span class="num">${escapeHtml(inr(balDue))}</span></div>` : ""}
          ${opts.showPreviousBalance ? `<div class="totals-row"><span>Previous Balance</span><span class="num">${escapeHtml(inr2(prevBal))}</span></div><div class="totals-row" style="font-weight:700;"><span>Current Balance</span><span class="num">${escapeHtml(inr2(currBal))}</span></div>` : ""}
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1.2fr 0.9fr;border-top:1px solid #cbd5e1;font-size:10px;background:#f8fafc;">
        <div style="padding:8px;border-right:1px solid #cbd5e1;">
          <div style="font-weight:700;color:#1e40af;margin-bottom:2px;">Bank Details</div>
          <div>${escapeHtml(bankDetails)}</div>
          ${upiId ? `<div class="muted" style="margin-top:3px;"><strong>UPI / SCAN TO PAY:</strong> ${escapeHtml(upiId)}</div>` : ""}
        </div>
        <div style="padding:8px;border-right:1px solid #cbd5e1;">
          <div style="font-weight:700;color:#1e40af;margin-bottom:2px;">Terms & Conditions</div>
          <div style="white-space:pre-line;">${escapeHtml(footerNote)}</div>
        </div>
        <div style="padding:8px;display:flex;flex-direction:column;justify-content:space-between;text-align:center;">
          <div style="font-weight:700;color:#1e40af;">For: ${escapeHtml(company.name)}</div>
          <div style="margin-top:26px;border-top:1px dashed #64748b;padding-top:3px;font-weight:600;">${escapeHtml(sigLabel)}</div>
        </div>
      </div>
    </div>
    ${(() => {
      const imgs = (opts.attachments || []).filter((a) => a.type === "Image" && a.fileUrl);
      if (!imgs.length) return "";
      const cards = imgs
        .map(
          (img) => `<div style="border:1px solid #cbd5e1;border-radius:4px;padding:6px;text-align:center;background:#fff;">
            <img src="${escapeHtml(img.fileUrl || "")}" alt="${escapeHtml(img.name)}" style="max-width:100%;max-height:220px;object-fit:contain;margin:0 auto 4px;display:block;" />
            <div style="font-size:10px;color:#475569;word-break:break-all;">${escapeHtml(img.name)}</div>
          </div>`,
        )
        .join("");
      return `<div style="margin-top:10px;border:1px solid #cbd5e1;border-radius:4px;padding:8px;page-break-inside:avoid;">
        <div style="font-size:11px;font-weight:700;color:#1e40af;margin-bottom:6px;">Attached Images / Supporting Proofs (${imgs.length})</div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px;">${cards}</div>
      </div>`;
    })()}`;

  openPrintHtml(`${opts.title} — ${opts.number}`, body, `${opts.number} · ${opts.date}`, {
    paper: opts.paper || "A4",
    showLetterhead: false,
  });
}

export function DocumentSheet({
  title,
  number,
  date,
  customerId,
  customerInfo,
  lines,
  received,
  extra,
  shipToAddress,
  showPreviousBalance,
  previousBalance,
  paymentMode,
  transportDetails,
  bizSettings,
  extraMeta,
  attachments,
}: {
  title: string;
  number: string;
  date: string;
  customerId: string;
  customerInfo?: { name: string; address?: string; gstin?: string | null; phone?: string };
  lines: Line[];
  received?: number | undefined;
  extra?: ReactNode;
  shipToAddress?: string;
  showPreviousBalance?: boolean;
  previousBalance?: number;
  paymentMode?: string;
  transportDetails?: TransportDetailsPrint;
  bizSettings?: Record<string, any>;
  extraMeta?: [string, string][];
  attachments?: Attachment[];
}) {
  const c = customerInfo ?? customers.find((x) => String(x.id) === String(customerId)) ?? customers[0] ?? { name: "Customer", address: "—", gstin: "Unregistered", phone: "" };
  const t = totals(lines, received ?? 0);
  const roundOff = t.grand - (t.sub + t.tax);
  const inter = (c.gstin || "").trim().length >= 2 && !(c.gstin || "").startsWith(company.stateCode);
  const biz = bizSettings || {};
  const billingAddr = String(biz["billing_address"] || company.location || "");
  const shippingAddr = String(biz["shipping_address"] || billingAddr);
  const bankDetails = String(biz["bank_details"] || "Federal Bank · A/c XXXX4821 · IFSC FDRL0001021");
  const upiId = String(biz["upi_id"] || "");
  const footerNote = String(biz["footer_note"] || defaultTerms);
  const sigLabel = String(biz["authorized_signatory_label"] || "Authorized Signatory");
  const balDue = received !== undefined ? Math.max(0, t.grand - received) : t.grand;
  const prevBal = Number(previousBalance || 0);
  const tr = transportDetails || {};

  return (
    <div className="overflow-hidden rounded-md border border-primary/40 bg-card text-xs shadow-sm">
      <div className="bg-primary py-1.5 text-center text-sm font-bold tracking-wider text-primary-foreground uppercase">
        {title}
      </div>
      <div className="flex flex-wrap justify-between gap-4 border-b border-border bg-primary/5 p-4">
        <div className="flex items-start gap-3">
          <CompanyLogo className="h-12 w-12" />
          <div className="space-y-0.5">
            <p className="text-base font-bold text-primary">{company.name}</p>
            <p className="text-muted-foreground"><span className="font-medium text-foreground">Billing:</span> {billingAddr}</p>
            <p className="text-muted-foreground"><span className="font-medium text-foreground">Shipping:</span> {shippingAddr}</p>
            <p className="text-muted-foreground">GSTIN {company.gstin} · {company.phone} · {company.email}</p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-sm font-bold text-primary">{number}</p>
          <p className="text-muted-foreground">Date: {date}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 divide-y divide-border border-b border-border sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-y-0">
        <div className="p-3 space-y-0.5">
          <p className="font-semibold text-primary">Bill To</p>
          <p className="font-semibold">{c.name}</p>
          <p className="text-muted-foreground">{c.address || "—"}</p>
          {c.phone ? <p className="text-muted-foreground">Ph: {c.phone}</p> : null}
          <p className="font-mono text-[11px] text-muted-foreground">GSTIN: {c.gstin ?? "Unregistered"}</p>
        </div>
        <div className="p-3 space-y-0.5">
          <p className="font-semibold text-primary">Ship To</p>
          <p className="text-muted-foreground">{shipToAddress || c.address || c.name}</p>
        </div>
        <div className="p-3 space-y-0.5">
          <p className="font-semibold text-primary">Transportation Details</p>
          {tr.deliveryMode ? <p>Mode: {tr.deliveryMode}</p> : null}
          {tr.orderSource ? <p>Source: {tr.orderSource}</p> : null}
          {tr.transportName ? <p>Carrier: {tr.transportName}</p> : null}
          {tr.deliveryPerson ? <p>Person: {tr.deliveryPerson}{tr.deliveryPersonPhone ? ` (${tr.deliveryPersonPhone})` : ""}</p> : null}
          {tr.deliveryLocation ? <p>Dest: {tr.deliveryLocation}</p> : null}
          {tr.vehicleNumber ? <p>Vehicle: {tr.vehicleNumber}</p> : null}
          {!tr.deliveryMode && !tr.transportName ? <p className="text-muted-foreground">Standard dispatch</p> : null}
        </div>
        <div className="p-3 space-y-0.5">
          <p className="font-semibold text-primary">Document Details</p>
          <p><span className="text-muted-foreground">No:</span> {number}</p>
          <p><span className="text-muted-foreground">Date:</span> {date}</p>
          {extraMeta?.map(([k, v]) => <p key={k}><span className="text-muted-foreground">{k}:</span> {v}</p>)}
          {extra}
        </div>
      </div>

      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="bg-primary/10">
              <TableHead>#</TableHead><TableHead>Item</TableHead><TableHead className="text-right">HSN</TableHead>
              <TableHead className="text-right">Qty</TableHead><TableHead>Unit</TableHead><TableHead className="text-right">Rate</TableHead>
              <TableHead className="text-right">Disc</TableHead><TableHead className="text-right">Taxable</TableHead>
              {inter ? <TableHead className="text-right">IGST</TableHead> : <><TableHead className="text-right">CGST</TableHead><TableHead className="text-right">SGST</TableHead></>}
              <TableHead className="text-right">Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map((l, i) => {
              const taxable = lineAmount(l);
              const taxAmt = lineTax(l);
              return (
                <TableRow key={i}>
                  <TableCell>{i + 1}</TableCell>
                  <TableCell>
                    <div className="font-medium">{l.name}</div>
                    {l.description ? <div className="text-[11px] text-muted-foreground">{l.description}</div> : null}
                  </TableCell>
                  <TableCell className="text-right tabular">{(l as any).hsn || "3926"}</TableCell>
                  <TableCell className="text-right tabular">{l.qty}</TableCell>
                  <TableCell>{l.unit}</TableCell>
                  <TableCell className="text-right tabular">{inr2(l.rate)}</TableCell>
                  <TableCell className="text-right tabular">{l.discount ? `${l.discount}%` : "—"}</TableCell>
                  <TableCell className="text-right tabular">{inr2(taxable)}</TableCell>
                  {inter ? (
                    <TableCell className="text-right tabular">{inr2(taxAmt)}</TableCell>
                  ) : (
                    <>
                      <TableCell className="text-right tabular">{inr2(taxAmt / 2)}</TableCell>
                      <TableCell className="text-right tabular">{inr2(taxAmt / 2)}</TableCell>
                    </>
                  )}
                  <TableCell className="text-right font-semibold tabular">{inr2(taxable + taxAmt)}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <div className="grid grid-cols-1 border-t border-primary/40 md:grid-cols-2">
        <div className="border-b border-border p-3 md:border-b-0 md:border-r space-y-2">
          <div>
            <p className="font-semibold text-primary">Invoice Amount in Words</p>
            <p className="text-foreground">{inrWords(t.grand)}</p>
          </div>
          {paymentMode ? <p><span className="font-semibold">Payment Mode:</span> {paymentMode}</p> : null}
        </div>
        <div className="p-3 space-y-1">
          <Row k="Sub Total" v={inr2(t.sub)} />
          <Row k="Total GST" v={inr2(t.tax)} />
          <Row k="Round off" v={inr2(roundOff)} />
          <div className="flex justify-between border-t border-border pt-1 text-sm font-bold text-primary"><span>Total</span><span className="tabular">{inr(t.grand)}</span></div>
          {received !== undefined ? (
            <>
              <Row k="Received" v={inr(received)} />
              <Row k="Balance" v={inr(balDue)} />
            </>
          ) : null}
          {showPreviousBalance ? (
            <>
              <Row k="Previous Balance" v={inr2(prevBal)} />
              <div className="flex justify-between font-semibold"><span>Current Balance</span><span className="tabular">{inr2(prevBal + balDue)}</span></div>
            </>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-1 divide-y divide-border border-t border-border bg-muted/20 md:grid-cols-3 md:divide-x md:divide-y-0">
        <div className="p-3 space-y-1">
          <p className="font-semibold text-primary">Bank Details</p>
          <p className="text-muted-foreground">{bankDetails}</p>
          {upiId ? <p className="font-mono text-[11px]">UPI (Scan to Pay in PDF): {upiId}</p> : null}
        </div>
        <div className="p-3 space-y-1">
          <p className="font-semibold text-primary">Terms & Conditions</p>
          <p className="whitespace-pre-line text-muted-foreground">{footerNote}</p>
        </div>
        <div className="flex flex-col justify-between p-3 text-center">
          <p className="font-semibold text-primary">For: {company.name}</p>
          <p className="mt-6 border-t border-dashed border-border pt-1 font-medium text-foreground">{sigLabel}</p>
        </div>
      </div>
      {(attachments || []).some((a) => a.type === "Image" && a.fileUrl) ? (
        <div className="border-t border-border p-3 bg-card">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-primary">
            Attached Photos ({(attachments || []).filter((a) => a.type === "Image" && a.fileUrl).length})
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
            {(attachments || [])
              .filter((a) => a.type === "Image" && a.fileUrl)
              .map((img) => (
                <a
                  key={img.id}
                  href={img.fileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group overflow-hidden rounded border border-border bg-muted/20 p-1.5 text-center transition-colors hover:border-primary"
                >
                  <img src={img.fileUrl} alt={img.name} className="h-24 w-full rounded object-contain" />
                  <p className="mt-1 truncate text-[10px] text-muted-foreground group-hover:text-foreground">{img.name}</p>
                </a>
              ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return <div className="flex justify-between"><dt className="text-muted-foreground">{k}</dt><dd className="tabular">{v}</dd></div>;
}
/** Standard form field: label, required marker, optional hint / validation error. */
export function Field({ label, children, required, error, hint }: { label: string; children: ReactNode; required?: boolean; error?: string; hint?: string }) {
  const childRequired = isValidElement(children) && Boolean((children.props as { required?: boolean }).required);
  const req = required ?? childRequired;
  return (
    <label className="grid min-w-0 gap-1.5 text-sm">
      <span className="text-xs font-medium text-foreground/80">
        {label}
        {req ? <span className="ml-0.5 text-destructive" aria-hidden>*</span> : null}
      </span>
      {children}
      {error ? <span role="alert" className="text-xs text-destructive">{error}</span> : hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

export function Timeline({ items }: { items: { id: string; kind: string; when: string; text: string; by: string; customer?: string }[] }) {
  const tone: Record<string, string> = { Sale: "bg-success", Payment: "bg-success", Quotation: "bg-accent", Call: "bg-primary", Message: "bg-chart-3", Email: "bg-chart-4", "Follow-up": "bg-warning", Note: "bg-muted-foreground" };
  if (!items.length) return <EmptyState title="No activity yet" />;
  return (
    <ol className="relative space-y-4 border-l border-border pl-5">
      {items.map((a) => (
        <li key={a.id} className="relative">
          <span className={cn("absolute -left-[25px] top-1.5 size-2.5 rounded-full ring-4 ring-card", tone[a.kind] ?? "bg-accent")} />
          <p className="text-sm"><span className="mr-1.5 rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">{a.kind}</span>{a.text}{a.customer ? <span className="text-muted-foreground"> · {a.customer}</span> : null}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{a.when} · {a.by}</p>
        </li>
      ))}
    </ol>
  );
}

export { Paperclip };
