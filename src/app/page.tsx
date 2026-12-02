"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import dynamic from "next/dynamic";
import type { User } from "@supabase/supabase-js";
import { AuthHeader } from "@/components/AuthHeader";
import { AuthView } from "@/components/AuthView";
import { ToastProvider, useToast } from "@/components/ui/Toast";
import {
  hasStoredSupabaseSession,
  disablePairedAuthPersistence,
  PAIRED_AUTH_UID_STORAGE_KEY
} from "@/lib/pairedAuthStorage";
import {
  AUTH_SYNC_CHANNEL,
  broadcastSameBrowserAuthSync,
  getTabClientId,
  isRevokedAuthError,
  shouldVerifySessionOnResume,
  type AuthSyncBroadcastPayload
} from "@/lib/crossDeviceSync";
import { getBrowserSupabaseClientAsync } from "@/lib/supabaseLoader";
import {
  clearTransientNavigationParams,
  isRegistrationInProgress
} from "@/lib/authHelpers";

const WattWatchAuthenticatedWorkspace = dynamic(
  () =>
    import("@/components/WattWatchAuthenticatedWorkspace").then(
      (m) => m.WattWatchAuthenticatedWorkspace
    ),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] flex flex-col auth-page-root">
        <main id="main-content" className="flex-1 min-w-0 w-full max-w-full overflow-x-clip auth-main-container">
          <div className="auth-page-wrapper">
            <div className="auth-scenic-stage">
              <div className="flex flex-col items-center justify-center py-20 text-center">
                <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mb-4" />
                <span className="text-xs font-mono uppercase tracking-wider text-[var(--text-muted)]">
                  Loading WattWatch Dashboard...
                </span>
              </div>
            </div>
          </div>
        </main>
      </div>
    )
  }
);

