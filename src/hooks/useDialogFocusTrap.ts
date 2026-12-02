"use client";

import { useEffect, type RefObject } from "react";

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'details > summary',
  '[tabindex]:not([tabindex="-1"])'
].join(", ");

function getVisibleFocusableElements(container: HTMLElement): HTMLElement[] {
  const nodes = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  return nodes.filter((el) => {
    if (el.hasAttribute("disabled") || el.getAttribute("aria-disabled") === "true") {
      return false;
    }
    if (el.closest("[hidden], [aria-hidden='true'], [inert]")) {
      return false;
    }
    // Elements inside an inactive <details> body are hidden unless they are the <summary>
    const closedDetails = el.closest("details:not([open])");
    if (closedDetails && el.tagName.toLowerCase() !== "summary") {
      return false;
    }
    return el.offsetParent !== null || el.getClientRects().length > 0;
  });
}

/**
 * Traps Tab/Shift+Tab keyboard navigation inside an open modal dialog
 * and restores focus to the previously focused trigger element when closed.
 */
export function useDialogFocusTrap(
  isOpen: boolean,
  dialogRef: RefObject<HTMLElement | null>
): void {
  useEffect(() => {
    if (!isOpen || typeof document === "undefined") return;

    const previousActiveElement =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const rafId = window.requestAnimationFrame(() => {
      const dialog = dialogRef.current;
      if (!dialog) return;
      const active = document.activeElement;
      if (active instanceof HTMLElement && dialog.contains(active)) {
        return;
      }
      const focusables = getVisibleFocusableElements(dialog);
      if (focusables.length > 0) {
        focusables[0].focus({ preventScroll: true });
      } else {
        dialog.focus({ preventScroll: true });
      }
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const dialog = dialogRef.current;
      if (!dialog) return;

      const focusables = getVisibleFocusableElements(dialog);
      if (focusables.length === 0) {
        e.preventDefault();
        dialog.focus({ preventScroll: true });
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;

      if (!active || !dialog.contains(active)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
        return;
      }

      if (e.shiftKey) {
        if (active === first || active === dialog) {
          e.preventDefault();
          last.focus();
        }
      } else if (active === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener("keydown", handleKeyDown, true);
      if (previousActiveElement && previousActiveElement.isConnected) {
        window.requestAnimationFrame(() => {
          if (previousActiveElement.isConnected) {
            previousActiveElement.focus({ preventScroll: true });
          }
        });
      }
    };
  }, [isOpen, dialogRef]);
}
