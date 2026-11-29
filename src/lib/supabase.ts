import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  PAIRED_AUTH_UID_STORAGE_KEY,
  createPairedAwareStorage,
  disablePairedAuthPersistence,
  enablePairedAuthPersistence,
  extractUserIdFromAuthPayload,
  getPairedAuthUserId,
  type SyncStorageLike
} from "./pairedAuthStorage.ts";

export {
  PAIRED_AUTH_UID_STORAGE_KEY,
  createPairedAwareStorage,
  disablePairedAuthPersistence,
  enablePairedAuthPersistence,
  extractUserIdFromAuthPayload,
  getPairedAuthUserId,
  type SyncStorageLike
};

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

let browserClient: SupabaseClient | null = null;

export const createBrowserSupabaseClient = (): SupabaseClient => {
  if (typeof window === "undefined") {
    return createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false
      }
    });
  }

  if (!browserClient) {
    browserClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        storage: createPairedAwareStorage(window.sessionStorage, window.localStorage),
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    });
  }
  return browserClient;
};

let serverAnonClient: SupabaseClient | null = null;
let serverAdminClient: SupabaseClient | null = null;
let serverAdminCacheKey = "";

export const createServerSupabaseAnon = () => {
  if (!serverAnonClient) {
    serverAnonClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false
      }
    });
  }
  return serverAnonClient;
};

export const createServerSupabaseAdmin = () => {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || supabaseAnonKey;
  const cacheKey = `${supabaseUrl}|${serviceKey}`;
  if (!serverAdminClient || serverAdminCacheKey !== cacheKey) {
    serverAdminCacheKey = cacheKey;
    serverAdminClient = createClient(supabaseUrl, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false
      }
    });
  }
  return serverAdminClient;
};
