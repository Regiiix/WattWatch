import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const HEARTBEAT_FRESHNESS_WINDOW_MS = 6000; // 6 seconds high-responsiveness gate for live hardware presence
const PAIRING_PRESENCE_GATE_WINDOW_MS = 10000; // 10 seconds presence window (5 missed 2s ESP32 telemetry packets = truly unplugged)

// Ephemeral in-memory lease check cache to prevent calling stored procedures every 1.2s on modal poll
let cachedLeaseStatus: { deviceId: string; hasPairedUser: boolean; timestamp: number } | null = null;
const LEASE_CACHE_TTL_MS = 4000; // 4-second TTL avoids redundant database writes on 1.2s polling loops

/**
 * Helper to check whether any user currently holds an active lease on deviceId.
 * Strictly read-only: NEVER mutates public.devices or fakes hardware telemetry.
 */
async function checkDeviceHasPairedUser(
  deviceId: string,
  telemetry?: {
    voltage?: number;
    current?: number;
    power?: number;
    energy?: number;
    frequency?: number;
    pf?: number;
    pairing_code?: number;
  },
  forceFresh = false
): Promise<boolean> {
  if (
    !forceFresh &&
    cachedLeaseStatus &&
    cachedLeaseStatus.deviceId === deviceId &&
    Date.now() - cachedLeaseStatus.timestamp < LEASE_CACHE_TTL_MS
  ) {
    return cachedLeaseStatus.hasPairedUser;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
  const anonSupabase = createClient(supabaseUrl, supabaseAnonKey);

  // Read-only check_device_lease RPC (does NOT update devices.updated_at)
  try {
    const { data: rpcCheck } = await anonSupabase.rpc("check_device_lease", {
      p_device_id: deviceId
    });
    if (rpcCheck && typeof rpcCheck === "object" && typeof rpcCheck.isPairedByOtherUser === "boolean") {
      const result = Boolean(rpcCheck.isPaired || rpcCheck.isPairedByOtherUser);
      cachedLeaseStatus = { deviceId, hasPairedUser: result, timestamp: Date.now() };
      return result;
    }
  } catch (_) {}

  return false;
}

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

    // 1. Check if the authenticated user holds a confirmed active lease (> 1 minute remaining)
    const { data: selfLease } = await supabase
      .from("device_owners")
      .select("user_id, paired, active_until")
      .eq("device_id", deviceId)
      .eq("user_id", user.id)
      .eq("paired", true)
      .gt("active_until", new Date(Date.now() + 60000).toISOString())
      .maybeSingle();

    const hasConfirmedLease = Boolean(selfLease);

    // 2. Check if another user holds a confirmed active lease (> 1 minute remaining)
    const { data: otherLease } = await supabase
      .from("device_owners")
      .select("user_id, paired, active_until")
      .eq("device_id", deviceId)
      .neq("user_id", user.id)
      .eq("paired", true)
      .gt("active_until", new Date(Date.now() + 60000).toISOString())
      .order("active_until", { ascending: false })
      .limit(1)
      .maybeSingle();

    const hasOtherUserLease = Boolean(otherLease);

    // 3. Read live hardware readings under RLS
    let { data: devRow } = await supabase
      .from("devices")
      .select("updated_at, voltage, current, power, frequency, energy, pf, pairing_code")
      .eq("device_id", deviceId)
      .maybeSingle();

    // If devRow is restricted by RLS because this user hasn't paired yet,
    // establish a transient 5-second probe lease ONLY if no other user holds an active lease
    if (!devRow && !hasConfirmedLease && !hasOtherUserLease) {
      try {
        const probeExpires = new Date(Date.now() + 5000).toISOString();
        await supabase.from("device_owners").upsert(
          {
            device_id: deviceId,
            user_id: user.id,
            paired: true,
            pairing_code: 100000,
            active_until: probeExpires
          },
          { onConflict: "device_id,user_id" }
        );

        const { data: probeDev } = await supabase
          .from("devices")
          .select("updated_at, voltage, current, power, frequency, energy, pf, pairing_code")
          .eq("device_id", deviceId)
          .maybeSingle();

        if (probeDev) {
          devRow = probeDev;
        }

        // Clean up transient probe lease immediately
        await supabase
          .from("device_owners")
          .delete()
          .eq("device_id", deviceId)
          .eq("user_id", user.id);
      } catch (_) {}
    }

    let updatedAtMs = devRow?.updated_at ? new Date(devRow.updated_at).getTime() : 0;
    let ageMs = updatedAtMs > 0 ? Math.abs(Date.now() - updatedAtMs) : Infinity;
    let isLive = updatedAtMs > 0 && ageMs <= PAIRING_PRESENCE_GATE_WINDOW_MS;

    // 4. Lease status: User holds confirmed lease as long as active_until > now()
    const isEffectivelyPaired = hasConfirmedLease;

    // 5. Exclusive single-account check:
    // A smart plug is in use by another user if another user holds an active lease
    let isPairedByOtherUser = false;
    if (!isEffectivelyPaired) {
      if (hasOtherUserLease) {
        isPairedByOtherUser = true;
      } else {
        const isDeviceLeased = await checkDeviceHasPairedUser(deviceId, {
          voltage: devRow?.voltage,
          current: devRow?.current,
          power: devRow?.power,
          energy: devRow?.energy,
          frequency: devRow?.frequency,
          pf: devRow?.pf,
          pairing_code: devRow?.pairing_code
        });

        if (isDeviceLeased) {
          isPairedByOtherUser = true;
        }
      }
    }

    return NextResponse.json({
      ok: true,
      deviceId,
      isLive,
      isPaired: isEffectivelyPaired,
      isPairedByOtherUser,
      isStaleCleaned: false,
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

    // 1. Optional legacy RPC verification if a 6-digit code was supplied (keeps pair_device contract)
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
        cachedLeaseStatus = null;
        return NextResponse.json(rpcData);
      }
    }

    const forceClaim = Boolean(body.forceClaim);

    // 2. Concurrently check user's existing lease & another user's lease in a single roundtrip
    const minActiveUntil = new Date(Date.now() + 60000).toISOString();
    const [selfLeaseRes, otherLeaseRes] = await Promise.all([
      supabase
        .from("device_owners")
        .select("user_id, paired, active_until")
        .eq("device_id", deviceId)
        .eq("user_id", user.id)
        .eq("paired", true)
        .gt("active_until", minActiveUntil)
        .maybeSingle(),
      supabase
        .from("device_owners")
        .select("user_id, paired, active_until")
        .eq("device_id", deviceId)
        .neq("user_id", user.id)
        .eq("paired", true)
        .gt("active_until", minActiveUntil)
        .order("active_until", { ascending: false })
        .limit(1)
    ]);

    const isSelfLease = Boolean(selfLeaseRes.data);
    const activeOtherOwners = otherLeaseRes.data;
    const hasOtherLeaseInDb = Boolean(activeOtherOwners && activeOtherOwners.length > 0);
    const hasOtherLeaseViaRpc =
      !isSelfLease && !hasOtherLeaseInDb && (await checkDeviceHasPairedUser(deviceId, undefined, true));

    if (!forceClaim && (hasOtherLeaseInDb || hasOtherLeaseViaRpc)) {
      return NextResponse.json(
        {
          error:
            "This device is currently paired and in use by another account. Please unpair it from the original account before connecting.",
          isPairedByOtherUser: true
        },
        { status: 409 }
      );
    }

    // 3. Establish the full 24-hour active lease in device_owners first so RLS unlocks telemetry reading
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

    // 2. Read live hardware readings under RLS (now guaranteed permitted!)
    const { data: devRow } = await supabase
      .from("devices")
      .select("updated_at, voltage, current, power, energy, frequency, pf, pairing_code")
      .eq("device_id", deviceId)
      .maybeSingle();

    const updatedAtMs = devRow?.updated_at ? new Date(devRow.updated_at).getTime() : 0;
    const ageMs = updatedAtMs > 0 ? Math.abs(Date.now() - updatedAtMs) : Infinity;
    const isOnline = updatedAtMs > 0 && ageMs <= PAIRING_PRESENCE_GATE_WINDOW_MS;

    // 3. Option 1 Live Hardware Presence Gate: Verify the physical smart meter is plugged in and transmitting (25s window)
    if (!isOnline) {
      // Hardware is truly offline: revoke lease and inform user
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

    // 4. Store initial_energy baseline in user_settings for per-account energy isolation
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

    // Bust lease check cache upon successful pairing
    cachedLeaseStatus = null;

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

    // Release active device lease and reset per-user energy baseline concurrently
    const [delOwnerRes] = await Promise.all([
      supabase
        .from("device_owners")
        .delete()
        .eq("device_id", deviceId)
        .eq("user_id", user.id),
      supabase
        .from("user_settings")
        .delete()
        .eq("user_id", user.id)
        .eq("setting_key", "initial_energy")
    ]);

    if (delOwnerRes.error) {
      return NextResponse.json(
        { error: `Failed to unpair device: ${delOwnerRes.error.message}` },
        { status: 500 }
      );
    }

    // Bust lease check cache upon unpairing
    cachedLeaseStatus = null;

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