function WattWatchAuthGate() {
  const { success, info } = useToast();
  const [user, setUser] = useState<User | null>(null);
  const [pendingRecovery, setPendingRecovery] = useState(false);
  const lastVerifiedAtRef = useRef<number>(0);
  const lastHiddenAtRef = useRef<number>(0);

  useEffect(() => {
    // 1. Purge legacy global keys once per browser so returning visits skip 7 synchronous writes
    try {
      const LEGACY_PURGE_FLAG = "wattwatch-legacy-keys-purged-v1";
      if (localStorage.getItem(LEGACY_PURGE_FLAG) !== "1") {
        localStorage.removeItem("wattwatch-rate");
        localStorage.removeItem("wattwatch-rate-confirmed");
        localStorage.removeItem("wattwatch-baseline");
        localStorage.removeItem("wattwatch-baseline-measured");
        localStorage.removeItem("wattwatch-monthly-budget");
        localStorage.removeItem("wattwatch-appliances");
        localStorage.removeItem("wattwatch-show-guide");
        localStorage.setItem(LEGACY_PURGE_FLAG, "1");
      }
    } catch (_) {}

    // Defer Service Worker registration until browser is idle in production;
    // in dev, unregister any old SW & clear static cache so unhashed dev chunks never go stale.
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      if (process.env.NODE_ENV === "production") {
        const reg = () => {
          navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
        };
        if ("requestIdleCallback" in window) {
          (window as Window & { requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback(reg, { timeout: 2500 });
        } else {
          setTimeout(reg, 1200);
        }
      } else {
        navigator.serviceWorker
          .getRegistrations()
          .then((regs) => Promise.all(regs.map((r) => r.unregister())))
          .catch(() => {});
        if ("caches" in window) {
          caches
            .keys()
            .then((keys) =>
              Promise.all(
                keys
                  .filter((key) => key.startsWith("wattwatch-static-"))
                  .map((key) => caches.delete(key))
              )
            )
            .catch(() => {});
        }
      }
    }

    // Cold signed-out visitors skip loading @supabase/supabase-js until login interaction
    if (!hasStoredSupabaseSession()) {
      document.documentElement.removeAttribute("data-session");
      return;
    }

    let isCancelled = false;
    let authSub: { unsubscribe: () => void } | null = null;

    if (process.env.NODE_ENV !== "production" && typeof window !== "undefined") {
      const p = new URLSearchParams(window.location.search);
      if (p.get("demo") === "true" || p.get("preview") === "true") {
        setUser({ id: "demo-user-1", email: "researcher@sjc-maasin.edu.ph" } as User);
        return;
      }
    }

    void getBrowserSupabaseClientAsync().then((supabase) => {
      if (isCancelled) return;
      supabase.auth
        .getSession()
        .then(({ data }) => {
          if (isCancelled) return;
          const initialUser =
            data?.session?.user && !data.session.user.is_anonymous ? data.session.user : null;
          if (!initialUser) {
            document.documentElement.removeAttribute("data-session");
          }
          setUser(initialUser);
        })
        .catch(() => {
          if (!isCancelled) {
            document.documentElement.removeAttribute("data-session");
          }
        });

      const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
        if (isRegistrationInProgress()) return;
        const validUser = session?.user && !session.user.is_anonymous ? session.user : null;
        if (event === "PASSWORD_RECOVERY") {
          setPendingRecovery(true);
        }
        if (validUser) {
          document.documentElement.setAttribute("data-session", "1");
        } else {
          document.documentElement.removeAttribute("data-session");
        }
        setUser((prev) => {
          if (prev?.id === validUser?.id && (prev?.email ?? null) === (validUser?.email ?? null)) {
            return prev;
          }
          return validUser;
        });
      });
      authSub = authListener.subscription;
    });

    return () => {
      isCancelled = true;
      authSub?.unsubscribe();
    };
  }, []);

  const handleUserChange = useCallback((nextUser: User | null) => {
    if (nextUser) {
      document.documentElement.setAttribute("data-session", "1");
      lastVerifiedAtRef.current = Date.now();
      broadcastSameBrowserAuthSync("signed_in", nextUser.id);
    } else {
      document.documentElement.removeAttribute("data-session");
      clearTransientNavigationParams();
      setPendingRecovery(false);
      broadcastSameBrowserAuthSync("signed_out", null);
    }
    setUser(nextUser);
  }, []);

  // Cross-tab & wake-up session revocation sync (e.g., signed out on phone while desktop was sleeping)
  useEffect(() => {
    if (typeof window === "undefined") return;
    let isCancelled = false;

    const performLocalSignOut = async (notifyReason?: string) => {
      disablePairedAuthPersistence();
      try {
        const supabase = await getBrowserSupabaseClientAsync();
        await supabase.auth.signOut({ scope: "local" }).catch(() => {});
      } catch (_) {}
      if (isCancelled) return;
      document.documentElement.removeAttribute("data-session");
      clearTransientNavigationParams();
      setPendingRecovery(false);
      setUser(null);
      if (notifyReason) {
        info(notifyReason, "Signed Out");
      }
    };

    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        bc = new BroadcastChannel(AUTH_SYNC_CHANNEL);
        bc.onmessage = (event: MessageEvent<AuthSyncBroadcastPayload>) => {
          const msg = event.data;
          if (!msg || msg.originClientId === getTabClientId()) return;
          if (msg.type === "signed_out") {
            void performLocalSignOut("Signed out in another tab or device.");
          }
        };
      } catch (_) {}
    }

    const handleStorageSync = (e: StorageEvent) => {
      if (e.key === PAIRED_AUTH_UID_STORAGE_KEY && !e.newValue && user && user.id !== "demo-user-1") {
        void performLocalSignOut("Signed out from another tab.");
      }
    };
    window.addEventListener("storage", handleStorageSync);

    const verifyActiveSession = async (force = false) => {
      if (!user || user.id === "demo-user-1") return;
      const now = Date.now();
      const awayMs = lastHiddenAtRef.current > 0 ? now - lastHiddenAtRef.current : 0;
      if (!force && !shouldVerifySessionOnResume(lastVerifiedAtRef.current, now, awayMs)) {
        return;
      }
      lastVerifiedAtRef.current = now;
      try {
        const supabase = await getBrowserSupabaseClientAsync();
        const { data, error } = await supabase.auth.getUser();
        if (isCancelled) return;
        if (isRevokedAuthError(error) || !data?.user || data.user.id !== user.id) {
          void performLocalSignOut("Your session was signed out from another device.");
        }
      } catch (_) {}
    };

    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        lastHiddenAtRef.current = Date.now();
        return;
      }
      if (document.visibilityState === "visible") {
        void verifyActiveSession(false);
      }
    };

    const handleFocus = () => {
      void verifyActiveSession(false);
    };

    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        void verifyActiveSession(true);
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("pageshow", handlePageShow);

    return () => {
      isCancelled = true;
      bc?.close();
      window.removeEventListener("storage", handleStorageSync);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("pageshow", handlePageShow);
    };
  }, [user, info]);

  if (user) {
    return (
      <WattWatchAuthenticatedWorkspace
        initialUser={user}
        initialPasswordRecovery={pendingRecovery}
        onUserChange={handleUserChange}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] flex flex-col auth-page-root">
      <a href="#main-content" className="skip-link print-hide">
        Skip to main content
      </a>

      <AuthHeader />

      <main id="main-content" className="flex-1 min-w-0 w-full max-w-full overflow-x-clip auth-main-container">
        <div className="auth-page-wrapper">
          <div className="auth-scenic-stage">
            <div className="auth-session-boot flex flex-col items-center justify-center py-20 text-center">
              <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mb-4" />
              <span className="text-xs font-mono uppercase tracking-wider text-[var(--text-muted)]">
                Connecting to WattWatch...
              </span>
            </div>
            <div className="auth-guest-shell w-full flex flex-col items-center">
              <AuthView
                onAuthSuccess={(authedUser) => {
                  // Clear any stale ?tab=analysis or ?modal= query params so
                  // every interactive login opens cleanly on the Dashboard.
                  clearTransientNavigationParams();
                  document.documentElement.setAttribute("data-session", "1");
                  setUser(authedUser);
                  success(`Signed in as ${authedUser.email}. Cloud profile synced!`, "Welcome to WattWatch");
                }}
                isLive={false}
              />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

export default function WattWatchDashboardPage() {
  return (
    <ToastProvider>
      <WattWatchAuthGate />
    </ToastProvider>
  );
}
