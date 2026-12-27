import { useEffect, useMemo, useRef, useState } from "react";
import { Bold, Eraser, Heading2, Italic, Link2, List, ListOrdered, NotebookPen, Send, Underline } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge } from "@/components/erp/primitives";

const ALLOWED_TAGS = new Set([
  "p", "br", "strong", "b", "em", "i", "u", "s", "strike",
  "ul", "ol", "li", "h1", "h2", "h3", "h4", "blockquote",
  "code", "pre", "span", "div", "mark", "hr", "a",
]);

export function sanitizeClientRichHtml(raw: string): string {
  if (!raw) return "";
  if (typeof window === "undefined" || typeof DOMParser === "undefined") {
    return raw.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "");
  }
  const doc = new DOMParser().parseFromString(raw, "text/html");
  const walk = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      return (node.textContent || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (["script", "style", "iframe", "object", "embed", "svg"].includes(tag)) return "";
    const inner = Array.from(el.childNodes).map(walk).join("");
    if (!ALLOWED_TAGS.has(tag)) return inner;
    if (tag === "br" || tag === "hr") return `<${tag} />`;
    if (tag === "a") {
      const href = (el.getAttribute("href") || "").trim();
      if (/^(https?:\/\/|mailto:)/i.test(href)) {
        const safeHref = href.replace(/"/g, "&quot;");
        return `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="text-accent underline">${inner}</a>`;
      }
      return `<span>${inner}</span>`;
    }
    return `<${tag}>${inner}</${tag}>`;
  };
  return Array.from(doc.body.childNodes).map(walk).join("");
}

export function RichTextPreview({ html, className }: { html?: string | null | undefined; className?: string | undefined }) {
  const safeHtml = useMemo(() => sanitizeClientRichHtml(html || ""), [html]);
  if (!safeHtml.trim()) {
    return <p className="text-xs italic text-muted-foreground">No handover documentation recorded yet.</p>;
  }
  return (
    <div
      className={cn(
        "prose prose-sm max-w-none text-sm leading-relaxed text-foreground [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_h2]:text-base [&_h2]:font-semibold [&_h3]:text-sm [&_h3]:font-semibold [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground",
        className,
      )}
      dangerouslySetInnerHTML={{ __html: safeHtml }}
    />
  );
}

export function RichTextEditor({
  value,
  onChange,
  placeholder = "Document card specs, colours, fonts, customer proof links, pending steps...",
  minHeightClass = "min-h-28",
  disabled = false,
}: {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  minHeightClass?: string;
  disabled?: boolean;
}) {
  const editorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (el.innerHTML !== value) {
      el.innerHTML = value || "";
    }
  }, [value]);

  const exec = (cmd: string, arg?: string) => {
    if (disabled) return;
    editorRef.current?.focus();
    document.execCommand(cmd, false, arg);
    onChange(editorRef.current?.innerHTML || "");
  };

  const insertLink = () => {
    if (disabled || typeof window === "undefined") return;
    const url = window.prompt("Paste artwork / Drive / reference URL (https://...):");
    if (url && /^https?:\/\//i.test(url.trim())) {
      exec("createLink", url.trim());
    } else if (url) {
      toast.error("Please enter a valid http:// or https:// URL");
    }
  };

  return (
    <div className={cn("overflow-hidden rounded-md border border-input bg-background", disabled && "opacity-60")}>
      <div className="flex flex-wrap items-center gap-0.5 border-b border-border bg-muted/40 px-2 py-1">
        <Button type="button" size="icon" variant="ghost" className="size-7" disabled={disabled} title="Bold" onClick={() => exec("bold")}>
          <Bold className="size-3.5" />
        </Button>
        <Button type="button" size="icon" variant="ghost" className="size-7" disabled={disabled} title="Italic" onClick={() => exec("italic")}>
          <Italic className="size-3.5" />
        </Button>
        <Button type="button" size="icon" variant="ghost" className="size-7" disabled={disabled} title="Underline" onClick={() => exec("underline")}>
          <Underline className="size-3.5" />
        </Button>
        <Button type="button" size="icon" variant="ghost" className="size-7" disabled={disabled} title="Heading" onClick={() => exec("formatBlock", "H3")}>
          <Heading2 className="size-3.5" />
        </Button>
        <Button type="button" size="icon" variant="ghost" className="size-7" disabled={disabled} title="Bullet list" onClick={() => exec("insertUnorderedList")}>
          <List className="size-3.5" />
        </Button>
        <Button type="button" size="icon" variant="ghost" className="size-7" disabled={disabled} title="Numbered list" onClick={() => exec("insertOrderedList")}>
          <ListOrdered className="size-3.5" />
        </Button>
        <Button type="button" size="icon" variant="ghost" className="size-7" disabled={disabled} title="Insert URL" onClick={insertLink}>
          <Link2 className="size-3.5" />
        </Button>
        <Button type="button" size="icon" variant="ghost" className="size-7" disabled={disabled} title="Clear formatting" onClick={() => exec("removeFormat")}>
          <Eraser className="size-3.5" />
        </Button>
      </div>
      <div
        ref={editorRef}
        contentEditable={!disabled}
        suppressContentEditableWarning
        data-placeholder={placeholder}
        onInput={(e) => onChange((e.currentTarget as HTMLDivElement).innerHTML)}
        className={cn(
          "px-3 py-2 text-sm outline-none focus:bg-background [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_h3]:font-semibold empty:before:text-muted-foreground empty:before:content-[attr(data-placeholder)]",
          minHeightClass,
        )}
      />
    </div>
  );
}

