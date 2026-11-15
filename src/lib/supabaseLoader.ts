let cachedSupabaseModule: Promise<typeof import("@/lib/supabase")> | null = null;

export function loadSupabaseModule() {
  if (!cachedSupabaseModule) {
    cachedSupabaseModule = import("@/lib/supabase");
  }
  return cachedSupabaseModule;
}

export async function getBrowserSupabaseClientAsync() {
  const mod = await loadSupabaseModule();
  return mod.createBrowserSupabaseClient();
}
