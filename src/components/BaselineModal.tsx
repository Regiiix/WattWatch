"use client";

import React, { useState, useEffect, useRef } from "react";
import { formatWatts } from "@/lib/formatters";
import { XIcon, ZapIcon, CheckIcon, AlertCircleIcon, ClockIcon, RotateCwIcon } from "@/components/ui/icons";
import { useDialogFocusTrap } from "@/hooks/useDialogFocusTrap";

interface BaselineModalProps {
  isOpen: boolean;
  onClose: () => void;
  isLive?: boolean;
  livePower?: number;
  currentBaseline?: number;
  onSaveBaseline: (newBaseline: number) => void;
}

export const BaselineModal: React.FC<BaselineModalProps> = ({
  isOpen,
  onClose,
  isLive = false,
  livePower = 0,
  currentBaseline = 0,
  onSaveBaseline
}) => {
  const [step, setStep] = useState<"ready" | "measuring" | "complete">("ready");
  const [countdown, setCountdown] = useState<number>(10);
  const [samples, setSamples] = useState<number[]>([]);
  const [measuredResult, setMeasuredResult] = useState<number>(currentBaseline > 0 ? currentBaseline : 1.0);
  const livePowerRef = useRef(livePower);
  const isLiveRef = useRef(isLive);
  const stepRef = useRef(step);
  const backdropMouseDownRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocusTrap(isOpen, dialogRef);

  // Keep live refs up-to-date
  useEffect(() => {
    livePowerRef.current = livePower;
  }, [livePower]);

  useEffect(() => {
    isLiveRef.current = isLive;
  }, [isLive]);

  useEffect(() => {
    stepRef.current = step;
  }, [step]);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Modal open/close body class and escape key listener
  useEffect(() => {
    if (!isOpen) return;
    document.body.classList.add("modal-open");
    setStep("ready");
    setCountdown(10);
    setSamples([]);
    setMeasuredResult(currentBaseline > 0 ? currentBaseline : 1.0);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && stepRef.current !== "measuring") {
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.classList.remove("modal-open");
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  // Handle active 10-second calibration countdown
  useEffect(() => {
    if (step !== "measuring") return;

    let secondsRemaining = 10;
    const collected: number[] = [];

    // Helper to read current physical sensor or fallback
    const getCurrentWatt = () => {
      if (isLiveRef.current && typeof livePowerRef.current === "number") {
        return Math.max(0, livePowerRef.current);
      }
      return 1.0;
    };

    // Immediate first sample
    const initialSample = getCurrentWatt();
    collected.push(initialSample);
    setSamples([...collected]);
    setCountdown(10);

    const timer = setInterval(() => {
      secondsRemaining -= 1;
      const currentVal = getCurrentWatt();
      collected.push(currentVal);
      setSamples([...collected]);
      setCountdown(Math.max(0, secondsRemaining));

      if (secondsRemaining <= 0) {
        clearInterval(timer);
        // Calculate arithmetic mean over collected 10-second samples
        const sum = collected.reduce((a, b) => a + b, 0);
        const avg = collected.length > 0 ? sum / collected.length : currentVal;
        const roundedAvg = Math.max(0, parseFloat(avg.toFixed(1)));
        setMeasuredResult(roundedAvg);
        setStep("complete");
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [step]);

  if (!isOpen) return null;

  const handleStartMeasurement = () => {
    setCountdown(10);
    setSamples([]);
    setStep("measuring");
  };

  const handleApplyBaseline = () => {
    onSaveBaseline(measuredResult);
    onClose();
  };

  const currentLiveWatt =
    isLive && typeof livePower === "number"
      ? Math.max(0, livePower)
      : (step === "complete" ? measuredResult : currentBaseline > 0 ? currentBaseline : 1.0);
  const progressPct = Math.min(100, Math.round(((10 - countdown) / 10) * 100));
  const isHighLoadWarning = isLive && livePower > 15;

  return (
    <div
      className="dialog-backdrop modal-backdrop"
      onMouseDown={(e) => {
        backdropMouseDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropMouseDownRef.current && e.target === e.currentTarget) {
          if (step !== "measuring") onClose();
        }
        backdropMouseDownRef.current = false;
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="dialog-box modal-content ww-modal-shell max-w-lg w-full"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="baseline-modal-title"
      >
        {/* Sticky Header */}
        <div className="ww-modal-header flex items-center justify-between px-4 py-3.5 sm:px-5 sm:py-4 border-b border-[var(--border)] bg-[var(--bg-subtle)]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <ZapIcon size={16} />
            </div>
            <div className="min-w-0">
              <h2 id="baseline-modal-title" className="text-base font-semibold tracking-tight text-[var(--text-heading)]">
                Empty Plug Check
              </h2>
              <p className="ww-modal-subtitle text-xs text-[var(--text-muted)] mt-0.5">
                {isLive ? "Smart plug connected · Ready for quick 10-second check" : "Smart plug offline · Preview mode"}
              </p>
            </div>
          </div>
          {step !== "measuring" && (
            <button
              type="button"
              onClick={onClose}
              className="touch-target inline-flex items-center justify-center p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)] transition-colors shrink-0"
              aria-label="Close dialog"
            >
              <XIcon size={16} />
            </button>
          )}
        </div>

        <div className="ww-modal-body p-4 sm:p-5 space-y-4">

        {/* STEP 1: Ready / Simple High-Impact Explanation */}
        {step === "ready" && (
          <div className="space-y-4">
            {/* Why Check the Plug First Card */}
            <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 space-y-2">
              <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-semibold text-xs">
                <ClockIcon size={15} />
                <span>Why check the smart plug first?</span>
              </div>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                The smart plug uses a tiny bit of electricity (~1W) just to stay turned on. We check and subtract this so you only pay for what your appliance actually uses!
              </p>
            </div>

            {/* Instruction Checklist */}
            <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-1.5">
              <span className="text-xs font-semibold text-[var(--text-heading)] block">
                Quick Setup Step:
              </span>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                <strong className="text-emerald-700 dark:text-emerald-300">Unplug everything from the smart outlet</strong> so WattWatch can run a 10-second check to measure only the plug&apos;s own background power.
              </p>
            </div>

            {/* Warning if High Load Detected */}
            {isHighLoadWarning && (
              <div role="alert" className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-2.5 text-xs text-amber-700 dark:text-amber-300">
                <AlertCircleIcon size={16} className="shrink-0 mt-0.5 text-amber-400" />
                <div className="leading-relaxed">
                  <strong>Appliance still plugged in ({formatWatts(livePower)}):</strong> Please unplug everything from the socket before starting the self-check.
                </div>
              </div>
            )}

            {/* Live Reading Preview */}
            <div className="p-3 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border)] flex justify-between items-center text-xs font-mono">
              <span className="text-[var(--text-muted)]">Empty Plug Power:</span>
              <span className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
                {formatWatts(currentLiveWatt)}
              </span>
            </div>
          </div>
        )}

        {/* STEP 2: Active 10-Second Sampling */}
        {step === "measuring" && (
          <div className="py-6 space-y-5 text-center" role="status" aria-live="polite">
            <div className="countdown-circle">
              <span className="countdown-circle-text">{countdown}s</span>
            </div>

            <div>
              <h3 className="text-base font-semibold text-[var(--text-heading)]">
                Checking Smart Plug...
              </h3>
              <p className="text-xs text-[var(--text-muted)] mt-1 max-w-sm mx-auto">
                Keep the plug empty. Measuring background electricity so your appliance bills stay 100% accurate.
              </p>
            </div>

            {/* Progress Bar & Countdown */}
            <div className="space-y-2 max-w-xs mx-auto">
              <div className="flex justify-between text-xs font-mono text-[var(--text-muted)]">
                <span>Checking... ({samples.length}/10s)</span>
                <span className="text-emerald-700 dark:text-emerald-400 font-bold">{progressPct}%</span>
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill is-live transition-all duration-500"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            {/* Live Instantaneous Reading Tile */}
            <div className="inline-flex items-center gap-3 px-4 py-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] font-mono text-xs shadow-sm">
              <span className="pulse-dot" aria-hidden="true" />
              <span className="text-[var(--text-muted)]">Empty Plug Power:</span>
              <span className="text-emerald-700 dark:text-emerald-400 font-bold text-sm">
                {formatWatts(isLive && typeof livePower === "number" ? Math.max(0, livePower) : 1.0)}
              </span>
            </div>
          </div>
        )}

        {/* STEP 3: Calibration Complete & Confirmation */}
        {step === "complete" && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-center space-y-2">
              <div className="w-10 h-10 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40 mx-auto flex items-center justify-center">
                <CheckIcon size={20} />
              </div>
              <h3 className="text-base font-semibold text-emerald-800 dark:text-emerald-300">
                Self-Check Complete!
              </h3>
              <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto leading-relaxed">
                Your plug uses{" "}
                <strong className="inline-block px-1.5 py-0.5 mx-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-900 dark:text-emerald-200 font-mono text-sm font-bold">
                  {formatWatts(measuredResult)}
                </strong>{" "}
                of background power. WattWatch will now subtract this automatically from all your appliances!
              </p>
            </div>

            {/* Summary Details */}
            <div className="p-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-2 text-xs font-mono">
              <div className="flex justify-between text-[var(--text-muted)]">
                <span>Plug Background Power:</span>
                <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                  {measuredResult > 0 ? `-${formatWatts(measuredResult)}` : "0.0 W"}
                </span>
              </div>
              <div className="pt-2 border-t border-[var(--border)] text-[var(--text-dim)] leading-relaxed">
                Now when you plug in a fan, TV, or ref, you see only what that appliance actually uses.
              </div>
            </div>
          </div>
        )}
        </div>

        {/* Sticky Footer Actions */}
        {step !== "measuring" && (
          <div className="ww-modal-footer px-4 py-3 sm:px-5 sm:py-3.5 border-t border-[var(--border)] bg-[var(--bg-subtle)] grid grid-cols-2 sm:flex sm:items-center sm:justify-between gap-2">
            {step === "ready" ? (
              <>
                <button
                  type="button"
                  className="btn-vercel-ghost w-full sm:w-auto min-w-0 overflow-hidden px-3 sm:px-4 min-h-[44px] sm:ml-auto"
                  onClick={onClose}
                >
                  <span className="truncate">Cancel</span>
                </button>
                <button
                  type="button"
                  className="btn-vercel-primary w-full sm:w-auto min-w-0 overflow-hidden px-3 sm:px-4 min-h-[44px]"
                  onClick={handleStartMeasurement}
                >
                  <ClockIcon size={14} className="shrink-0" />
                  <span className="truncate min-w-0">Start 10s Check</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="btn-vercel-secondary w-full sm:w-auto min-w-0 overflow-hidden px-3 sm:px-4 min-h-[44px] font-semibold flex items-center justify-center gap-1.5"
                  onClick={handleStartMeasurement}
                >
                  <RotateCwIcon size={14} className="text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <span className="truncate min-w-0">Test Again (10s)</span>
                </button>
                <button
                  type="button"
                  className="btn-vercel-primary w-full sm:w-auto min-w-0 overflow-hidden px-3 sm:px-4 min-h-[44px]"
                  onClick={handleApplyBaseline}
                >
                  <CheckIcon size={14} className="shrink-0" />
                  <span className="truncate min-w-0">Save Empty Plug</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
