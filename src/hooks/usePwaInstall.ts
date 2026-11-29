"use client";

import { useState, useEffect, useCallback, useMemo } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

interface NavigatorWithInstall extends Navigator {
  standalone?: boolean;
  install?: () => Promise<void>;
}

export interface PwaInstallState {
  /** True when the app is already running inside an installed PWA window */
  isInstalled: boolean;
  /** True when native 1-tap prompt (navigator.install or beforeinstallprompt) is ready */
  canNativeInstall: boolean;
  /** True when we should show an Install CTA (native prompt OR mobile/desktop fallback instructions) */
  showInstallCta: boolean;
  /** Platform classification for friendly step-by-step fallback guidance */
  platform: "ios" | "android" | "desktop";
  /** True when user previously dismissed the compact mobile banner cleanly */
  isBannerDismissed: boolean;
  /** Triggers native browser installation immediately (preserving transient user activation) or opens help guide */
  promptInstall: () => Promise<"installed" | "dismissed" | "guide">;
  /** Opens the manual install guide modal directly */
  isGuideOpen: boolean;
  openGuide: () => void;
  closeGuide: () => void;
  dismissBanner: () => void;
  isInstalling: boolean;
}

const DISMISS_STORAGE_KEY = "wattwatch-pwa-banner-dismissed";

export function usePwaInstall(): PwaInstallState {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [platform, setPlatform] = useState<"ios" | "android" | "desktop">("desktop");
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [isBannerDismissed, setIsBannerDismissed] = useState(false);
  const [isInstalling, setIsInstalling] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const nav = window.navigator as NavigatorWithInstall;
    const ua = nav.userAgent || "";
    const isIosDevice =
      /iPad|iPhone|iPod/.test(ua) ||
      (nav.platform === "MacIntel" && typeof nav.maxTouchPoints === "number" && nav.maxTouchPoints > 1);
    const isAndroidDevice = /Android/i.test(ua);
    setPlatform(isIosDevice ? "ios" : isAndroidDevice ? "android" : "desktop");

    const checkStandalone = () => {
      const standaloneMatch =
        window.matchMedia?.("(display-mode: standalone)")?.matches ||
        window.matchMedia?.("(display-mode: minimal-ui)")?.matches ||
        nav.standalone === true;
      setIsInstalled(Boolean(standaloneMatch));
    };
    checkStandalone();

    try {
      if (localStorage.getItem(DISMISS_STORAGE_KEY) === "true") {
        setIsBannerDismissed(true);
      }
    } catch (_) {}

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setIsGuideOpen(false);
    };

    const mql = window.matchMedia?.("(display-mode: standalone)");
    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleAppInstalled);
    mql?.addEventListener?.("change", checkStandalone);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleAppInstalled);
      mql?.removeEventListener?.("change", checkStandalone);
    };
  }, []);

  const supportsWebInstallApi =
    typeof navigator !== "undefined" && typeof (navigator as NavigatorWithInstall).install === "function";

  const canNativeInstall = !isInstalled && (supportsWebInstallApi || Boolean(deferredPrompt));
  const showInstallCta = !isInstalled;

  const promptInstall = useCallback(async (): Promise<"installed" | "dismissed" | "guide"> => {
    if (isInstalled) return "installed";
    const nav = window.navigator as NavigatorWithInstall;

    if (typeof nav.install === "function") {
      setIsInstalling(true);
      try {
        await nav.install();
        setIsInstalled(true);
        return "installed";
      } catch (err) {
        if ((err as Error)?.name === "AbortError") {
          return "dismissed";
        }
        setIsGuideOpen(true);
        return "guide";
      } finally {
        setIsInstalling(false);
      }
    }

    if (deferredPrompt) {
      const promptEvent = deferredPrompt;
      // Single-use prompt event: clear state before awaiting userChoice
      setDeferredPrompt(null);
      setIsInstalling(true);
      try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        if (choice.outcome === "accepted") {
          setIsInstalled(true);
          return "installed";
        }
        return "dismissed";
      } catch (_) {
        setIsGuideOpen(true);
        return "guide";
      } finally {
        setIsInstalling(false);
      }
    }

    setIsGuideOpen(true);
    return "guide";
  }, [deferredPrompt, isInstalled]);

  const dismissBanner = useCallback(() => {
    setIsBannerDismissed(true);
    try {
      localStorage.setItem(DISMISS_STORAGE_KEY, "true");
    } catch (_) {}
  }, []);

  const openGuide = useCallback(() => setIsGuideOpen(true), []);
  const closeGuide = useCallback(() => setIsGuideOpen(false), []);

  return useMemo(
    () => ({
      isInstalled,
      canNativeInstall,
      showInstallCta,
      platform,
      isBannerDismissed,
      promptInstall,
      isGuideOpen,
      openGuide,
      closeGuide,
      dismissBanner,
      isInstalling
    }),
    [
      isInstalled,
      canNativeInstall,
      showInstallCta,
      platform,
      isBannerDismissed,
      promptInstall,
      isGuideOpen,
      openGuide,
      closeGuide,
      dismissBanner,
      isInstalling
    ]
  );
}
