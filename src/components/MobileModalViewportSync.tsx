"use client";

import { useEffect } from "react";

const MODAL_FOCUS_SELECTOR =
  ".dialog-box, .modal-content, .tariff-popover, .analysis-popover, .print-modal-window";

/**
 * Returns true on touch-primary or narrow viewports where auto-focusing a text
 * field on modal open would unexpectedly pop up the on-screen keyboard.
 */
export function isTouchOrNarrowViewport(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return (
      window.matchMedia("(pointer: coarse)").matches ||
      window.innerWidth < 768
    );
  } catch {
    return window.innerWidth < 768;
  }
}

/**
 * Keeps CSS custom properties synchronized with `window.visualViewport` so
 * centered modals and popovers resize and re-center above the mobile virtual
 * keyboard, and scrolls newly focused modal fields into view after keyboard animation.
 */
export function MobileModalViewportSync() {
  useEffect(() => {
    if (typeof window === "undefined") return;

    const root = document.documentElement;
    let focusScrollTimer: number | null = null;
    let keyboardSettleTimer: number | null = null;

    const syncViewport = () => {
      const vv = window.visualViewport;
      const vh = vv ? vv.height : window.innerHeight;
      const vo = vv ? vv.offsetTop : 0;
      const layoutHeight = window.innerHeight || vh;
      const keyboardDelta = Math.max(0, Math.round(layoutHeight - vh));
      const keyboardBottom = Math.max(0, Math.round(layoutHeight - vh - vo));
      const keyboardOpen = keyboardDelta > 110;

      root.style.setProperty("--ww-vvh", `${Math.max(200, Math.round(vh))}px`);
      root.style.setProperty("--ww-vvo", `${Math.max(0, Math.round(vo))}px`);
      root.style.setProperty("--ww-kb-inset", `${keyboardDelta}px`);
      root.style.setProperty("--ww-kb-bottom", `${keyboardBottom}px`);
      root.classList.toggle("ww-keyboard-open", keyboardOpen);
    };

    const scrollFocusedControlIntoView = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return;
      const tag = target.tagName;
      if (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") return;
      if (!target.closest(MODAL_FOCUS_SELECTOR)) return;

      if (focusScrollTimer !== null) {
        window.clearTimeout(focusScrollTimer);
      }
      focusScrollTimer = window.setTimeout(() => {
        syncViewport();
        try {
          target.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
        } catch {
          target.scrollIntoView({ block: "nearest", inline: "nearest" });
        }
      }, 140);
    };

    const handleFocusIn = (e: FocusEvent) => {
      syncViewport();
      scrollFocusedControlIntoView(e.target);
    };

    const handleFocusOut = () => {
      if (keyboardSettleTimer !== null) {
        window.clearTimeout(keyboardSettleTimer);
      }
      keyboardSettleTimer = window.setTimeout(syncViewport, 120);
    };

    syncViewport();

    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener("resize", syncViewport);
      vv.addEventListener("scroll", syncViewport);
    }
    window.addEventListener("resize", syncViewport);
    document.addEventListener("focusin", handleFocusIn, true);
    document.addEventListener("focusout", handleFocusOut, true);

    return () => {
      if (focusScrollTimer !== null) window.clearTimeout(focusScrollTimer);
      if (keyboardSettleTimer !== null) window.clearTimeout(keyboardSettleTimer);
      if (vv) {
        vv.removeEventListener("resize", syncViewport);
        vv.removeEventListener("scroll", syncViewport);
      }
      window.removeEventListener("resize", syncViewport);
      document.removeEventListener("focusin", handleFocusIn, true);
      document.removeEventListener("focusout", handleFocusOut, true);
      root.style.removeProperty("--ww-vvh");
      root.style.removeProperty("--ww-vvo");
      root.style.removeProperty("--ww-kb-inset");
      root.style.removeProperty("--ww-kb-bottom");
      root.classList.remove("ww-keyboard-open");
    };
  }, []);

  return null;
}
