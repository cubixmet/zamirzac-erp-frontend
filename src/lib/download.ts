import { toast } from "sonner";
import { apiBlobRequest, type RequestOptions } from "@/lib/api";
import { company } from "@/config/company";
import { escapeHtml } from "@/lib/format";

export type PaperSize = "A4" | "A5";

export type TabularExportPayload = {
  module?: string;
  format: "csv" | "xlsx" | "pdf";
  title: string;
  subtitle?: string;
  headers: string[];
  rows: (string | number | null | undefined)[][];
  totals?: (string | number | null | undefined)[];
  filename?: string;
  landscape?: boolean;
  paper?: PaperSize;
};

/** Apply @page print paper size (A4 or A5) for native window.print() calls. */
export function applyPrintPageSize(paper: PaperSize = "A4"): void {
  if (typeof document === "undefined") return;
  let el = document.getElementById("erp-dynamic-print-paper") as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement("style");
    el.id = "erp-dynamic-print-paper";
    document.head.appendChild(el);
  }
  el.textContent = `@page { size: ${paper}; margin: ${paper === "A5" ? "8mm" : "12mm"}; }`;
}

/** Trigger browser file download from an in-memory Blob. */
export function downloadBlobFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Fetch a file from an authenticated backend endpoint and trigger a real file download. */
export async function downloadAuthedFile(
  endpoint: string,
  fallbackFilename: string,
  loadingLabel = "Downloading file...",
  options: RequestOptions = {},
): Promise<boolean> {
  const tid = toast.loading(loadingLabel);
  try {
    const { blob, filename } = await apiBlobRequest(endpoint, options);
    const outName = filename || fallbackFilename;
    downloadBlobFile(blob, outName);
    toast.success(`Downloaded ${outName}`, { id: tid });
    return true;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to download file";
    toast.error(msg, { id: tid });
    return false;
  }
}

/** Generate and download a real server-side CSV, XLSX, or PDF via POST /api/v1/exports/tabular/. */
export async function downloadTabularExport(
  payload: TabularExportPayload,
  loadingLabel?: string,
): Promise<boolean> {
  const ext = payload.format;
  const stem = (payload.filename || payload.title || "export")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_");
  return downloadAuthedFile(
    "/exports/tabular/",
    `${stem}.${ext}`,
    loadingLabel || `Preparing ${ext.toUpperCase()} export...`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

/** Extract headers and visible cell rows from the first HTML table on the current page. */
export function extractTableFromDom(): { headers: string[]; rows: string[][] } | null {
  const table = document.querySelector("table");
  if (!table) return null;
  const headerCells = Array.from(table.querySelectorAll("thead tr th"));
  const headers = headerCells
    .map((th) => (th.textContent || "").trim())
    .filter((h) => h.toLowerCase() !== "actions");

  const skipLast = headerCells.length > 0 && (headerCells[headerCells.length - 1]?.textContent || "").trim().toLowerCase() === "actions";

  const bodyRows = Array.from(table.querySelectorAll("tbody tr")).map((tr) => {
    const cells = Array.from(tr.querySelectorAll("td"));
    const slice = skipLast && cells.length === headerCells.length ? cells.slice(0, -1) : cells;
    return slice.map((td) => (td.textContent || "").trim());
  });

  if (!headers.length && !bodyRows.length) return null;
  const finalHeaders = headers.length ? headers : bodyRows[0]?.map((_, i) => `Col ${i + 1}`) || ["Value"];
  return { headers: finalHeaders, rows: bodyRows };
}

/** Open a standalone A4/A5 HTML print window with safe HTML escaping. */
export function openPrintHtml(
  docTitle: string,
  bodyHtml: string,
  subtitle = "",
  options?: { paper?: PaperSize; showLetterhead?: boolean },
): void {
  const paper: PaperSize = options?.paper === "A5" ? "A5" : "A4";
  const showLetterhead = options?.showLetterhead !== false;
  const win = window.open("", "_blank");
  if (!win) {
    applyPrintPageSize(paper);
    window.print();
    return;
  }
  const margin = paper === "A5" ? "8mm" : "12mm";
  const fontSize = paper === "A5" ? "10px" : "11.5px";
  const pad = paper === "A5" ? "8px" : "14px";
  win.document.write(`<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(docTitle)}</title>
    <style>
      @page { size: ${paper}; margin: ${margin}; }
      * { box-sizing: border-box; }
      body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #0f172a; line-height: 1.4; margin: 0; padding: ${pad}; font-size: ${fontSize}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #1e40af; padding-bottom: 10px; margin-bottom: 14px; }
      .company-name { font-size: ${paper === "A5" ? "14px" : "18px"}; font-weight: 700; color: #1e40af; }
      .muted { color: #475569; font-size: ${paper === "A5" ? "9.5px" : "11px"}; }
      .doc-title { text-align: right; }
      .doc-title h1 { margin: 0; font-size: ${paper === "A5" ? "14px" : "18px"}; color: #1e40af; text-transform: uppercase; letter-spacing: 0.04em; }
      .grid-box { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; margin-bottom: 12px; }
      table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
      th { background: #1e40af; color: #ffffff; text-align: left; font-size: ${paper === "A5" ? "9.5px" : "11px"}; padding: ${paper === "A5" ? "5px 6px" : "6px 8px"}; border: 1px solid #1e40af; }
      td { padding: ${paper === "A5" ? "5px 6px" : "6px 8px"}; border: 1px solid #cbd5e1; vertical-align: top; }
      tr:nth-child(even) td { background: #f8fafc; }
      .num { text-align: right; font-variant-numeric: tabular-nums; }
      .totals { width: ${paper === "A5" ? "220px" : "280px"}; margin-left: auto; border: 1px solid #cbd5e1; border-radius: 6px; overflow: hidden; }
      .totals-row { display: flex; justify-content: space-between; padding: 5px 10px; border-bottom: 1px solid #e2e8f0; }
      .totals-row.grand { background: #1e40af; color: #fff; font-weight: 700; border-bottom: none; }
      .footer { margin-top: 20px; padding-top: 12px; border-top: 1px solid #cbd5e1; display: flex; justify-content: space-between; align-items: flex-end; font-size: 10.5px; color: #475569; }
      .sig { border-top: 1px dashed #64748b; width: 160px; text-align: center; padding-top: 5px; font-weight: 600; color: #1e293b; }
    </style>
  </head>
  <body>
    ${showLetterhead ? `<div class="header">
      <div>
        <div class="company-name">${escapeHtml(company.name)}</div>
        <div class="muted">${escapeHtml(company.location)}</div>
        <div class="muted">${company.gstin ? `GSTIN: ${escapeHtml(company.gstin)} · ` : ""}${escapeHtml(company.phone)} · ${escapeHtml(company.email)}</div>
      </div>
      <div class="doc-title">
        <h1>${escapeHtml(docTitle)}</h1>
        ${subtitle ? `<div class="muted">${escapeHtml(subtitle)}</div>` : ""}
      </div>
    </div>` : ""}
    ${bodyHtml}
    ${showLetterhead ? `<div class="footer">
      <div>System-generated document · ${escapeHtml(company.name)}</div>
      <div class="sig">Authorized Signatory</div>
    </div>` : ""}
  </body>
</html>`);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 250);
}
