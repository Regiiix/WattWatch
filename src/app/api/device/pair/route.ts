import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { createServerSupabaseAdmin } from "@/lib/supabase";
import { checkRateLimit, extractClientIp } from "@/lib/rateLimit";

const PAIRING_PRESENCE_GATE_WINDOW_MS = 45000; // 45s presence window aligned with dashboard OFFLINE_TIMEOUT_MS

function computeOwnerToken(userId: string, deviceId: string): string {
  return createHash("sha256").update(`${userId}:${deviceId}`).digest("hex");
}

function getSupabaseConfig(): { url: string; anonKey: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

function createAuthedClient(token: string, config: { url: string; anonKey: string }) {
  return createClient(config.url, config.anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } }
  });
}

function isMissingRpcError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === "PGRST202" ||
    /could not find the function|does not exist/i.test(error.message || "")
  );
}

/**
 * GET /api/device/pair
 * Read-only hardware presence & lease status check for PairModal and pre-pairing telemetry.
 * Strictly read-only: NEVER inserts or deletes `device_owners` rows.
 */
export async function GET(req: NextRequest) {
  try {
    const clientIp = extractClientIp(req);
    const limit = checkRateLimit(`pair_get:${clientIp}`, 120, 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many status requests. Please wait a moment and try again." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
      );
    }

    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();

    if (!token) {
      return NextResponse.json(
        { error: "Please sign in with your email and password account first." },
        { status: 401 }
      );
    }

    const supabaseConfig = getSupabaseConfig();
    if (!supabaseConfig) {
      return NextResponse.json(
        { error: "Server authentication is not configured." },
        { status: 503 }
      );
    }

    const { searchParams } = new URL(req.url);
    const deviceId = searchParams.get("deviceId") || "smart-wire-01";
    const supabase = createAuthedClient(token, supabaseConfig);

    const [
      {
        data: { user },
        error: userErr
      },
      { data: statusRpc, error: statusErr }
    ] = await Promise.all([
      supabase.auth.getUser(token),
      supabase.rpc("get_device_pairing_status", { p_device_id: deviceId })
    ]);

    if (userErr || !user || user.is_anonymous) {
      return NextResponse.json(
        { error: "Please sign in with your email and password account first." },
        { status: 401 }
      );
    }

    if (!statusErr && statusRpc && typeof statusRpc === "object") {
      return NextResponse.json({
        ...statusRpc,
        ok: true,
        deviceId,
        callerToken: computeOwnerToken(user.id, deviceId),
        isStaleCleaned: false,
        serverNowMs: Number(statusRpc.serverNowMs || Date.now())
      });
    }

    // Graceful read-only fallback for un-migrated databases (never mutates device_owners in GET)
    const [{ data: leaseRpc }, { data: selfLease }, { data: devRow }] = await Promise.all([
      supabase.rpc("check_device_lease", { p_device_id: deviceId }),
      supabase
        .from("device_owners")
        .select("user_id, paired, active_until")
        .eq("device_id", deviceId)
        .eq("user_id", user.id)
        .eq("paired", true)
        .gt("active_until", new Date().toISOString())
        .maybeSingle(),
      supabase
        .from("devices")
        .select("updated_at, voltage, current, power, energy, frequency, pf")
        .eq("device_id", deviceId)
        .maybeSingle()
    ]);

    const rpcAgeMs =
      leaseRpc && typeof leaseRpc.ageMs === "number" ? Math.abs(leaseRpc.ageMs) : Infinity;
    const rowUpdatedMs = devRow?.updated_at ? new Date(devRow.updated_at).getTime() : 0;
    const rowAgeMs = rowUpdatedMs > 0 ? Math.abs(Date.now() - rowUpdatedMs) : Infinity;
    const effectiveAgeMs = Number.isFinite(rpcAgeMs) ? rpcAgeMs : rowAgeMs;

    const isLive =
      Boolean(leaseRpc?.isLive) ||
      (Number.isFinite(effectiveAgeMs) && effectiveAgeMs <= PAIRING_PRESENCE_GATE_WINDOW_MS);
    const isPaired = Boolean(selfLease) || Boolean(leaseRpc?.isPaired);
    const isPairedByOtherUser = !isPaired && Boolean(leaseRpc?.isPairedByOtherUser);

    return NextResponse.json({
      ok: true,
      deviceId,
      callerToken: computeOwnerToken(user.id, deviceId),
      isLive,
      isPaired,
      isPairedByOtherUser,
      isStaleCleaned: false,
      ageMs: Number.isFinite(effectiveAgeMs) ? Math.round(effectiveAgeMs) : null,
      serverNowMs: Date.now(),
      voltage: isLive ? Number(devRow?.voltage ?? 0) : 0,
      current: isLive && !isPairedByOtherUser ? Number(devRow?.current ?? 0) : 0,
      power: isLive && !isPairedByOtherUser ? Number(devRow?.power ?? 0) : 0,
      energy: !isPairedByOtherUser ? Number(devRow?.energy ?? 0) : 0,
      frequency: isLive ? Number(devRow?.frequency ?? 60) : 0,
      pf: isLive && !isPairedByOtherUser ? Number(devRow?.pf ?? 0) : 0,
      lastSeen: devRow?.updated_at || null
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Hardware status check failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * POST /api/device/pair
 * Establishes an exclusive 24-hour ownership lease in `public.device_owners` for the authenticated user.
 * Enforces hardware presence within the 20s window and strict single-owner exclusivity (forceClaim disabled).
 */
export async function POST(req: NextRequest) {
  try {
    const clientIp = extractClientIp(req);
    const limit = checkRateLimit(`pair_post:${clientIp}`, 30, 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many pairing attempts. Please wait a minute before trying again." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
      );
    }

    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    const supabaseConfig = getSupabaseConfig();
    const supabase = token && supabaseConfig ? createAuthedClient(token, supabaseConfig) : null;

    const bodyPromise = req.json().catch(() => ({}));
    const userPromise = supabase
      ? supabase.auth.getUser(token)
      : Promise.resolve({ data: { user: null }, error: null } as const);

    const [
      body,
      {
        data: { user },
        error: userErr
      }
    ] = await Promise.all([bodyPromise, userPromise]);

    if (req.method === "POST" && body && typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
    }
    const { deviceId = "smart-wire-01", pairingCode } = body;

    // Validate pairingCode format first if provided
    if (pairingCode !== undefined && pairingCode !== null && pairingCode !== "") {
      const numericCode = Number(pairingCode);
      if (!Number.isInteger(numericCode) || numericCode < 100000 || numericCode > 999999) {
        return NextResponse.json(
          { error: "That pairing code is invalid or expired." },
          { status: 400 }
        );
      }
    }

    if (!token) {
      return NextResponse.json(
        { error: "Please sign in with your email and password account first." },
        { status: 401 }
      );
    }

    if (!supabaseConfig || !supabase) {
      return NextResponse.json(
        { error: "Server authentication is not configured." },
        { status: 503 }
      );
    }

    if (userErr || !user || user.is_anonymous) {
      return NextResponse.json(
        { error: "Please sign in with your email and password account first." },
        { status: 401 }
      );
    }

    // 1. PIN-verified pairing via hardened pair_device RPC when pairingCode is provided
    if (pairingCode !== undefined && pairingCode !== null && pairingCode !== "") {
      const numericCode = Number(pairingCode);
      const { data: rpcData, error: rpcErr } = await supabase.rpc("pair_device", {
        p_device_id: String(deviceId),
        p_pairing_code: numericCode
      });
      if (rpcErr) {
        if (/another account/i.test(rpcErr.message)) {
          return NextResponse.json(
            { error: rpcErr.message, isPairedByOtherUser: true },
            { status: 409 }
          );
        }
        return NextResponse.json({ error: rpcErr.message }, { status: 400 });
      }
      if (rpcData?.paired) {
        return NextResponse.json({
          ...rpcData,
          callerToken: computeOwnerToken(user.id, String(deviceId))
        });
      }
      return NextResponse.json(
        { error: "That pairing code is invalid or expired." },
        { status: 400 }
      );
    }

    // 2. Direct 1-click pairing via hardened SECURITY DEFINER RPC (strict mutual exclusion, no forceClaim)
    const { data: claimData, error: claimErr } = await supabase.rpc("claim_device_lease", {
      p_device_id: String(deviceId)
    });

    if (!claimErr && claimData?.paired) {
      return NextResponse.json({
        ...claimData,
        callerToken: computeOwnerToken(user.id, String(deviceId))
      });
    }

    if (claimErr && !isMissingRpcError(claimErr)) {
      if (/another account/i.test(claimErr.message)) {
        return NextResponse.json(
          { error: claimErr.message, isPairedByOtherUser: true },
          { status: 409 }
        );
      }
      if (/offline|unplugged/i.test(claimErr.message)) {
        return NextResponse.json(
          { error: claimErr.message, isLive: false },
          { status: 400 }
        );
      }
      return NextResponse.json({ error: claimErr.message }, { status: 400 });
    }

    // 3. Compatibility fallback for pre-migration DB schemas (never honors forceClaim)
    const { data: leaseCheck } = await supabase.rpc("check_device_lease", {
      p_device_id: String(deviceId)
    });

    if (leaseCheck?.isPairedByOtherUser) {
      return NextResponse.json(
        {
          error:
            "This device is currently paired and in use by another account. Please unpair it from the original account before connecting.",
          isPairedByOtherUser: true
        },
        { status: 409 }
      );
    }

    const next24h = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const { error: upsertErr } = await supabase.from("device_owners").upsert(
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
        { error: "Lease activation failed. Please try again." },
        { status: 500 }
      );
    }

    const { data: devRow } = await supabase
      .from("devices")
      .select("updated_at, energy")
      .eq("device_id", deviceId)
      .maybeSingle();

    const updatedAtMs = devRow?.updated_at ? new Date(devRow.updated_at).getTime() : 0;
    const ageMs = updatedAtMs > 0 ? Math.abs(Date.now() - updatedAtMs) : Infinity;
    const rpcAgeMs =
      leaseCheck && typeof leaseCheck.ageMs === "number" ? Math.abs(leaseCheck.ageMs) : Infinity;
    const bestAgeMs = Math.min(ageMs, rpcAgeMs);
    const isOnline =
      Boolean(leaseCheck?.isLive) ||
      (Number.isFinite(bestAgeMs) && bestAgeMs <= PAIRING_PRESENCE_GATE_WINDOW_MS);

    if (!isOnline) {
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
          ageMs: Number.isFinite(bestAgeMs) ? Math.round(bestAgeMs) : null,
          lastSeen: devRow?.updated_at || null
        },
        { status: 400 }
      );
    }

    const rawEnergy = Number(devRow?.energy) || 0;
    await supabase.from("user_settings").upsert(
      {
        user_id: user.id,
        setting_key: "initial_energy",
        setting_value: rawEnergy
      },
      { onConflict: "user_id,setting_key" }
    );

    return NextResponse.json({
      paired: true,
      deviceId,
      callerToken: computeOwnerToken(user.id, String(deviceId)),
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
 * Releases and unpairs the active device ownership lease for the authenticated user.
 */
export async function DELETE(req: NextRequest) {
  try {
    const clientIp = extractClientIp(req);
    const limit = checkRateLimit(`pair_del:${clientIp}`, 30, 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many unpair requests. Please wait a moment and try again." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
      );
    }

    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();

    if (!token) {
      return NextResponse.json(
        { error: "Please sign in with your email and password account first." },
        { status: 401 }
      );
    }

    const supabaseConfig = getSupabaseConfig();
    if (!supabaseConfig) {
      return NextResponse.json(
        { error: "Server authentication is not configured." },
        { status: 503 }
      );
    }

    const { searchParams } = new URL(req.url);
    const supabase = createAuthedClient(token, supabaseConfig);

    const [
      body,
      {
        data: { user },
        error: userErr
      }
    ] = await Promise.all([req.json().catch(() => ({})), supabase.auth.getUser(token)]);
    const deviceId = searchParams.get("deviceId") || body.deviceId || "smart-wire-01";

    if (userErr || !user || user.is_anonymous) {
      return NextResponse.json(
        { error: "Please sign in with your email and password account first." },
        { status: 401 }
      );
    }

    const { error: unpairRpcErr } = await supabase.rpc("unpair_device", {
      p_device_id: deviceId
    });

    const nowIso = new Date().toISOString();
    const hasServiceRole = Boolean(
      process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
    );

    if (hasServiceRole) {
      const adminSupabase = createServerSupabaseAdmin();
      const { data: remainingOwner } = await adminSupabase
        .from("device_owners")
        .select("paired, active_until")
        .eq("device_id", deviceId)
        .eq("user_id", user.id)
        .maybeSingle();

      const stillPaired =
        remainingOwner?.paired === true &&
        (!remainingOwner.active_until || Date.parse(remainingOwner.active_until) > Date.now());

      if (unpairRpcErr || stillPaired) {
        const [{ error: adminUnpairErr }] = await Promise.all([
          adminSupabase
            .from("device_owners")
            .update({
              paired: false,
              active_until: nowIso,
              manual_lock_appliance_id: null,
              manual_lock_appliance_name: null,
              manual_lock_started_at: null,
              manual_lock_session_id: null,
              manual_lock_last_energy_kwh: null,
              manual_lock_last_power_w: null,
              manual_lock_last_sample_at: null,
              manual_lock_idle_since: null,
              manual_lock_sample_count: 0
            })
            .eq("device_id", deviceId)
            .eq("user_id", user.id),
          adminSupabase
            .from("user_settings")
            .delete()
            .eq("user_id", user.id)
            .eq("setting_key", "initial_energy"),
          adminSupabase
            .from("devices")
            .update({
              pairing_requested: false,
              pairing_failed_attempts: 0
            })
            .eq("device_id", deviceId)
        ]);

        if (adminUnpairErr) {
          return NextResponse.json(
            { error: "Failed to unpair device. Please try again." },
            { status: 500, headers: { "Cache-Control": "no-store" } }
          );
        }
      }
    } else if (unpairRpcErr) {
      return NextResponse.json(
        { error: "Failed to unpair device. Please try again." },
        { status: 500, headers: { "Cache-Control": "no-store" } }
      );
    }

    // Close any lingering Auto Detect sessions at their last recorded timestamp so they don't keep counting while unpaired
    try {
      const { data: openAutoSessions } = await supabase
        .from("user_sessions")
        .select("session_id, last_seen_at, started_at")
        .eq("user_id", user.id)
        .eq("device_id", deviceId)
        .in("status", ["active", "grace_hold"])
        .neq("disaggregation_method", "manual_lock");

      if (openAutoSessions && openAutoSessions.length > 0) {
        await Promise.allSettled(
          openAutoSessions.map((row) =>
            supabase
              .from("user_sessions")
              .update({
                status: "completed",
                ended_at: row.last_seen_at || row.started_at || nowIso,
                updated_at: nowIso
              })
              .eq("user_id", user.id)
              .eq("session_id", row.session_id)
          )
        );
      }
    } catch {
      // Non-fatal; client tracker also finalizes stale sessions on hydrate
    }

    return NextResponse.json(
      {
        ok: true,
        uncoupled: true,
        unpaired: true,
        deviceId,
        unpairedAt: nowIso
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to unpair device";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
