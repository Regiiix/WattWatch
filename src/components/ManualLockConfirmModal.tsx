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
  const [selectedDurationSec, setSelectedDurationSec] = useState<number | null>(
    sanitizeDurationSeconds(initialDurationSec)
  );
  const [isCustomMode, setIsCustomMode] = useState<boolean>(false);
  const [customUnit, setCustomUnit] = useState<"min" | "hr">("hr");
  const [customValueInput, setCustomValueInput] = useState<string>("8");
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isEnablingNotifs, setIsEnablingNotifs] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) return;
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
        onCancel();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, isSubmitting, onCancel]);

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

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-lock-confirm-title"
      onClick={() => {
        if (!isSubmitting) onCancel();
      }}
    >
      <div
        className="dialog-box modal-content !p-0 w-full max-w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl bg-[var(--surface-card)] border border-[var(--border)] shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[var(--border)] flex items-start justify-between gap-3 bg-gradient-to-r from-sky-500/10 via-transparent to-emerald-500/10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/35 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <LockIcon size={18} />
            </div>
            <div className="min-w-0">
              <h2
                id="manual-lock-confirm-title"
                className="text-base font-bold text-[var(--text-heading)] tracking-tight truncate"
              >
                {isUpdatingExistingLock ? "Update Manual Lock Timer" : "Confirm Manual Appliance Lock"}
              </h2>
              <p className="text-xs font-mono text-[var(--text-muted)] truncate">
                {appliance.name} · ~{formatWatts(appliance.signatureWatts)} profile
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            aria-label="Close confirmation dialog"
            className="touch-target rounded-lg text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)] shrink-0"
          >
            <XIcon size={18} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="px-4 sm:px-5 py-4 space-y-4 overflow-y-auto">
          {/* Selected Appliance Card */}
          <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                {getApplianceIcon(appliance.name, 18, "", appliance.category)}
              </div>
              <div className="min-w-0">
                <span className="text-sm font-bold text-[var(--text-heading)] truncate block">
                  {appliance.name}
                </span>
                <span className="text-xs font-mono text-[var(--text-muted)] block">
                  Mode: Direct Single-Appliance Tracking
                </span>
              </div>
            </div>
            <div className="text-right shrink-0">
              <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30 inline-block">
                {formatLockDurationLabel(effectiveDurationSec)}
              </span>
            </div>
          </div>

          {/* Test Duration Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-heading)] flex items-center gap-1.5">
                <ClockIcon size={13} className="text-sky-500" />
                <span>Tracking Duration</span>
              </label>
              <span className="text-xs font-mono text-sky-700 dark:text-sky-300 font-semibold">
                {estimatedEndClock}
              </span>
            </div>

            <div className="grid grid-cols-4 sm:grid-cols-4 gap-1.5">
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
                    className={`min-h-[44px] sm:min-h-[38px] min-w-0 px-1.5 py-1.5 rounded-xl text-xs font-mono font-bold border transition-all truncate ${
                      active
                        ? "bg-sky-600 text-white border-sky-600 shadow-sm ring-2 ring-sky-500/30"
                        : "bg-[var(--surface)] text-[var(--text-heading)] border-[var(--border)] hover:border-sky-500/50"
                    }`}
                  >
                    {preset.shortLabel}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setIsCustomMode(true)}
                className={`min-h-[44px] sm:min-h-[38px] min-w-0 px-1.5 py-1.5 rounded-xl text-xs font-mono font-bold border transition-all truncate ${
                  isCustomMode
                    ? "bg-sky-600 text-white border-sky-600 shadow-sm ring-2 ring-sky-500/30"
                    : "bg-[var(--surface)] text-[var(--text-heading)] border-[var(--border)] hover:border-sky-500/50"
                }`}
              >
                Custom
              </button>
            </div>

            {isCustomMode && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <label
                  htmlFor="manual-lock-custom-duration"
                  className="text-xs font-mono text-[var(--text-muted)] shrink-0"
                >
                  {customUnit === "min"
                    ? `Minutes (${MIN_MANUAL_LOCK_MINUTES}–${MAX_MANUAL_LOCK_MINUTES}):`
                    : `Hours (0.02–${MAX_MANUAL_LOCK_HOURS}):`}
                </label>
                <input
                  id="manual-lock-custom-duration"
                  type="number"
                  min={customUnit === "min" ? MIN_MANUAL_LOCK_MINUTES : 0.02}
                  max={customUnit === "min" ? MAX_MANUAL_LOCK_MINUTES : MAX_MANUAL_LOCK_HOURS}
                  step={customUnit === "min" ? "1" : "0.25"}
                  value={customValueInput}
                  onChange={(e) => setCustomValueInput(e.target.value)}
                  className="w-24 px-3 py-2 min-h-[44px] sm:min-h-[38px] rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm font-mono font-bold text-[var(--text-heading)] focus:outline-none focus:ring-2 focus:ring-sky-500/50"
                />
                <div className="inline-flex gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-0.5 shrink-0">
                  {(["min", "hr"] as const).map((unit) => (
                    <button
                      key={unit}
                      type="button"
                      onClick={() => handleCustomUnitSwitch(unit)}
                      className={`unit-toggle-btn px-3 py-1.5 min-h-[44px] lg:min-h-[34px] rounded-lg text-xs font-mono font-bold transition-colors ${
                        customUnit === unit
                          ? "bg-sky-600 text-white"
                          : "text-[var(--text-muted)] hover:text-[var(--text-heading)]"
                      }`}
                    >
                      {unit}
                    </button>
                  ))}
                </div>
                <span className="text-xs font-mono text-[var(--text-muted)]">
                  ({formatLockDurationLabel(effectiveDurationSec)})
                </span>
              </div>
            )}
          </div>

          {/* 24/7 Cloud Safety + Single Appliance Assurance */}
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2 text-xs">
            <div className="flex items-start gap-2.5 text-emerald-900 dark:text-emerald-100">
              <ShieldCheckIcon size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold">
                  Safe to close tabs, shut down laptop, or close phone browser
                </p>
                <p className="text-emerald-800/90 dark:text-emerald-200/90 leading-relaxed">
                  WattWatch logs wattage, kWh, and ₱ cost directly on cloud servers 24/7 while paired.
                  {effectiveDurationSec
                    ? ` When ${formatLockDurationLabel(effectiveDurationSec)} completes, cloud lock automatically switches back to Auto Detect.`
                    : " Without a timer limit, Manual Lock stays active until you stop it or unplug the appliance."}
                </p>
              </div>
            </div>
            <p className="text-[var(--text-muted)] font-mono pl-6">
              Keep only <strong>{appliance.name}</strong> plugged into your smart plug during this test.
              {!isPaired && " Pair your smart plug first so hardware telemetry syncs to your account."}
            </p>
          </div>

          {/* Completion Alert Readiness */}
          <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                  notificationsArmed
                    ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-600 dark:text-emerald-400"
                    : "bg-amber-500/15 border-amber-500/35 text-amber-600 dark:text-amber-400"
                }`}
              >
                <BellIcon size={15} />
              </span>
              <div className="min-w-0">
                <span className="text-xs font-bold text-[var(--text-heading)] block">
                  {notificationsArmed ? "Completion Alerts Armed" : "Notify Me When Done"}
                </span>
                <span className="text-xs text-[var(--text-muted)] block">
                  {notificationsArmed
                    ? "Banner, toast, and browser/PWA alert enabled."
                    : "Enable browser alerts to see total kWh & ₱ cost when finished."}
                </span>
              </div>
            </div>
            {notificationsArmed ? (
              <span className="inline-flex items-center gap-1 text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 shrink-0">
                <CheckIcon size={12} />
                <span>Ready</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={handleEnableNotifClick}
                disabled={isEnablingNotifs}
                className="btn-vercel-ghost text-xs font-mono font-bold px-3 py-2 min-h-[44px] sm:min-h-[36px] rounded-xl border border-sky-500/40 text-sky-700 dark:text-sky-300 hover:bg-sky-500/10 shrink-0"
              >
                {isEnablingNotifs ? "Enabling..." : "Enable Alerts"}
              </button>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-[var(--border)] bg-[var(--surface)] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="btn-vercel-ghost w-full sm:w-auto min-h-[44px] px-4 py-2 text-xs font-mono font-bold rounded-xl border border-[var(--border)]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirmClick}
            disabled={isSubmitting}
            className="btn-vercel-primary w-full sm:w-auto min-h-[44px] px-5 py-2 text-xs font-mono font-bold rounded-xl inline-flex items-center justify-center gap-1.5"
          >
            <CheckIcon size={14} />
            <span>
              {isSubmitting
                ? "Activating..."
                : effectiveDurationSec
                  ? `Confirm & Lock (${formatLockDurationLabel(effectiveDurationSec)})`
                  : "Confirm & Lock (No Limit)"}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
