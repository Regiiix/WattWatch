"use client";

import React, { useEffect, useMemo, useState } from "react";
import type { ApplianceRecord } from "@/types";
import {
  MANUAL_LOCK_DURATION_PRESETS,
  MIN_MANUAL_LOCK_HOURS,
  MAX_MANUAL_LOCK_HOURS,
  MIN_MANUAL_LOCK_MINUTES,
  MAX_MANUAL_LOCK_MINUTES,
  clampManualLockHours,
  clampManualLockMinutes,
  hoursToLockSeconds,
  minutesToLockSeconds,
  sanitizeDurationSeconds,
  formatLockDurationLabel,
  formatLockEndClock
} from "@/lib/manualLockTimer";
import { formatWatts } from "@/lib/formatters";
import {
  BellIcon,
  CheckIcon,
  ChevronRightIcon,
  ClockIcon,
  LockIcon,
  ShieldCheckIcon,
  XIcon,
  getApplianceIcon
} from "@/components/ui/icons";

interface ManualLockConfirmModalProps {
  isOpen: boolean;
  appliance: ApplianceRecord | null;
  initialDurationSec: number | null;
  isUpdatingExistingLock?: boolean;
  notificationsArmed: boolean;
  isPaired: boolean;
  onEnableNotifications: () => Promise<void> | void;
  onConfirm: (durationSec: number | null) => Promise<void> | void;
  onCancel: () => void;
}

type Step = 1 | 2 | 3;

const TOTAL_STEPS = 3;

function StepDots({ step }: { step: Step }) {
  return (
    <div className="flex items-center justify-center gap-1.5" aria-hidden="true">
      {([1, 2, 3] as Step[]).map((s) => (
        <span
          key={s}
          className={`rounded-full transition-all duration-300 ${
            s === step
              ? "w-5 h-1.5 bg-sky-500"
              : s < step
              ? "w-1.5 h-1.5 bg-sky-500/50"
              : "w-1.5 h-1.5 bg-[var(--border)]"
          }`}
        />
      ))}
    </div>
  );
}

