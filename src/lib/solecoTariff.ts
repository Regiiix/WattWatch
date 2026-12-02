export const DEFAULT_SOLECO_FALLBACK_RATE = 17.6336;
export const DEFAULT_SOLECO_FALLBACK_PERIOD = "2026-11-01";

export type TariffSource = "soleco-auto" | "manual";
export type SolecoConsumerType = "RR" | "CL" | "PL" | "SL" | "IH";

export interface SolecoRateEntry {
  consumerType: SolecoConsumerType;
  label: string;
  rate: number;
  servicePeriod: string;
}

const SOLECO_LABELS: Record<SolecoConsumerType, string> = {
  RR: "Residential",
  CL: "Commercial",
  PL: "Public Building",
  SL: "Street Lights",
  IH: "Industrial"
};

export const DEFAULT_SOLECO_FALLBACK_RATES: SolecoRateEntry[] = [
  { consumerType: "RR", label: "Residential", rate: 17.6336, servicePeriod: DEFAULT_SOLECO_FALLBACK_PERIOD },
  { consumerType: "CL", label: "Commercial", rate: 16.3209, servicePeriod: DEFAULT_SOLECO_FALLBACK_PERIOD },
  { consumerType: "PL", label: "Public Building", rate: 16.3209, servicePeriod: DEFAULT_SOLECO_FALLBACK_PERIOD },
  { consumerType: "SL", label: "Street Lights", rate: 16.3209, servicePeriod: DEFAULT_SOLECO_FALLBACK_PERIOD },
  { consumerType: "IH", label: "Industrial", rate: 13.1245, servicePeriod: DEFAULT_SOLECO_FALLBACK_PERIOD }
];

export function sanitizeSolecoConsumerType(value: unknown): SolecoConsumerType {
  if (typeof value === "string") {
    const upper = value.trim().toUpperCase();
    if (upper === "RR" || upper === "CL" || upper === "PL" || upper === "SL" || upper === "IH") {
      return upper;
    }
  }
  return "RR";
}

export function getSolecoRateLabel(consumerType: SolecoConsumerType): string {
  return SOLECO_LABELS[consumerType] ?? "Residential";
}

export interface SolecoTariffSnapshot {
  rate: number;
  servicePeriod: string;
  periodLabel: string;
  grid: "Mainland";
  consumerType: SolecoConsumerType;
  source: "live" | "fallback";
  fetchedAt: string;
  rates?: SolecoRateEntry[];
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

export function parseSolecoMainlandRates(payload: unknown): SolecoRateEntry[] {
  if (!Array.isArray(payload)) return [];

  const rows = payload as RawSolecoRateRow[];
  const byType = new Map<SolecoConsumerType, SolecoRateEntry>();

  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const rawCode =
      typeof row.ConsumerType === "string"
        ? row.ConsumerType.trim().toUpperCase()
        : "";
    let consumerType: SolecoConsumerType | null = null;
    if (
      rawCode === "RR" ||
      rawCode === "CL" ||
      rawCode === "PL" ||
      rawCode === "SL" ||
      rawCode === "IH"
    ) {
      consumerType = rawCode;
    } else if (typeof row.TypeCaption === "string") {
      const cap = row.TypeCaption.trim().toUpperCase();
      if (cap === "RESIDENTIAL") consumerType = "RR";
      else if (cap === "COMMERCIAL") consumerType = "CL";
      else if (cap.includes("PUBLIC")) consumerType = "PL";
      else if (cap.includes("STREET")) consumerType = "SL";
      else if (cap === "INDUSTRIAL") consumerType = "IH";
    }
    if (!consumerType) continue;

    const rawRate = row.RatePerKwh;
    if (typeof rawRate !== "number" || !Number.isFinite(rawRate) || rawRate <= 1 || rawRate >= 100) {
      continue;
    }

    const servicePeriod =
      typeof row.ServicePeriod === "string" &&
      /^\d{4}-\d{2}/.test(row.ServicePeriod.trim())
        ? row.ServicePeriod.trim()
        : DEFAULT_SOLECO_FALLBACK_PERIOD;

    byType.set(consumerType, {
      consumerType,
      label: getSolecoRateLabel(consumerType),
      rate: Number(rawRate.toFixed(4)),
      servicePeriod
    });
  }

  const order: SolecoConsumerType[] = ["RR", "CL", "PL", "SL", "IH"];
  return order
    .map((type) => byType.get(type))
    .filter((entry): entry is SolecoRateEntry => Boolean(entry));
}

export function getSolecoRateForConsumerType(
  snapshot: SolecoTariffSnapshot | undefined,
  consumerType: SolecoConsumerType
): { rate: number; label: string; periodLabel: string } {
  const safeType = sanitizeSolecoConsumerType(consumerType);
  const entry =
    snapshot?.rates?.find((r) => r.consumerType === safeType) ??
    DEFAULT_SOLECO_FALLBACK_RATES.find((r) => r.consumerType === safeType);

  if (safeType === "RR" && snapshot && Number.isFinite(snapshot.rate) && snapshot.rate > 0) {
    return {
      rate: snapshot.rate,
      label: getSolecoRateLabel("RR"),
      periodLabel: snapshot.periodLabel || formatServicePeriodLabel(snapshot.servicePeriod)
    };
  }

  return {
    rate: entry?.rate ?? DEFAULT_SOLECO_FALLBACK_RATE,
    label: entry?.label ?? getSolecoRateLabel(safeType),
    periodLabel: formatServicePeriodLabel(entry?.servicePeriod ?? snapshot?.servicePeriod ?? DEFAULT_SOLECO_FALLBACK_PERIOD)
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
    fetchedAt: new Date().toISOString(),
    rates: DEFAULT_SOLECO_FALLBACK_RATES
  };
}
