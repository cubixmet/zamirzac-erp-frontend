import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Loader2, Save, Unlock } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useCan } from "@/lib/access";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export interface FiscalYearSummary {
  id: number;
  code: string;
  name?: string;
  start_date: string;
  end_date: string;
  is_closed: boolean;
}

export interface AccountingPeriodSummary {
  id: number;
  name: string;
  fiscal_year: number;
  fiscal_year_code?: string;
  start_date: string;
  end_date: string;
  is_locked: boolean;
}

export function parseFiscalLockError(err: any): { isFiscalError: boolean; message: string } {
  const msg = String(err?.message || err?.detail || err || "").trim();
  const lower = msg.toLowerCase();
  const isFiscalError =
    (lower.includes("fiscal year") && lower.includes("closed")) ||
    (lower.includes("accounting period") && lower.includes("locked"));
  return { isFiscalError, message: msg };
}

export function useFiscalLockCheck(targetDate: string, enabled = true) {
  const canManageAccounting = useCan("Edit", "Accounting");
  const [fiscalYears, setFiscalYears] = useState<FiscalYearSummary[]>([]);
  const [periods, setPeriods] = useState<AccountingPeriodSummary[]>([]);
  const [reopening, setReopening] = useState(false);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    try {
      const [fyRes, pRes] = await Promise.all([
        api.get<any>("/finance/fiscal-years/?page_size=50").catch(() => []),
        api.get<any>("/finance/periods/?page_size=200").catch(() => []),
      ]);
      setFiscalYears(Array.isArray(fyRes) ? fyRes : (fyRes?.results ?? []));
      setPeriods(Array.isArray(pRes) ? pRes : (pRes?.results ?? []));
    } catch {
      // Users without Accounting view permissions still rely on save-time recovery.
    }
  }, [enabled]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const { closedFy, lockedPeriod } = useMemo(() => {
    if (!enabled || !targetDate) {
      return { closedFy: null as FiscalYearSummary | null, lockedPeriod: null as AccountingPeriodSummary | null };
    }
    const fy =
      fiscalYears.find(
        (f) => f.is_closed && f.start_date <= targetDate && targetDate <= f.end_date,
      ) ?? null;
    const period =
      periods.find(
        (p) => p.is_locked && p.start_date <= targetDate && targetDate <= p.end_date,
      ) ?? null;
    return { closedFy: fy, lockedPeriod: period };
  }, [enabled, targetDate, fiscalYears, periods]);

  const reopenAndUnlock = useCallback(async (): Promise<boolean> => {
    setReopening(true);
    try {
      let targetFy = closedFy;
      let targetPeriod = lockedPeriod;

      // Refresh if triggered from a save error before state synced
      if (!targetFy && !targetPeriod && targetDate) {
        const [fyRes, pRes] = await Promise.all([
          api.get<any>("/finance/fiscal-years/?page_size=50"),
          api.get<any>("/finance/periods/?page_size=200"),
        ]);
        const fyList: FiscalYearSummary[] = Array.isArray(fyRes) ? fyRes : (fyRes?.results ?? []);
        const pList: AccountingPeriodSummary[] = Array.isArray(pRes) ? pRes : (pRes?.results ?? []);
        targetFy = fyList.find((f) => f.is_closed && f.start_date <= targetDate && targetDate <= f.end_date) ?? null;
        targetPeriod = pList.find((p) => p.is_locked && p.start_date <= targetDate && targetDate <= p.end_date) ?? null;
      }

      if (targetFy?.is_closed) {
        await api.post(`/finance/fiscal-years/${targetFy.id}/reopen/`, {});
      }
      if (targetPeriod?.is_locked) {
        await api.post(`/finance/periods/${targetPeriod.id}/unlock/`, {});
      }
      if (!targetFy && !targetPeriod) {
        toast.error("Could not find a matching closed fiscal year or locked period to reopen.");
        return false;
      }
      toast.success(
        targetFy && targetPeriod
          ? `Reopened ${targetFy.code} and unlocked period ${targetPeriod.name}.`
          : targetFy
          ? `Reopened fiscal year ${targetFy.code}.`
          : `Unlocked period ${targetPeriod!.name}.`,
      );
      await refresh();
      return true;
    } catch (err: any) {
      toast.error(err?.message || "Failed to reopen fiscal year / unlock period.");
      return false;
    } finally {
      setReopening(false);
    }
  }, [closedFy, lockedPeriod, targetDate, refresh]);

  return {
    closedFy,
    lockedPeriod,
    isBlocked: Boolean(closedFy || lockedPeriod),
    canManageAccounting,
    reopening,
    reopenAndUnlock,
    refresh,
  };
}

export function FiscalLockBanner({
  targetDate,
  closedFy,
  lockedPeriod,
  canManageAccounting,
  reopening,
  onReopen,
}: {
  targetDate: string;
  closedFy: FiscalYearSummary | null;
  lockedPeriod: AccountingPeriodSummary | null;
  canManageAccounting: boolean;
  reopening: boolean;
  onReopen: () => void | Promise<unknown>;
}) {
  if (!closedFy && !lockedPeriod) return null;

  const subject = closedFy
    ? `Fiscal year ${closedFy.code} (${closedFy.start_date} to ${closedFy.end_date}) is Closed`
    : `Accounting period ${lockedPeriod!.name} is Locked`;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm">
      <div className="flex min-w-0 items-start gap-2.5">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
        <div className="min-w-0">
          <p className="font-semibold text-destructive">{subject}</p>
          <p className="text-xs text-foreground/80">
            Posting to {targetDate} will be rejected until reopened, or you can save as Draft without losing your entries.
          </p>
        </div>
      </div>
      {canManageAccounting ? (
        <Button
          type="button"
          size="sm"
          variant="destructive"
          disabled={reopening}
          onClick={() => void onReopen()}
        >
          {reopening ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : <Unlock className="mr-1.5 size-3.5" />}
          {closedFy ? `Reopen ${closedFy.code} Now` : `Unlock ${lockedPeriod?.name}`}
        </Button>
      ) : null}
    </div>
  );
}

export function FiscalRecoveryDialog({
  open,
  onOpenChange,
  errorMessage,
  canManageAccounting,
  reopening,
  onReopenAndRetry,
  onSaveDraft,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  errorMessage: string;
  canManageAccounting: boolean;
  reopening: boolean;
  onReopenAndRetry: () => void | Promise<void>;
  onSaveDraft?: (() => void | Promise<void>) | undefined;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <AlertTriangle className="size-5" /> Fiscal Period Closed
          </DialogTitle>
          <DialogDescription className="pt-1 text-foreground/90">
            {errorMessage}
          </DialogDescription>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">
          Your entered details are still safe on this screen. You can reopen the closed period right here and retry immediately, or save as a Draft first.
        </p>
        <DialogFooter className="flex-wrap gap-2 sm:justify-end">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={reopening}>
            Back to Edit
          </Button>
          {onSaveDraft ? (
            <Button
              type="button"
              variant="secondary"
              disabled={reopening}
              onClick={async () => {
                onOpenChange(false);
                await onSaveDraft();
              }}
            >
              <Save className="mr-1.5 size-4" /> Save as Draft
            </Button>
          ) : null}
          {canManageAccounting ? (
            <Button
              type="button"
              disabled={reopening}
              onClick={() => void onReopenAndRetry()}
            >
              {reopening ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <Unlock className="mr-1.5 size-4" />}
              Reopen &amp; Post Now
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
