"use client";

import React, { useEffect, useRef } from "react";
import { XIcon, DownloadIcon, ShareIcon, SmartphoneIcon, CheckIcon } from "@/components/ui/icons";
import { useDialogFocusTrap } from "@/hooks/useDialogFocusTrap";

interface PwaInstallModalProps {
  isOpen: boolean;
  onClose: () => void;
  platform: "ios" | "android" | "desktop";
  canNativeInstall: boolean;
  onTriggerNativeInstall: () => void;
  isInstalling?: boolean;
}

export const PwaInstallModal: React.FC<PwaInstallModalProps> = ({
  isOpen,
  onClose,
  platform,
  canNativeInstall,
  onTriggerNativeInstall,
  isInstalling = false
}) => {
  const backdropMouseDownRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const dialogRef = useRef<HTMLDivElement>(null);
  onCloseRef.current = onClose;

  useDialogFocusTrap(isOpen, dialogRef);

  useEffect(() => {
    if (!isOpen) return;
    document.body.classList.add("modal-open");
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.body.classList.remove("modal-open");
      window.removeEventListener("keydown", handleEsc);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const isIos = platform === "ios";
  const isAndroid = platform === "android";

  return (
    <div
      className="dialog-backdrop modal-backdrop"
      onMouseDown={(e) => {
        backdropMouseDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropMouseDownRef.current && e.target === e.currentTarget) {
          onClose();
        }
        backdropMouseDownRef.current = false;
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="dialog-box modal-content ww-modal-shell max-w-md w-full"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pwa-install-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ww-modal-header flex items-start justify-between gap-3 px-4 py-3.5 sm:px-5 sm:py-4 border-b border-[var(--border)] bg-[var(--bg-subtle)]">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/icons/wattwatch-plug-192.png"
              alt="WattWatch App Icon"
              width={48}
              height={48}
              className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl shadow-md border border-emerald-500/30 shrink-0"
            />
            <div className="min-w-0">
              <h2 id="pwa-install-title" className="text-base font-bold text-[var(--text-heading)] tracking-tight">
                Install WattWatch App
              </h2>
              <p className="ww-modal-subtitle text-xs text-[var(--text-muted)] mt-0.5">
                Add the WattWatch PlugPulse icon to your home screen for 1-tap monitoring.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="touch-target ww-touch-btn rounded-lg text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)] shrink-0"
            aria-label="Close install dialog"
          >
            <XIcon size={18} />
          </button>
        </div>

        <div className="ww-modal-body p-4 sm:p-5 space-y-3">
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-2.5 text-xs text-emerald-900 dark:text-emerald-200 font-medium">
            <CheckIcon size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              Runs full-screen without browser bars, remembers your session, and supports push alerts when timers finish.
            </span>
          </div>

          {canNativeInstall ? (
            <div className="p-3.5 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border)] space-y-3">
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                Your browser is ready for 1-tap installation. Tap below to add <strong className="text-[var(--text-heading)]">WattWatch</strong> with the updated home-screen icon.
              </p>
              <button
                type="button"
                onClick={() => void onTriggerNativeInstall()}
                disabled={isInstalling}
                className="btn-vercel-primary ww-touch-btn w-full min-h-[44px] py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2"
              >
                <DownloadIcon size={16} />
                <span>{isInstalling ? "Opening Installer..." : "Install WattWatch Now"}</span>
              </button>
            </div>
          ) : isIos ? (
            <div className="p-3.5 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border)] space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-heading)]">
                <ShareIcon size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Quick 2-Step Install on iPhone / iPad Safari</span>
              </div>
              <ol className="space-y-2 text-xs text-[var(--text-muted)] pl-5 list-decimal leading-relaxed">
                <li>
                  Tap the <strong className="text-[var(--text-heading)]">Share</strong> button at the bottom toolbar of Safari.
                </li>
                <li>
                  Scroll down and tap <strong className="text-[var(--text-heading)]">Add to Home Screen</strong>, then tap <strong className="text-[var(--text-heading)]">Add</strong>.
                </li>
              </ol>
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border)] space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-heading)]">
                <SmartphoneIcon size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  {isAndroid
                    ? "Quick 2-Step Install on Android Browser"
                    : "Quick Install via Browser Menu"}
                </span>
              </div>
              <ol className="space-y-2 text-xs text-[var(--text-muted)] pl-5 list-decimal leading-relaxed">
                <li>
                  {isAndroid
                    ? "Tap your browser's top-right menu button (⋮ or ≡)."
                    : "Open your browser's address bar install icon or top-right menu (⋮)."}
                </li>
                <li>
                  Select <strong className="text-[var(--text-heading)]">Install app</strong> or <strong className="text-[var(--text-heading)]">Add to Home screen</strong>.
                </li>
              </ol>
            </div>
          )}
        </div>

        <div className="ww-modal-footer flex justify-end px-4 py-3 sm:px-5 sm:py-3.5 border-t border-[var(--border)] bg-[var(--bg-subtle)]">
          <button
            type="button"
            onClick={onClose}
            className="btn-vercel-ghost ww-touch-btn w-full sm:w-auto min-h-[44px]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
