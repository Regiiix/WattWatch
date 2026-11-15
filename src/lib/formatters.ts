/**
 * WattWatch Number, Currency & Semantic Tier Formatters
 */

const phpFormatter = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

/**
 * Formats a numeric value into Philippine Peso string: "₱123.45"
 */
export function formatPhp(amount: number): string {
  if (!Number.isFinite(amount)) return "₱0.00";
  return phpFormatter.format(amount);
}

/**
 * Formats energy into kilowatt-hours string: "1.234 kWh"
 */
export function formatKwh(kwh: number, decimals = 3): string {
  if (!Number.isFinite(kwh)) return `0.${"0".repeat(decimals)} kWh`;
  return `${kwh.toFixed(decimals)} kWh`;
}

/**
 * Formats power into watts string: "120.5 W"
 */
export function formatWatts(watts: number, decimals = 1): string {
  if (!Number.isFinite(watts)) return `0.${"0".repeat(decimals)} W`;
  return `${watts.toFixed(decimals)} W`;
}

/**
 * Formats voltage: "229.8 V"
 */
export function formatVolts(volts: number, decimals = 1): string {
  if (!Number.isFinite(volts)) return "0.0 V";
  return `${volts.toFixed(decimals)} V`;
}

/**
 * Formats current: "0.450 A"
 */
export function formatAmperes(amperes: number, decimals = 3): string {
  if (!Number.isFinite(amperes)) return "0.000 A";
  return `${amperes.toFixed(decimals)} A`;
}

export const MIN_DAILY_RUNTIME_HOURS = 1 / 60;
export const MAX_DAILY_RUNTIME_HOURS = 24;

/**
 * Clamps and preserves minute-level precision (4 decimal places) for fractional hours.
 */
export function roundDailyHours(hours: number, minHours = MIN_DAILY_RUNTIME_HOURS): number {
  if (!Number.isFinite(hours) || Number.isNaN(hours)) return 4;
  const clamped = Math.min(MAX_DAILY_RUNTIME_HOURS, Math.max(minHours, hours));
  return Math.round(clamped * 10000) / 10000;
}

/**
 * Formats a fractional daily-hours value into clean human-readable minutes/hours:
 * e.g. 5/60 -> "5m", 0.25 -> "15m", 1.5 -> "1h 30m", 8 -> "8h".
 */
export function formatDailyRuntime(hours: number): string {
  if (!Number.isFinite(hours) || hours <= 0) return "0m";
  const totalMinutes = Math.round(hours * 60);
  if (totalMinutes <= 0) return "0m";
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const wholeHours = Math.floor(totalMinutes / 60);
  const remMins = totalMinutes % 60;
  return remMins === 0 ? `${wholeHours}h` : `${wholeHours}h ${remMins}m`;
}

export interface SeverityTier {
  color: string;
  textClass: string;
  badgeClass: string;
  boxClass: string;
  label: string;
}

/**
 * Semantic load severity so Green is reserved for low/eco loads (<150W)
 * while moderate, heavy, and critical power draws use Blue, Amber, and Red.
 */
export function getLoadSeverity(watts: number): SeverityTier {
  if (!Number.isFinite(watts) || watts <= 0.5) {
    return {
      color: "#71717A",
      textClass: "text-[var(--text-muted)]",
      badgeClass: "bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)]",
      boxClass: "bg-[var(--surface)] border-[var(--border)]",
      label: "Idle (0 W)"
    };
  }
  if (watts < 150) {
    return {
      color: "#10B981",
      textClass: "text-emerald-400",
      badgeClass: "bg-emerald-950/40 text-emerald-400 border-emerald-800/60",
      boxClass: "bg-emerald-950/20 border-emerald-800/40",
      label: "Low / Eco Draw"
    };
  }
  if (watts <= 600) {
    return {
      color: "#3B82F6",
      textClass: "text-blue-400",
      badgeClass: "bg-blue-950/40 text-blue-400 border-blue-800/60",
      boxClass: "bg-blue-950/20 border-blue-800/40",
      label: "Moderate Load"
    };
  }
  if (watts <= 1000) {
    return {
      color: "#F59E0B",
      textClass: "text-amber-400",
      badgeClass: "bg-amber-950/40 text-amber-400 border-amber-800/60",
      boxClass: "bg-amber-950/20 border-amber-800/40",
      label: "Heavy Load"
    };
  }
  return {
    color: "#EF4444",
    textClass: "text-red-400",
    badgeClass: "bg-red-950/40 text-red-400 border-red-800/60",
    boxClass: "bg-red-950/20 border-red-800/40",
    label: "High Power Draw"
  };
}

/**
 * Semantic monthly cost severity so high monthly bills are never colored "safe green".
 */
export function getMonthlyCostSeverity(monthlyPhp: number): SeverityTier {
  if (!Number.isFinite(monthlyPhp) || monthlyPhp <= 0) {
    return {
      color: "#71717A",
      textClass: "text-[var(--text-muted)]",
      badgeClass: "bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)]",
      boxClass: "bg-[var(--surface)] border-[var(--border)]",
      label: "₱0 / mo"
    };
  }
  if (monthlyPhp < 250) {
    return {
      color: "#10B981",
      textClass: "text-emerald-400",
      badgeClass: "bg-emerald-950/40 text-emerald-400 border-emerald-800/60",
      boxClass: "bg-emerald-950/20 border-emerald-800/40",
      label: "Low Impact"
    };
  }
  if (monthlyPhp <= 800) {
    return {
      color: "#3B82F6",
      textClass: "text-blue-400",
      badgeClass: "bg-blue-950/40 text-blue-400 border-blue-800/60",
      boxClass: "bg-blue-950/20 border-blue-800/40",
      label: "Moderate Cost"
    };
  }
  if (monthlyPhp <= 1500) {
    return {
      color: "#F59E0B",
      textClass: "text-amber-400",
      badgeClass: "bg-amber-950/40 text-amber-400 border-amber-800/60",
      boxClass: "bg-amber-950/20 border-amber-800/40",
      label: "High Bill Impact"
    };
  }
  return {
    color: "#EF4444",
    textClass: "text-red-400",
    badgeClass: "bg-red-950/40 text-red-400 border-red-800/60",
    boxClass: "bg-red-950/20 border-red-800/40",
    label: "Major Bill Driver"
  };
}
