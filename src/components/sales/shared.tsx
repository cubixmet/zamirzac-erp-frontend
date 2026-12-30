import { salesTaxRate } from "@/lib/tax-rate";
import { isValidElement, useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { Download, Eye, EyeOff, FileArchive, FileImage, FileSpreadsheet, FileText, Lock, Paperclip, Plus, Printer, RotateCcw, Send, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { api, API_BASE_URL, getAccessToken, isNonGstMode, resolveMediaUrl, settingsApi } from "@/lib/api";
import { cn } from "@/lib/utils";
import { EmptyState, Panel } from "@/components/erp/primitives";
import { QuickCreateCustomerDialog, QuickCreateProductDialog, QuickCreateTransporterDialog } from "@/components/erp/QuickCreateModals";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { escapeHtml, inr } from "@/lib/format";
import { downloadAuthedFile, downloadTabularExport, openPrintHtml, type PaperSize } from "@/lib/download";
import { currentUser } from "@/lib/user";
import { defaultTerms, lineAmount, lineTax, totals, customers, products, type Attachment, type Line } from "@/data/sales";

import { companyConfig as company, gstinAnd } from "@/config/company";
import { CompanyLogo } from "@/components/erp/CompanyLogo";
import { TakePhotoButton } from "@/components/hr/LiveCameraCapture";
import { FiscalLockBanner, FiscalRecoveryDialog, parseFiscalLockError, useFiscalLockCheck } from "@/components/erp/FiscalLockGuard";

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

export function isImageFile(file: File): boolean {
  return file.type.startsWith("image/") || /\.(jpg|jpeg|png|webp|gif)$/i.test(file.name);
}

/** Snapshot selected files before clearing the input element so React lazy state updaters keep them. */
export function pickFilesFromChangeEvent(e: ChangeEvent<HTMLInputElement>): File[] {
  const picked = e.target.files ? Array.from(e.target.files) : [];
  e.target.value = "";
  return picked;
}

export interface QueuedFilePreview {
  file: File;
  idx: number;
  isImage: boolean;
  url: string;
  sizeLabel: string;
}

export function useQueuedFilePreviews(files: File[]): QueuedFilePreview[] {
  const previews = useMemo(
    () =>
      files.map((file, idx) => {
        const isImage = isImageFile(file);
        return {
          file,
          idx,
          isImage,
          url: isImage ? URL.createObjectURL(file) : "",
          sizeLabel: file.size >= 1048576 ? `${(file.size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(file.size / 1024))} KB`,
        };
      }),
    [files],
  );

  useEffect(() => {
    return () => {
      previews.forEach((p) => {
        if (p.url) URL.revokeObjectURL(p.url);
      });
    };
  }, [previews]);

  return previews;
}

export function QueuedFileThumbnails({
  previews,
  onRemove,
  pendingLabel = "Will upload on save",
}: {
  previews: QueuedFilePreview[];
  onRemove: (idx: number) => void;
  pendingLabel?: string;
}) {
  if (!previews.length) return null;
  return (
    <div className="flex flex-wrap gap-2.5">
      {previews.map((p) => (
        <div key={`${p.file.name}-${p.file.size}-${p.idx}`} className="flex items-center gap-2.5 rounded-md border border-border bg-muted/40 p-2 text-xs">
          {p.isImage && p.url ? (
            <a
              href={p.url}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 overflow-hidden rounded border border-border bg-background"
              title={`View ${p.file.name}`}
            >
              <img src={p.url} alt={p.file.name} className="size-12 object-cover" />
            </a>
          ) : (
            <div className="flex size-12 shrink-0 items-center justify-center rounded border border-border bg-background">
              <FileText className="size-5 text-primary" />
            </div>
          )}
          <div className="min-w-0 max-w-44">
            <p className="truncate font-medium">{p.file.name}</p>
            <p className="text-[11px] text-muted-foreground">{p.sizeLabel} · {pendingLabel}</p>
            <button
              type="button"
              className="mt-0.5 text-destructive hover:underline"
              onClick={() => onRemove(p.idx)}
            >
              Remove
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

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
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <input ref={ref} type="file" multiple hidden onChange={(e) => onFiles(e.target.files)} />
          <Button size="sm" variant="outline" disabled={uploading} onClick={() => ref.current?.click()}>
            <Upload className="size-4 mr-1.5" /> {uploading ? "Uploading..." : "Attach files"}
          </Button>
          <TakePhotoButton
            disabled={uploading}
            filenamePrefix="attachment"
            onCaptureFile={(file) => {
              const dt = new DataTransfer();
              dt.items.add(file);
              return onFiles(dt.files);
            }}
          />
        </div>
      }>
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
  const [printSettings, setPrintSettings] = useState<Record<string, any>>({});
  const [priceHistory, setPriceHistory] = useState<any[]>([]);
  const [reserveBoxes, setReserveBoxes] = useState<any[]>([]);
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
  const [existingAttachments, setExistingAttachments] = useState<Attachment[]>([]);
  const [deletingAttId, setDeletingAttId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const queuedPreviews = useQueuedFilePreviews(queuedFiles);

  useEffect(() => {
    if (mode !== "quotation" || !initial?.quoteId || initial?.convertFromQuote) {
      setExistingAttachments([]);
      return;
    }
    let active = true;
    Promise.all([
      api.get<any>(`/sales/attachments/?quotation=${initial.quoteId}&page_size=100`).catch(() => []),
      initial.quoteCode
        ? api.get<any>(`/documents/?record=${encodeURIComponent(initial.quoteCode)}&page_size=100`).catch(() => [])
        : Promise.resolve([]),
    ])
      .then(([attRes, docRes]) => {
        if (!active) return;
        const attList = Array.isArray(attRes) ? attRes : (attRes?.results ?? []);
        const docList = Array.isArray(docRes) ? docRes : (docRes?.results ?? []);
        const docUrlByName = new Map<string, string>();
        for (const d of docList) {
          if (d?.name && d?.file) {
            const url = resolveMediaUrl(d.file);
            if (url) docUrlByName.set(String(d.name), url);
          }
        }
        setExistingAttachments(
          attList.map((x: any): Attachment => {
            const resolvedUrl = docUrlByName.get(String(x.name));
            return {
              id: String(x.id),
              name: x.name,
              type: (x.file_type || "PDF") as Attachment["type"],
              size: x.file_size || "—",
              uploaded: x.created_at ? new Date(x.created_at).toLocaleDateString() : "—",
              by: x.uploaded_by || currentUser.name,
              record: x.record_ref || initial.quoteCode || "—",
              category: x.category || "Quotation",
              customer: x.customer_name || "—",
              ...(resolvedUrl ? { fileUrl: resolvedUrl } : {}),
            };
          }),
        );
      })
      .catch(() => {
        if (active) setExistingAttachments([]);
      });
    return () => {
      active = false;
    };
  }, [mode, initial?.quoteId, initial?.quoteCode, initial?.convertFromQuote]);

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

  const draftKey = !initial?.quoteId && !initial?.convertFromQuote ? `erp_draft_${mode}` : null;
  const draftHydratedRef = useRef(false);
  const [restoredDraft, setRestoredDraft] = useState(false);
  const [fiscalRecovery, setFiscalRecovery] = useState<{ open: boolean; message: string; pendingSendAfterSave: boolean }>({
    open: false,
    message: "",
    pendingSendAfterSave: false,
  });
  const fiscalGuard = useFiscalLockCheck(docDate, mode === "invoice" && !isNonGstMode());

  useEffect(() => {
    if (!draftKey || typeof window === "undefined") {
      draftHydratedRef.current = true;
      return;
    }
    try {
      const raw = window.sessionStorage.getItem(draftKey);
      if (raw) {
        const d = JSON.parse(raw);
        if (d && typeof d === "object") {
          if (d.customerId) setCustomerId(String(d.customerId));
          if (Array.isArray(d.lines) && d.lines.length) setLines(d.lines);
          if (d.docDate) setDocDate(String(d.docDate));
          if (d.docDue) setDocDue(String(d.docDue));
          if (typeof d.poRef === "string") setPoRef(d.poRef);
          if (typeof d.notesVal === "string") setNotesVal(d.notesVal);
          if (typeof d.termsVal === "string") setTermsVal(d.termsVal);
          if (typeof d.received === "number") setReceived(d.received);
          if (typeof d.orderSource === "string") setOrderSource(d.orderSource);
          if (typeof d.deliveryMode === "string") setDeliveryMode(d.deliveryMode);
          if (typeof d.transporterId === "string") setTransporterId(d.transporterId);
          if (typeof d.transportName === "string") setTransportName(d.transportName);
          if (typeof d.deliveryPerson === "string") setDeliveryPerson(d.deliveryPerson);
          if (typeof d.deliveryPersonPhone === "string") setDeliveryPersonPhone(d.deliveryPersonPhone);
          if (typeof d.vehicleNumber === "string") setVehicleNumber(d.vehicleNumber);
          if (typeof d.deliveryDate === "string") setDeliveryDate(d.deliveryDate);
          if (typeof d.deliveryLocation === "string") setDeliveryLocation(d.deliveryLocation);
          if (typeof d.trackingRef === "string") setTrackingRef(d.trackingRef);
          if (typeof d.shipToAddress === "string") setShipToAddress(d.shipToAddress);
          if (typeof d.paymentMode === "string") setPaymentMode(d.paymentMode);
          if (typeof d.extraField5 === "string") setExtraField5(d.extraField5);
          if (typeof d.showPreviousBalance === "boolean") setShowPreviousBalance(d.showPreviousBalance);
          setRestoredDraft(true);
        }
      }
    } catch {
      // Ignore corrupted draft payload
    } finally {
      draftHydratedRef.current = true;
    }
  }, [draftKey]);

  useEffect(() => {
    if (!draftKey || !draftHydratedRef.current || loading || typeof window === "undefined") return;
    const timer = window.setTimeout(() => {
      try {
        window.sessionStorage.setItem(
          draftKey,
          JSON.stringify({
            customerId,
            lines,
            docDate,
            docDue,
            poRef,
            notesVal,
            termsVal,
            received,
            orderSource,
            deliveryMode,
            transporterId,
            transportName,
            deliveryPerson,
            deliveryPersonPhone,
            vehicleNumber,
            deliveryDate,
            deliveryLocation,
            trackingRef,
            shipToAddress,
            paymentMode,
            extraField5,
            showPreviousBalance,
          }),
        );
      } catch {
        // Ignore quota/storage issues
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [
    draftKey,
    loading,
    customerId,
    lines,
    docDate,
    docDue,
    poRef,
    notesVal,
    termsVal,
    received,
    orderSource,
    deliveryMode,
    transporterId,
    transportName,
    deliveryPerson,
    deliveryPersonPhone,
    vehicleNumber,
    deliveryDate,
    deliveryLocation,
    trackingRef,
    shipToAddress,
    paymentMode,
    extraField5,
    showPreviousBalance,
  ]);

  const discardSavedDraft = () => {
    if (draftKey && typeof window !== "undefined") {
      window.sessionStorage.removeItem(draftKey);
    }
    setRestoredDraft(false);
    setDocDate(todayStr);
    setDocDue(defaultDue);
    setPoRef("");
    setNotesVal("");
    setReceived(0);
    setOrderSource("");
    setDeliveryMode("By Hand");
    setTransporterId("");
    setTransportName("");
    setDeliveryPerson("");
    setDeliveryPersonPhone("");
    setVehicleNumber("");
    setDeliveryDate("");
    setDeliveryLocation("");
    setTrackingRef("");
    setShipToAddress("");
    setPaymentMode("Cash");
    setExtraField5("");
    if (customerList[0]?.id) setCustomerId(customerList[0].id);
    if (productList[0]) {
      const p = productList[0];
      setLines([{ code: p.code, name: p.name, description: "", qty: 1, unit: p.unit, rate: p.price, defaultRate: p.price, discount: 0, tax: p.tax }]);
    }
    toast.info("Cleared restored draft");
  };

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
      settingsApi.getSection("print").catch(() => ({})),
    ])
      .then(([custRes, itemsRes, transRes, biz, pSet]) => {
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
          aliases: item.aliases || "",
          unit: item.uom_code || "Nos",
          price: Number(item.selling_price) || 0,
          tax: salesTaxRate(item.default_tax_rate),
          hsn: item.hsn_code || "3926",
        }));
        setProductList(mappedItems);

        const tList = Array.isArray(transRes) ? transRes : (transRes?.results ?? []);
        setTransporterList(tList);

        if (pSet && typeof pSet === "object") {
          const pObj = pSet as Record<string, any>;
          setPrintSettings(pObj);
          if (mode === "invoice" && pObj["make_thermal_default"]) setPaperSize("THERMAL");
          if (pObj["qr_mode"] === "image" && pObj["qr_doc_id"]) {
            const token = getAccessToken();
            fetch(`${API_BASE_URL}/documents/${pObj["qr_doc_id"]}/download/`, {
              headers: token ? { Authorization: `Bearer ${token}` } : {},
            })
              .then((r) => (r.ok ? r.blob() : null))
              .then((blob) => {
                if (!blob) return;
                const reader = new FileReader();
                reader.onload = () => {
                  if (typeof reader.result === "string") {
                    setPrintSettings((prev) => ({ ...prev, qr_resolved_src: reader.result }));
                  }
                };
                reader.readAsDataURL(blob);
              })
              .catch(() => {});
          }
        }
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
      setReserveBoxes([]);
      return;
    }
    api.get<any>(`/sales/quotations/price-history/?customer=${customerId}`)
      .then((res) => {
        const list = Array.isArray(res) ? res : (res?.results ?? []);
        setPriceHistory(list);
      })
      .catch(() => setPriceHistory([]));
    if (mode === "invoice") {
      api.get<any>(`/catalog/reserve-stock/?customer=${customerId}&page_size=50`)
        .then((res) => {
          const list = Array.isArray(res) ? res : (res?.results ?? []);
          setReserveBoxes(list.filter((b: any) => Number(b.remaining_quantity || 0) > 0));
        })
        .catch(() => setReserveBoxes([]));
    }
  }, [customerId, mode]);

  const c = customerList.find((x) => String(x.id) === String(customerId)) ?? customerList[0] ?? customers[0];
  const previewAttachments: Attachment[] = useMemo(() => {
    const queued: Attachment[] = queuedPreviews.map((p) => {
      const ext = p.file.name.split(".").pop()?.toLowerCase() ?? "";
      const type: Attachment["type"] = p.isImage
        ? "Image"
        : ext === "pdf"
        ? "PDF"
        : ["xls", "xlsx", "csv"].includes(ext)
        ? "Excel"
        : ext === "zip"
        ? "ZIP"
        : "Word";
      return {
        id: `queued-${p.idx}-${p.file.name}`,
        name: p.file.name,
        type,
        size: p.sizeLabel,
        uploaded: "Pending save",
        by: currentUser.name,
        record: initial?.quoteCode || "Draft",
        category: mode === "invoice" ? "Invoice" : "Quotation",
        customer: c?.name || "—",
        ...(p.url ? { fileUrl: p.url } : {}),
      };
    });
    return [...existingAttachments, ...queued];
  }, [existingAttachments, queuedPreviews, initial?.quoteCode, mode, c?.name]);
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
        tax: salesTaxRate(null),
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
          ...(mode === "invoice" && l.reserveBoxId ? { reserve_box: l.reserveBoxId } : {}),
          description: l.description || l.name || prod?.name || "Item",
          quantity: Number(l.qty) || 1,
          unit_price: Number(l.rate) || 0,
          discount_percentage: Number(l.discount) || 0,
          tax_rate: nonGst ? 0 : salesTaxRate(l.tax),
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
        if (draftKey && typeof window !== "undefined") window.sessionStorage.removeItem(draftKey);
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
        if (draftKey && typeof window !== "undefined") window.sessionStorage.removeItem(draftKey);
        onSaved?.();
      }
    } catch (err: any) {
      const fiscal = mode === "invoice" && !isDraft ? parseFiscalLockError(err) : { isFiscalError: false, message: "" };
      if (fiscal.isFiscalError) {
        setFiscalRecovery({ open: true, message: fiscal.message, pendingSendAfterSave: sendAfterSave });
        toast.error(fiscal.message);
        return;
      }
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
      {mode === "invoice" ? (
        <FiscalLockBanner
          targetDate={docDate}
          closedFy={fiscalGuard.closedFy}
          lockedPeriod={fiscalGuard.lockedPeriod}
          canManageAccounting={fiscalGuard.canManageAccounting}
          reopening={fiscalGuard.reopening}
          onReopen={fiscalGuard.reopenAndUnlock}
        />
      ) : null}
      {restoredDraft ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs">
          <span className="text-muted-foreground">Unsaved {label} entries were automatically restored from your current session.</span>
          <button type="button" onClick={discardSavedDraft} className="font-medium text-destructive hover:underline">
            Discard &amp; start fresh
          </button>
        </div>
      ) : null}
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
                  <SearchableSelect
                    value={String(customerId)}
                    onValueChange={setCustomerId}
                    placeholder="Select customer"
                    searchPlaceholder="Search customer name, code, phone, GSTIN..."
                    options={customerList.map((x) => ({
                      value: String(x.id),
                      label: `${x.name} (${x.code || x.id})`,
                      description: [x.phone !== "—" ? x.phone : "", x.gstin || "", x.city].filter(Boolean).join(" · "),
                      keywords: [x.code || "", x.phone || "", x.gstin || "", x.city || "", x.contact || ""].filter(Boolean),
                    }))}
                  />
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
                  {company.gstRegistered ? (
                    <>
                      <p className="text-xs font-medium text-muted-foreground pt-1">GST</p>
                      <p className="font-mono text-xs">{c.gstin ?? "Unregistered (B2C)"} · Place of supply: {c.gstin?.startsWith("33") ? "Tamil Nadu (33)" : "Kerala (32)"}</p>
                    </>
                  ) : null}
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
              <TableHead className="w-36 text-right">Rate (₹)</TableHead><TableHead className="w-20 text-right">Disc %</TableHead>{company.gstRegistered ? <TableHead className="w-20 text-right">Tax %</TableHead> : null}<TableHead className="w-32 text-right">Amount</TableHead><TableHead className="w-10" />
            </TableRow></TableHeader>
            <TableBody>
              {lines.map((l, i) => {
                const changed = l.rate !== l.defaultRate;
                return (
                  <TableRow key={i} className="align-top">
                    <TableCell>
                      <SearchableSelect
                        value={l.code}
                        onValueChange={(val) => setProduct(i, val)}
                        placeholder="Select product"
                        searchPlaceholder="Search product name, alias, SKU, HSN..."
                        options={activeProducts.map((p: any) => ({
                          value: p.code,
                          label: p.name,
                          description: [p.code, p.aliases].filter(Boolean).join(" · "),
                          keywords: [p.code, p.aliases || "", p.hsn || ""].filter(Boolean),
                        }))}
                      />
                      {mode === "invoice" && (() => {
                        const matchingBoxes = reserveBoxes.filter((b) => b.item_code === l.code || String(b.item) === String((activeProducts.find((p) => p.code === l.code) as any)?.id));
                        if (!matchingBoxes.length) return null;
                        return (
                          <select
                            value={l.reserveBoxId ? String(l.reserveBoxId) : ""}
                            onChange={(e) => upd(i, { reserveBoxId: e.target.value ? Number(e.target.value) : null })}
                            className="mt-1 h-7 w-full rounded border border-amber-500/40 bg-amber-500/5 px-1.5 text-[11px] font-medium text-foreground"
                          >
                            <option value="">Draw from General Stock</option>
                            {matchingBoxes.map((box) => (
                              <option key={box.id} value={String(box.id)}>
                                Deduct Reserve {box.code} ({box.storage_location} · {Number(box.remaining_quantity)} left)
                              </option>
                            ))}
                          </select>
                        );
                      })()}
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
                    {company.gstRegistered ? <TableCell>
                      <select value={l.tax} onChange={(e) => upd(i, { tax: Number(e.target.value) })} className="h-9 w-full rounded-md border border-input bg-background px-1 text-right text-sm">
                        {[0, 5, 12, 18, 28].map((r) => <option key={r} value={r}>{r}</option>)}
                      </select>
                    </TableCell> : null}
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
                  <SearchableSelect
                    value={transporterId || "none"}
                    onValueChange={(v) => {
                      const val = v === "none" ? "" : v;
                      setTransporterId(val);
                      const tr = transporterList.find((x) => String(x.id) === val);
                      if (tr) setTransportName(tr.name || "");
                    }}
                    placeholder="Select or type below"
                    searchPlaceholder="Search transporter name or code..."
                    options={[
                      { value: "none", label: "None / Manual entry" },
                      ...transporterList.map((tr) => ({
                        value: String(tr.id),
                        label: `${tr.name} (${tr.code})`,
                        keywords: [tr.code || "", tr.phone || ""].filter(Boolean),
                      })),
                    ]}
                  />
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
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  hidden
                  onChange={(e) => {
                    const picked = pickFilesFromChangeEvent(e);
                    if (picked.length) {
                      setQueuedFiles((prev) => [...prev, ...picked]);
                    }
                  }}
                />
                <Button type="button" size="sm" variant="outline" onClick={() => fileInputRef.current?.click()}>
                  <Upload className="size-4 mr-1.5" /> Add image / file
                </Button>
                <TakePhotoButton
                  filenamePrefix={mode === "invoice" ? "invoice_photo" : "quote_photo"}
                  onCaptureFile={(file) => {
                    setQueuedFiles((prev) => [...prev, file]);
                    toast.success("Photo captured and queued");
                  }}
                />
              </div>
            }
          >
            {existingAttachments.length === 0 && queuedPreviews.length === 0 ? (
              <p className="text-xs text-muted-foreground">No files queued yet. Click &ldquo;Add image / file&rdquo; to upload along with this {label}.</p>
            ) : (
              <div className="space-y-3">
                {existingAttachments.length > 0 ? (
                  <div className="flex flex-wrap gap-2.5">
                    {existingAttachments.map((a) => (
                      <div key={a.id} className="flex items-center gap-2.5 rounded-md border border-border bg-card p-2 text-xs">
                        {a.type === "Image" && a.fileUrl ? (
                          <a
                            href={a.fileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="shrink-0 overflow-hidden rounded border border-border bg-muted/30"
                            title={`View ${a.name}`}
                          >
                            <img src={a.fileUrl} alt={a.name} className="size-12 object-cover" />
                          </a>
                        ) : (
                          <div className="flex size-12 shrink-0 items-center justify-center rounded border border-border bg-muted/30">
                            <FileImage className="size-5 text-primary" />
                          </div>
                        )}
                        <div className="min-w-0 max-w-44">
                          <p className="truncate font-medium">{a.name}</p>
                          <p className="text-[11px] text-muted-foreground">{a.size} · Saved</p>
                          <button
                            type="button"
                            disabled={deletingAttId === a.id}
                            className="mt-0.5 text-destructive hover:underline disabled:opacity-50"
                            onClick={async () => {
                              setDeletingAttId(a.id);
                              try {
                                await api.delete(`/sales/attachments/${a.id}/`);
                                setExistingAttachments((prev) => prev.filter((x) => x.id !== a.id));
                                toast.success("Attachment removed");
                              } catch (err: any) {
                                toast.error(err?.message || "Failed to delete attachment");
                              } finally {
                                setDeletingAttId(null);
                              }
                            }}
                          >
                            {deletingAttId === a.id ? "Removing..." : "Remove"}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}
                <QueuedFileThumbnails
                  previews={queuedPreviews}
                  onRemove={(idx) => setQueuedFiles((prev) => prev.filter((_, k) => k !== idx))}
                />
              </div>
            )}
          </Panel>
        </div>
        <Panel title="Summary">
          <dl className="space-y-2 text-sm">
            <Row k="Subtotal" v={inr2(t.gross)} />
            <Row k="Discount" v={`− ${inr2(t.discount)}`} />
            {company.gstRegistered ? (
              <>
                <Row k="Taxable value" v={inr2(t.sub)} />
                <Row k={c?.gstin?.startsWith("33") ? "IGST" : "CGST + SGST"} v={inr2(t.tax)} />
              </>
            ) : null}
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
              {(mode === "invoice" ? (["A4", "A5", "THERMAL"] as PaperSize[]) : (["A4", "A5"] as PaperSize[])).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setPaperSize(sz)}
                  className={cn("rounded px-2 py-0.5 font-semibold", paperSize === sz ? "bg-primary text-primary-foreground" : "text-muted-foreground")}
                >
                  {sz === "THERMAL" ? "Thermal" : sz}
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
                  title: mode === "invoice" ? (isNonGstMode() || !company.gstRegistered ? "INVOICE" : "TAX INVOICE") : "QUOTATION",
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
                  printSettings,
                  attachments: previewAttachments,
                  extraMeta: [
                    [mode === "invoice" ? "Due Date" : "Valid Till", docDue],
                    ["PO Ref", poRef || "—"],
                  ],
                })
              }
            >
              <Printer className="size-4" /> Print ({paperSize === "THERMAL" ? "Thermal" : paperSize})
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
                  headers: ["Item", "Qty", "Rate", "Disc %", ...(company.gstRegistered ? ["Tax %"] : []), "Line Total"],
                  rows: lines.map((l) => [l.name || l.description || "Item", l.qty, l.rate, l.discount, ...(company.gstRegistered ? [l.tax] : []), Math.round(lineAmount(l) * (1 + l.tax / 100) * 100) / 100]),
                  filename: `${mode}_draft_${docDate}`,
                })
              }
            >
              <Download className="size-4" /> PDF ({paperSize === "THERMAL" ? "Thermal" : paperSize})
            </Button>
            <Button variant="outline" size="sm" disabled={saving} onClick={() => save(false, true)}><Send className="size-4" /> {saving ? "Sending..." : "Save & Email"}</Button>
          </div>
        </Panel>
      </div>

      <Dialog open={preview} onOpenChange={setPreview}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle className="capitalize">{label} preview</DialogTitle><DialogDescription>How the customer will see this document ({paperSize})</DialogDescription></DialogHeader>
          <DocumentSheet
            title={mode === "invoice" ? (isNonGstMode() || !company.gstRegistered ? "INVOICE" : "TAX INVOICE") : "QUOTATION"}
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
            attachments={previewAttachments}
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
            aliases: item.aliases || "",
            unit: item.uom_code || "Nos",
            price: Number(item.selling_price) || 0,
            tax: salesTaxRate(item.default_tax_rate),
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

      {mode === "invoice" ? (
        <FiscalRecoveryDialog
          open={fiscalRecovery.open}
          onOpenChange={(o) => setFiscalRecovery((p) => ({ ...p, open: o }))}
          errorMessage={fiscalRecovery.message}
          canManageAccounting={fiscalGuard.canManageAccounting}
          reopening={fiscalGuard.reopening || saving}
          onReopenAndRetry={async () => {
            const ok = await fiscalGuard.reopenAndUnlock();
            if (ok) {
              setFiscalRecovery((p) => ({ ...p, open: false }));
              await save(false, fiscalRecovery.pendingSendAfterSave);
            }
          }}
          onSaveDraft={async () => {
            await save(true, false);
          }}
        />
      ) : null}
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
  printSettings?: Record<string, any>;
  attachments?: Attachment[];
}) {
  const ps = opts.printSettings || {};
  const t = totals(opts.lines, opts.received ?? 0);
  const rawSum = t.sub + t.tax;
  const roundOff = t.grand - rawSum;
  const tr = opts.transportDetails || {};
  const prevBal = Number(opts.previousBalance || 0);
  const balDue = opts.received !== undefined ? Math.max(0, t.grand - opts.received) : t.grand;
  const currBal = prevBal + balDue;

  const showQr = ps["show_upi_qr"] !== false;
  const rawQrUrl = String(ps["qr_image_url"] || "").trim();
  const qrSrc = String(ps["qr_resolved_src"] || (rawQrUrl && !rawQrUrl.startsWith("/documents/") ? rawQrUrl : "")).trim();
  const upiVal = String(opts.bizSettings?.["upi_id"] || "").trim();
  const qrHtmlBlock = showQr
    ? qrSrc
      ? `<div style="margin-top:8px;text-align:center;"><img src="${escapeHtml(qrSrc)}" alt="Payment QR" style="max-width:96px;max-height:96px;object-fit:contain;border:1px solid #cbd5e1;padding:2px;border-radius:4px;" /><div class="muted" style="font-size:9px;font-weight:700;">SCAN &amp; PAY</div></div>`
      : upiVal
        ? `<div style="margin-top:6px;font-size:10px;"><strong>UPI ID:</strong> ${escapeHtml(upiVal)}</div>`
        : ""
    : "";

  if (opts.paper === "THERMAL") {
    const mode = String(ps["thermal_page_size"] || "3 Inch");
    const thermalW = mode.includes("2") ? 58 : mode.includes("4") ? 88 : 68;
    const tRows = opts.lines
      .map(
        (l, idx) =>
          `<tr><td>${idx + 1}. ${escapeHtml(l.name || "Item")}</td><td class="num">${escapeHtml(l.qty)}</td><td class="num">${escapeHtml(inr2(lineAmount(l) * (1 + l.tax / 100)))}</td></tr>`,
      )
      .join("");
    const thermalHtml = `
      <div class="t-center">
        ${ps["show_company_logo"] !== false && company.logo ? `<img src="${escapeHtml(company.logo)}" alt="Logo" style="height:32px;width:auto;object-fit:contain;margin:0 auto 3px;display:block;" />` : ""}
        ${ps["show_company_name"] !== false ? `<div class="t-bold" style="font-size:1.15em;">${escapeHtml(company.name)}</div>` : ""}
        ${ps["show_company_phone"] !== false ? `<div>Ph: ${escapeHtml(company.phone)}</div>` : ""}
        ${ps["show_company_gstin"] !== false && company.gstin ? `<div>GSTIN: ${escapeHtml(company.gstin)}</div>` : ""}
      </div>
      <div class="t-rule"></div>
      <div class="t-center t-bold">${escapeHtml(opts.title)}</div>
      <div><strong>Bill To:</strong> ${escapeHtml(opts.partyName)}</div>
      <div><strong>No:</strong> ${escapeHtml(opts.number)} · ${escapeHtml(opts.date)}</div>
      <div class="t-rule"></div>
      <table><thead><tr><th>Item</th><th class="num">Qty</th><th class="num">Amt</th></tr></thead><tbody>${tRows}</tbody></table>
      <div class="t-rule"></div>
      ${ps["thermal_show_gst"] !== false && company.gstRegistered ? `<div class="t-row"><span>GST</span><span>${escapeHtml(inr2(t.tax))}</span></div>` : ""}
      <div class="t-row t-bold" style="font-size:1.1em;"><span>Total</span><span>${escapeHtml(inr(t.grand))}</span></div>
      ${opts.received !== undefined && ps["show_received_amount"] !== false ? `<div class="t-row"><span>Received</span><span>${escapeHtml(inr(opts.received))}</span></div><div class="t-row"><span>Balance</span><span>${escapeHtml(inr(balDue))}</span></div>` : ""}
      ${showQr && qrSrc ? `<div class="t-center" style="margin-top:6px;"><img src="${escapeHtml(qrSrc)}" alt="QR" style="width:84px;height:84px;object-fit:contain;" /><div class="t-bold">SCAN &amp; PAY</div></div>` : showQr && upiVal ? `<div class="t-center" style="margin-top:4px;">UPI: ${escapeHtml(upiVal)}</div>` : ""}
      ${ps["thermal_show_footer"] !== false ? `<div class="t-rule"></div><div class="t-center">${escapeHtml(String(opts.bizSettings?.["footer_note"] || "Thank you for your business!"))}</div>` : ""}
    `;
    openPrintHtml(`${opts.title} — ${opts.number}`, thermalHtml, "", {
      paper: "THERMAL",
      showLetterhead: false,
      thermalWidthMm: thermalW,
      boldThermal: ps["thermal_bold_text"] !== false,
    });
    return;
  }

  const minRows = Number(ps["min_item_rows"] || 0);
  const padRows = minRows > opts.lines.length ? Array.from({ length: minRows - opts.lines.length }, () => `<tr><td>&nbsp;</td>${"<td></td>".repeat(company.gstRegistered ? 6 : 5)}</tr>`).join("") : "";

  const rowsHtml = opts.lines
    .map((l, idx) => {
      const amt = lineAmount(l);
      const lineTotal = amt * (1 + l.tax / 100);
      return `<tr>
        <td class="num">${idx + 1}</td>
        <td><strong>${escapeHtml(l.name || "Item")}</strong>${l.description ? `<br/><span class="muted">${escapeHtml(l.description)}</span>` : ""}</td>
        <td class="num">${escapeHtml(l.qty)} ${escapeHtml(l.unit || "Nos")}</td>
        <td class="num">${escapeHtml(inr2(l.rate))}</td>
        <td class="num">${l.discount ? `${escapeHtml(l.discount)}%` : "—"}</td>
        ${company.gstRegistered ? `<td class="num">${escapeHtml(l.tax)}%</td>` : ""}
        <td class="num">${escapeHtml(inr2(lineTotal))}</td>
      </tr>`;
    })
    .join("");

  const transportPairs: [string, string][] = [];
  if (opts.shipToAddress && opts.shipToAddress !== opts.partyAddress) transportPairs.push(["Ship To", opts.shipToAddress]);
  if (tr.deliveryMode) transportPairs.push(["Dispatch", tr.deliveryMode]);
  if (tr.transportName) transportPairs.push(["Carrier", tr.transportName]);
  if (tr.vehicleNumber) transportPairs.push(["Vehicle", tr.vehicleNumber]);
  if (tr.deliveryPerson) {
    transportPairs.push(["Delivery By", `${tr.deliveryPerson}${tr.deliveryPersonPhone ? ` (${tr.deliveryPersonPhone})` : ""}`]);
  }
  if (tr.deliveryLocation) transportPairs.push(["Destination", tr.deliveryLocation]);
  if (tr.trackingRef) transportPairs.push(["Tracking / LR", tr.trackingRef]);
  if (opts.paymentMode) transportPairs.push(["Payment Mode", opts.paymentMode]);

  const metaHtml = [...(opts.extraMeta || []), ...transportPairs]
    .map(([k, v]) => `<div><strong>${escapeHtml(k)}:</strong> ${escapeHtml(v)}</div>`)
    .join("");

  const imgs = (opts.attachments || []).filter((a) => a.type === "Image" && a.fileUrl);
  const imagesHtml = imgs.length
    ? `<div style="margin-top:14px;border-top:1px solid #e2e8f0;padding-top:10px;page-break-inside:avoid;">
        <div class="muted" style="text-transform:uppercase;font-weight:600;margin-bottom:6px;">Attached Photos (${imgs.length})</div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;">
          ${imgs
            .map(
              (img) => `<div style="border:1px solid #e2e8f0;border-radius:4px;padding:6px;text-align:center;">
                <img src="${escapeHtml(img.fileUrl || "")}" alt="${escapeHtml(img.name)}" style="max-width:100%;max-height:200px;object-fit:contain;margin:0 auto 4px;display:block;" />
                <div class="muted" style="font-size:10px;word-break:break-all;">${escapeHtml(img.name)}</div>
              </div>`,
            )
            .join("")}
        </div>
      </div>`
    : "";

  const body = `
    <div class="grid-box">
      <div>
        <div class="muted" style="text-transform:uppercase;font-weight:600;margin-bottom:4px;">Bill To</div>
        <div style="font-weight:700;font-size:13px;">${escapeHtml(opts.partyName)}</div>
        ${opts.partyAddress ? `<div>${escapeHtml(opts.partyAddress)}</div>` : ""}
        ${opts.partyPhone ? `<div class="muted">Ph: ${escapeHtml(opts.partyPhone)}</div>` : ""}
        ${opts.partyGstin ? `<div class="muted">GSTIN: ${escapeHtml(opts.partyGstin)}</div>` : ""}
      </div>
      <div>
        <div class="muted" style="text-transform:uppercase;font-weight:600;margin-bottom:4px;">Document Details</div>
        <div><strong>Number:</strong> ${escapeHtml(opts.number)}</div>
        <div><strong>Date:</strong> ${escapeHtml(opts.date)}</div>
        ${metaHtml}
      </div>
    </div>
    <table>
      <thead><tr><th class="num">#</th><th>Item / Description</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Disc</th>${company.gstRegistered ? '<th class="num">GST</th>' : ""}<th class="num">Amount</th></tr></thead>
      <tbody>${rowsHtml || '<tr><td colspan="7">No line items</td></tr>'}${padRows}</tbody>
    </table>
    <div class="totals">
      <div class="totals-row"><span>${company.gstRegistered ? "Taxable Value" : "Sub Total"}</span><span>${escapeHtml(inr2(t.sub))}</span></div>
      ${company.gstRegistered ? `<div class="totals-row"><span>Total GST</span><span>${escapeHtml(inr2(t.tax))}</span></div>` : ""}
      ${Math.abs(roundOff) >= 0.005 ? `<div class="totals-row"><span>Round off</span><span>${escapeHtml(inr2(roundOff))}</span></div>` : ""}
      <div class="totals-row grand"><span>Grand Total</span><span>${escapeHtml(inr(t.grand))}</span></div>
      ${opts.received !== undefined && ps["show_received_amount"] !== false ? `<div class="totals-row"><span>Received</span><span>${escapeHtml(inr(opts.received))}</span></div><div class="totals-row"><span>Balance Due</span><span>${escapeHtml(inr(balDue))}</span></div>` : ""}
      ${opts.showPreviousBalance ? `<div class="totals-row"><span>Previous Balance</span><span>${escapeHtml(inr2(prevBal))}</span></div><div class="totals-row" style="font-weight:700;"><span>Current Balance</span><span>${escapeHtml(inr2(currBal))}</span></div>` : ""}
    </div>
    ${qrHtmlBlock}
    ${imagesHtml}`;

  const layoutName = String(ps["regular_layout"] || "Tally Theme");
  const isLandscape = layoutName === "Landscape Theme 1" || layoutName === "Landscape Theme 2";

  openPrintHtml(`${opts.title} — ${opts.number}`, body, `${opts.number} · ${opts.date}`, {
    paper: opts.paper || "A4",
    showLetterhead: true,
    showLogo: ps["show_company_logo"] !== false,
    accentColor: typeof ps["accent_color"] === "string" ? ps["accent_color"] : undefined,
    landscape: isLandscape,
    layoutTheme: layoutName,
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
  const balDue = received !== undefined ? Math.max(0, t.grand - received) : t.grand;
  const prevBal = Number(previousBalance || 0);
  const tr = transportDetails || {};
  const hasTransport = Boolean(
    (shipToAddress && shipToAddress !== c.address) ||
    tr.deliveryMode ||
    tr.transportName ||
    tr.vehicleNumber ||
    tr.deliveryPerson ||
    tr.deliveryLocation ||
    tr.trackingRef ||
    paymentMode,
  );
  const imageAttachments = (attachments || []).filter((a) => a.type === "Image" && a.fileUrl);

  return (
    <div className="rounded-md border border-border bg-card p-5 text-sm">
      <div className="flex flex-wrap justify-between gap-4 border-b border-border pb-4">
        <div className="flex items-start gap-3">
          <CompanyLogo className="h-12 w-12" />
          <div>
            <p className="text-base font-semibold">{company.name}</p>
            <p className="text-xs text-muted-foreground">{company.location}</p>
            <p className="text-xs text-muted-foreground">{gstinAnd(company.phone, company.email)}</p>
          </div>
        </div>
        <div className="text-right">
          <p className="font-semibold tracking-wide text-accent">{title}</p>
          <p className="font-medium">{number}</p>
          <p className="text-xs text-muted-foreground">{date}</p>
        </div>
      </div>

      <div className="grid gap-4 py-4 sm:grid-cols-2">
        <div>
          <p className="text-xs text-muted-foreground">Bill to</p>
          <p className="font-medium">{c.name}</p>
          <p className="text-muted-foreground">{c.address || "—"}</p>
          {c.phone ? <p className="text-xs text-muted-foreground">Ph: {c.phone}</p> : null}
          {c.gstin || company.gstRegistered ? <p className="font-mono text-xs">{c.gstin ?? "Unregistered"}</p> : null}
        </div>
        <div className="space-y-1 text-xs">
          {extra}
          {extraMeta?.map(([k, v]) => <p key={k}><span className="text-muted-foreground">{k}:</span> {v}</p>)}
          {hasTransport ? (
            <div className="space-y-0.5 pt-1 text-muted-foreground">
              {shipToAddress && shipToAddress !== c.address ? <p><span className="font-medium text-foreground">Ship To:</span> {shipToAddress}</p> : null}
              {tr.deliveryMode ? <p><span className="font-medium text-foreground">Dispatch:</span> {tr.deliveryMode}{tr.transportName ? ` · ${tr.transportName}` : ""}</p> : null}
              {tr.vehicleNumber ? <p><span className="font-medium text-foreground">Vehicle:</span> {tr.vehicleNumber}</p> : null}
              {tr.deliveryPerson ? <p><span className="font-medium text-foreground">Delivery By:</span> {tr.deliveryPerson}{tr.deliveryPersonPhone ? ` (${tr.deliveryPersonPhone})` : ""}</p> : null}
              {tr.deliveryLocation ? <p><span className="font-medium text-foreground">Destination:</span> {tr.deliveryLocation}</p> : null}
              {tr.trackingRef ? <p><span className="font-medium text-foreground">Tracking / LR:</span> {tr.trackingRef}</p> : null}
              {paymentMode ? <p><span className="font-medium text-foreground">Payment Mode:</span> {paymentMode}</p> : null}
            </div>
          ) : null}
        </div>
      </div>

      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>#</TableHead><TableHead>Item</TableHead><TableHead className="text-right">Qty</TableHead><TableHead className="text-right">Rate</TableHead><TableHead className="text-right">Disc</TableHead>{company.gstRegistered ? <TableHead className="text-right">Tax</TableHead> : null}<TableHead className="text-right">Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map((l, i) => (
              <TableRow key={i}>
                <TableCell>{i + 1}</TableCell>
                <TableCell>
                  <div>{l.name}</div>
                  {l.description ? <div className="text-xs text-muted-foreground">{l.description}</div> : null}
                </TableCell>
                <TableCell className="text-right tabular">{l.qty} {l.unit}</TableCell>
                <TableCell className="text-right tabular">{inr2(l.rate)}</TableCell>
                <TableCell className="text-right tabular">{l.discount ? `${l.discount}%` : "—"}</TableCell>
                {company.gstRegistered ? <TableCell className="text-right tabular">{l.tax}%</TableCell> : null}
                <TableCell className="text-right tabular">{inr2(lineAmount(l))}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="ml-auto mt-4 max-w-xs space-y-1.5">
        <Row k="Subtotal" v={inr2(t.gross)} />
        <Row k="Discount" v={`− ${inr2(t.discount)}`} />
        {company.gstRegistered ? <Row k="Tax" v={inr2(t.tax)} /> : null}
        <div className="flex justify-between border-t border-border pt-1.5 font-semibold">
          <span>Grand total</span>
          <span className="tabular">{inr(t.grand)}</span>
        </div>
        {received !== undefined ? (
          <>
            <Row k="Received" v={inr(received)} />
            <div className="flex justify-between font-semibold">
              <span>Balance due</span>
              <span className="tabular">{inr(balDue)}</span>
            </div>
          </>
        ) : null}
        {showPreviousBalance ? (
          <>
            <Row k="Previous balance" v={inr2(prevBal)} />
            <div className="flex justify-between font-semibold">
              <span>Current balance</span>
              <span className="tabular">{inr2(prevBal + balDue)}</span>
            </div>
          </>
        ) : null}
      </div>

      {imageAttachments.length > 0 ? (
        <div className="mt-4 border-t border-border pt-3">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Attached Photos ({imageAttachments.length})
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
            {imageAttachments.map((img) => (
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
