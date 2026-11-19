export interface DevicePresenceRow {
  device_id: string;
  is_paired: boolean;
  owner_token: string | null;
  voltage_v: number;
  last_seen_at: string;
  updated_at?: string;
}

export interface ResolvedPresenceOwnership {
  isPaired: boolean;
  isOwnerPaired: boolean | null;
  isPairedByOtherUser: boolean | null;
}

/**
 * Computes the SHA-256 hex token matching Postgres `device_presence.owner_token`
 * (`encode(digest(user_id || ':' || device_id, 'sha256'), 'hex')`) when Web Crypto
 * is available in the browser context.
 */
export async function computeClientOwnerToken(
  userId: string | null | undefined,
  deviceId: string
): Promise<string | null> {
  if (!userId || !deviceId) return null;
  if (typeof globalThis === "undefined" || !globalThis.crypto?.subtle) {
    return null;
  }
  try {
    const encoded = new TextEncoder().encode(`${userId}:${deviceId}`);
    const digest = await globalThis.crypto.subtle.digest("SHA-256", encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  } catch {
    return null;
  }
}

/**
 * Resolves ownership status from a sanitized `device_presence` row without
 * ever exposing raw `user_id` values over Realtime.
 */
export function resolvePresenceOwnership(
  row: Pick<DevicePresenceRow, "is_paired" | "owner_token">,
  callerToken: string | null
): ResolvedPresenceOwnership {
  const isPaired = Boolean(row.is_paired && row.owner_token);
  if (!isPaired) {
    return {
      isPaired: false,
      isOwnerPaired: false,
      isPairedByOtherUser: false
    };
  }
  if (!callerToken) {
    return {
      isPaired: true,
      isOwnerPaired: null,
      isPairedByOtherUser: null
    };
  }
  const isMine = row.owner_token === callerToken;
  return {
    isPaired: true,
    isOwnerPaired: isMine,
    isPairedByOtherUser: !isMine
  };
}
