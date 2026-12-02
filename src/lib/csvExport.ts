import type { ApplianceRecord, OfflineLogEntry, UsageSession } from "../types/index.ts";
import { getEffectiveMonthlyCost, getEffectiveMonthlyKwh } from "./calculations.ts";
import { DEFAULT_SOLECO_FALLBACK_RATE } from "./solecoTariff.ts";

/**
 * Escapes a single CSV value per RFC 4180 while neutralizing spreadsheet
 * formula injection (=, +, -, @, tab, CR) for non-numeric cells.
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "";
  }

  let str = String(value).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  if (/^[\t ]*[=+\-@]/.test(str) || str.startsWith("\t")) {
    str = `'${str}`;
  }

  if (/[,"\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsvDocument(headers: string[], rows: unknown[][]): string {
  const headerLine = headers.map((h) => escapeCsvCell(h)).join(",");
  const dataLines = rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(","));
  return `\uFEFF${[headerLine, ...dataLines].join("\r\n")}`;
}

export function buildAppliancesCsv(appliances: ApplianceRecord[], rate: number): string {
  const safeRate = Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_SOLECO_FALLBACK_RATE;
  const headers = [
    "Name",
    "Room",
    "Category",
    "Watts (W)",
    "Daily Hours",
    "Est. Daily Cost (PHP)",
    "Est. Monthly kWh",
    "Est. Monthly Cost (PHP)",
    "Saved Date"
  ];

  const rows = appliances.map((app) => {
    const monthlyKwh = getEffectiveMonthlyKwh(app);
    const monthlyCost = getEffectiveMonthlyCost(app, safeRate);
    const dailyCost = monthlyCost / 30;
    return [
      app.name,
      app.room || "",
      app.category || "general",
      Number((app.signatureWatts || 0).toFixed(1)),
      Number((app.dailyHours ?? 4).toFixed(2)),
      Number(dailyCost.toFixed(2)),
      Number(monthlyKwh.toFixed(2)),
      Number(monthlyCost.toFixed(2)),
      app.calibratedAt ? app.calibratedAt.slice(0, 10) : ""
    ];
  });

  return toCsvDocument(headers, rows);
}

export function buildUsageSessionsCsv(sessions: UsageSession[]): string {
  const headers = [
    "Appliance",
    "Mode",
    "Started At",
    "Ended At",
    "Duration (min)",
    "Energy (kWh)",
    "Cost (PHP)",
    "Avg Watts (W)",
    "Peak Watts (W)"
  ];

  const rows = sessions.map((s) => {
    const startMs = Date.parse(s.startedAt);
    const endIso = s.endedAt || s.lastSeenAt || s.startedAt;
    const endMs = Date.parse(endIso);
    const durationMin =
      Number.isFinite(startMs) && Number.isFinite(endMs)
        ? Math.max(0, (endMs - startMs) / 60_000)
        : 0;
    const modeLabel = s.disaggregationMethod === "manual_lock" ? "Manual Lock" : "Auto Detect";

    return [
      s.applianceName || "Appliance Run",
      modeLabel,
      s.startedAt || "",
      endIso || "",
      Number(durationMin.toFixed(1)),
      Number((Number(s.usageKwh) || 0).toFixed(4)),
      Number((Number(s.cost) || 0).toFixed(2)),
      Number((Number(s.avgWatts) || 0).toFixed(1)),
      Number((Number(s.peakWatts) || 0).toFixed(1))
    ];
  });

  return toCsvDocument(headers, rows);
}

export function buildOfflineLogsCsv(logs: OfflineLogEntry[]): string {
  const headers = [
    "Reconnected At",
    "Outage Duration (sec)",
    "Start Energy (kWh)",
    "End Energy (kWh)",
    "Delta Energy (kWh)",
    "Estimated Cost (PHP)"
  ];

  const rows = logs.map((entry) => [
    entry.reconnectedAt || "",
    Math.max(0, Math.round(Number(entry.durationSec) || 0)),
    Number((Number(entry.startEnergy) || 0).toFixed(3)),
    Number((Number(entry.endEnergy) || 0).toFixed(3)),
    Number((Number(entry.deltaKwh) || 0).toFixed(3)),
    Number((Number(entry.estimatedCost) || 0).toFixed(2))
  ]);

  return toCsvDocument(headers, rows);
}

export function triggerCsvDownload(csvContent: string, filename: string): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const safeName = filename.replace(/[^a-zA-Z0-9._-]+/g, "-");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = safeName;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