type HandoverEntry = {
  id: number;
  stage: string;
  note_html: string;
  author_name: string;
  created_at: string;
};

const HANDOVER_STAGES = ["Design", "Proof Approval", "Pre-Press", "Production", "QC", "Packing", "Handover"];

export function OrderHandoverModal({
  open,
  onOpenChange,
  kind,
  orderId,
  orderCode,
  subtitle,
  canEdit,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: "sales_order" | "production_order";
  orderId: number | string;
  orderCode: string;
  subtitle?: string | undefined;
  canEdit: boolean;
  onSaved?: (() => void) | undefined;
}) {
  const [loading, setLoading] = useState(false);
  const [savingBrief, setSavingBrief] = useState(false);
  const [postingNote, setPostingNote] = useState(false);
  const [briefHtml, setBriefHtml] = useState("");
  const [noteHtml, setNoteHtml] = useState("");
  const [stage, setStage] = useState("Design");
  const [entries, setEntries] = useState<HandoverEntry[]>([]);

  const endpoint =
    kind === "sales_order"
      ? `/sales/orders/${orderId}/handover-notes/`
      : `/manufacturing/orders/${orderId}/handover-notes/`;

  const loadHandover = () => {
    if (!orderId) return;
    setLoading(true);
    api.get<any>(endpoint)
      .then((res) => {
        setBriefHtml(res?.handover_doc || "");
        setEntries(res?.entries || []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (open && orderId) loadHandover();
  }, [open, orderId]);

  const handleSaveBrief = async () => {
    setSavingBrief(true);
    try {
      const res = await api.post<any>(endpoint, { handover_doc: briefHtml });
      setBriefHtml(res?.handover_doc || briefHtml);
      toast.success(`Master job brief saved for ${orderCode}`);
      onSaved?.();
    } catch (err: any) {
      toast.error(err?.message || "Failed to save job brief");
    } finally {
      setSavingBrief(false);
    }
  };

  const handlePostEntry = async () => {
    if (!noteHtml.replace(/<[^>]+>/g, "").trim()) {
      toast.error("Please write a handover note before posting");
      return;
    }
    setPostingNote(true);
    try {
      const res = await api.post<any>(endpoint, { stage, note_html: noteHtml });
      setEntries(res?.entries || []);
      setNoteHtml("");
      toast.success(`Handover log added under "${stage}"`);
      onSaved?.();
    } catch (err: any) {
      toast.error(err?.message || "Failed to post handover note");
    } finally {
      setPostingNote(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <NotebookPen className="size-4 text-accent" />
            Job Documentation &amp; Handover · {orderCode}
          </DialogTitle>
          <DialogDescription>
            {subtitle || "Rich-text artwork instructions, design specs, and shift handover history."}
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Loading job documentation...</p>
        ) : (
          <div className="space-y-5">
            <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold">Pinned Master Job Brief (Design &amp; Production Spec)</p>
                  <p className="text-xs text-muted-foreground">
                    Visible to sales, designers, and factory supervisors. Update with full specs &amp; proof links.
                  </p>
                </div>
                {canEdit ? (
                  <Button size="sm" disabled={savingBrief} onClick={handleSaveBrief}>
                    {savingBrief ? "Saving..." : "Save brief"}
                  </Button>
                ) : null}
              </div>
              {canEdit ? (
                <RichTextEditor value={briefHtml} onChange={setBriefHtml} />
              ) : (
                <div className="rounded-md border border-border bg-background p-3">
                  <RichTextPreview html={briefHtml} />
                </div>
              )}
            </div>

            {canEdit ? (
              <div className="space-y-2 rounded-lg border border-border p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold">Add Shift / Designer Handover Update</p>
                  <div className="w-44">
                    <Select value={stage} onValueChange={setStage}>
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {HANDOVER_STAGES.map((st) => (
                          <SelectItem key={st} value={st}>{st}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <RichTextEditor
                  value={noteHtml}
                  onChange={setNoteHtml}
                  minHeightClass="min-h-20"
                  placeholder="Write what is finished, what is pending (e.g. front layout done, waiting for principal signature, ribbon colour Navy 20mm)..."
                />
                <div className="flex justify-end">
                  <Button size="sm" disabled={postingNote} onClick={handlePostEntry}>
                    <Send className="mr-1 size-3.5" /> {postingNote ? "Posting..." : "Post handover log"}
                  </Button>
                </div>
              </div>
            ) : null}

            <div className="space-y-2">
              <p className="text-sm font-semibold">Chronological Handover Trail ({entries.length})</p>
              {entries.length === 0 ? (
                <p className="rounded-md border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                  No handover updates posted yet.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {entries.map((entry) => (
                    <li key={entry.id} className="rounded-lg border border-border bg-card p-3">
                      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <StatusBadge status="info" label={entry.stage} />
                          <span className="text-xs font-medium text-foreground">{entry.author_name || "Staff"}</span>
                        </div>
                        <span className="text-[11px] text-muted-foreground">
                          {entry.created_at ? new Date(entry.created_at).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : ""}
                        </span>
                      </div>
                      <RichTextPreview html={entry.note_html} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
