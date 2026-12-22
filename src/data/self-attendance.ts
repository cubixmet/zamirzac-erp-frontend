// Employee self-attendance, office geofences and appeals (mock). No real GPS or camera is used.
import { useSyncExternalStore } from "react";
import { dayOffset } from "./finance";
import { currentUser } from "@/lib/user";

export type Office = { id: string; name: string; address: string; city?: string; lat: number; lng: number; radius: number; active: boolean };
export type LocStatus = "Verified" | "Not verified";
export type SelfRecord = {
  id: string; emp: string; date: string; iso: string; checkIn: string; checkOut: string;
  autoClockedOut?: boolean; otCheckIn?: string; otCheckOut?: string; otHours?: number;
  place: string; loc: LocStatus; status: "Present" | "Late" | "Half day" | "Absent" | "Leave" | "Appeal pending" | "Appeal approved" | "Appeal rejected";
  selfie?: string | null | undefined;
};
export type Appeal = {
  id: string; emp: string; dept: string; date: string; iso: string; time: string; type: "Check-in" | "Check-out";
  place: string; coords: string; distance: string; reason: string; message: string; status: "Pending" | "Approved" | "Rejected";
  reviewer?: string | undefined; note?: string | undefined; selfie?: string | null | undefined; selfieHue: number;
};

function store<T>(initial: T) {
  let v = initial; const subs = new Set<() => void>();
  const s = {
    get: () => v,
    set: (n: T | ((p: T) => T)) => { v = typeof n === "function" ? (n as (p: T) => T)(v) : n; subs.forEach((f) => f()); },
    sub: (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; },
  };
  return s;
}
export const useStoreValue = <T,>(s: { get: () => T; sub: (f: () => void) => () => void }) => useSyncExternalStore(s.sub, s.get, s.get);

export const officesStore = store<Office[]>([]);

export const selfHistoryStore = store<SelfRecord[]>([]);

export const appealsStore = store<Appeal[]>([]);

/** Return true only when running on a genuine mobile/tablet OS + touch device (rejecting Desktop/Laptop systems). */
export function isMobileAttendanceDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  const uaData = (navigator as Navigator & { userAgentData?: { mobile?: boolean; platform?: string } }).userAgentData;
  const chPlatform = (uaData?.platform || "").toLowerCase();
  const navPlatform = (navigator.platform || "").toLowerCase();

  // Reject explicit desktop/laptop operating systems even when viewport or UA is partially emulated.
  if (
    chPlatform === "windows" ||
    chPlatform === "macos" ||
    chPlatform === "mac os x" ||
    chPlatform === "chrome os" ||
    chPlatform === "chromium os" ||
    /^win/i.test(navPlatform) ||
    /^mac/i.test(navPlatform) ||
    /linux x86_64/i.test(navPlatform)
  ) {
    return false;
  }

  const hasMobileUa = /android|iphone|ipad|ipod|mobile|blackberry|iemobile|opera mini/i.test(ua);
  if (!hasMobileUa && uaData?.mobile !== true) {
    return false;
  }

  const hasTouch = (navigator.maxTouchPoints ?? 0) > 0;
  const hasCoarsePointer =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(pointer: coarse)").matches
      : true;
  return hasTouch || hasCoarsePointer;
}

