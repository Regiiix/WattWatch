"use client";

import React, { useEffect, useRef, useState } from "react";
import { WifiOffIcon } from "@/components/ui/icons";
import { useToast } from "@/components/ui/Toast";

export const NetworkOfflineBanner: React.FC = () => {
  const { info } = useToast();
  const [isOffline, setIsOffline] = useState(false);
  const wasOfflineRef = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const initialOffline = !window.navigator.onLine;
    setIsOffline(initialOffline);
    wasOfflineRef.current = initialOffline;

    const handleOffline = () => {
      wasOfflineRef.current = true;
      setIsOffline(true);
    };

    const handleOnline = () => {
      const hadDropped = wasOfflineRef.current;
      wasOfflineRef.current = false;
      setIsOffline(false);
      if (hadDropped) {
        info("Internet connection restored. Live readings and cloud sync resumed.", "Back Online");
      }
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, [info]);

  if (!isOffline) return null;

  return (
    <div className="ww-page-shell w-full px-3 sm:px-6 lg:px-10 xl:px-12 pt-3 print-hide">
      <div
        id="network-offline-banner"
        role="alert"
        aria-live="assertive"
        className="rounded-xl border border-amber-500/40 bg-amber-500/15 text-amber-900 dark:text-amber-200 px-3.5 py-2.5 text-xs sm:text-sm font-medium flex items-center gap-2.5 shadow-sm"
      >
        <WifiOffIcon size={16} className="shrink-0 text-amber-600 dark:text-amber-400" />
        <span>
          You&apos;re offline — live plug readings and cloud sync are paused until your internet reconnects.
        </span>
      </div>
    </div>
  );
};
