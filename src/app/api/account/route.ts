import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { checkRateLimit, extractClientIp } from "@/lib/rateLimit";

interface DeleteAccountBody {
  confirmText?: unknown;
  currentPassword?: unknown;
}

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store"
};

/**
 * DELETE /api/account
 * Permanently deletes the authenticated user's account after verifying their JWT,
 * confirming "DELETE", and re-authenticating with their current password.
 */
export async function DELETE(req: NextRequest) {
  try {
    const clientIp = extractClientIp(req);
    const limit = checkRateLimit(`account_delete:${clientIp}`, 5, 15 * 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many account deletion attempts. Please try again later." },
        {
          status: 429,
          headers: {
            ...NO_STORE_HEADERS,
            "Retry-After": String(limit.retryAfterSec)
          }
        }
      );
    }

    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!token) {
      return NextResponse.json(
        { error: "Please sign in to delete your account." },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const body = (await req.json().catch(() => null)) as DeleteAccountBody | null;
    if (!body || body.confirmText !== "DELETE") {
      return NextResponse.json(
        { error: 'Please type "DELETE" to confirm account deletion.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const currentPassword =
      typeof body.currentPassword === "string" ? body.currentPassword : "";
    if (!currentPassword) {
      return NextResponse.json(
        { error: "Please enter your current password to verify your identity." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      return NextResponse.json(
        { error: "Account deletion service is not configured." },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }

    const tokenClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } }
    });

    const {
      data: { user },
      error: userErr
    } = await tokenClient.auth.getUser(token);

    if (userErr || !user || user.is_anonymous || !user.email) {
      return NextResponse.json(
        { error: "Your session is invalid or expired. Please sign in again." },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    // Re-authenticate password before performing an irreversible deletion
    const verifyClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data: verifyData, error: verifyErr } = await verifyClient.auth.signInWithPassword({
      email: user.email,
      password: currentPassword
    });

    if (verifyErr || !verifyData?.user || verifyData.user.id !== user.id) {
      return NextResponse.json(
        { error: "Current password is incorrect." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });

    const { error: clearReqErr } = await adminClient
      .from("devices")
      .update({ pairing_requested_by: null })
      .eq("pairing_requested_by", user.id);

    if (clearReqErr) {
      return NextResponse.json(
        { error: "Failed to release pending plug pairing references." },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    const { error: clearOwnerErr } = await adminClient
      .from("device_owners")
      .delete()
      .eq("user_id", user.id);

    if (clearOwnerErr) {
      return NextResponse.json(
        { error: "Failed to disconnect paired hardware leases." },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    const { error: deleteErr } = await adminClient.auth.admin.deleteUser(user.id);
    if (deleteErr) {
      return NextResponse.json(
        { error: "Unable to delete account right now. Please try again." },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
  } catch {
    return NextResponse.json(
      { error: "Unexpected error while deleting account." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
