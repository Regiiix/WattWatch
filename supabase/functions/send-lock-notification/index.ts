import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-wattwatch-webhook-secret",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
};

interface WebhookPayload {
  userId?: string;
  sessionId?: string;
  applianceName?: string;
  usageKwh?: number;
  cost?: number;
  avgW?: number;
  peakW?: number;
  targetDurationSec?: number | null;
  completionReason?: string | null;
  startedAt?: string | null;
  endedAt?: string | null;
}

function formatDurationLabel(sec: number | null | undefined): string {
  if (!sec || sec <= 0) return "";
  const totalMin = Math.round(sec / 60);
  if (totalMin < 60) return `${totalMin}m `;
  const hrs = sec / 3600;
  if (Math.abs(hrs - Math.round(hrs)) < 0.05) {
    return `${Math.round(hrs)}h `;
  }
  return `${hrs.toFixed(1)}h `;
}

function getAdminClient() {
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!url || !serviceKey) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in Edge Function runtime");
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

async function resolveVapidKeys(supabaseAdmin: ReturnType<typeof createClient>) {
  const envPub = Deno.env.get("VAPID_PUBLIC_KEY")?.trim();
  const envPriv = Deno.env.get("VAPID_PRIVATE_KEY")?.trim();
  if (envPub && envPriv) {
    return { publicKey: envPub, privateKey: envPriv };
  }

  const { data: existing, error: readErr } = await supabaseAdmin.rpc("_service_get_or_init_vapid_keys", {
    p_public_key: null,
    p_private_key: null
  });
  if (!readErr && existing?.publicKey && existing?.privateKey) {
    return {
      publicKey: String(existing.publicKey),
      privateKey: String(existing.privateKey)
    };
  }

  const generated = webpush.generateVAPIDKeys();
  const { data: initialized, error: initErr } = await supabaseAdmin.rpc("_service_get_or_init_vapid_keys", {
    p_public_key: generated.publicKey,
    p_private_key: generated.privateKey
  });
  if (initErr || !initialized?.publicKey || !initialized?.privateKey) {
    throw new Error(initErr?.message ?? "Failed to initialize VAPID keypair");
  }

  return {
    publicKey: String(initialized.publicKey),
    privateKey: String(initialized.privateKey)
  };
}

async function verifyWebhookSecret(
  supabaseAdmin: ReturnType<typeof createClient>,
  providedSecret: string
): Promise<boolean> {
  if (!providedSecret) return false;
  const envSecret = Deno.env.get("PUSH_WEBHOOK_SECRET")?.trim();
  if (envSecret && envSecret === providedSecret) {
    return true;
  }
  const { data, error } = await supabaseAdmin.rpc("_service_verify_webhook_secret", {
    p_secret: providedSecret
  });
  return !error && Boolean(data);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  try {
    const supabaseAdmin = getAdminClient();

    if (req.method === "GET") {
      const { publicKey } = await resolveVapidKeys(supabaseAdmin);
      return new Response(
        JSON.stringify({ ok: true, publicKey }),
        { headers: { ...CORS_HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store" } }
      );
    }

    if (req.method !== "POST") {
      return new Response(JSON.stringify({ ok: false, error: "Method not allowed" }), {
        status: 405,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
      });
    }

    const providedSecret = req.headers.get("x-wattwatch-webhook-secret")?.trim() ?? "";
    const authorized = await verifyWebhookSecret(supabaseAdmin, providedSecret);
    if (!authorized) {
      return new Response(JSON.stringify({ ok: false, error: "Unauthorized webhook signature" }), {
        status: 401,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
      });
    }

    const payload = (await req.json()) as WebhookPayload;
    if (!payload.userId || !payload.sessionId) {
      return new Response(JSON.stringify({ ok: false, error: "Missing userId or sessionId" }), {
        status: 400,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
      });
    }

    const { data: subs, error: subsErr } = await supabaseAdmin
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .eq("user_id", payload.userId);

    if (subsErr) {
      return new Response(JSON.stringify({ ok: false, error: subsErr.message }), {
        status: 500,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
      });
    }

    if (!subs || subs.length === 0) {
      return new Response(JSON.stringify({ ok: true, sent: 0, skipped: "no_subscriptions" }), {
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
      });
    }

    const { publicKey, privateKey } = await resolveVapidKeys(supabaseAdmin);
    const subject = Deno.env.get("VAPID_SUBJECT")?.trim() || "mailto:alerts@wattwatch.app";
    webpush.setVapidDetails(subject, publicKey, privateKey);

    const appliance = payload.applianceName?.trim() || "Locked Appliance";
    const durPrefix = formatDurationLabel(payload.targetDurationSec).trim();
    const isTimer = payload.completionReason !== "unplugged";
    const title = isTimer
      ? (durPrefix ? `${durPrefix} Test Complete` : "Test Complete")
      : "Manual Lock Stopped";

    const rawKwh = Number(payload.usageKwh ?? 0);
    const energyText = rawKwh > 0 && rawKwh < 0.01
      ? `${(rawKwh * 1000).toFixed(1)} Wh`
      : `${rawKwh.toFixed(3)} kWh`;
    const costText = Number(payload.cost ?? 0).toFixed(2);
    const body = isTimer
      ? `${appliance} · ${energyText} (₱${costText})\nAuto Detect restored.`
      : `${appliance} went idle/off · ${energyText} (₱${costText}).`;

    const notificationJson = JSON.stringify({
      title,
      body,
      sessionId: payload.sessionId,
      applianceName: appliance,
      usageKwh: Number(payload.usageKwh ?? 0),
      cost: Number(payload.cost ?? 0),
      completionReason: payload.completionReason ?? "timer_completed",
      url: `/?completedSession=${encodeURIComponent(payload.sessionId)}`
    });

    let sent = 0;
    const staleIds: string[] = [];

    await Promise.all(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth }
            },
            notificationJson,
            {
              TTL: 300,
              urgency: "high"
            }
          );
          sent += 1;
        } catch (err: unknown) {
          const statusCode = typeof err === "object" && err !== null && "statusCode" in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
          if (statusCode === 404 || statusCode === 410) {
            staleIds.push(sub.id);
          }
        }
      })
    );

    if (staleIds.length > 0) {
      await supabaseAdmin.from("push_subscriptions").delete().in("id", staleIds);
    }

    return new Response(
      JSON.stringify({ ok: true, sent, pruned: staleIds.length }),
      { headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unhandled push notification error";
    return new Response(
      JSON.stringify({ ok: false, error: message }),
      { status: 500, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
    );
  }
});
