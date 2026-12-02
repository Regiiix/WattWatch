"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { ApplianceRecord } from "@/types";
import {
  APPLIANCE_ROOM_OPTIONS,
  getApplianceCategory,
  sanitizeApplianceRoom
} from "@/lib/applianceCategory";
import { formatPhp, MIN_DAILY_RUNTIME_HOURS, roundDailyHours } from "@/lib/formatters";
import { isTouchOrNarrowViewport } from "@/components/MobileModalViewportSync";
import { useDialogFocusTrap } from "@/hooks/useDialogFocusTrap";
import { AlertCircleIcon, CheckIcon, XIcon, ZapIcon } from "@/components/ui/icons";

interface QuickAddApplianceModalProps {
  isOpen: boolean;
  onClose: () => void;
  rate: number;
  onSaveAppliance: (appliance: ApplianceRecord) => void;
}

interface QuickPreset {
  label: string;
  name: string;
  watts: number;
  hours: number;
  room: string;
}

const QUICK_PRESETS: QuickPreset[] = [
  { label: "Aircon 1HP (900W)", name: "Window Aircon 1HP", watts: 900, hours: 8, room: "Bedroom" },
  { label: "Aircon 1.5HP (1250W)", name: "Split Aircon 1.5HP", watts: 1250, hours: 8, room: "Bedroom" },
  { label: "Inverter Fridge (120W)", name: "Inverter Refrigerator", watts: 120, hours: 24, room: "Kitchen" },
  { label: "Electric Fan (45W)", name: "Stand Electric Fan", watts: 45, hours: 10, room: "Living Room" },
  { label: "Rice Cooker (550W)", name: "Standard Rice Cooker", watts: 550, hours: 1.5, room: "Kitchen" },
  { label: 'TV 43" (80W)', name: '43" LED TV', watts: 80, hours: 4, room: "Living Room" }
];

