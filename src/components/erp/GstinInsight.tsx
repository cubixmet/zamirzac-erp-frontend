import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Globe, Loader2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

export interface GstinInspectionResult {
  gstin: string;
  valid_format: boolean;
  valid_checksum: boolean | null;
  error: string | null;
  state_code: string | null;
  state_name: string | null;
  jurisdiction_type: string | null;
  tax_regime: string | null;
  supply_label: string | null;
  pan: string | null;
  entity_type: string | null;
  is_same_state: boolean | null;
  company_state_code: string | null;
  name?: string;
  address?: string;
  api_configured: boolean;
  remote_attempted: boolean;
  remote_result?: {
    legal_name?: string;
    trade_name?: string;
    address?: string;
    city?: string;
    state?: string;
    status?: string;
  } | null;
  remote_error?: string | null;
}

export function GstinInsight({
  gstin,
  onDecoded,
  onRemoteFetched,
  className,
}: {
  gstin: string;
  onDecoded?: (info: GstinInspectionResult) => void;
  onRemoteFetched?: (remote: NonNullable<GstinInspectionResult["remote_result"]>, info: GstinInspectionResult) => void;
  className?: string;
}) {
  const clean = (gstin || "").trim().toUpperCase();
  const [info, setInfo] = useState<GstinInspectionResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [fetchingRemote, setFetchingRemote] = useState(false);
  const onDecodedRef = useRef(onDecoded);
  const onRemoteRef = useRef(onRemoteFetched);
  const autoAppliedRef = useRef<string>("");
  onDecodedRef.current = onDecoded;
  onRemoteRef.current = onRemoteFetched;

  useEffect(() => {
    if (clean.length < 2) {
      setInfo(null);
      autoAppliedRef.current = "";
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      setLoading(true);
      const params: Record<string, string> = { gstin: clean };
      if (clean.length === 15) {
        params["remote"] = "auto";
      }
      api
        .get<GstinInspectionResult>("/parties/gstin-lookup/", params)
        .then((res) => {
          if (!cancelled && res) {
            setInfo(res);
            onDecodedRef.current?.(res);
            if (clean.length === 15 && res.remote_result && autoAppliedRef.current !== clean) {
              autoAppliedRef.current = clean;
              onRemoteRef.current?.(res.remote_result, res);
              const label = res.remote_result.trade_name || res.remote_result.legal_name;
              if (label || res.remote_result.address) {
                toast.success(`Auto-filled GST details${label ? `: ${label}` : ""}`);
              }
            }
          }
        })
        .catch(() => {
          if (!cancelled) setInfo(null);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 240);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [clean]);

  if (clean.length < 2) return null;

  const handleRemoteVerify = async () => {
    if (clean.length !== 15) {
      toast.error("Enter the complete 15-character GSTIN first.");
      return;
    }
    setFetchingRemote(true);
    try {
      const res = await api.get<GstinInspectionResult>("/parties/gstin-lookup/", {
        gstin: clean,
        remote: "true",
      });
      setInfo(res);
      if (res.remote_result) {
        autoAppliedRef.current = clean;
        onRemoteRef.current?.(res.remote_result, res);
        toast.success(`Auto-filled details for ${res.remote_result.trade_name || res.remote_result.legal_name || clean}`);
      } else if (!res.api_configured) {
        toast.info("Offline GSTIN classification complete. Add GST_LOOKUP_API_URL & GST_LOOKUP_API_KEY in backend .env to enable live GST portal auto-fill.");
      } else if (res.remote_error) {
        toast.error(res.remote_error);
      }
    } catch (err: any) {
      toast.error(err?.message || "GST lookup failed");
    } finally {
      setFetchingRemote(false);
    }
  };

  const checksumBad = clean.length === 15 && info?.valid_checksum === false;
  const isValid15 = clean.length === 15 && info?.valid_format && info?.valid_checksum !== false;

  return (
    <div className={cn("mt-1.5 rounded-md border border-border/80 bg-muted/30 px-2.5 py-2 text-[11px] leading-relaxed", className)}>
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {loading ? <Loader2 className="size-3 animate-spin text-muted-foreground" /> : null}
          {info?.state_name ? (
            <span className="inline-flex items-center gap-1 rounded bg-primary/10 px-1.5 py-0.5 font-medium text-primary">
              {info.state_name} ({info.state_code})
            </span>
          ) : null}
          {info?.supply_label ? (
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-semibold",
                info.is_same_state === true
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : info.jurisdiction_type === "Central"
                  ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                  : "bg-sky-500/15 text-sky-700 dark:text-sky-300",
              )}
            >
              {info.supply_label}
            </span>
          ) : null}
          {isValid15 ? (
            <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400 font-medium">
              <CheckCircle2 className="size-3" /> Verified format
            </span>
          ) : checksumBad ? (
            <span className="inline-flex items-center gap-0.5 text-destructive font-medium">
              <ShieldAlert className="size-3" /> Checksum mismatch
            </span>
          ) : null}
        </div>
        {clean.length === 15 ? (
          <button
            type="button"
            disabled={fetchingRemote}
            onClick={handleRemoteVerify}
            className="inline-flex items-center gap-1 rounded border border-border bg-background px-1.5 py-0.5 text-[10px] font-medium text-foreground hover:bg-muted disabled:opacity-50"
          >
            {fetchingRemote ? <Loader2 className="size-2.5 animate-spin" /> : <Globe className="size-2.5" />}
            {info?.api_configured ? "Fetch GST portal" : "Live API"}
          </button>
        ) : null}
      </div>
      {info?.entity_type || info?.pan ? (
        <div className="mt-1 flex flex-wrap gap-x-3 text-muted-foreground">
          {info.entity_type ? <span>Entity: <strong className="text-foreground">{info.entity_type}</strong></span> : null}
          {info.pan ? <span>PAN: <span className="font-mono text-foreground">{info.pan}</span></span> : null}
          {info.jurisdiction_type ? <span>Jurisdiction: <strong className="text-foreground">{info.jurisdiction_type}</strong></span> : null}
        </div>
      ) : null}
      {info?.error && clean.length === 15 ? <p className="mt-1 text-destructive">{info.error}</p> : null}
      {info?.remote_result?.legal_name ? (
        <p className="mt-1 text-emerald-700 dark:text-emerald-300">
          Portal: <strong>{info.remote_result.legal_name}</strong>
          {info.remote_result.status ? ` (${info.remote_result.status})` : ""}
        </p>
      ) : null}
    </div>
  );
}
