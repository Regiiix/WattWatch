import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const HEARTBEAT_FRESHNESS_WINDOW_MS = 6000; // 6 seconds high-responsiveness gate for live hardware presence

/**
 * GET /api/device/pair
 * Live hardware presence probe for the PairModal.
 * Checks whether the physical ESP32 smart plug is plugged in, connected to Wi-Fi,
 * and actively transmitting telemetry within the last 6 seconds.
 */
export async function GET(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();

    if (!token) {
      return NextResponse.json(
        { error: "Please sign in with your email and password account first." },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(req.url);
    const deviceId = searchParams.get("deviceId") || "smart-wire-01";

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

    // 1. Check whether user already has a confirmed active lease (valid for > 60s)
    const { data: userLease } = await supabase
      .from("device_owners")
      .select("paired, active_until")
      .eq("device_id", deviceId)
      .eq("user_id", user.id)
      .maybeSingle();

    const hasConfirmedLease =
      userLease?.paired === true &&
      !!userLease?.active_until &&
      new Date(userLease.active_until).getTime() > Date.now() + 60000;

    // 2. If user is not yet paired, grant a momentary presence probe window (3 seconds) under RLS
    if (!hasConfirmedLease) {
      await supabase
        .from("device_owners")
        .upsert(
          {
            device_id: deviceId,
            user_id: user.id,
            paired: true,
            pairing_code: 100000,
            paired_at: new Date().toISOString(),
            active_until: new Date(Date.now() + 3000).toISOString()
          },
          { onConflict: "device_id,user_id" }
        );
    }

    // 3. Read live hardware readings under RLS
    const { data: devRow } = await supabase
      .from("devices")
      .select("updated_at, voltage, power, frequency, energy")
      .eq("device_id", deviceId)
      .maybeSingle();

    // 4. If not confirmed, immediately delete the momentary probe lease so the ESP32
    // never detects hasPairedUser = true while the user is simply previewing the modal!
    // The safeguard ensures that if POST /api/device/pair established a 24-hour lease in the meantime,
    // it will NEVER be deleted.
    if (!hasConfirmedLease) {
      const { data: checkLease } = await supabase
        .from("device_owners")
        .select("active_until")
        .eq("device_id", deviceId)
        .eq("user_id", user.id)
        .maybeSingle();

      const isStillProbe =
        checkLease?.active_until &&
        new Date(checkLease.active_until).getTime() <= Date.now() + 60000;

      if (isStillProbe) {
        await supabase
          .from("device_owners")
          .delete()
          .eq("device_id", deviceId)
          .eq("user_id", user.id);
      }
    }

    const updatedAtMs = devRow?.updated_at ? new Date(devRow.updated_at).getTime() : 0;
    const ageMs = updatedAtMs > 0 ? Math.abs(Date.now() - updatedAtMs) : Infinity;
    const isLive = updatedAtMs > 0 && ageMs <= HEARTBEAT_FRESHNESS_WINDOW_MS;

    // 5. Automatic stale lease cleanup: If user held a confirmed lease, but the physical smart plug
    // has been unplugged/offline for > 60 seconds (e.g. user unplugged it 1 hour ago),
    // automatically delete the dead lease so neither web dashboard nor ESP32 OLED is trapped in a false paired state.
    let isStaleCleaned = false;
    if (hasConfirmedLease && ageMs > 60000) {
      await supabase
        .from("device_owners")
        .delete()
        .eq("device_id", deviceId)
        .eq("user_id", user.id);
      isStaleCleaned = true;
    }

    const isEffectivelyPaired = hasConfirmedLease && !isStaleCleaned;

    return NextResponse.json({
      ok: true,
      deviceId,
      isLive,
      isPaired: isEffectivelyPaired,
      isStaleCleaned,
      ageMs: Math.round(ageMs),
      voltage: isLive ? (devRow?.voltage ?? 0) : 0,
      power: isLive ? (devRow?.power ?? 0) : 0,
      energy: devRow?.energy ?? 0,
      frequency: isLive ? (devRow?.frequency ?? 60) : 0,
      lastSeen: devRow?.updated_at || null
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Hardware status check failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * POST /api/device/pair
 * Establishes an active 24-hour ownership lease in `public.device_owners` for the authenticated user.
 * Option 1 Live Hardware Presence Gate:
 * Strictly verifies that the physical ESP32 smart plug is plugged in and transmitting
 * telemetry within the last 25 seconds before granting the lease.
 * Accurately sets initial_energy baseline so per-account kWh session isolation starts cleanly from 0.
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

    // 1. Ensure user has momentary probe permission under RLS to read devices
    await supabase
      .from("device_owners")
      .upsert(
        {
          device_id: deviceId,
          user_id: user.id,
          paired: true,
          pairing_code: 100000,
          paired_at: new Date().toISOString(),
          active_until: new Date(Date.now() + 3000).toISOString()
        },
        { onConflict: "device_id,user_id" }
      );

    // 2. Option 1 Live Hardware Presence Gate: Verify the physical smart meter is plugged in and transmitting
    const { data: devRow } = await supabase
      .from("devices")
      .select("updated_at, voltage, power, energy")
      .eq("device_id", deviceId)
      .maybeSingle();

    const updatedAtMs = devRow?.updated_at ? new Date(devRow.updated_at).getTime() : 0;
    const ageMs = updatedAtMs > 0 ? Math.abs(Date.now() - updatedAtMs) : Infinity;
    const isOnline = updatedAtMs > 0 && ageMs <= HEARTBEAT_FRESHNESS_WINDOW_MS;

    if (!isOnline) {
      // Clean up momentary probe lease so device remains completely in unpaired state
      await supabase
        .from("device_owners")
        .delete()
        .eq("device_id", deviceId)
        .eq("user_id", user.id);

      return NextResponse.json(
        {
          error:
            "Smart plug is offline or unplugged. Please plug your WattWatch device into a wall outlet and ensure it is connected to Wi-Fi before pairing.",
          isLive: false,
          ageMs: Math.round(ageMs),
          lastSeen: devRow?.updated_at || null
        },
        { status: 400 }
      );
    }

    // 3. Optional legacy RPC verification if a 6-digit code was supplied (keeps pair_device contract)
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

    // 4. Establish the full 24-hour active lease in device_owners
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

    // 5. Store initial_energy baseline in user_settings for per-account energy isolation
    const rawEnergy = Number(devRow?.energy) || 0;
    await supabase
      .from("user_settings")
      .upsert(
        {
          user_id: user.id,
          setting_key: "initial_energy",
          setting_value: String(rawEnergy)
        },
        { onConflict: "user_id,setting_key" }
      );

    return NextResponse.json({
      paired: true,
      deviceId,
      initialEnergy: rawEnergy,
      activeUntil: next24h
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Pairing failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * DELETE /api/device/pair
 * Releases and unpairs the active device ownership lease in `public.device_owners`
 * for the authenticated user and specified deviceId.
 */
export async function DELETE(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();

    if (!token) {
      return NextResponse.json(
        { error: "Please sign in with your email and password account first." },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(req.url);
    const body = await req.json().catch(() => ({}));
    const deviceId = searchParams.get("deviceId") || body.deviceId || "smart-wire-01";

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

    const { error: delErr } = await supabase
      .from("device_owners")
      .delete()
      .eq("device_id", deviceId)
      .eq("user_id", user.id);

    if (delErr) {
      return NextResponse.json(
        { error: `Failed to unpair device: ${delErr.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      uncoupled: true,
      deviceId,
      unpairedAt: new Date().toISOString()
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to unpair device";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
