import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { createServerSupabaseAdmin } from "@/lib/supabase";

/**
 * POST /api/device/provision
 * Registers or rotates a permanent DEVICE_API_KEY in Supabase `public.devices`.
 * Unlike 1-hour tokens, this permanent device key never expires across reboots or Wi-Fi changes.
 */
export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization") || "";
    const provSecret = req.headers.get("x-provision-secret") || "";
    const expectedSecret =
      process.env.PROVISIONING_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "";

    if (!expectedSecret) {
      return NextResponse.json(
        { error: "Server provisioning secret not configured." },
        { status: 503 }
      );
    }

    const bearerToken = authHeader.replace(/^Bearer\s+/i, "").trim();
    const safeEqual = (a: string, b: string) => {
      const bufA = Buffer.from(a, "utf8");
      const bufB = Buffer.from(b, "utf8");
      if (bufA.length !== bufB.length) return false;
      return crypto.timingSafeEqual(bufA, bufB);
    };

    const isAuthorized = safeEqual(provSecret, expectedSecret) || safeEqual(bearerToken, expectedSecret);

    if (!isAuthorized) {
      return NextResponse.json(
        { error: "Unauthorized. Provisioning secret or service role authorization required." },
        { status: 401 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const deviceId = String(body.deviceId || process.env.WATTWATCH_DEVICE_ID || "smart-wire-01");
    const deviceKey = String(
      body.deviceKey ||
        process.env.WATTWATCH_DEVICE_KEY ||
        `ww_live_${crypto.randomBytes(24).toString("hex")}`
    );

    const deviceKeyHash = crypto
      .createHash("sha256")
      .update(deviceKey, "utf8")
      .digest("hex");

    const supabase = createServerSupabaseAdmin();
    const { error } = await supabase.from("devices").upsert(
      {
        device_id: deviceId,
        device_key_hash: deviceKeyHash,
        updated_at: new Date().toISOString()
      },
      { onConflict: "device_id" }
    );

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      deviceId,
      note: "Permanent device key hash registered in Supabase public.devices."
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Provisioning failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
