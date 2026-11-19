/**
 * Pure and browser-safe cross-device synchronization utilities for auth sign-out propagation,
 * adaptive Realtime polling reduction, theme/history sync, and bfcache/resume gating.
 */

export const AUTH_SYNC_CHANNEL = "wattwatch-auth-sync";

export interface AuthSyncBroadcastPayload {
  type: "signed_out" | "signed_in";
  userId?: string | null;
  originClientId: string;
  at: number;
}

export interface ForceSignOutPayload {
  userId: string;
  originClientId: string;
  at: number;
}

let cachedTabClientId: string | null = null;

/**
 * Returns a unique identifier for the current browser tab/window so this tab
 * ignores its own remote broadcasts while other open tabs/devices react cleanly.
 */
export function getTabClientId(): string {
  if (cachedTabClientId) return cachedTabClientId;
  const generated =
    typeof globalThis !== "undefined" &&
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : `ww-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  cachedTabClientId = generated;
  return generated;
}

/**
 * Returns true if the current tab should re-verify the user session with Supabase Auth
 * after waking from background/sleep or receiving window focus.
 */
export function shouldVerifySessionOnResume(
  lastVerifiedAtMs: number,
  nowMs: number,
  awayMs: number
): boolean {
  if (awayMs >= 3000) return true;
  return nowMs - lastVerifiedAtMs >= 15000;
}

/**
 * Checks whether a Supabase Auth or API error indicates the session/JWT is no longer valid
 * (e.g., globally signed out or revoked from another device).
 */
export function isRevokedAuthError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { status?: number; code?: string; message?: string };
  if (e.status === 401 || e.status === 403) return true;
  const code = String(e.code ?? "").toLowerCase();
  if (code === "session_not_found" || code === "user_not_found") return true;
  const msg = String(e.message ?? "").toLowerCase();
  return (
    msg.includes("session_not_found") ||
    msg.includes("session from session_id claim") ||
    msg.includes("invalid claim") ||
    msg.includes("jwt expired") ||
    msg.includes("refresh_token_not_found") ||
    msg.includes("user from sub claim in jwt does not exist")
  );
}

/**
 * Determines whether telemetry HTTP fallback polling should fire on this tick.
 * Skips redundant REST requests while WebSocket Realtime updates are flowing cleanly,
 * reducing mobile battery & bandwidth usage while keeping offline detection intact.
 */
export function shouldPollFallbackTelemetry(params: {
  isHidden: boolean;
  isRealtimeSubscribed: boolean;
  lastRealtimeAtMs: number;
  lastHeartbeatAtMs: number;
  nowMs: number;
  slowPollMs: number;
  delayedWindowMs: number;
  pollTickMs: number;
  fastPollMs: number;
}): boolean {
  if (params.isHidden) return false;
  const silenceMs =
    params.lastHeartbeatAtMs > 0 ? params.nowMs - params.lastHeartbeatAtMs : Infinity;

  if (!params.isRealtimeSubscribed || silenceMs >= params.delayedWindowMs) {
    return true;
  }

  const timeSinceRealtime =
    params.lastRealtimeAtMs > 0 ? params.nowMs - params.lastRealtimeAtMs : Infinity;
  if (timeSinceRealtime < params.slowPollMs) {
    return false;
  }

  return params.pollTickMs % params.slowPollMs < params.fastPollMs;
}

/**
 * Throttles focus/visibilitychange telemetry probes on rapid tab switches (< 3 s),
 * while allowing immediate reconciliation after bfcache page restoration (`pageshow`).
 */
export function shouldRunResumeFetch(
  lastResumeAtMs: number,
  nowMs: number,
  isPersistedPageShow = false
): boolean {
  if (isPersistedPageShow) return true;
  return nowMs - lastResumeAtMs >= 3000;
}

/**
 * Dispatches a zero-latency same-browser auth state message across open tabs via BroadcastChannel.
 */
export function broadcastSameBrowserAuthSync(
  type: "signed_out" | "signed_in",
  userId?: string | null
): void {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return;
  try {
    const bc = new BroadcastChannel(AUTH_SYNC_CHANNEL);
    const payload: AuthSyncBroadcastPayload = {
      type,
      userId: userId ?? null,
      originClientId: getTabClientId(),
      at: Date.now()
    };
    bc.postMessage(payload);
    bc.close();
  } catch {
    // BroadcastChannel unavailable
  }
}

interface RealtimeSendChannel {
  topic?: string;
  subscribe: (cb?: (status: any) => void) => unknown;
  send: (args: {
    type: "broadcast";
    event: string;
    payload: Record<string, unknown>;
  }) => Promise<unknown>;
}

interface RealtimeClientLike<TChannel extends RealtimeSendChannel = RealtimeSendChannel> {
  getChannels?: () => TChannel[];
  channel: (name: string) => TChannel;
  removeChannel?: (ch: TChannel) => unknown;
}

/**
 * Broadcasts a cross-device sign-out signal over Supabase Realtime (`user-sync-<userId>`)
 * before this tab revokes the Supabase session, so other open mobile/desktop tabs sign out immediately.
 */
export async function broadcastGlobalSignOut<TChannel extends RealtimeSendChannel>(
  supabase: RealtimeClientLike<TChannel>,
  userId: string
): Promise<void> {
  if (!userId) return;
  broadcastSameBrowserAuthSync("signed_out", userId);

  const channelName = `user-sync-${userId}`;
  const payload: Record<string, unknown> = {
    userId,
    originClientId: getTabClientId(),
    at: Date.now()
  };

  try {
    const existing = supabase
      .getChannels?.()
      .find((ch) => typeof ch.topic === "string" && ch.topic.endsWith(channelName));

    if (existing) {
      await Promise.race([
        existing.send({ type: "broadcast", event: "force_signout", payload }),
        new Promise((resolve) => setTimeout(resolve, 450))
      ]);
      return;
    }

    const tempChannel = supabase.channel(channelName);
    await Promise.race([
      new Promise<void>((resolve) => {
        tempChannel.subscribe((status) => {
          if (status === "SUBSCRIBED") {
            void tempChannel
              .send({ type: "broadcast", event: "force_signout", payload })
              .finally(() => resolve());
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
            resolve();
          }
        });
      }),
      new Promise<void>((resolve) => setTimeout(resolve, 500))
    ]);
    supabase.removeChannel?.(tempChannel);
  } catch {
    // Best-effort real-time broadcast; revoked refresh token + wake-up verification serves as fallback
  }
}

/**
 * Applies a cloud-synced `"light" | "dark"` theme preference to DOM + localStorage
 * and notifies Header without triggering a write-back loop.
 */
export function applySyncedThemePreference(rawTheme: unknown): void {
  if (typeof window === "undefined") return;
  if (rawTheme !== "light" && rawTheme !== "dark") return;
  try {
    const current = document.documentElement.getAttribute("data-theme");
    if (current === rawTheme) return;
    localStorage.setItem("wattwatch-theme", rawTheme);
    document.documentElement.setAttribute("data-theme", rawTheme);
    if (rawTheme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
    window.dispatchEvent(
      new CustomEvent("wattwatch:theme-sync", { detail: { theme: rawTheme } })
    );
  } catch {
    // Ignore storage errors
  }
}
