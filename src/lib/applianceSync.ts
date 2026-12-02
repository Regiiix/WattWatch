import type { ApplianceRecord } from "@/types";
import { getApplianceCategory } from "./applianceCategory.ts";

export interface CloudDeviceRow {
  user_id?: string;
  appliance_id: string;
  name: string;
  category?: string | null;
  daily_hours?: number | null;
  modes?: ApplianceRecord["modes"] | null;
  signature_watts: number;
  baseline_watts: number;
  min_watts: number;
  max_watts: number;
  monthly_cap?: number | null;
  tolerance_pct?: number | null;
  calibrated_at?: string | null;
  updated_at?: string | null;
}

/**
 * Maps a PostgreSQL `public.user_devices` row into an `ApplianceRecord`.
 */
export function mapCloudDeviceRow(row: CloudDeviceRow): ApplianceRecord {
  return {
    id: row.appliance_id,
    name: row.name,
    category: row.category || undefined,
    signatureWatts: Number(row.signature_watts) || 0,
    baselineWatts: Number(row.baseline_watts) || 0,
    minWatts: Number(row.min_watts) || 0,
    maxWatts: Number(row.max_watts) || 0,
    monthlyCap: Number(row.monthly_cap) || 0,
    dailyHours: Number(row.daily_hours) || 4,
    tolerancePct: Number(row.tolerance_pct) || 0.2,
    modes: Array.isArray(row.modes) && row.modes.length > 0 ? row.modes : undefined,
    calibratedAt: row.calibrated_at || new Date().toISOString()
  };
}

/**
 * Maps an `ApplianceRecord` into a `public.user_devices` upsert payload.
 */
export function toCloudDeviceRow(userId: string, app: ApplianceRecord): CloudDeviceRow & { user_id: string; updated_at: string } {
  return {
    user_id: userId,
    appliance_id: app.id,
    name: app.name,
    category: app.category || getApplianceCategory(app.name),
    daily_hours: app.dailyHours ?? 4,
    modes: app.modes || [],
    signature_watts: app.signatureWatts,
    baseline_watts: app.baselineWatts,
    min_watts: app.minWatts || 0,
    max_watts: app.maxWatts || 0,
    monthly_cap: app.monthlyCap || 0,
    tolerance_pct: app.tolerancePct || 0.2,
    calibrated_at: app.calibratedAt || new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
}

function getCalibratedTimestampMs(calibratedAt?: string): number {
  if (!calibratedAt) return 0;
  const parsed = Date.parse(calibratedAt);
  return Number.isFinite(parsed) ? parsed : 0;
}

function mergeSingleRecord(primary: ApplianceRecord, secondary: ApplianceRecord): ApplianceRecord {
  const primaryTs = getCalibratedTimestampMs(primary.calibratedAt);
  const secondaryTs = getCalibratedTimestampMs(secondary.calibratedAt);
  const newer = secondaryTs > primaryTs ? secondary : primary;
  const older = newer === secondary ? primary : secondary;

  return {
    ...older,
    ...newer,
    category: newer.category || older.category,
    room: newer.room || older.room,
    modes: newer.modes && newer.modes.length > 0 ? newer.modes : older.modes,
    dailyHours: newer.dailyHours ?? older.dailyHours ?? 4
  };
}

/**
 * Non-destructively merges appliances from `user_settings["appliances"]` and `public.user_devices`
 * so legacy/offline-saved appliances in either store are never lost when a new appliance is saved.
 */
export function mergeCloudAppliances(
  settingsAppliances: ApplianceRecord[] | null,
  deviceRows: ApplianceRecord[],
  cachedAppliances: ApplianceRecord[] = []
): ApplianceRecord[] {
  const byId = new Map<string, ApplianceRecord>();

  // Start with device rows, then layer cached offline items if settings row is absent, then layer rich settings records.
  for (const app of deviceRows) {
    if (!app?.id) continue;
    byId.set(app.id, app);
  }

  // Only merge cached local items when settings doesn't explicitly exist yet (prevents resurrecting deleted items across devices)
  if (settingsAppliances === null && deviceRows.length === 0) {
    for (const app of cachedAppliances) {
      if (!app?.id) continue;
      byId.set(app.id, app);
    }
  } else if (settingsAppliances !== null) {
    for (const app of settingsAppliances) {
      if (!app?.id) continue;
      const existing = byId.get(app.id);
      byId.set(app.id, existing ? mergeSingleRecord(existing, app) : app);
    }
  }

  return Array.from(byId.values()).sort(
    (a, b) => getCalibratedTimestampMs(b.calibratedAt) - getCalibratedTimestampMs(a.calibratedAt)
  );
}

/**
 * Applies a single Supabase Realtime postgres_changes payload against current appliances
 * without wiping existing records missing from `user_devices`.
 */
export function applyRealtimeDeviceEvent(
  current: ApplianceRecord[],
  eventType: string,
  newRow?: Partial<CloudDeviceRow> | null,
  oldRow?: Partial<CloudDeviceRow> | null
): ApplianceRecord[] {
  if (eventType === "DELETE") {
    const deletedId = oldRow?.appliance_id;
    if (!deletedId) return current;
    return current.filter((item) => item.id !== deletedId);
  }

  if ((eventType === "INSERT" || eventType === "UPDATE") && newRow?.appliance_id) {
    const mapped = mapCloudDeviceRow(newRow as CloudDeviceRow);
    const idx = current.findIndex((item) => item.id === mapped.id);
    if (idx === -1) {
      return [mapped, ...current];
    }
    const next = [...current];
    next[idx] = mergeSingleRecord(current[idx], mapped);
    return next;
  }

  return current;
}