export const ManualLockConfirmModal: React.FC<ManualLockConfirmModalProps> = ({
  isOpen,
  appliance,
  initialDurationSec,
  isUpdatingExistingLock = false,
  notificationsArmed,
  isPaired,
  onEnableNotifications,
  onConfirm,
  onCancel
}) => {
  const [step, setStep] = useState<Step>(1);
  const [selectedDurationSec, setSelectedDurationSec] = useState<number | null>(
    sanitizeDurationSeconds(initialDurationSec)
  );
  const [isCustomMode, setIsCustomMode] = useState<boolean>(false);
  const [customUnit, setCustomUnit] = useState<"min" | "hr">("hr");
  const [customValueInput, setCustomValueInput] = useState<string>("8");
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isEnablingNotifs, setIsEnablingNotifs] = useState<boolean>(false);

  // Reset state when modal opens
  useEffect(() => {
    if (!isOpen) return;
    setStep(1);
    const safe = sanitizeDurationSeconds(initialDurationSec);
    setSelectedDurationSec(safe);
    const matchesPreset = MANUAL_LOCK_DURATION_PRESETS.some((p) => p.durationSec === safe);
    if (safe !== null && !matchesPreset) {
      setIsCustomMode(true);
      if (safe < 3600) {
        setCustomUnit("min");
        setCustomValueInput(String(Math.max(1, Math.round(safe / 60))));
      } else {
        setCustomUnit("hr");
        setCustomValueInput(String(Number((safe / 3600).toFixed(2))));
      }
    } else {
      setIsCustomMode(false);
      if (safe && safe < 3600) {
        setCustomUnit("min");
        setCustomValueInput(String(Math.max(1, Math.round(safe / 60))));
      } else {
        setCustomUnit("hr");
        setCustomValueInput(safe ? String(Number((safe / 3600).toFixed(2))) : "8");
      }
    }
    setNowMs(Date.now());
    setIsSubmitting(false);
  }, [isOpen, initialDurationSec, appliance?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) {
        e.preventDefault();
        if (step > 1) {
          setStep((s) => (s - 1) as Step);
        } else {
          onCancel();
        }
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, isSubmitting, onCancel, step]);

  const effectiveDurationSec = useMemo(() => {
    if (isCustomMode) {
      const parsed = Number.parseFloat(customValueInput);
      if (customUnit === "min") {
        if (Number.isNaN(parsed) || parsed <= 0) {
          return minutesToLockSeconds(MIN_MANUAL_LOCK_MINUTES);
        }
        return minutesToLockSeconds(clampManualLockMinutes(parsed));
      }
      if (Number.isNaN(parsed) || parsed <= 0) {
        return hoursToLockSeconds(MIN_MANUAL_LOCK_HOURS);
      }
      return hoursToLockSeconds(clampManualLockHours(parsed));
    }
    return sanitizeDurationSeconds(selectedDurationSec);
  }, [isCustomMode, customUnit, customValueInput, selectedDurationSec]);

  const handleCustomUnitSwitch = (nextUnit: "min" | "hr") => {
    if (nextUnit === customUnit) return;
    const parsed = Number.parseFloat(customValueInput);
    if (Number.isFinite(parsed) && parsed > 0) {
      if (nextUnit === "min") {
        setCustomValueInput(String(clampManualLockMinutes(Math.round(parsed * 60))));
      } else {
        setCustomValueInput(String(Number(clampManualLockHours(parsed / 60).toFixed(2))));
      }
    } else {
      setCustomValueInput(nextUnit === "min" ? "15" : "1");
    }
    setCustomUnit(nextUnit);
  };

  const estimatedEndClock = useMemo(() => {
    if (!effectiveDurationSec) return "Runs until stopped or unplugged";
    return formatLockEndClock(nowMs + effectiveDurationSec * 1000, nowMs);
  }, [effectiveDurationSec, nowMs]);

  if (!isOpen || !appliance) return null;

  const handleConfirmClick = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      await onConfirm(effectiveDurationSec);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEnableNotifClick = async () => {
    if (isEnablingNotifs) return;
    setIsEnablingNotifs(true);
    try {
      await onEnableNotifications();
    } finally {
      setIsEnablingNotifs(false);
    }
  };

  const stepLabel = ["Appliance", "Duration", "Confirm"][step - 1];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-lock-wizard-title"
      onClick={() => {
        if (!isSubmitting) onCancel();
      }}
    >
      <div
        className="dialog-box modal-content !p-0 w-full max-w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl bg-[var(--surface-card)] border border-[var(--border)] shadow-2xl overflow-hidden flex flex-col"
        style={{ maxHeight: "90dvh" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── Header ── */}
        <div className="px-4 sm:px-5 pt-4 pb-3 border-b border-[var(--border)] bg-gradient-to-r from-sky-500/10 via-transparent to-emerald-500/10 shrink-0">
          <div className="flex items-center justify-between gap-3 mb-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-500/35 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                <LockIcon size={15} />
              </div>
              <div className="min-w-0">
                <h2
                  id="manual-lock-wizard-title"
                  className="text-sm font-bold text-[var(--text-heading)] tracking-tight leading-tight"
                >
                  {isUpdatingExistingLock ? "Update Lock Timer" : "Manual Lock"}
                </h2>
                <p className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                  Step {step} of {TOTAL_STEPS} — {stepLabel}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onCancel}
              disabled={isSubmitting}
              aria-label="Close dialog"
              className="touch-target rounded-lg text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)] shrink-0"
            >
              <XIcon size={17} />
            </button>
          </div>
          <StepDots step={step} />
        </div>

        {/* ── Step Body ── */}
        <div className="flex-1 overflow-y-auto overscroll-contain">

          {/* ── Step 1: Appliance ── */}
          {step === 1 && (
            <div className="px-4 sm:px-5 py-5 space-y-4">
              <p className="text-xs font-mono text-[var(--text-muted)]">
                You are about to track a single appliance exclusively. All detection will focus on:
              </p>

              {/* Appliance card */}
              <div className="p-4 rounded-xl bg-[var(--surface)] border border-sky-500/40 ring-1 ring-sky-500/20 flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  {getApplianceIcon(appliance.name, 20, "", appliance.category)}
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-base font-bold text-[var(--text-heading)] truncate block leading-tight">
                    {appliance.name}
                  </span>
                  <span className="text-xs font-mono text-[var(--text-muted)]">
                    ~{formatWatts(appliance.signatureWatts)} · Single-Appliance Mode
                  </span>
                </div>
                <CheckIcon size={16} className="text-sky-500 shrink-0" />
              </div>

              {/* Safety note */}
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-900 dark:text-emerald-100">
                <ShieldCheckIcon size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  Keep only <strong>{appliance.name}</strong> plugged in during this test.
                  {!isPaired && " Pair your smart plug first so telemetry syncs to your account."}
                </p>
              </div>
            </div>
          )}

          {/* ── Step 2: Duration ── */}
          {step === 2 && (
            <div className="px-4 sm:px-5 py-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-heading)] flex items-center gap-1.5">
                  <ClockIcon size={13} className="text-sky-500" />
                  <span>Tracking Duration</span>
                </label>
                <span className="text-xs font-mono text-sky-700 dark:text-sky-300 font-semibold">
                  {estimatedEndClock}
                </span>
              </div>

              {/* Preset grid */}
              <div className="grid grid-cols-3 gap-2">
                {MANUAL_LOCK_DURATION_PRESETS.map((preset) => {
                  const active = !isCustomMode && selectedDurationSec === preset.durationSec;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setIsCustomMode(false);
                        setSelectedDurationSec(preset.durationSec);
                      }}
                      className={`min-h-[52px] flex flex-col items-center justify-center px-2 py-2.5 rounded-xl text-xs font-mono font-bold border transition-all ${
                        active
                          ? "bg-sky-600 text-white border-sky-600 shadow-sm ring-2 ring-sky-500/30"
                          : "bg-[var(--surface)] text-[var(--text-heading)] border-[var(--border)] hover:border-sky-500/50 active:bg-sky-500/10"
                      }`}
                    >
                      <span className="text-sm font-black leading-none">{preset.shortLabel}</span>
                      <span className={`text-[10px] mt-0.5 leading-none font-normal ${active ? "text-sky-100" : "text-[var(--text-muted)]"}`}>
                        {preset.hint}
                      </span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setIsCustomMode(true)}
                  className={`min-h-[52px] flex flex-col items-center justify-center px-2 py-2.5 rounded-xl text-xs font-mono font-bold border transition-all ${
                    isCustomMode
                      ? "bg-sky-600 text-white border-sky-600 shadow-sm ring-2 ring-sky-500/30"
                      : "bg-[var(--surface)] text-[var(--text-heading)] border-[var(--border)] hover:border-sky-500/50 active:bg-sky-500/10"
                  }`}
                >
                  <span className="text-sm font-black leading-none">Custom</span>
                  <span className={`text-[10px] mt-0.5 leading-none font-normal ${isCustomMode ? "text-sky-100" : "text-[var(--text-muted)]"}`}>
                    Set exact time
                  </span>
                </button>
              </div>

              {/* Custom duration inputs */}
              {isCustomMode && (
                <div className="p-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
                  <p className="text-[11px] font-mono text-[var(--text-muted)]">
                    {customUnit === "min"
                      ? `Enter minutes (${MIN_MANUAL_LOCK_MINUTES}–${MAX_MANUAL_LOCK_MINUTES})`
                      : `Enter hours (0.02–${MAX_MANUAL_LOCK_HOURS})`}
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      id="manual-lock-custom-duration"
                      type="number"
                      inputMode="decimal"
                      min={customUnit === "min" ? MIN_MANUAL_LOCK_MINUTES : 0.02}
                      max={customUnit === "min" ? MAX_MANUAL_LOCK_MINUTES : MAX_MANUAL_LOCK_HOURS}
                      step={customUnit === "min" ? "1" : "0.25"}
                      value={customValueInput}
                      onChange={(e) => setCustomValueInput(e.target.value)}
                      className="flex-1 min-w-0 px-3 py-3 rounded-xl bg-[var(--surface-card)] border border-[var(--border)] text-base font-mono font-bold text-[var(--text-heading)] focus:outline-none focus:ring-2 focus:ring-sky-500/50 min-h-[48px]"
                    />
                    <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface-card)] p-0.5 shrink-0">
                      {(["min", "hr"] as const).map((unit) => (
                        <button
                          key={unit}
                          type="button"
                          onClick={() => handleCustomUnitSwitch(unit)}
                          className={`px-3.5 py-2.5 min-h-[44px] rounded-lg text-xs font-mono font-bold transition-colors ${
                            customUnit === unit
                              ? "bg-sky-600 text-white"
                              : "text-[var(--text-muted)] hover:text-[var(--text-heading)]"
                          }`}
                        >
                          {unit}
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="text-[11px] font-mono text-sky-700 dark:text-sky-300 font-semibold">
                    = {formatLockDurationLabel(effectiveDurationSec)}
                  </p>
                </div>
              )}

              {/* Summary pill */}
              <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-sky-500/10 border border-sky-500/25">
                <span className="text-xs font-mono text-[var(--text-muted)]">Selected duration</span>
                <span className="text-xs font-mono font-black text-sky-700 dark:text-sky-300">
                  {formatLockDurationLabel(effectiveDurationSec)}
                </span>
              </div>
            </div>
          )}

          {/* ── Step 3: Notifications + Confirm ── */}
          {step === 3 && (
            <div className="px-4 sm:px-5 py-5 space-y-4">
              {/* Summary recap */}
              <div className="p-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-2">
                <p className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--text-muted)]">Summary</p>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[var(--text-heading)] truncate">{appliance.name}</span>
                  <span className="text-xs font-mono font-black text-sky-700 dark:text-sky-300 shrink-0">
                    {formatLockDurationLabel(effectiveDurationSec)}
                  </span>
                </div>
                <p className="text-xs font-mono text-[var(--text-muted)]">{estimatedEndClock}</p>
              </div>

              {/* Notifications */}
              <div className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                notificationsArmed
                  ? "bg-emerald-500/10 border-emerald-500/30"
                  : "bg-[var(--surface)] border-[var(--border)]"
              }`}>
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                    notificationsArmed
                      ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-600 dark:text-emerald-400"
                      : "bg-amber-500/15 border-amber-500/35 text-amber-600 dark:text-amber-400"
                  }`}>
                    <BellIcon size={15} />
                  </span>
                  <div className="min-w-0">
                    <span className="text-xs font-bold text-[var(--text-heading)] block">
                      {notificationsArmed ? "Completion Alerts Armed" : "Get Notified When Done"}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)] block leading-relaxed">
                      {notificationsArmed
                        ? "You will receive kWh and cost totals on completion."
                        : "Enable alerts to see kWh & cost when the test finishes."}
                    </span>
                  </div>
                </div>
                {notificationsArmed ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-300 px-2 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 shrink-0">
                    <CheckIcon size={11} />
                    <span>Ready</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={handleEnableNotifClick}
                    disabled={isEnablingNotifs}
                    className="btn-vercel-ghost text-xs font-mono font-bold px-3 py-2 min-h-[44px] sm:min-h-[36px] rounded-xl border border-sky-500/40 text-sky-700 dark:text-sky-300 hover:bg-sky-500/10 shrink-0"
                  >
                    {isEnablingNotifs ? "Enabling..." : "Enable"}
                  </button>
                )}
              </div>

              {/* Cloud safety */}
              <div className="flex items-start gap-2.5 text-xs text-emerald-900 dark:text-emerald-100">
                <ShieldCheckIcon size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <p className="leading-relaxed text-[var(--text-muted)]">
                  Safe to close tabs or lock your phone. WattWatch logs wattage, kWh, and cost on cloud servers 24/7 while paired.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* ── Footer Navigation ── */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-[var(--border)] bg-[var(--surface)] shrink-0">
          {step < 3 ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (step === 1) onCancel();
                  else setStep((s) => (s - 1) as Step);
                }}
                className="btn-vercel-ghost flex-1 min-h-[48px] text-sm font-mono font-bold rounded-xl border border-[var(--border)]"
              >
                {step === 1 ? "Cancel" : "Back"}
              </button>
              <button
                type="button"
                onClick={() => setStep((s) => (s + 1) as Step)}
                className="btn-vercel-primary flex-[2] min-h-[48px] text-sm font-mono font-bold rounded-xl inline-flex items-center justify-center gap-1.5"
              >
                <span>{step === 1 ? "Set Duration" : "Review & Confirm"}</span>
                <ChevronRightIcon size={15} />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                disabled={isSubmitting}
                className="btn-vercel-ghost flex-1 min-h-[48px] text-sm font-mono font-bold rounded-xl border border-[var(--border)]"
              >
                Back
              </button>
              <button
                type="button"
                onClick={handleConfirmClick}
                disabled={isSubmitting}
                className="btn-vercel-primary flex-[2] min-h-[48px] text-sm font-mono font-bold rounded-xl inline-flex items-center justify-center gap-1.5"
              >
                <LockIcon size={14} />
                <span>
                  {isSubmitting
                    ? "Activating..."
                    : effectiveDurationSec
                    ? `Lock for ${formatLockDurationLabel(effectiveDurationSec)}`
                    : "Lock — No Limit"}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
