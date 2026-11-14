import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseAnon } from "@/lib/supabase";

/**
 * POST /api/device/ingest
 * Permanent-key telemetry ingestion endpoint for the WattWatch ESP32 smart meter.
 * Eliminates 1-hour token expiration: authenticates using permanent DEVICE_API_KEY
 * via SECURITY DEFINER RPC `ingest_device_telemetry` and returns active lease state.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      deviceId = "smart-wire-01",
      deviceKey,
      voltage = 0,
      current = 0,
      power = 0,
      energy = 0,
      frequency = 60,
      pf = 0,
      pairingCode = 100000,
      updatedAt = Date.now(),
      timestampSource = "ntp"
    } = body || {};

    if (!deviceKey || typeof deviceKey !== "string") {
      return NextResponse.json(
        { error: "Missing permanent deviceKey" },
        { status: 401 }
      );
    }

    const supabase = createServerSupabaseAnon();
    const { data, error } = await supabase.rpc("ingest_device_telemetry", {
      p_device_id: String(deviceId),
      p_device_key: String(deviceKey),
      p_voltage: Number(voltage) || 0,
      p_current: Number(current) || 0,
      p_power: Number(power) || 0,
      p_energy: Number(energy) || 0,
      p_pairing_code: Number(pairingCode) || 100000,
      p_frequency: Number(frequency) || 60,
      p_pf: Number(pf) || 0,
      p_updated_at_ms: Number(updatedAt) || Date.now(),
      p_timestamp_source: String(timestampSource || "ntp")
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }

    return NextResponse.json(data || { ok: true, hasPairedUser: false });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Telemetry ingest failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
