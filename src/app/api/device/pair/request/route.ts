import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

/**
 * POST /api/device/pair/request
 * Secure on-demand pairing code generation via ownership-guarded SECURITY DEFINER RPC.
 */
export async function POST(req: NextRequest) {
  try {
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
    const body = await req.json().catch(() => ({}));
    const deviceId = String(body.deviceId || process.env.DEVICE_ID || "smart-wire-01");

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

    // Call hardened SECURITY DEFINER request_pairing_code RPC (updates devices.pairing_code safely)
    const { data: rpcData, error: rpcErr } = await supabase.rpc("request_pairing_code", {
      p_device_id: deviceId
    });

    if (rpcErr) {
      const isInUse = /another active session|another account|in use/i.test(rpcErr.message);
      return NextResponse.json(
        { error: rpcErr.message, inUse: isInUse },
        { status: isInUse ? 409 : 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      deviceId,
      pairingCode: rpcData?.pairingCode ? String(rpcData.pairingCode) : undefined,
      requested: true,
      generatedAt: rpcData?.requestedAt || new Date().toISOString()
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Code request failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
