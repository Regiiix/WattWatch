"use client";

import React, { useState, useEffect, useRef } from "react";
import { ZapIcon, XIcon, CheckIcon } from "@/components/ui/icons";
import { isTouchOrNarrowViewport } from "@/components/MobileModalViewportSync";
import { useDialogFocusTrap } from "@/hooks/useDialogFocusTrap";
import {
  DEFAULT_SOLECO_FALLBACK_PERIOD,
  DEFAULT_SOLECO_FALLBACK_RATE,
  DEFAULT_SOLECO_FALLBACK_RATES,
  formatExactTariffInput,
  formatServicePeriodLabel,
  getSolecoRateForConsumerType,
  sanitizeSolecoConsumerType,
  type SolecoConsumerType,
  type SolecoTariffSnapshot,
  type TariffSource
} from "@/lib/solecoTariff";

interface TariffModalProps {
  isOpen: boolean;
  onClose: () => void;
  rate: number;
  tariffSource?: TariffSource;
  solecoConsumerType?: SolecoConsumerType;
  solecoInfo?: SolecoTariffSnapshot;
  isRateConfirmed?: boolean;
  onRateChange: (
    newRate: number,
    source?: TariffSource,
    consumerType?: SolecoConsumerType
  ) => void;
}

export const TariffModal: React.FC<TariffModalProps> = React.memo(({
  isOpen,
  onClose,
  rate,
  tariffSource = "soleco-auto",
  solecoConsumerType = "RR",
  solecoInfo,
  isRateConfirmed = false,
  onRateChange,
}) => {
  const [rateDraft, setRateDraft] = useState<string>(() => formatExactTariffInput(rate));
  const [pendingSource, setPendingSource] = useState<TariffSource>(tariffSource);
  const [pendingConsumerType, setPendingConsumerType] = useState<SolecoConsumerType>(solecoConsumerType);
  const [error, setError] = useState<string>("");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const backdropMouseDownRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocusTrap(isOpen, dialogRef);
  const rateRef = useRef(rate);
  const sourceRef = useRef(tariffSource);
  const consumerTypeRef = useRef(solecoConsumerType);

  const solecoRates =
    solecoInfo?.rates && solecoInfo.rates.length > 0
      ? solecoInfo.rates
      : DEFAULT_SOLECO_FALLBACK_RATES;
  const activeSolecoEntry = getSolecoRateForConsumerType(solecoInfo, pendingConsumerType);
  const solecoRate = activeSolecoEntry.rate;
  const solecoPeriodLabel =
    activeSolecoEntry.periodLabel || formatServicePeriodLabel(DEFAULT_SOLECO_FALLBACK_PERIOD);
  const residentialSolecoRate =
    getSolecoRateForConsumerType(solecoInfo, "RR").rate || DEFAULT_SOLECO_FALLBACK_RATE;

  const regionalPresets: { label: string; rate: number; desc: string; source: TariffSource }[] = [
    {
      label: "SOLECO Residential",
      rate: residentialSolecoRate,
      desc: `Auto · ${solecoPeriodLabel}`,
      source: "soleco-auto",
    },
    { label: "Meralco (NCR)", rate: 12.05, desc: "Metro Manila", source: "manual" },
    { label: "Submeter / Tenant", rate: 16.12, desc: "Tenant submeter", source: "manual" },
  ];

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    rateRef.current = rate;
  }, [rate]);

  useEffect(() => {
    sourceRef.current = tariffSource;
  }, [tariffSource]);

  useEffect(() => {
    consumerTypeRef.current = solecoConsumerType;
  }, [solecoConsumerType]);

  // Initialize draft & focus ONLY when modal opens (never reset on 1Hz telemetry parent re-renders)
  useEffect(() => {
    if (!isOpen) return;

    setRateDraft(formatExactTariffInput(rateRef.current));
    setPendingSource(sourceRef.current);
    setPendingConsumerType(consumerTypeRef.current);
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
    const cleanRate = Math.round(parsed * 10000) / 10000;
    setError("");
    onRateChange(cleanRate, pendingSource, pendingConsumerType);
    onClose();
  };

  const handleSelectPreset = (presetRate: number, presetSource: TariffSource) => {
    setRateDraft(formatExactTariffInput(presetRate));
    setPendingSource(presetSource);
    if (presetSource === "soleco-auto") {
      setPendingConsumerType("RR");
    }
    setError("");
    if (inputRef.current) {
      inputRef.current.focus();
    }
  };

  const handleApplySolecoAuto = () => {
    setRateDraft(formatExactTariffInput(solecoRate));
    setPendingSource("soleco-auto");
    setError("");
  };

  const handleChangeConsumerType = (nextTypeRaw: string) => {
    const nextType = sanitizeSolecoConsumerType(nextTypeRaw);
    const nextEntry = getSolecoRateForConsumerType(solecoInfo, nextType);
    setPendingConsumerType(nextType);
    setPendingSource("soleco-auto");
    setRateDraft(formatExactTariffInput(nextEntry.rate));
    setError("");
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
        className="dialog-box modal-content ww-modal-shell max-w-md w-full animate-fade-in"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tariff-modal-title"
      >
        {/* Sticky Header */}
        <div className="ww-modal-header flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5 sm:py-4 border-b border-[var(--border)] bg-[var(--bg-subtle)]">
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0 shadow-sm shadow-emerald-500/10">
              <ZapIcon size={18} />
            </div>
            <div className="min-w-0">
              <h2 id="tariff-modal-title" className="text-base sm:text-lg font-bold tracking-tight text-[var(--text-heading)] leading-snug">
                Electricity Rate
              </h2>
              <span className="ww-modal-subtitle text-xs text-[var(--text-muted)] font-semibold block">
                Maasin City · Custom Grids
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-sans font-bold tabular-nums px-2.5 py-1 rounded-full border hidden xs:inline-flex items-center gap-1.5 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border-emerald-500/30">
              {(tariffSource === "soleco-auto" || isRateConfirmed) ? (
                <CheckIcon size={12} className="text-emerald-600 dark:text-emerald-400" />
              ) : null}
              <span>
                {tariffSource === "soleco-auto"
                  ? "SOLECO Auto"
                  : isRateConfirmed
                  ? "Custom Rate"
                  : "Default Rate"}
              </span>
            </span>
            <button
              type="button"
              onClick={onClose}
              className="touch-target inline-flex items-center justify-center p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)] transition-colors"
              aria-label="Close dialog"
            >
              <XIcon size={16} />
            </button>
          </div>
        </div>

        {/* Form splitting Scrollable Body & Sticky Footer */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="ww-modal-body p-4 sm:p-5 space-y-4">
            {/* SOLECO Maasin City Status & Customer Type Bar */}
            <div className="p-3.5 rounded-xl bg-emerald-500/[0.08] border border-emerald-500/30 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                    SOLECO {activeSolecoEntry.label} (Mainland)
                  </div>
                  <div className="text-xs font-sans tabular-nums font-semibold text-[var(--text-heading)] mt-0.5">
                    ₱{formatExactTariffInput(solecoRate)}/kWh · {solecoPeriodLabel}
                  </div>
                </div>
                {pendingSource === "soleco-auto" ? (
                  <span className="text-xs font-sans font-bold px-2.5 py-1 rounded-full bg-emerald-600/15 text-emerald-800 dark:text-emerald-300 border border-emerald-600/30 shrink-0">
                    Auto-Applied
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={handleApplySolecoAuto}
                    className="btn-vercel-secondary text-xs font-sans font-bold px-3 py-1.5 min-h-[34px] shrink-0"
                  >
                    Use SOLECO Auto
                  </button>
                )}
              </div>

              <div className="pt-2 border-t border-emerald-500/20 flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="soleco-consumer-type-select"
                  className="text-xs font-semibold text-[var(--text-heading)] shrink-0"
                >
                  SOLECO Customer Type
                </label>
                <select
                  id="soleco-consumer-type-select"
                  value={pendingConsumerType}
                  onChange={(e) => handleChangeConsumerType(e.target.value)}
                  className="form-input text-xs font-sans tabular-nums py-1.5 px-2.5 min-h-[36px] flex-1 min-w-[180px]"
                >
                  {solecoRates.map((entry) => (
                    <option key={entry.consumerType} value={entry.consumerType}>
                      {entry.label} ({entry.consumerType}) — ₱{formatExactTariffInput(entry.rate)}/kWh
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="tariff-modal-input" className="block text-xs font-sans font-bold uppercase tracking-wider text-[var(--text-heading)] mb-1.5">
                Tariff Rate (₱ per kWh · Exact Input)
              </label>
            <div
              className="flex items-center w-full rounded-xl overflow-hidden transition-all"
              style={{
                border: "1.5px solid var(--border-hover)",
                background: "var(--surface)",
                height: "46px",
              }}
            >
              <span
                className="font-sans font-bold tabular-nums select-none shrink-0 flex items-center justify-center text-emerald-700 dark:text-emerald-400"
                style={{
                  padding: "0 14px",
                  height: "100%",
                  fontSize: "16px",
                  background: "rgba(13, 110, 82, 0.08)",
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
                  setPendingSource("manual");
                  if (error) setError("");
                }}
                placeholder={formatExactTariffInput(solecoRate)}
                className="w-full font-sans tabular-nums font-bold text-[var(--text-heading)]"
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
                className="font-sans font-bold select-none shrink-0 flex items-center justify-center text-[var(--text-muted)]"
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
              <p className="text-xs text-[var(--text-muted)] mt-1.5 font-sans font-medium">
                Enter your exact bill rate (up to 4 decimals) or select SOLECO Auto for Maasin City.
              </p>
            )}
          </div>

          {/* Quick Regional Presets */}
          <div>
            <span className="block text-xs font-sans font-bold uppercase tracking-wider text-[var(--text-muted)] mb-2">
              Quick Grid &amp; Rate Presets
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {regionalPresets.map((preset) => {
                const isSelected =
                  preset.source === "soleco-auto"
                    ? pendingSource === "soleco-auto"
                    : pendingSource === "manual" && Math.abs(parseFloat(rateDraft) - preset.rate) < 0.005;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => handleSelectPreset(preset.rate, preset.source)}
                    style={{ minHeight: "74px" }}
                    className={`p-3 rounded-xl border text-left transition-all font-sans flex flex-col justify-between ${
                      isSelected
                        ? "border-emerald-600 bg-emerald-500/15 text-[var(--text-heading)] ring-2 ring-emerald-500/30 shadow-xs"
                        : "border-[var(--border)] bg-[var(--surface-sunken)] hover:bg-[var(--surface-hover)] hover:border-emerald-500/50 text-[var(--text-heading)]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1.5 mb-1 w-full">
                      <span className="text-xs font-bold leading-snug break-words text-[var(--text-heading)]">
                        {preset.label}
                      </span>
                      {isSelected && (
                        <div className="w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
                          <CheckIcon size={10} />
                        </div>
                      )}
                    </div>
                    <div>
                      <span className="text-xs sm:text-sm font-sans tabular-nums font-extrabold text-emerald-700 dark:text-emerald-400 block">
                        ₱{preset.rate.toFixed(2)}/kWh
                      </span>
                      <span className="text-[11px] font-medium text-[var(--text-muted)] block truncate mt-0.5">
                        {preset.desc}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
            </div>
          </div>

          {/* Sticky Footer Actions */}
          <div className="ww-modal-footer px-4 py-3 sm:px-5 sm:py-3.5 border-t border-[var(--border)] bg-[var(--bg-subtle)] grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-vercel-secondary w-full sm:w-auto min-h-[44px] sm:min-h-[38px] text-xs sm:text-sm py-2 px-3 sm:px-4 rounded-xl font-semibold flex items-center justify-center"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-vercel-primary w-full sm:w-auto min-h-[44px] sm:min-h-[38px] text-xs sm:text-sm py-2 px-3 sm:px-5 rounded-xl font-bold inline-flex items-center justify-center gap-1.5 shadow-sm"
            >
              <CheckIcon size={14} />
              <span className="truncate">Confirm &amp; Save</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
});
TariffModal.displayName = "TariffModal";
