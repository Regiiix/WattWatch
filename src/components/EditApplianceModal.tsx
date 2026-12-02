"use client";

import React, { useState, useEffect, useRef } from "react";
import type { ApplianceRecord } from "@/types";
import {
  getApplianceCategory,
  APPLIANCE_ROOM_OPTIONS,
  sanitizeApplianceRoom,
  type ApplianceCategory
} from "@/lib/applianceCategory";
import {
  XIcon,
  CheckIcon,
  MinusIcon,
  PlusIcon,
  AlertCircleIcon,
  LaptopIcon,
  SmartphoneIcon,
  FanIcon,
  AcIcon,
  FridgeIcon,
  CookerIcon,
  TvIcon,
  KettleIcon,
  ZapIcon
} from "@/components/ui/icons";
import { useToast } from "@/components/ui/Toast";
import { roundDailyHours, MIN_DAILY_RUNTIME_HOURS } from "@/lib/formatters";
import { isTouchOrNarrowViewport } from "@/components/MobileModalViewportSync";
import { useDialogFocusTrap } from "@/hooks/useDialogFocusTrap";

export interface EditApplianceModalProps {
  isOpen: boolean;
  appliance: ApplianceRecord | null;
  onClose: () => void;
  onSave: (updated: ApplianceRecord) => void;
}

interface CategoryOption {
  id: ApplianceCategory;
  name: string;
  badge: string;
  desc: string;
  icon: React.ReactElement;
}

const CATEGORY_OPTIONS: CategoryOption[] = [
  {
    id: "computing",
    name: "Laptop & Computing",
    badge: "Laptop",
    desc: "Laptops, notebooks, chargers, PCs & monitors",
    icon: <LaptopIcon size={18} />
  },
  {
    id: "charger",
    name: "Phone & Charger",
    badge: "Phone",
    desc: "Smartphones, tablets, fast chargers & power banks",
    icon: <SmartphoneIcon size={18} />
  },
  {
    id: "fan",
    name: "Electric Fan",
    badge: "Fan",
    desc: "Stand fan, desk fan, clip fan & wall fan",
    icon: <FanIcon size={18} />
  },
  {
    id: "ac",
    name: "Air Conditioner",
    badge: "Aircon",
    desc: "Window type, split inverter & room coolers",
    icon: <AcIcon size={18} />
  },
  {
    id: "refrigerator",
    name: "Refrigerator / Ref",
    badge: "Fridge",
    desc: "Dorm mini-fridge, 2-door ref & chest freezers",
    icon: <FridgeIcon size={18} />
  },
  {
    id: "cooking_thermal",
    name: "Cooking & Heating",
    badge: "Cooking",
    desc: "Rice cooker, kettle, microwave, air fryer & induction",
    icon: <CookerIcon size={18} />
  },
  {
    id: "tv_media",
    name: "TV & Entertainment",
    badge: "TV/Media",
    desc: "Smart TV, PlayStation, Xbox, speakers & monitors",
    icon: <TvIcon size={18} />
  },
  {
    id: "laundry",
    name: "Laundry & Ironing",
    badge: "Iron / Wash",
    desc: "Plantsa (flat iron), washing machine & spinner",
    icon: <KettleIcon size={18} />
  },
  {
    id: "general",
    name: "General Electronics",
    badge: "General",
    desc: "Wi-Fi router, LED study lamp & other devices",
    icon: <ZapIcon size={18} />
  }
];

