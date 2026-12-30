import { useEffect, useState } from "react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/erp/primitives";
import { Button } from "@/components/ui/button";
import { api, type WhatsAppStatus } from "@/lib/api";

const URL = "/communication/whatsapp-status/";
const TEMPLATE_LABEL: Record<string, string> = {
  APPROVED: "Approved",
  PENDING: "Waiting for Meta",
  REJECTED: "Not usable",
  LOCAL_ONLY: "Not sent to Meta yet",
};

/** Shows whether WhatsApp is connected or paused, and lets staff pause or resume it. */
export function WhatsAppStatusPanel() {
  const [s, setS] = useState<WhatsAppStatus | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .get<WhatsAppStatus>(URL)
      .then(setS)
      .catch(() => {});
  }, []);
  if (!s) return null;

  const change = async (action: "pause" | "resume") => {
    setBusy(true);
    try {
      setS(await api.post<WhatsAppStatus>(URL, { action }));
      toast.success(action === "pause" ? "WhatsApp sending paused" : "WhatsApp sending resumed");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not change WhatsApp sending");
    } finally {
      setBusy(false);
    }
  };

  const state = !s.connected
    ? ["Draft", "Not connected"]
    : s.paused
      ? ["Failed", "Paused"]
      : ["Active", "Connected"];
  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-medium">Automatic WhatsApp messages</span>
          <StatusBadge status={state[0]!} label={state[1]!} />
        </div>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => void change(s.paused ? "resume" : "pause")}
        >
          {s.paused ? "Resume sending" : "Pause sending"}
        </Button>
      </div>
      {s.paused ? (
        <p className="text-destructive">
          {s.reason}
          {s.paused_until ? ` · until ${new Date(s.paused_until).toLocaleString("en-GB")}` : ""}
        </p>
      ) : null}
      <p className="text-muted-foreground">
        {s.customers_agreed} customers agreed · {s.sent_last_24h} of {s.daily_limit} messages used
        in the last 24 hours
      </p>
      <ul className="space-y-1 text-xs text-muted-foreground">
        {s.templates.map((t) => (
          <li key={t.name}>
            {t.name}: {TEMPLATE_LABEL[t.meta_status] ?? t.meta_status}
          </li>
        ))}
      </ul>
    </div>
  );
}
