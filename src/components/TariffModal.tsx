"use client";

import React, { useState, useEffect, useRef } from "react";
import { ZapIcon, XIcon, CheckIcon } from "@/components/ui/icons";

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
  { label: "Submeter / Commercial", rate: 16.12, desc: "Boarding house / tenant submeters" },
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

  useEffect(() => {
    if (isOpen) {
      setRateDraft(String(rate));
      setError("");
      const timer = setTimeout(() => {
        if (inputRef.current) {
          inputRef.current.focus();
          inputRef.current.select();
        }
      }, 80);

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          onClose();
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
    }
  }, [isOpen, rate, onClose]);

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
        className="dialog-box modal-content max-w-md w-full animate-fade-in"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tariff-modal-title"
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3.5 border-b border-[var(--border)] mb-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0 shadow-sm shadow-emerald-500/10">
              <ZapIcon size={18} />
            </div>
            <div className="min-w-0">
              <h2 id="tariff-modal-title" className="text-base sm:text-lg font-bold tracking-tight text-[var(--text-heading)] truncate">
                Confirm Electricity Rate
              </h2>
              <span className="text-xs text-[var(--text-muted)] block">
                Step 1 of 4 · Getting Started
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-full border hidden xs:inline-flex items-center gap-1 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25">
              {isRateConfirmed ? <CheckIcon size={12} className="text-emerald-500" /> : null}
              <span>{isRateConfirmed ? "Confirmed" : "Default Rate"}</span>
            </span>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label="Close dialog"
            >
              <XIcon size={16} />
            </button>
          </div>
        </div>

        {/* Guidance Notice */}
        <div className="p-3 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border)] text-xs text-[var(--text-muted)] leading-relaxed mb-4">
          Every Peso (₱) calculation across live power draw, appliance cost breakdowns, and monthly bill forecasts multiplies kilowatt-hours (kWh) by this tariff rate.
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="tariff-modal-input" className="block text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-heading)] mb-1.5">
              Tariff Rate (₱ per kWh)
            </label>
            <div className="relative flex items-center">
              <span className="absolute left-3 text-sm font-mono font-bold text-slate-400 select-none">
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
                className="form-input w-full pl-8 pr-16 py-2.5 rounded-xl text-base font-mono font-bold text-[var(--text-heading)] border border-[var(--border)] focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 shadow-xs"
                autoComplete="off"
              />
              <span className="absolute right-3 text-xs font-mono font-bold text-[var(--text-muted)] select-none">
                / kWh
              </span>
            </div>
            {error ? (
              <p className="text-xs text-red-500 font-medium mt-1.5">{error}</p>
            ) : (
              <p className="text-[11px] text-[var(--text-dim)] mt-1.5 font-mono">
                Found on your monthly electric bill (Total Bill Amount ÷ Total kWh).
              </p>
            )}
          </div>

          {/* Quick Regional Presets */}
          <div>
            <span className="block text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
              Or Choose Common Philippine Rate Preset:
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {REGIONAL_PRESETS.map((preset) => {
                const isSelected = Math.abs(parseFloat(rateDraft) - preset.rate) < 0.01;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => handleSelectPreset(preset.rate)}
                    className={`p-2.5 rounded-xl border text-left transition-all font-mono ${
                      isSelected
                        ? "border-emerald-500/60 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 ring-1 ring-emerald-500/30"
                        : "border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] hover:border-emerald-500/30 text-[var(--text)]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-bold truncate block">{preset.label}</span>
                      {isSelected && <CheckIcon size={12} className="text-emerald-500 shrink-0" />}
                    </div>
                    <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 block mt-0.5">
                      ₱{preset.rate.toFixed(2)}/kWh
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--border)]">
            <button
              type="button"
              onClick={onClose}
              className="btn-vercel-secondary text-xs sm:text-sm py-2 px-4 rounded-xl font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-vercel-primary text-xs sm:text-sm py-2 px-5 rounded-xl font-bold inline-flex items-center gap-1.5 shadow-md shadow-emerald-500/20"
            >
              <CheckIcon size={14} />
              <span>Confirm &amp; Save Rate</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
