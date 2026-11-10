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

    // 1. Check whether device already has an active lease for another user or this user
    let isPairedByOtherUser = false;
    let hasConfirmedLease = false;

    // Check RPC check_device_lease first (security definer)
    try {
      const { data: rpcCheck } = await supabase.rpc("check_device_lease", {
        p_device_id: deviceId
      });
      if (rpcCheck && typeof rpcCheck === "object") {
        if (rpcCheck.isPairedByOtherUser) isPairedByOtherUser = true;
        if (rpcCheck.isPaired) hasConfirmedLease = true;
      }
    } catch (_) {}

    // Check table directly as primary / fallback
    if (!isPairedByOtherUser && !hasConfirmedLease) {
      const { data: activeOwners } = await supabase
        .from("device_owners")
        .select("user_id, paired, active_until")
        .eq("device_id", deviceId)
        .eq("paired", true)
        .gt("active_until", new Date(Date.now() + 60000).toISOString());

      if (activeOwners && activeOwners.length > 0) {
        const otherOwner = activeOwners.find((o) => o.user_id !== user.id);
        const selfOwner = activeOwners.find((o) => o.user_id === user.id);
        if (otherOwner) isPairedByOtherUser = true;
        if (selfOwner) hasConfirmedLease = true;
      }
    }

    // 2. Read live hardware readings under RLS
    let { data: devRow } = await supabase
      .from("devices")
      .select("updated_at, voltage, power, frequency, energy")
      .eq("device_id", deviceId)
      .maybeSingle();

    // If devRow is null and device is not paired to another user and user is not confirmed,
    // momentary probe window allows reading devices under restrictive old RLS rules
    if (!devRow && !hasConfirmedLease && !isPairedByOtherUser) {
      try {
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

        const retry = await supabase
          .from("devices")
          .select("updated_at, voltage, power, frequency, energy")
          .eq("device_id", deviceId)
          .maybeSingle();
        devRow = retry.data;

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
      } catch (_) {}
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
    const effectivelyPairedByOther = isPairedByOtherUser && !isEffectivelyPaired;

    return NextResponse.json({
      ok: true,
      deviceId,
      isLive,
      isPaired: isEffectivelyPaired,
      isPairedByOtherUser: effectivelyPairedByOther,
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

    // 1. Exclusive Hardware Check: Verify device is NOT already leased to another account
    try {
      const { data: rpcCheck } = await supabase.rpc("check_device_lease", {
        p_device_id: deviceId
      });
      if (rpcCheck?.isPairedByOtherUser) {
        return NextResponse.json(
          {
            error:
              "This smart plug is currently paired to another account. Please unpair it from the original account before connecting.",
            isPairedByOtherUser: true
          },
          { status: 409 }
        );
      }
    } catch (_) {}

    const { data: otherActiveLeases } = await supabase
      .from("device_owners")
      .select("user_id, active_until")
      .eq("device_id", deviceId)
      .neq("user_id", user.id)
      .eq("paired", true)
      .gt("active_until", new Date(Date.now() + 60000).toISOString());

    if (otherActiveLeases && otherActiveLeases.length > 0) {
      return NextResponse.json(
        {
          error:
            "This smart plug is currently paired to another account. Please unpair it from the original account before connecting.",
          isPairedByOtherUser: true
        },
        { status: 409 }
      );
    }

    // 2. Option 1 Live Hardware Presence Gate: Verify the physical smart meter is plugged in and transmitting
    let { data: devRow } = await supabase
      .from("devices")
      .select("updated_at, voltage, power, energy")
      .eq("device_id", deviceId)
      .maybeSingle();

    if (!devRow) {
      // Temporary presence probe window under RLS if needed
      try {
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

        const retry = await supabase
          .from("devices")
          .select("updated_at, voltage, power, energy")
          .eq("device_id", deviceId)
          .maybeSingle();
        devRow = retry.data;
      } catch (_) {}
    }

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
      if (rpcErr) {
        if (rpcErr.message.includes("another account")) {
          return NextResponse.json(
            { error: rpcErr.message, isPairedByOtherUser: true },
            { status: 409 }
          );
        }
        return NextResponse.json({ error: rpcErr.message }, { status: 400 });
      }
      if (rpcData?.paired) {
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
      const isUniqueConflict =
        upsertErr.code === "23505" ||
        upsertErr.message?.toLowerCase().includes("unique") ||
        upsertErr.message?.toLowerCase().includes("duplicate key");

      if (isUniqueConflict) {
        return NextResponse.json(
          {
            error:
              "This smart plug is currently paired to another account. Please unpair it from the original account before connecting.",
            isPairedByOtherUser: true
          },
          { status: 409 }
        );
      }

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
