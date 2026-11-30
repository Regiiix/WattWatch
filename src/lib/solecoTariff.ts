export const DEFAULT_SOLECO_FALLBACK_RATE = 17.6336;
export const DEFAULT_SOLECO_FALLBACK_PERIOD = "2026-11-01";

export type TariffSource = "soleco-auto" | "manual";

export interface SolecoTariffSnapshot {
  rate: number;
  servicePeriod: string;
  periodLabel: string;
  grid: "Mainland";
  consumerType: "RR";
  source: "live" | "fallback";
  fetchedAt: string;
}

const MONTH_SHORT_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec"
] as const;

export function formatServicePeriodLabel(servicePeriod: string): string {
  if (typeof servicePeriod !== "string") return "Latest";
  const match = servicePeriod.trim().match(/^(\d{4})-(\d{2})(?:-(\d{2}))?/);
  if (!match) return "Latest";
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return "Latest";
  }
  return `${MONTH_SHORT_NAMES[month - 1]} ${year}`;
}

export function formatExactTariffInput(rate: number): string {
  const safe =
    typeof rate === "number" && Number.isFinite(rate) && rate > 0
      ? rate
      : DEFAULT_SOLECO_FALLBACK_RATE;
  const rounded = Math.round(safe * 10000) / 10000;
  const [intPart, decPart = "0000"] = rounded.toFixed(4).split(".");
  let trimmed = decPart;
  while (trimmed.length > 2 && trimmed.endsWith("0")) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${intPart}.${trimmed}`;
}

interface RawSolecoRateRow {
  ServicePeriod?: unknown;
  TypeCaption?: unknown;
  ConsumerType?: unknown;
  RatePerKwh?: unknown;
}

export function parseSolecoMainlandResidential(
  payload: unknown
): { rate: number; servicePeriod: string } | null {
  if (!Array.isArray(payload)) return null;

  const rows = payload as RawSolecoRateRow[];
  const residentialRow =
    rows.find(
      (row) =>
        row &&
        typeof row === "object" &&
        typeof row.ConsumerType === "string" &&
        row.ConsumerType.trim().toUpperCase() === "RR"
    ) ??
    rows.find(
      (row) =>
        row &&
        typeof row === "object" &&
        typeof row.TypeCaption === "string" &&
        row.TypeCaption.trim().toUpperCase() === "RESIDENTIAL"
    );

  if (!residentialRow) return null;

  const rawRate = residentialRow.RatePerKwh;
  if (
    typeof rawRate !== "number" ||
    !Number.isFinite(rawRate) ||
    rawRate <= 1 ||
    rawRate >= 100
  ) {
    return null;
  }

  const servicePeriod =
    typeof residentialRow.ServicePeriod === "string" &&
    /^\d{4}-\d{2}/.test(residentialRow.ServicePeriod.trim())
      ? residentialRow.ServicePeriod.trim()
      : DEFAULT_SOLECO_FALLBACK_PERIOD;

  return {
    rate: Number(rawRate.toFixed(4)),
    servicePeriod
  };
}

export function getFallbackSolecoSnapshot(): SolecoTariffSnapshot {
  return {
    rate: DEFAULT_SOLECO_FALLBACK_RATE,
    servicePeriod: DEFAULT_SOLECO_FALLBACK_PERIOD,
    periodLabel: formatServicePeriodLabel(DEFAULT_SOLECO_FALLBACK_PERIOD),
    grid: "Mainland",
    consumerType: "RR",
    source: "fallback",
    fetchedAt: new Date().toISOString()
  };
}
