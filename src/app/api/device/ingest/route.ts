import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseAnon } from "@/lib/supabase";
import { checkRateLimit, extractClientIp } from "@/lib/rateLimit";

/**
 * POST /api/device/ingest
 * Permanent-key telemetry ingestion endpoint for the WattWatch ESP32 smart meter.
 * Eliminates 1-hour token expiration: authenticates using permanent DEVICE_API_KEY
 * via SECURITY DEFINER RPC `ingest_device_telemetry` and returns active lease state.
 */
export async function POST(req: NextRequest) {
  try {
    const clientIp = extractClientIp(req);
    const limit = checkRateLimit(`ingest:${clientIp}`, 120, 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many telemetry requests. Please slow down." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
      );
    }

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON telemetry payload" },
        { status: 400 }
      );
    }

    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
      return NextResponse.json(
        { error: "Invalid JSON telemetry payload" },
        { status: 400 }
      );
    }

    const body = rawBody as Record<string, unknown>;
    const {
      deviceId = "smart-wire-01",
      deviceKey,
      voltage = 0,
      current = 0,
      power = 0,
      energy = 0,
      frequency = 60,
      pf = 0,
      pairingCode,
      updatedAt,
      timestampSource = "ntp"
    } = body;

    if (!deviceKey || typeof deviceKey !== "string") {
      return NextResponse.json(
        { error: "Missing permanent deviceKey" },
        { status: 401 }
      );
    }

    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
      return NextResponse.json(
        { error: "Telemetry backend is not configured" },
        { status: 503 }
      );
    }

    const parsedFreq = Number(frequency);
    const safeFrequency = Number.isFinite(parsedFreq) && parsedFreq >= 0 ? parsedFreq : 60;
    const parsedUpdatedAt = Number(updatedAt);
    const safeUpdatedAtMs =
      Number.isFinite(parsedUpdatedAt) && parsedUpdatedAt > 0
        ? Math.trunc(parsedUpdatedAt)
        : Date.now();
    const parsedCode = pairingCode !== undefined && pairingCode !== null ? Number(pairingCode) : NaN;
    const safePairingCode =
      Number.isInteger(parsedCode) && parsedCode >= 100000 && parsedCode <= 999999
        ? parsedCode
        : null;

    const supabase = createServerSupabaseAnon();
    const { data, error } = await supabase.rpc("ingest_device_telemetry", {
      p_device_id: String(deviceId),
      p_device_key: String(deviceKey),
      p_voltage: Math.max(0, Number(voltage) || 0),
      p_current: Math.max(0, Number(current) || 0),
      p_power: Math.max(0, Number(power) || 0),
      p_energy: Math.max(0, Number(energy) || 0),
      p_pairing_code: safePairingCode,
      p_frequency: safeFrequency,
      p_pf: Math.max(0, Number(pf) || 0),
      p_updated_at_ms: safeUpdatedAtMs,
      p_timestamp_source: String(timestampSource || "ntp")
    });

    if (error) {
      const isUnauthorized = /unauthorized device key/i.test(error.message || "");
      return NextResponse.json(
        { error: isUnauthorized ? "Unauthorized device credentials" : "Telemetry ingest failed" },
        { status: isUnauthorized ? 403 : 500 }
      );
    }

    return NextResponse.json(data || { ok: true, hasPairedUser: false });
  } catch {
    return NextResponse.json({ error: "Telemetry ingest failed" }, { status: 500 });
  }
}
