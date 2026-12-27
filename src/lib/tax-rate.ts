import { company } from "@/config/company";

/** GST rate as a number. A real 0% stays 0; only a missing value falls back to the default. */
export function parseTaxRate(value: unknown, fallback = 18): number {
  if (value === null || value === undefined || value === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** Rate for anything we sell: always 0 when the business has no GST registration. */
export const salesTaxRate = (value: unknown): number => (company.gstRegistered ? parseTaxRate(value) : 0);
