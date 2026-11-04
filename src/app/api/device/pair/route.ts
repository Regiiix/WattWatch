import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

/**
 * POST /api/device/pair
 * Establishes an active 24-hour ownership lease in `public.device_owners` for the authenticated user.
 * Supports direct 1-click device connection and unlocks live Supabase telemetry under RLS.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { deviceId = "smart-wire-01", pairingCode } = body;

    // Validate pairingCode format first if provided
    if (pairingCode !== undefined) {
      const numericCode = Number(pairingCode);
      if (!Number.isInteger(numericCode) || numericCode < 100000 || numericCode > 999999) {
        return NextResponse.json(
          { error: "That pairing code is invalid or expired." },
          { status: 400 }
        );
      }
    }

    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();

    if (!token) {
      return NextResponse.json(
        { error: "Please sign in with your email and password account first." },
        { status: 401 }
      );
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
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

    // 1. Check if the device is currently actively leased by ANOTHER user
    const { data: activeOwners } = await supabase
      .from("device_owners")
      .select("user_id, paired, active_until")
      .eq("device_id", deviceId)
      .eq("paired", true)
      .gt("active_until", new Date().toISOString());

    if (activeOwners && activeOwners.length > 0) {
      const activeOwner = activeOwners[0];
      if (activeOwner.user_id !== user.id) {
        return NextResponse.json(
          {
            error:
              "WattWatch is currently in use by another active session. Please wait for that user to sign out first.",
            inUse: true
          },
          { status: 409 }
        );
      }
    }

    // 2. Optional legacy RPC verification if a 6-digit code was supplied
    if (pairingCode && /^\d{6}$/.test(String(pairingCode))) {
      const numericCode = Number(pairingCode);
      const { data: rpcData, error: rpcErr } = await supabase.rpc("pair_device", {
        p_device_id: String(deviceId),
        p_pairing_code: numericCode
      });
      if (!rpcErr && rpcData?.paired) {
        return NextResponse.json(rpcData);
      }
    }

    // 3. Upsert the 24-hour active lease in public.device_owners directly under RLS
    const next24h = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const { error: upsertErr } = await supabase
      .from("device_owners")
      .upsert(
        {
          device_id: deviceId,
          user_id: user.id,
          paired: true,
          pairing_code: 100000,
          paired_at: new Date().toISOString(),
          active_until: next24h
        },
        { onConflict: "device_id,user_id" }
      );

    if (upsertErr) {
      return NextResponse.json(
        { error: `Lease activation failed: ${upsertErr.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({
      paired: true,
      deviceId,
      activeUntil: next24h
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Pairing failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