export const EditApplianceModal: React.FC<EditApplianceModalProps> = ({
  isOpen,
  appliance,
  onClose,
  onSave
}) => {
  const { error: toastError } = useToast();
  const [name, setName] = useState("");
  const [category, setCategory] = useState<ApplianceCategory>("general");
  const [room, setRoom] = useState<string>("");
  const [watts, setWatts] = useState<string>("0");
  const [hours, setHours] = useState<string>("4");
  const [error, setError] = useState<string | null>(null);
  const backdropMouseDownRef = useRef(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocusTrap(isOpen && Boolean(appliance), dialogRef);

  const [durationUnit, setDurationUnit] = useState<"min" | "hr">("hr");

  useEffect(() => {
    if (appliance) {
      setName(appliance.name || "");
      const detectedCat = (appliance.category as ApplianceCategory) || getApplianceCategory(appliance.name);
      setCategory(detectedCat);
      setRoom(appliance.room || "");
      const roundedSig = Number((Number(appliance.signatureWatts) || 0).toFixed(2));
      setWatts(String(roundedSig));
      const h = appliance.dailyHours ?? 4;
      if (h < 1) {
        setDurationUnit("min");
        setHours(String(Math.max(1, Math.round(h * 60))));
      } else {
        setDurationUnit("hr");
        setHours(String(Number(h.toFixed(2))));
      }
      setError(null);
    }
  }, [appliance, isOpen]);

  // Lock background body scroll while modal is active
  useEffect(() => {
    if (!isOpen) return;
    document.body.classList.add("modal-open");
    return () => {
      document.body.classList.remove("modal-open");
    };
  }, [isOpen]);

  // Handle ESC key to dismiss
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !appliance) return null;

  const handleStepHours = (delta: number) => {
    const cur = parseFloat(hours) || (durationUnit === "min" ? 15 : 4);
    if (durationUnit === "min") {
      const nextMin = Math.min(1440, Math.max(1, Math.round(cur + delta)));
      setHours(String(nextMin));
    } else {
      const next = Math.min(24, Math.max(0.5, parseFloat((cur + delta).toFixed(2))));
      setHours(String(next));
    }
    setError(null);
  };

  const handleToggleDurationUnit = (nextUnit: "min" | "hr") => {
    if (nextUnit === durationUnit) return;
    const parsed = parseFloat(hours);
    if (Number.isFinite(parsed) && parsed > 0) {
      if (nextUnit === "min") {
        setHours(String(Math.min(1440, Math.max(1, Math.round(parsed * 60)))));
      } else {
        setHours(String(Number(roundDailyHours(parsed / 60, MIN_DAILY_RUNTIME_HOURS).toFixed(2))));
      }
    } else {
      setHours(nextUnit === "min" ? "15" : "1");
    }
    setDurationUnit(nextUnit);
    setError(null);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      const msg = "Appliance name cannot be empty.";
      setError(msg);
      toastError(msg, "Invalid Name");
      return;
    }

    const parsedWatts = parseFloat(watts);
    if (Number.isNaN(parsedWatts) || parsedWatts <= 0) {
      const msg = "Please enter a valid power rating in Watts (greater than 0 W).";
      setError(msg);
      toastError(msg, "Invalid Power Rating");
      return;
    }

    const parsedRaw = parseFloat(hours);
    const maxVal = durationUnit === "min" ? 1440 : 24;
    const minVal = durationUnit === "min" ? 1 : MIN_DAILY_RUNTIME_HOURS;
    if (Number.isNaN(parsedRaw) || parsedRaw < minVal || parsedRaw > maxVal) {
      const msg =
        durationUnit === "min"
          ? "Daily use must be between 1 and 1440 minutes per day."
          : "Daily use must be between 1 min (0.02 hrs) and 24 hours per day.";
      setError(msg);
      toastError(msg, "Invalid Daily Duration");
      return;
    }

    const safeHours = roundDailyHours(
      durationUnit === "min" ? parsedRaw / 60 : parsedRaw,
      MIN_DAILY_RUNTIME_HOURS
    );

    const updatedRecord: ApplianceRecord = {
      ...appliance,
      name: cleanName,
      category,
      room: sanitizeApplianceRoom(room),
      signatureWatts: parseFloat(parsedWatts.toFixed(1)),
      dailyHours: safeHours
    };

    onSave(updatedRecord);
    onClose();
  };

  const selectedCategoryMeta = CATEGORY_OPTIONS.find((c) => c.id === category) || CATEGORY_OPTIONS[0];

  return (
    <div
      className="dialog-backdrop modal-backdrop"
      data-testid="appliance-edit-modal"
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
        aria-labelledby="edit-appliance-title"
        onClick={(e) => e.stopPropagation()}
        className="dialog-box modal-content ww-modal-shell max-w-lg w-full flex flex-col !p-0 overflow-hidden sm:rounded-2xl border border-[var(--border-hover)] bg-[var(--surface-card)] animate-scale-up"
        style={{
          boxShadow: "0 25px 65px -10px rgba(0, 0, 0, 0.75), 0 0 0 1px var(--border-hover)",
          maxHeight: "min(calc(var(--ww-vvh, 100dvh) - 20px), 760px)"
        }}
      >
        {/* Modal Header */}
        <div className="ww-modal-header px-4 py-3.5 sm:px-5 sm:py-4 border-b border-[var(--border)] flex items-center justify-between gap-2 bg-[var(--bg-subtle)] shrink-0 min-w-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center border border-emerald-500/30 shrink-0 shadow-sm">
              {selectedCategoryMeta.icon}
            </span>
            <div className="min-w-0">
              <h2 id="edit-appliance-title" className="text-base font-bold text-[var(--text-heading)] leading-snug">
                Edit Appliance
              </h2>
              <p className="ww-modal-subtitle text-xs text-[var(--text-muted)] mt-0.5">
                Update name, type, watts, and daily use
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="touch-target inline-flex items-center justify-center p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)] transition-colors shrink-0"
            title="Close modal (Esc)"
            aria-label="Close modal"
          >
            <XIcon size={18} />
          </button>
        </div>

        {/* Modal Body Form */}
        <form onSubmit={handleSave} noValidate className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="ww-modal-body p-4 sm:p-5 overflow-x-hidden space-y-4 bg-[var(--surface)] min-w-0">
          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-500/10 dark:bg-red-950/40 border border-red-500/30 text-red-600 dark:text-red-400 flex items-start gap-2.5 animate-fade-in shadow-sm font-sans"
            >
              <AlertCircleIcon size={16} className="shrink-0 mt-0.5 text-red-500" />
              <div className="flex-1 text-xs leading-relaxed">
                <strong className="font-bold block text-red-700 dark:text-red-300 mb-0.5">Please check your inputs</strong>
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={() => setError(null)}
                className="text-red-400 hover:text-red-600 dark:hover:text-red-300 p-0.5 rounded transition-colors"
                aria-label="Dismiss error notification"
              >
                <XIcon size={14} />
              </button>
            </div>
          )}

          {/* 1. Appliance Name Input */}
          <div>
            <label htmlFor="edit-app-name" className="block text-xs font-mono uppercase font-bold text-[var(--text-muted)] mb-1.5">
              Appliance Name
            </label>
            <input
              id="edit-app-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              placeholder="e.g. Asus Vivobook Laptop or Tough Mama Stand Fan"
              className="form-input text-xs sm:text-sm font-sans w-full px-3 py-2 rounded-lg bg-[var(--surface)] font-medium text-[var(--text-heading)] border border-[var(--border)] focus:border-emerald-600 transition-colors"
              autoFocus={!isTouchOrNarrowViewport()}
            />
          </div>

          {/* 1b. Room / Area (Optional) */}
          <div>
            <label htmlFor="edit-app-room" className="block text-xs font-mono uppercase font-bold text-[var(--text-muted)] mb-1.5">
              Room / Area (Optional)
            </label>
            <select
              id="edit-app-room"
              value={room}
              onChange={(e) => {
                setRoom(e.target.value);
                setError(null);
              }}
              className="form-input text-xs sm:text-sm font-sans w-full px-3 py-2 min-h-[40px] rounded-lg bg-[var(--surface)] font-medium text-[var(--text-heading)] border border-[var(--border)] focus:border-emerald-600 transition-colors"
            >
              <option value="">No room assigned</option>
              {APPLIANCE_ROOM_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          {/* 2. Visual Category Selector */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-mono uppercase font-bold text-[var(--text-muted)]">
                Category &amp; Saving Tips Icon
              </label>
              <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                Active: {selectedCategoryMeta.badge}
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)] mb-2">
              Choosing the right category tailors energy-saving recommendations and displays the correct icon.
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {CATEGORY_OPTIONS.map((cat) => {
                const isSelected = category === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.id)}
                    className={`p-2.5 rounded-xl border text-left flex flex-col justify-between transition-all select-none ${
                      isSelected
                        ? "bg-emerald-500/15 border-emerald-500 text-emerald-800 dark:text-emerald-300 ring-2 ring-emerald-500/25 shadow-sm"
                        : "bg-[var(--surface-sunken)] border-[var(--border)] text-[var(--text-muted)] hover:border-emerald-500 hover:bg-[var(--surface-hover)]"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className={`shrink-0 ${isSelected ? "text-emerald-700 dark:text-emerald-400" : "text-[var(--text-muted)]"}`}>
                        {cat.icon}
                      </span>
                      {isSelected && (
                        <CheckIcon size={14} className="text-emerald-700 dark:text-emerald-400" />
                      )}
                    </div>
                    <div>
                      <span className="text-xs font-bold font-sans block text-[var(--text-heading)] leading-tight">
                        {cat.name}
                      </span>
                      <span className="text-xs text-[var(--text-muted)] block mt-0.5 line-clamp-1 leading-normal">
                        {cat.desc}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Power Rating & Daily Hours Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            {/* Net Power Rating (Watts) */}
            <div className="p-3.5 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border)] shadow-sm">
              <label htmlFor="edit-app-watts" className="block text-xs font-mono uppercase font-bold text-[var(--text-muted)] mb-1">
                Rated Power (Watts)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="edit-app-watts"
                  type="number"
                  step="any"
                  min="0.1"
                  max="10000"
                  inputMode="decimal"
                  value={watts}
                  onChange={(e) => {
                    setWatts(e.target.value);
                    setError(null);
                  }}
                  className="w-full form-input text-sm font-mono font-bold px-2.5 py-1.5 rounded-lg bg-[var(--surface)] text-[var(--text-heading)] border border-[var(--border)] focus:border-emerald-600"
                />
                <span className="text-xs font-mono font-bold text-[var(--text-muted)]">
                  W
                </span>
              </div>
              <span className="text-xs text-[var(--text-muted)] block mt-1">
                Measured appliance wattage
              </span>
            </div>

            {/* Daily Usage Duration Stepper (Minutes or Hours) */}
            <div className="p-3.5 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border)] shadow-sm">
              <label htmlFor="edit-app-hours" className="block text-xs font-mono uppercase font-bold text-[var(--text-muted)] mb-1">
                Daily Operating Hours &amp; Minutes
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <div className="daily-hours-stepper h-9 inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-hover)] focus-within:border-emerald-600 transition-all shadow-sm overflow-hidden">
                  <button
                    type="button"
                    onClick={() => handleStepHours(durationUnit === "min" ? -5 : -0.5)}
                    disabled={durationUnit === "min" ? parseFloat(hours) <= 1 : parseFloat(hours) <= 0.5}
                    title={durationUnit === "min" ? "Decrease daily runtime by 5 min" : "Decrease daily hours by 0.5h"}
                    aria-label="Decrease daily operating time"
                    className="w-11 sm:w-8 h-full flex items-center justify-center text-[var(--text-muted)] hover:text-emerald-600 hover:bg-[var(--surface-hover)] disabled:opacity-25 transition-colors select-none"
                  >
                    <MinusIcon size={12} className="stroke-[2.5]" />
                  </button>
                  <div className="h-4 w-px bg-[var(--border)] shrink-0" />
                  <input
                    id="edit-app-hours"
                    type="number"
                    min={durationUnit === "min" ? "1" : "0.02"}
                    max={durationUnit === "min" ? "1440" : "24"}
                    step={durationUnit === "min" ? "1" : "any"}
                    inputMode="decimal"
                    value={hours}
                    onChange={(e) => {
                      setHours(e.target.value);
                      setError(null);
                    }}
                    onBlur={() => {
                      const parsed = parseFloat(hours);
                      if (!Number.isNaN(parsed)) {
                        if (durationUnit === "min") {
                          setHours(String(Math.min(1440, Math.max(1, Math.round(parsed)))));
                        } else {
                          setHours(String(Number(roundDailyHours(parsed, MIN_DAILY_RUNTIME_HOURS).toFixed(2))));
                        }
                      }
                    }}
                    className="daily-hours-input w-12 h-full bg-transparent text-xs font-mono font-bold text-center text-[var(--text-heading)] border-0 outline-none p-0 m-0"
                    style={{ border: "none", outline: "none", boxShadow: "none", background: "transparent", backgroundColor: "transparent" }}
                  />
                  <div className="h-4 w-px bg-[var(--border)] shrink-0" />
                  <button
                    type="button"
                    onClick={() => handleStepHours(durationUnit === "min" ? 5 : 0.5)}
                    disabled={durationUnit === "min" ? parseFloat(hours) >= 1440 : parseFloat(hours) >= 24}
                    title={durationUnit === "min" ? "Increase daily runtime by 5 min" : "Increase daily hours by 0.5h"}
                    aria-label="Increase daily operating time"
                    className="w-11 sm:w-8 h-full flex items-center justify-center text-[var(--text-muted)] hover:text-emerald-600 hover:bg-[var(--surface-hover)] disabled:opacity-25 transition-colors select-none"
                  >
                    <PlusIcon size={12} className="stroke-[2.5]" />
                  </button>
                </div>
                <div className="inline-flex gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5 shrink-0">
                  {(["min", "hr"] as const).map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => handleToggleDurationUnit(u)}
                      className={`unit-toggle-btn px-2.5 py-1 min-h-[44px] lg:min-h-[32px] rounded-md text-xs font-mono font-bold transition-colors ${
                        durationUnit === u
                          ? "bg-emerald-600 text-white"
                          : "text-[var(--text-muted)] hover:text-[var(--text-heading)]"
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
                <span className="text-xs font-mono text-[var(--text-muted)] whitespace-nowrap">
                  / day
                </span>
              </div>
              <span className="text-xs text-[var(--text-muted)] block mt-1">
                Used to project monthly cost
              </span>
            </div>
            </div>
          </div>

          {/* Sticky Modal Footer Actions */}
          <div className="ww-modal-footer px-4 py-3 sm:px-5 sm:py-3.5 border-t border-[var(--border)] bg-[var(--bg-subtle)] grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-vercel-secondary w-full sm:w-auto min-h-[44px] sm:min-h-[36px] text-xs font-mono px-4 py-2 rounded-lg font-medium flex items-center justify-center"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-vercel-primary w-full sm:w-auto min-h-[44px] sm:min-h-[36px] text-xs font-mono px-4 py-2 rounded-lg font-bold inline-flex items-center justify-center gap-1.5 shadow-sm"
            >
              <CheckIcon size={14} />
              <span>Save Changes</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
