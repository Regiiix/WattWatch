"use client";

import React, { useState, useEffect, useRef } from "react";
import { ZapIcon, XIcon, CheckIcon } from "@/components/ui/icons";
import { isTouchOrNarrowViewport } from "@/components/MobileModalViewportSync";

interface TariffModalProps {
  isOpen: boolean;
  onClose: () => void;
  rate: number;
  isRateConfirmed?: boolean;
  onRateChange: (newRate: number) => void;
}

const REGIONAL_PRESETS = [
  { label: "Meralco (NCR)", rate: 12.05, desc: "Metro Manila residential base rate" },
  { label: "Provincial Coop", rate: 14.83, desc: "Luzon / Visayas / Mindanao coops" },
  { label: "Submeter / Tenant", rate: 16.12, desc: "Boarding house / tenant submeters" },
];

export const TariffModal: React.FC<TariffModalProps> = ({
  isOpen,
  onClose,
  rate,
  isRateConfirmed = false,
  onRateChange,
}) => {
  const [rateDraft, setRateDraft] = useState<string>(String(rate));
  const [error, setError] = useState<string>("");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const backdropMouseDownRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const rateRef = useRef(rate);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    rateRef.current = rate;
  }, [rate]);

  // Initialize draft & focus ONLY when modal opens (never reset on 1Hz telemetry parent re-renders)
  useEffect(() => {
    if (!isOpen) return;

    setRateDraft(String(rateRef.current));
    setError("");

    const timer = setTimeout(() => {
      if (inputRef.current && !isTouchOrNarrowViewport()) {
        inputRef.current.focus();
        inputRef.current.select();
      }
    }, 80);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onCloseRef.current();
      }
    };

    document.body.classList.add("modal-open");
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      clearTimeout(timer);
      document.body.classList.remove("modal-open");
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const parsed = parseFloat(rateDraft);
    if (Number.isNaN(parsed) || parsed <= 0) {
      setError("Please enter a valid rate greater than ₱0.00/kWh.");
      return;
    }
    if (parsed > 100) {
      setError("Tariff rate seems unusually high (exceeds ₱100/kWh). Please verify your electric bill.");
      return;
    }
    setError("");
    onRateChange(parsed);
    onClose();
  };

  const handleSelectPreset = (presetRate: number) => {
    setRateDraft(presetRate.toFixed(2));
    setError("");
    if (inputRef.current) {
      inputRef.current.focus();
    }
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
        className="dialog-box modal-content ww-modal-shell max-w-md w-full animate-fade-in"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tariff-modal-title"
      >
        {/* Sticky Header */}
        <div className="ww-modal-header flex items-center justify-between px-4 py-3.5 sm:px-5 sm:py-4 border-b border-slate-200 dark:border-slate-800 bg-[var(--bg-subtle)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0 shadow-sm shadow-emerald-500/10">
              <ZapIcon size={18} />
            </div>
            <div className="min-w-0">
              <h2 id="tariff-modal-title" className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white leading-snug">
                Confirm Electricity Rate
              </h2>
              <span className="ww-modal-subtitle text-xs text-slate-600 dark:text-slate-300 font-semibold block">
                Step 1 of 4 · Getting Started
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-full border hidden xs:inline-flex items-center gap-1.5 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border-emerald-500/30">
              {isRateConfirmed ? <CheckIcon size={12} className="text-emerald-600 dark:text-emerald-400" /> : null}
              <span>{isRateConfirmed ? "Confirmed" : "Default Rate"}</span>
            </span>
            <button
              type="button"
              onClick={onClose}
              className="touch-target inline-flex items-center justify-center p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label="Close dialog"
            >
              <XIcon size={16} />
            </button>
          </div>
        </div>

        {/* Form splitting Scrollable Body & Sticky Footer */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="ww-modal-body p-4 sm:p-5 space-y-4">
            {/* Guidance Notice */}
            <div className="p-3.5 rounded-xl bg-emerald-500/[0.08] dark:bg-emerald-500/10 border border-emerald-500/30 text-xs sm:text-[13px] text-slate-800 dark:text-slate-100 font-medium leading-relaxed">
              Every Peso (₱) calculation across live power draw, appliance cost breakdowns, and monthly bill forecasts multiplies kilowatt-hours (kWh) by this tariff rate.
            </div>

            <div>
              <label htmlFor="tariff-modal-input" className="block text-xs font-mono font-bold uppercase tracking-wider text-slate-900 dark:text-white mb-1.5">
                Tariff Rate (₱ per kWh)
              </label>
            <div
              className="flex items-center w-full rounded-xl overflow-hidden transition-all"
              style={{
                border: "2px solid var(--border-hover)",
                background: "var(--surface)",
                height: "46px",
              }}
            >
              <span
                className="font-mono font-bold select-none shrink-0 flex items-center justify-center text-emerald-600 dark:text-emerald-400"
                style={{
                  padding: "0 14px",
                  height: "100%",
                  fontSize: "16px",
                  background: "rgba(16, 185, 129, 0.08)",
                  borderRight: "1px solid var(--border)",
                }}
              >
                ₱
              </span>
              <input
                id="tariff-modal-input"
                ref={inputRef}
                type="text"
                inputMode="decimal"
                value={rateDraft}
                onChange={(e) => {
                  setRateDraft(e.target.value);
                  if (error) setError("");
                }}
                placeholder="14.83"
                className="w-full font-mono font-bold text-slate-900 dark:text-white"
                style={{
                  border: "none",
                  outline: "none",
                  boxShadow: "none",
                  background: "transparent",
                  padding: "0 14px",
                  fontSize: "17px",
                  height: "100%",
                  flex: 1,
                  minWidth: 0,
                }}
                autoComplete="off"
              />
              <span
                className="font-mono font-bold select-none shrink-0 flex items-center justify-center text-slate-600 dark:text-slate-300"
                style={{
                  padding: "0 14px",
                  height: "100%",
                  fontSize: "12px",
                  background: "var(--surface-sunken)",
                  borderLeft: "1px solid var(--border)",
                }}
              >
                / kWh
              </span>
            </div>
            {error ? (
              <p className="text-xs text-red-600 dark:text-red-400 font-semibold mt-1.5 flex items-center gap-1">
                <span>{error}</span>
              </p>
            ) : (
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 font-mono font-semibold">
                Found on your monthly electric bill (Total Bill Amount ÷ Total kWh).
              </p>
            )}
          </div>

          {/* Quick Regional Presets */}
          <div>
            <span className="block text-xs font-mono font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200 mb-2">
              Or Choose Common Philippine Rate Preset:
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {REGIONAL_PRESETS.map((preset) => {
                const isSelected = Math.abs(parseFloat(rateDraft) - preset.rate) < 0.01;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => handleSelectPreset(preset.rate)}
                    className={`p-3 rounded-xl border-2 text-left transition-all font-mono flex flex-col justify-between min-h-[4.25rem] ${
                      isSelected
                        ? "border-emerald-600 bg-emerald-500/[0.12] dark:bg-emerald-500/20 text-emerald-950 dark:text-emerald-100 ring-2 ring-emerald-500/30 shadow-xs"
                        : "border-slate-300 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60 hover:bg-white dark:hover:bg-slate-800 hover:border-emerald-500/60 text-slate-900 dark:text-slate-100"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1.5 mb-1.5 w-full">
                      <span className={`text-xs font-bold leading-snug break-words ${isSelected ? "text-emerald-950 dark:text-emerald-100" : "text-slate-900 dark:text-slate-100"}`}>
                        {preset.label}
                      </span>
                      {isSelected && (
                        <div className="w-4 h-4 rounded-full bg-emerald-600 dark:bg-emerald-500 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
                          <CheckIcon size={10} />
                        </div>
                      )}
                    </div>
                    <span className="text-xs sm:text-sm font-mono font-extrabold text-emerald-700 dark:text-emerald-400 block">
                      ₱{preset.rate.toFixed(2)}/kWh
                    </span>
                  </button>
                );
              })}
            </div>
            </div>
          </div>

          {/* Sticky Footer Actions */}
          <div className="ww-modal-footer px-4 py-3 sm:px-5 sm:py-3.5 border-t border-slate-200 dark:border-slate-800 bg-[var(--bg-subtle)] grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-vercel-secondary w-full sm:w-auto min-h-[44px] sm:min-h-[38px] text-xs sm:text-sm py-2 px-3 sm:px-4 rounded-xl font-semibold text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center justify-center"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-vercel-primary w-full sm:w-auto min-h-[44px] sm:min-h-[38px] text-xs sm:text-sm py-2 px-3 sm:px-5 rounded-xl font-bold inline-flex items-center justify-center gap-1.5 shadow-md shadow-emerald-600/25 transition-all hover:scale-[1.02] active:scale-[0.98]"
            >
              <CheckIcon size={14} />
              <span className="truncate">Confirm &amp; Save</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
