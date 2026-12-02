"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { ApplianceRecord } from "@/types";
import { useDialogFocusTrap } from "@/hooks/useDialogFocusTrap";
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
import { getApplianceCategory } from "@/lib/applianceCategory";
import { formatWatts } from "@/lib/formatters";
import {
  BellIcon,
  CheckIcon,
  ChevronRightIcon,
  ClockIcon,
  LockIcon,
  SearchIcon,
  ShieldCheckIcon,
  SlidersIcon,
  XIcon,
  getApplianceIcon
} from "@/components/ui/icons";

interface ManualLockConfirmModalProps {
  isOpen: boolean;
  appliances: ApplianceRecord[];
  activeLockedId: string | null;
  appliance: ApplianceRecord | null;
  initialStep?: 1 | 2;
  initialDurationSec: number | null;
  isUpdatingExistingLock?: boolean;
  notificationsArmed: boolean;
  isPaired: boolean;
  onEnableNotifications: () => Promise<void> | void;
  onSelectAutoDetect: () => Promise<void> | void;
  onConfirm: (appliance: ApplianceRecord, durationSec: number | null) => Promise<void> | void;
  onCancel: () => void;
}

type Step = 1 | 2 | 3;

const TOTAL_STEPS = 3;

function StepIndicator({
  step,
  canGoStep2,
  canGoStep3,
  onSelectStep
}: {
  step: Step;
  canGoStep2: boolean;
  canGoStep3: boolean;
  onSelectStep: (target: Step) => void;
}) {
  const steps: { num: Step; label: string; shortLabel: string; enabled: boolean }[] = [
    { num: 1, label: "1. Appliance", shortLabel: "1. Pick", enabled: true },
    { num: 2, label: "2. Duration", shortLabel: "2. Timer", enabled: canGoStep2 },
    { num: 3, label: "3. Confirm", shortLabel: "3. Lock", enabled: canGoStep3 }
  ];

  return (
    <div className="grid grid-cols-3 gap-1.5 pt-1" role="tablist" aria-label="Manual lock setup steps">
      {steps.map((item) => {
        const isCurrent = step === item.num;
        const isDone = step > item.num;
        return (
          <button
            key={item.num}
            type="button"
            role="tab"
            aria-selected={isCurrent}
            disabled={!item.enabled}
            onClick={() => {
              if (item.enabled) onSelectStep(item.num);
            }}
            className={`px-2 py-1.5 rounded-lg text-[11px] font-mono font-bold transition-all flex items-center justify-center gap-1 border min-w-0 overflow-hidden ${
              isCurrent
                ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                : isDone
                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35 hover:bg-emerald-500/25"
                : "bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)] opacity-60 cursor-not-allowed"
            }`}
          >
            {isDone && <CheckIcon size={11} className="shrink-0" />}
            <span className="sm:hidden truncate">{item.shortLabel}</span>
            <span className="hidden sm:inline truncate">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export const ManualLockConfirmModal: React.FC<ManualLockConfirmModalProps> = ({
  isOpen,
  appliances,
  activeLockedId,
  appliance,
  initialStep = 1,
  initialDurationSec,
  isUpdatingExistingLock = false,
  notificationsArmed,
  isPaired,
  onEnableNotifications,
  onSelectAutoDetect,
  onConfirm,
  onCancel
}) => {
  const [step, setStep] = useState<Step>(initialStep);
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocusTrap(isOpen, dialogRef);
  const [selectedAppliance, setSelectedAppliance] = useState<ApplianceRecord | null>(appliance);
  const [searchQuery, setSearchQuery] = useState<string>("");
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
    const startingApp =
      appliance ??
      (activeLockedId ? appliances.find((a) => a.id === activeLockedId) ?? null : null);
    setSelectedAppliance(startingApp);
    setStep(initialStep === 2 && startingApp ? 2 : 1);
    setSearchQuery("");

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
  }, [isOpen, initialStep, initialDurationSec, appliance, activeLockedId, appliances]);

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

  const filteredAppliances = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return appliances;
    return appliances.filter((app) => {
      const cat = app.category || getApplianceCategory(app.name);
      return (
        app.name.toLowerCase().includes(q) ||
        cat.toLowerCase().includes(q) ||
        String(Math.round(app.signatureWatts)).includes(q)
      );
    });
  }, [appliances, searchQuery]);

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

  if (!isOpen) return null;

  const handleAutoDetectClick = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      await onSelectAutoDetect();
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmClick = async () => {
    if (isSubmitting || !selectedAppliance) return;
    setIsSubmitting(true);
    try {
      await onConfirm(selectedAppliance, effectiveDurationSec);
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

  const stepSubtitle =
    step === 1
      ? "Step 1 of 3 · Choose Auto Detect or pick one appliance"
      : step === 2
      ? "Step 2 of 3 · Choose how long to lock tracking"
      : "Step 3 of 3 · Review and start manual lock";

  return (
    <div
      className="dialog-backdrop modal-backdrop fixed inset-0 z-[1000] flex items-center justify-center p-2.5 sm:p-4 bg-black/60 backdrop-blur-xs animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-lock-wizard-title"
      onClick={() => {
        if (!isSubmitting) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="dialog-box modal-content ww-modal-shell !p-0 w-full max-w-full sm:max-w-md rounded-2xl bg-[var(--surface-card)] border border-[var(--border)] shadow-2xl overflow-hidden flex flex-col"
        style={{ maxHeight: "min(calc(var(--ww-vvh, 100dvh) - 20px), 680px)" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── Header ── */}
        <div className="ww-modal-header px-4 sm:px-5 pt-3 pb-3 border-b border-[var(--border)] bg-[var(--bg-subtle)] shrink-0 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <LockIcon size={15} />
              </div>
              <div className="min-w-0">
                <h2
                  id="manual-lock-wizard-title"
                  className="text-sm font-bold text-[var(--text-heading)] tracking-tight leading-tight"
                >
                  {isUpdatingExistingLock ? "Update Tracking Mode & Timer" : "Tracking Mode & Manual Lock"}
                </h2>
                <p className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                  {stepSubtitle}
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
          <StepIndicator
            step={step}
            canGoStep2={Boolean(selectedAppliance)}
            canGoStep3={Boolean(selectedAppliance)}
            onSelectStep={(target) => setStep(target)}
          />
        </div>

        {/* ── Step Body ── */}
        <div className="ww-modal-body flex-1 min-h-0 overflow-y-auto overscroll-contain">
          {/* ── STEP 1: Choose Mode or Appliance ── */}
          {step === 1 && (
            <div className="px-4 sm:px-5 py-4 space-y-3">
              {/* Auto Detect Option */}
              <button
                type="button"
                onClick={handleAutoDetectClick}
                disabled={isSubmitting}
                className={`w-full text-left p-3 rounded-xl border transition-all flex items-center justify-between gap-3 ${
                  !activeLockedId
                    ? "bg-emerald-500/10 border-emerald-500/40 ring-1 ring-emerald-500/20"
                    : "bg-[var(--surface)] border-[var(--border)] hover:border-emerald-500/50"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <SlidersIcon size={16} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs sm:text-sm font-bold text-[var(--text-heading)] block">
                      Auto Detect (All Saved Appliances)
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)] block">
                      Automatically matches any saved appliance
                    </span>
                  </div>
                </div>
                {!activeLockedId ? (
                  <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 shrink-0">
                    Active
                  </span>
                ) : (
                  <span className="text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                    Switch
                  </span>
                )}
              </button>

              {/* Divider */}
              <div className="flex items-center justify-between gap-2 pt-1 min-w-0">
                <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--text-muted)] min-w-0 truncate">
                  Or Lock to One Appliance ({appliances.length})
                </span>
                <span className="text-[11px] font-mono text-[var(--text-muted)] shrink-0">
                  Tap to select
                </span>
              </div>

              {/* Optional search only when 5+ appliances (never auto-focused on mobile) */}
              {appliances.length >= 5 && (
                <div className="relative flex items-center">
                  <SearchIcon
                    size={14}
                    className="absolute left-3 text-[var(--text-muted)] pointer-events-none"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter saved appliances..."
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    className="w-full pl-8 pr-8 py-2 min-h-[40px] rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-sans text-[var(--text-heading)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-emerald-600"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      aria-label="Clear search"
                      className="absolute right-2 p-1 text-[var(--text-muted)] hover:text-[var(--text-heading)]"
                    >
                      <XIcon size={13} />
                    </button>
                  )}
                </div>
              )}

              {/* Appliance List */}
              <div className="space-y-1.5">
                {filteredAppliances.length === 0 ? (
                  <div className="py-6 text-center text-xs text-[var(--text-muted)]">
                    No saved appliances match &ldquo;{searchQuery}&rdquo;.
                  </div>
                ) : (
                  filteredAppliances.map((app) => {
                    const isSelected = selectedAppliance?.id === app.id;
                    const isCurrentlyLocked = activeLockedId === app.id;
                    return (
                      <button
                        key={app.id}
                        type="button"
                        onClick={() => {
                          setSelectedAppliance(app);
                          setStep(2);
                        }}
                        className={`w-full text-left p-3 rounded-xl border transition-all flex items-center justify-between gap-3 min-h-[54px] ${
                          isSelected
                            ? "bg-emerald-500/12 border-emerald-500 ring-1 ring-emerald-500/25"
                            : "bg-[var(--surface)] border-[var(--border)] hover:border-emerald-500/50 active:bg-emerald-500/10"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <span className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                            {getApplianceIcon(app.name, 16, "", app.category)}
                          </span>
                          <div className="min-w-0 flex-1">
                            <span className="text-sm font-bold text-[var(--text-heading)] truncate block leading-snug">
                              {app.name}
                            </span>
                            <span className="text-[11px] font-mono text-[var(--text-muted)] block truncate">
                              ~{formatWatts(app.signatureWatts)} saved profile
                              {isCurrentlyLocked ? " · Currently Locked" : ""}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400">
                            Select
                          </span>
                          <ChevronRightIcon size={14} className="text-emerald-600 dark:text-emerald-400" />
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* ── STEP 2: Tracking Duration ── */}
          {step === 2 && selectedAppliance && (
            <div className="px-4 sm:px-5 py-4 space-y-3.5">
              {/* Selected Appliance Banner with Change button */}
              <div className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    {getApplianceIcon(selectedAppliance.name, 16, "", selectedAppliance.category)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <span className="text-xs sm:text-sm font-bold text-[var(--text-heading)] truncate block">
                      {selectedAppliance.name}
                    </span>
                    <span className="text-[11px] font-mono text-[var(--text-muted)] block">
                      ~{formatWatts(selectedAppliance.signatureWatts)} profile
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-2.5 py-1.5 min-h-[34px] rounded-lg text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10 border border-emerald-500/30 shrink-0"
                >
                  Change
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
                <label className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-heading)] flex items-center gap-1.5 shrink-0">
                  <ClockIcon size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Tracking Duration</span>
                </label>
                <span className="text-xs font-mono text-emerald-700 dark:text-emerald-300 font-semibold min-w-0 truncate">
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
                      className={`min-h-[50px] flex flex-col items-center justify-center px-2 py-2 rounded-xl text-xs font-mono font-bold border transition-all ${
                        active
                          ? "bg-emerald-600 text-white border-emerald-600 shadow-sm ring-2 ring-emerald-500/30"
                          : "bg-[var(--surface)] text-[var(--text-heading)] border-[var(--border)] hover:border-emerald-500/50 active:bg-emerald-500/10"
                      }`}
                    >
                      <span className="text-sm font-black leading-none">{preset.shortLabel}</span>
                      <span
                        className={`text-[10px] mt-1 leading-none font-normal truncate max-w-full ${
                          active ? "text-emerald-100" : "text-[var(--text-muted)]"
                        }`}
                      >
                        {preset.hint}
                      </span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setIsCustomMode(true)}
                  className={`min-h-[50px] flex flex-col items-center justify-center px-2 py-2 rounded-xl text-xs font-mono font-bold border transition-all ${
                    isCustomMode
                      ? "bg-emerald-600 text-white border-emerald-600 shadow-sm ring-2 ring-emerald-500/30"
                      : "bg-[var(--surface)] text-[var(--text-heading)] border-[var(--border)] hover:border-emerald-500/50 active:bg-emerald-500/10"
                  }`}
                >
                  <span className="text-sm font-black leading-none">Custom</span>
                  <span
                    className={`text-[10px] mt-1 leading-none font-normal ${
                      isCustomMode ? "text-emerald-100" : "text-[var(--text-muted)]"
                    }`}
                  >
                    Exact time
                  </span>
                </button>
              </div>

              {/* Custom duration inputs */}
              {isCustomMode && (
                <div className="p-3 rounded-xl bg-[var(--surface)] border border-emerald-500/35 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] font-mono">
                    <span className="text-[var(--text-muted)]">
                      {customUnit === "min"
                        ? `Minutes (${MIN_MANUAL_LOCK_MINUTES}–${MAX_MANUAL_LOCK_MINUTES})`
                        : `Hours (0.02–${MAX_MANUAL_LOCK_HOURS})`}
                    </span>
                    <span className="text-emerald-700 dark:text-emerald-300 font-bold">
                      = {formatLockDurationLabel(effectiveDurationSec)}
                    </span>
                  </div>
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
                      onFocus={(e) => {
                        const el = e.currentTarget;
                        window.setTimeout(
                          () => el.scrollIntoView({ block: "center", behavior: "smooth" }),
                          250
                        );
                      }}
                      className="flex-1 min-w-0 px-3 py-2.5 rounded-xl bg-[var(--surface-card)] border border-[var(--border)] text-base font-mono font-bold text-[var(--text-heading)] focus:outline-none focus:border-emerald-600 focus:ring-2 min-h-[46px]"
                    />
                    <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface-card)] p-0.5 shrink-0">
                      {(["min", "hr"] as const).map((unit) => (
                        <button
                          key={unit}
                          type="button"
                          onClick={() => handleCustomUnitSwitch(unit)}
                          className={`px-3.5 py-2 min-h-[42px] rounded-lg text-xs font-mono font-bold transition-colors ${
                            customUnit === unit
                              ? "bg-emerald-600 text-white"
                              : "text-[var(--text-muted)] hover:text-[var(--text-heading)]"
                          }`}
                        >
                          {unit}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ── STEP 3: Review & Confirm ── */}
          {step === 3 && selectedAppliance && (
            <div className="px-4 sm:px-5 py-4 space-y-3.5">
              {/* Summary recap */}
              <div className="p-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    Lock Summary
                  </span>
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    Change Appliance
                  </button>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                      {getApplianceIcon(selectedAppliance.name, 17, "", selectedAppliance.category)}
                    </span>
                    <div className="min-w-0">
                      <span className="text-sm font-bold text-[var(--text-heading)] truncate block">
                        {selectedAppliance.name}
                      </span>
                      <span className="text-xs font-mono text-[var(--text-muted)] block">
                        {estimatedEndClock}
                      </span>
                    </div>
                  </div>
                  <span className="text-xs font-mono font-black px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30 shrink-0">
                    {formatLockDurationLabel(effectiveDurationSec)}
                  </span>
                </div>
              </div>

              {/* Notifications */}
              <div
                className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                  notificationsArmed
                    ? "bg-emerald-500/10 border-emerald-500/30"
                    : "bg-[var(--surface)] border-[var(--border)]"
                }`}
              >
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
                      {notificationsArmed ? "Completion Alerts Armed" : "Get Notified When Done"}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)] block leading-snug">
                      {notificationsArmed
                        ? "You will receive kWh and cost totals on completion."
                        : "Enable alerts to see kWh & cost when finished."}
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
                    className="btn-vercel-secondary text-xs font-mono font-bold px-3 py-2 min-h-[40px] rounded-xl border border-emerald-500/35 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 shrink-0"
                  >
                    {isEnablingNotifs ? "Enabling..." : "Enable"}
                  </button>
                )}
              </div>

              {/* Cloud safety */}
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs">
                <ShieldCheckIcon size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <p className="leading-relaxed text-[var(--text-muted)]">
                  Keep only <strong className="text-[var(--text-heading)]">{selectedAppliance.name}</strong> plugged in. Safe to close tabs or lock your phone — WattWatch logs wattage, kWh, and ₱ cost 24/7 in the cloud.
                  {!isPaired && " Connect your smart plug first so live readings sync."}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* ── Footer Navigation ── */}
        <div className="ww-modal-footer px-4 sm:px-5 py-3 border-t border-[var(--border)] bg-[var(--bg-subtle)] shrink-0">
          {step === 1 && (
            <div className="flex items-center gap-2 min-w-0 max-w-full">
              <button
                type="button"
                onClick={onCancel}
                className={`btn-vercel-ghost min-h-[46px] text-xs sm:text-sm font-mono font-bold rounded-xl border border-[var(--border)] min-w-0 overflow-hidden ${
                  selectedAppliance ? "shrink-0 px-4 sm:px-5" : "flex-1"
                }`}
              >
                <span className="truncate">Close</span>
              </button>
              {selectedAppliance && (
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="btn-vercel-primary flex-1 min-w-0 overflow-hidden min-h-[46px] px-3.5 sm:px-4 text-xs sm:text-sm font-mono font-bold rounded-xl inline-flex items-center justify-center gap-1.5"
                >
                  <span className="inline-flex items-center min-w-0 max-w-full">
                    <span className="shrink-0">Next: Duration (</span>
                    <span className="truncate min-w-0">{selectedAppliance.name}</span>
                    <span className="shrink-0">)</span>
                  </span>
                  <ChevronRightIcon size={15} className="shrink-0" />
                </button>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="flex items-center gap-2 min-w-0 max-w-full">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="btn-vercel-ghost shrink-0 px-4 sm:px-5 min-w-0 overflow-hidden min-h-[46px] text-xs sm:text-sm font-mono font-bold rounded-xl border border-[var(--border)]"
              >
                <span className="truncate">Back</span>
              </button>
              <button
                type="button"
                onClick={() => setStep(3)}
                className="btn-vercel-primary flex-1 min-w-0 overflow-hidden min-h-[46px] px-3.5 sm:px-4 text-xs sm:text-sm font-mono font-bold rounded-xl inline-flex items-center justify-center gap-1.5"
              >
                <span className="truncate min-w-0">Next: Review &amp; Confirm</span>
                <ChevronRightIcon size={15} className="shrink-0" />
              </button>
            </div>
          )}

          {step === 3 && (
            <div className="flex items-center gap-2 min-w-0 max-w-full">
              <button
                type="button"
                onClick={() => setStep(2)}
                disabled={isSubmitting}
                className="btn-vercel-ghost shrink-0 px-4 sm:px-5 min-w-0 overflow-hidden min-h-[46px] text-xs sm:text-sm font-mono font-bold rounded-xl border border-[var(--border)]"
              >
                <span className="truncate">Back</span>
              </button>
              <button
                type="button"
                onClick={handleConfirmClick}
                disabled={isSubmitting || !selectedAppliance}
                className="btn-vercel-primary flex-1 min-w-0 overflow-hidden min-h-[46px] px-3.5 sm:px-4 text-xs sm:text-sm font-mono font-bold rounded-xl inline-flex items-center justify-center gap-1.5"
              >
                <LockIcon size={14} className="shrink-0" />
                <span className="truncate min-w-0">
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
