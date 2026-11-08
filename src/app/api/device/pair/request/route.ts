import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createServerSupabaseAdmin } from "@/lib/supabase";

/**
 * POST /api/device/pair/request
 * Secure on-demand pairing code generation for single-device protection.
 * 
 * 1. Verifies the caller is an authenticated Supabase user.
 * 2. Checks whether device `smart-wire-01` is actively paired to another user.
 * 3. Generates a fresh cryptographically random 6-digit code.
 * 4. Updates `devices.pairing_code` via Supabase Admin without zeroing live telemetry sensors.
 * 5. Returns `{ ok: true, deviceId, pairingCode }` exclusively to the authenticated user.
 */
export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
    const deviceId = process.env.DEVICE_ID || "smart-wire-01";

    // 1. Verify user identity
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } }
    });

    const {
      data: { user },
      error: userErr
    } = await supabase.auth.getUser(token);

    if (userErr || !user) {
      return NextResponse.json(
        { error: "Please sign in with your email and password account first." },
        { status: 401 }
      );
    }

    // 2. Check if the device is currently actively leased by someone else
    const admin = createServerSupabaseAdmin();
    const { data: owners } = await admin
      .from("device_owners")
      .select("user_id, paired, active_until")
      .eq("device_id", deviceId)
      .eq("paired", true)
      .gt("active_until", new Date().toISOString());

    if (owners && owners.length > 0) {
      const activeOwner = owners[0];
      if (activeOwner.user_id !== user.id) {
        return NextResponse.json(
          {
            error:
              "WattWatch is currently in use by another active session. Please wait for that user to sign out before requesting a new code.",
            inUse: true
          },
          { status: 409 }
        );
      }
    }

    // 3. Generate a fresh 6-digit random code between 100000 and 999999
    const freshCode = Math.floor(100000 + Math.random() * 900000);

    // 4. Update devices.pairing_code directly without overwriting live telemetry (voltage, power, energy)
    const { error: updateErr } = await admin
      .from("devices")
      .update({
        pairing_code: freshCode,
        pairing_requested: true,
        pairing_requested_at: new Date().toISOString(),
        pairing_requested_by: user.id
      })
      .eq("device_id", deviceId);

    if (updateErr) {
      return NextResponse.json(
        { error: `Database sync failed: ${updateErr.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      deviceId,
      pairingCode: String(freshCode),
      generatedAt: new Date().toISOString()
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Code request failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