export const QuickAddApplianceModal: React.FC<QuickAddApplianceModalProps> = React.memo(({
  isOpen,
  onClose,
  rate,
  onSaveAppliance
}) => {
  const [name, setName] = useState("");
  const [wattsInput, setWattsInput] = useState("900");
  const [hoursInput, setHoursInput] = useState("6");
  const [room, setRoom] = useState<string>("");
  const [error, setError] = useState("");
  const backdropMouseDownRef = useRef(false);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  useDialogFocusTrap(isOpen, dialogRef);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    setName("");
    setWattsInput("900");
    setHoursInput("6");
    setRoom("");
    setError("");
    document.body.classList.add("modal-open");

    if (!isTouchOrNarrowViewport()) {
      window.requestAnimationFrame(() => {
        nameInputRef.current?.focus();
      });
    }

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => {
      document.body.classList.remove("modal-open");
      window.removeEventListener("keydown", handleKey);
    };
  }, [isOpen]);

  const preview = useMemo(() => {
    const w = parseFloat(wattsInput);
    const h = parseFloat(hoursInput);
    if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(h) || h <= 0) {
      return null;
    }
    const safeHours = Math.min(24, Math.max(MIN_DAILY_RUNTIME_HOURS, roundDailyHours(h)));
    const safeRate = Number.isFinite(rate) && rate > 0 ? rate : 17.6336;
    const dailyCost = (w / 1000) * safeHours * safeRate;
    const monthlyCost = dailyCost * 30;
    return { dailyCost, monthlyCost, watts: w, hours: safeHours };
  }, [wattsInput, hoursInput, rate]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName = name.trim().replace(/\s+/g, " ");
    const parsedWatts = parseFloat(wattsInput);
    const parsedHours = parseFloat(hoursInput);

    if (cleanedName.length < 2) {
      setError("Please enter an appliance name (at least 2 characters).");
      return;
    }
    if (!Number.isFinite(parsedWatts) || parsedWatts < 5 || parsedWatts > 5000) {
      setError("Enter a valid wattage between 5 W and 5,000 W.");
      return;
    }
    if (!Number.isFinite(parsedHours) || parsedHours < 0.1 || parsedHours > 24) {
      setError("Enter daily usage between 0.1 and 24 hours.");
      return;
    }

    const cleanWatts = Math.round(parsedWatts * 10) / 10;
    const cleanHours = roundDailyHours(Math.min(24, Math.max(MIN_DAILY_RUNTIME_HOURS, parsedHours)));
    const record: ApplianceRecord = {
      id: `manual-${Date.now()}`,
      name: cleanedName,
      category: getApplianceCategory(cleanedName),
      room: sanitizeApplianceRoom(room),
      signatureWatts: cleanWatts,
      baselineWatts: 0,
      minWatts: Math.max(1, Math.round(cleanWatts * 0.85)),
      maxWatts: Math.round(cleanWatts * 1.15),
      monthlyCap: 0,
      dailyHours: cleanHours,
      tolerancePct: 0.2,
      calibratedAt: new Date().toISOString()
    };

    onSaveAppliance(record);
    onClose();
  };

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
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-add-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="dialog-box modal-content ww-modal-shell max-w-lg w-full flex flex-col !p-0 overflow-hidden"
        style={{ maxHeight: "min(calc(var(--ww-vvh, 100dvh) - 20px), 740px)" }}
      >
        <div className="ww-modal-header flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5 sm:py-4 border-b border-[var(--border)] bg-[var(--bg-subtle)] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <ZapIcon size={17} />
            </div>
            <div className="min-w-0">
              <h2
                id="quick-add-modal-title"
                className="text-base sm:text-lg font-bold tracking-tight text-[var(--text-heading)] leading-snug"
              >
                Estimate Appliance by Label
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Add wired or unplugged appliances using their wattage label
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick appliance estimator"
            className="text-[var(--text-muted)] hover:text-[var(--text-heading)] p-1.5 rounded-lg hover:bg-[var(--surface-hover)] transition-colors shrink-0 min-w-[40px] min-h-[40px] inline-flex items-center justify-center"
          >
            <XIcon size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="ww-modal-body p-4 sm:p-5 space-y-4 overflow-y-auto">
          <div>
            <span className="block text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wide mb-2">
              Quick Household Presets
            </span>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setName(preset.name);
                    setWattsInput(String(preset.watts));
                    setHoursInput(String(preset.hours));
                    setRoom(preset.room);
                    setError("");
                  }}
                  className="btn-vercel-secondary px-2.5 py-1.5 min-h-[34px] text-xs font-medium rounded-lg"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label
                htmlFor="quick-app-name"
                className="block text-xs font-semibold text-[var(--text-heading)] mb-1"
              >
                Appliance Name
              </label>
              <input
                ref={nameInputRef}
                id="quick-app-name"
                type="text"
                maxLength={60}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError("");
                }}
                placeholder="e.g., Master Bedroom Aircon"
                className="form-input text-base sm:text-sm min-h-[44px]"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="quick-app-watts"
                  className="block text-xs font-semibold text-[var(--text-heading)] mb-1"
                >
                  Label Wattage (W)
                </label>
                <input
                  id="quick-app-watts"
                  type="number"
                  inputMode="decimal"
                  min={5}
                  max={5000}
                  step="any"
                  value={wattsInput}
                  onChange={(e) => {
                    setWattsInput(e.target.value);
                    setError("");
                  }}
                  className="form-input text-base sm:text-sm font-sans tabular-nums min-h-[44px]"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="quick-app-hours"
                  className="block text-xs font-semibold text-[var(--text-heading)] mb-1"
                >
                  Hours Used Per Day
                </label>
                <input
                  id="quick-app-hours"
                  type="number"
                  inputMode="decimal"
                  min={0.1}
                  max={24}
                  step="any"
                  value={hoursInput}
                  onChange={(e) => {
                    setHoursInput(e.target.value);
                    setError("");
                  }}
                  className="form-input text-base sm:text-sm font-sans tabular-nums min-h-[44px]"
                  required
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="quick-app-room"
                className="block text-xs font-semibold text-[var(--text-heading)] mb-1"
              >
                Room / Area (Optional)
              </label>
              <select
                id="quick-app-room"
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                className="form-input text-base sm:text-sm min-h-[44px]"
              >
                <option value="">Not specified</option>
                {APPLIANCE_ROOM_OPTIONS.map((rm) => (
                  <option key={rm} value={rm}>
                    {rm}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {preview && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 flex items-center justify-between gap-3 text-xs">
              <div>
                <span className="block font-semibold text-emerald-800 dark:text-emerald-300">
                  Estimated Bill Impact
                </span>
                <span className="text-[var(--text-muted)] font-sans tabular-nums">
                  {preview.watts.toFixed(0)} W × {preview.hours}h/day
                </span>
              </div>
              <div className="text-right font-sans tabular-nums shrink-0">
                <strong className="block text-sm font-bold text-emerald-700 dark:text-emerald-300">
                  {formatPhp(preview.monthlyCost)}/mo
                </strong>
                <span className="text-[11px] text-[var(--text-muted)]">
                  ~{formatPhp(preview.dailyCost)}/day
                </span>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="text-xs text-rose-700 dark:text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2.5 flex items-center gap-2"
            >
              <AlertCircleIcon size={15} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border)]">
            <button
              type="button"
              onClick={onClose}
              className="btn-vercel-ghost ww-touch-btn px-3.5 py-2 min-h-[42px] text-xs font-semibold rounded-xl"
            >
              Cancel
            </button>
            <button
              id="quick-app-submit-btn"
              type="submit"
              className="btn-vercel-primary ww-touch-btn px-4 py-2 min-h-[42px] text-xs font-bold rounded-xl inline-flex items-center gap-1.5"
            >
              <CheckIcon size={14} />
              <span>Save Estimate</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
});
QuickAddApplianceModal.displayName = "QuickAddApplianceModal";
