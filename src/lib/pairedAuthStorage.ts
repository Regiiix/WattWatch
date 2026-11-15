export const PAIRED_AUTH_UID_STORAGE_KEY = "wattwatch-paired-auth-uid";

export interface SyncStorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
  length?: number;
  key?: (index: number) => string | null;
}

function isSupabaseAuthTokenKey(key: string): boolean {
  return key.startsWith("sb-") && key.includes("-auth-token");
}

function isAuthVerifierKey(key: string): boolean {
  return key.includes("code-verifier");
}

export function extractUserIdFromAuthPayload(rawValue: string | null): string | null {
  if (!rawValue) return null;
  try {
    const parsed = JSON.parse(rawValue) as {
      user?: { id?: string | null } | null;
      currentSession?: { user?: { id?: string | null } | null } | null;
    };
    const uid = parsed?.user?.id ?? parsed?.currentSession?.user?.id ?? null;
    return typeof uid === "string" && uid.length > 0 ? uid : null;
  } catch {
    return null;
  }
}

function listStorageKeys(store: SyncStorageLike | null | undefined): string[] {
  if (!store || typeof store.length !== "number" || typeof store.key !== "function") {
    return [];
  }
  const keys: string[] = [];
  for (let i = 0; i < store.length; i += 1) {
    const k = store.key(i);
    if (typeof k === "string") keys.push(k);
  }
  return keys;
}

/**
 * Storage adapter that persists Supabase Auth tokens into `localStorage` ONLY for
 * the user currently marked as the actively paired smart-plug owner (`PAIRED_AUTH_UID_STORAGE_KEY`).
 * Any unpaired account strictly uses ephemeral `sessionStorage` so tab/app closures do not
 * auto-login unrelated or unpaired accounts.
 */
export function createPairedAwareStorage(
  sessionStore: SyncStorageLike,
  localStore: SyncStorageLike
): SyncStorageLike {
  return {
    getItem(key: string): string | null {
      try {
        const sessionVal = sessionStore.getItem(key);
        if (sessionVal !== null) return sessionVal;

        const pairedUid = localStore.getItem(PAIRED_AUTH_UID_STORAGE_KEY);
        if (!pairedUid) return null;

        const localVal = localStore.getItem(key);
        if (localVal === null) return null;

        if (isSupabaseAuthTokenKey(key) && !isAuthVerifierKey(key)) {
          const payloadUid = extractUserIdFromAuthPayload(localVal);
          if (!payloadUid || payloadUid !== pairedUid) {
            localStore.removeItem(key);
            return null;
          }
        }
        return localVal;
      } catch {
        return null;
      }
    },

    setItem(key: string, value: string): void {
      try {
        sessionStore.setItem(key, value);
      } catch {}

      try {
        const pairedUid = localStore.getItem(PAIRED_AUTH_UID_STORAGE_KEY);
        if (!pairedUid) {
          if (isSupabaseAuthTokenKey(key)) {
            localStore.removeItem(key);
          }
          return;
        }

        if (isSupabaseAuthTokenKey(key) && !isAuthVerifierKey(key)) {
          const payloadUid = extractUserIdFromAuthPayload(value);
          if (payloadUid && payloadUid === pairedUid) {
            localStore.setItem(key, value);
          } else {
            localStore.removeItem(key);
          }
        }
      } catch {}
    },

    removeItem(key: string): void {
      try {
        sessionStore.removeItem(key);
      } catch {}
      try {
        localStore.removeItem(key);
      } catch {}
    }
  };
}

export function getPairedAuthUserId(localStore?: SyncStorageLike | null): string | null {
  const targetLocal =
    localStore ?? (typeof window !== "undefined" ? window.localStorage : null);
  if (!targetLocal) return null;
  try {
    const uid = targetLocal.getItem(PAIRED_AUTH_UID_STORAGE_KEY);
    return uid && uid.length > 0 ? uid : null;
  } catch {
    return null;
  }
}

export function enablePairedAuthPersistence(
  userId: string,
  sessionStore?: SyncStorageLike | null,
  localStore?: SyncStorageLike | null
): void {
  if (!userId) return;
  const targetSession =
    sessionStore ?? (typeof window !== "undefined" ? window.sessionStorage : null);
  const targetLocal =
    localStore ?? (typeof window !== "undefined" ? window.localStorage : null);
  if (!targetSession || !targetLocal) return;

  try {
    targetLocal.setItem(PAIRED_AUTH_UID_STORAGE_KEY, userId);

    for (const k of listStorageKeys(targetLocal)) {
      if (isSupabaseAuthTokenKey(k)) {
        const uid = extractUserIdFromAuthPayload(targetLocal.getItem(k));
        if (uid !== userId) {
          targetLocal.removeItem(k);
        }
      }
    }

    for (const k of listStorageKeys(targetSession)) {
      if (isSupabaseAuthTokenKey(k) && !isAuthVerifierKey(k)) {
        const val = targetSession.getItem(k);
        const uid = extractUserIdFromAuthPayload(val);
        if (val && uid === userId) {
          targetLocal.setItem(k, val);
        }
      }
    }
  } catch {}
}

export function disablePairedAuthPersistence(
  localStore?: SyncStorageLike | null
): void {
  const targetLocal =
    localStore ?? (typeof window !== "undefined" ? window.localStorage : null);
  if (!targetLocal) return;

  try {
    targetLocal.removeItem(PAIRED_AUTH_UID_STORAGE_KEY);
    for (const k of listStorageKeys(targetLocal)) {
      if (isSupabaseAuthTokenKey(k)) {
        targetLocal.removeItem(k);
      }
    }
  } catch {}
}

/**
 * Synchronous, SDK-free session presence check so cold unauthenticated visits
 * can render AuthView immediately without downloading @supabase/supabase-js upfront.
 */
export function hasStoredSupabaseSession(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const search = window.location.search || "";
    const hash = window.location.hash || "";
    if (hash.length > 1) return true;
    if (/(\?|&)(access_token|refresh_token|code|demo|preview|type=recovery|error_description)=/i.test(search)) {
      return true;
    }

    const ss = window.sessionStorage;
    for (const k of listStorageKeys(ss)) {
      if (isSupabaseAuthTokenKey(k) && !isAuthVerifierKey(k)) {
        if (extractUserIdFromAuthPayload(ss.getItem(k))) return true;
      }
    }

    const ls = window.localStorage;
    const pairedUid = getPairedAuthUserId(ls);
    if (pairedUid) {
      for (const k of listStorageKeys(ls)) {
        if (isSupabaseAuthTokenKey(k) && !isAuthVerifierKey(k)) {
          if (extractUserIdFromAuthPayload(ls.getItem(k)) === pairedUid) return true;
        }
      }
    }
  } catch {
    return true;
  }
  return false;
}
