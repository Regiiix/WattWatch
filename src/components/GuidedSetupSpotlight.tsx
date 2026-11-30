"use client";

import React, { useEffect, useState, useCallback, useRef } from "react";
import type { AppTab } from "@/components/Header";
import type { TariffSource } from "@/lib/solecoTariff";
import {
  ZapIcon,
  WifiIcon,
  SlidersIcon,
  TrendingDownIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  XIcon
} from "@/components/ui/icons";

export type TourStep = 1 | 2 | 3 | 4;

interface GuidedSetupSpotlightProps {
  isOpen: boolean;
  isPaused: boolean;
  step: TourStep;
  activeTab: AppTab;
  rate: number;
  tariffSource?: TariffSource;
  solecoPeriodLabel?: string;
  isStep1Done: boolean;
  isStep2Done: boolean;
  isStep3Done: boolean;
  isStep4Done: boolean;
  isPaired: boolean;
  isBaselineMeasured: boolean;
  appliancesCount: number;
  onStepChange: (step: TourStep) => void;
  onNavigateTab: (tab: AppTab) => void;
  onPrimaryAction: (step: TourStep) => void;
  onSkip: () => void;
  onComplete: () => void;
}

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
  isFixed: boolean;
}

interface StepMeta {
  step: TourStep;
  title: string;
  description: string;
  ctaLabel: string;
  doneLabel: string | null;
  selectors: string[];
  preferredTab?: AppTab;
}

function resolveVisibleTarget(selectors: string[]): HTMLElement | null {
  if (typeof document === "undefined") return null;
  for (const selector of selectors) {
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) continue;
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") continue;
    const rect = el.getBoundingClientRect();
    if (rect.width > 4 && rect.height > 4) {
      return el;
    }
  }
  return null;
}

function isElementOrAncestorFixed(el: HTMLElement): boolean {
  let curr: HTMLElement | null = el;
  while (curr && curr !== document.body && curr !== document.documentElement) {
    if (window.getComputedStyle(curr).position === "fixed") {
      return true;
    }
    curr = curr.parentElement;
  }
  return false;
}

function measureSpotlightRect(el: HTMLElement): SpotlightRect | null {
  const r = el.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (r.bottom <= 4 || r.top >= vh - 4 || r.right <= 4 || r.left >= vw - 4) {
    return null;
  }
  const pad = 6;
  const top = Math.max(4, Math.floor(r.top - pad));
  const left = Math.max(4, Math.floor(r.left - pad));
  const right = Math.min(vw - 4, Math.ceil(r.right + pad));
  const bottom = Math.min(vh - 4, Math.ceil(r.bottom + pad));
  if (right - left <= 8 || bottom - top <= 8) {
    return null;
  }
  return {
    top,
    left,
    width: right - left,
    height: bottom - top,
    right,
    bottom,
    isFixed: isElementOrAncestorFixed(el)
  };
}

function StepIcon({ step }: { step: TourStep }) {
  if (step === 1) return <ZapIcon size={15} className="shrink-0" />;
  if (step === 2) return <WifiIcon size={15} className="shrink-0" />;
  if (step === 3) return <SlidersIcon size={15} className="shrink-0" />;
  return <TrendingDownIcon size={15} className="shrink-0" />;
}

export const GuidedSetupSpotlight: React.FC<GuidedSetupSpotlightProps> = React.memo(({
  isOpen,
  isPaused,
  step,
  activeTab,
  rate,
  tariffSource = "soleco-auto",
  solecoPeriodLabel,
  isStep1Done,
  isStep2Done,
  isStep3Done,
  isStep4Done,
  isPaired,
  isBaselineMeasured,
  appliancesCount,
  onStepChange,
  onNavigateTab,
  onPrimaryAction,
  onSkip,
  onComplete
}) => {
  const [targetRect, setTargetRect] = useState<SpotlightRect | null>(null);
  const [viewport, setViewport] = useState<{ vw: number; vh: number }>({
    vw: typeof window !== "undefined" ? window.innerWidth : 1280,
    vh: typeof window !== "undefined" ? window.innerHeight : 800
  });
  const [cardSize, setCardSize] = useState<{ width: number; height: number }>({
    width: 344,
    height: 256
  });
  const cardRef = useRef<HTMLDivElement | null>(null);
  const lastScrolledKeyRef = useRef<string>("");

  const stepMeta: StepMeta = (() => {
    if (step === 1) {
      return {
        step: 1,
        title: "Set Your Electric Rate",
        description:
          "SOLECO Residential is pre-applied for Maasin City users. Edit anytime if you use another utility or submeter.",
        ctaLabel:
          tariffSource === "soleco-auto"
            ? "Review or Change Grid"
            : isStep1Done
            ? "Edit Electric Rate"
            : "Set Electric Rate",
        doneLabel:
          tariffSource === "soleco-auto"
            ? `SOLECO Auto · ₱${rate.toFixed(2)}/kWh${solecoPeriodLabel ? ` (${solecoPeriodLabel})` : ""}`
            : isStep1Done
            ? `Done · ₱${rate.toFixed(2)}/kWh`
            : null,
        selectors: ["#header-tariff-btn", "#setup-step-1"]
      };
    }
    if (step === 2) {
      return {
        step: 2,
        title: "Connect Your Smart Plug",
        description:
          "Pair your WattWatch smart plug once it is plugged into Wi-Fi to stream live power.",
        ctaLabel: isPaired ? "Check Plug Status" : "Connect Smart Plug",
        doneLabel: isStep2Done ? "Connected & Live" : isPaired ? "Paired · Standby" : null,
        selectors: ["#header-plug-btn", "#setup-step-2"]
      };
    }
    if (step === 3) {
      const onAppliancesTab = activeTab === "appliances";
      return {
        step: 3,
        title: "Add Your Appliances",
        description: !onAppliancesTab
          ? "Open My Appliances to run a 10-second Empty Plug Check, then save your appliances one by one."
          : !isBaselineMeasured
          ? "Run Empty Plug Check first (10s) so WattWatch subtracts the plug's own background power."
          : "Click Add Appliance while a device is plugged in to record its power use and monthly cost.",
        ctaLabel: !onAppliancesTab
          ? "Go to My Appliances"
          : !isBaselineMeasured
          ? "Run Empty Plug Check"
          : "Add Appliance",
        doneLabel: isStep3Done ? `${appliancesCount} Saved` : null,
        selectors: onAppliancesTab
          ? !isBaselineMeasured
            ? ["#measure-baseline-btn", "#calibrate-appliance-btn", "#tab-appliances", "#mobile-tab-appliances", "#tablet-menu-btn"]
            : ["#calibrate-appliance-btn", "#measure-baseline-btn", "#tab-appliances", "#mobile-tab-appliances", "#tablet-menu-btn"]
          : ["#tab-appliances", "#mobile-tab-appliances", "#tablet-menu-btn", "#setup-step-3"],
        preferredTab: "appliances"
      };
    }
    const onAnalysisTab = activeTab === "analysis";
    return {
      step: 4,
      title: "Lower Your Monthly Bill",
      description: !onAnalysisTab
        ? "Open Energy Analysis to test cutting daily hours for Peso savings. Use Usage & Logs anytime for history and outages."
        : "Adjust daily hours here to preview instant Peso savings before bill day. Check Usage & Logs in the navbar anytime for run history.",
      ctaLabel: !onAnalysisTab ? "Open Energy Analysis" : "Finish 4-Step Guide",
      doneLabel: isStep4Done ? "All 4 Steps Ready" : null,
      selectors: onAnalysisTab
        ? ["#savings-simulator-card", "#tab-analysis", "#mobile-tab-analysis", "#tablet-menu-btn"]
        : ["#tab-analysis", "#mobile-tab-analysis", "#tablet-menu-btn", "#setup-step-4"],
      preferredTab: "analysis"
    };
  })();

  const selectorsKey = stepMeta.selectors.join("|");

  const updateMeasurement = useCallback((shouldScroll: boolean) => {
    if (typeof window === "undefined") return;
    setViewport({ vw: window.innerWidth, vh: window.innerHeight });

    const el = resolveVisibleTarget(stepMeta.selectors);
    if (!el) {
      setTargetRect(null);
      return;
    }

    const fixed = isElementOrAncestorFixed(el);
    if (shouldScroll && !fixed) {
      const r = el.getBoundingClientRect();
      const needsScroll = r.top < 72 || r.bottom > window.innerHeight - 96;
      const scrollKey = `${step}:${activeTab}:${el.id || el.className}`;
      if (needsScroll && lastScrolledKeyRef.current !== scrollKey) {
        lastScrolledKeyRef.current = scrollKey;
        const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
        el.scrollIntoView({
          behavior: reducedMotion ? "auto" : "smooth",
          block: "center",
          inline: "nearest"
        });
      }
    }

    setTargetRect(measureSpotlightRect(el));
  }, [step, activeTab, selectorsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!isOpen || isPaused) return;
    lastScrolledKeyRef.current = "";
    updateMeasurement(true);

    const el = resolveVisibleTarget(stepMeta.selectors);
    let resizeObserver: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => updateMeasurement(false));
      resizeObserver.observe(el);
    }

    // Poll briefly so lazy-loaded tab panels (My Appliances / Energy Analysis) snap neatly once mounted
    let ticks = 0;
    const pollTimer = window.setInterval(() => {
      ticks += 1;
      updateMeasurement(ticks <= 15);
      if (ticks >= 18) {
        window.clearInterval(pollTimer);
      }
    }, 100);

    const handleSync = () => updateMeasurement(false);
    window.addEventListener("resize", handleSync);
    window.addEventListener("scroll", handleSync, { capture: true, passive: true });

    return () => {
      resizeObserver?.disconnect();
      window.clearInterval(pollTimer);
      window.removeEventListener("resize", handleSync);
      window.removeEventListener("scroll", handleSync, true);
    };
  }, [isOpen, isPaused, step, activeTab, selectorsKey, updateMeasurement]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!isOpen || isPaused || !cardRef.current) return;
    const measureCard = () => {
      if (!cardRef.current) return;
      const r = cardRef.current.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setCardSize({ width: Math.ceil(r.width), height: Math.ceil(r.height) });
      }
    };
    measureCard();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measureCard);
    ro.observe(cardRef.current);
    return () => ro.disconnect();
  }, [isOpen, isPaused, step, activeTab, isBaselineMeasured]);

  useEffect(() => {
    if (!isOpen || isPaused) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onSkip();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    const focusTimer = window.setTimeout(() => {
      cardRef.current?.focus();
    }, 20);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.clearTimeout(focusTimer);
    };
  }, [isOpen, isPaused, step, onSkip]);

  if (!isOpen || isPaused) {
    return null;
  }

  const { vw, vh } = viewport;
  const isMobile = vw < 640;
  const gap = 14;
  const cardW = Math.min(360, vw - 24);
  const cardH = Math.max(210, cardSize.height);

  const cardStyle: React.CSSProperties = (() => {
    if (isMobile) {
      const targetInBottomHalf = targetRect ? targetRect.bottom > vh * 0.52 : false;
      if (targetInBottomHalf) {
        return {
          left: "12px",
          right: "12px",
          top: "74px",
          width: "auto"
        };
      }
      return {
        left: "12px",
        right: "12px",
        bottom: "84px",
        width: "auto"
      };
    }

    const clampTop = (rawTop: number) =>
      Math.max(16, Math.min(Math.round(rawTop), Math.max(16, vh - cardH - 16)));

    if (!targetRect) {
      return {
        left: `${Math.max(16, Math.round((vw - cardW) / 2))}px`,
        top: `${clampTop((vh - cardH) / 2)}px`
      };
    }

    // Desktop fixed left rail items: place coachmark directly to the right of the rail
    if (targetRect.left < 280 && targetRect.right <= 300 && targetRect.right + gap + cardW <= vw - 16) {
      return {
        left: `${Math.round(targetRect.right + gap)}px`,
        top: `${clampTop(targetRect.top - 12)}px`
      };
    }

    // Place below target if vertical space permits
    if (targetRect.bottom + gap + cardH <= vh - 16) {
      const left = Math.min(Math.max(16, Math.round(targetRect.left)), vw - cardW - 16);
      return {
        left: `${Math.max(16, left)}px`,
        top: `${clampTop(targetRect.bottom + gap)}px`
      };
    }

    // Place above target if vertical space above permits
    if (targetRect.top - gap - cardH >= 16) {
      const left = Math.min(Math.max(16, Math.round(targetRect.left)), vw - cardW - 16);
      return {
        left: `${Math.max(16, left)}px`,
        top: `${clampTop(targetRect.top - gap - cardH)}px`
      };
    }

    return {
      left: `${Math.max(16, Math.round((vw - cardW) / 2))}px`,
      top: `${clampTop((vh - cardH) / 2)}px`
    };
  })();

  const stepDoneFlags: Record<TourStep, boolean> = {
    1: isStep1Done,
    2: isStep2Done,
    3: isStep3Done,
    4: isStep4Done
  };

  return (
    <div className="ww-tour-root" aria-live="polite">
      {/* 4-Panel Blurred Scrim leaving the spotlight target crisp and directly clickable */}
      {targetRect && targetRect.width > 0 && targetRect.height > 0 ? (
        <>
          {targetRect.top > 0 && (
            <div
              className="ww-tour-scrim"
              style={{ top: 0, left: 0, right: 0, height: `${targetRect.top}px` }}
              aria-hidden="true"
            />
          )}
          {targetRect.bottom < vh && (
            <div
              className="ww-tour-scrim"
              style={{ top: `${targetRect.bottom}px`, left: 0, right: 0, bottom: 0 }}
              aria-hidden="true"
            />
          )}
          {targetRect.left > 0 && (
            <div
              className="ww-tour-scrim"
              style={{
                top: `${targetRect.top}px`,
                left: 0,
                width: `${targetRect.left}px`,
                height: `${targetRect.height}px`
              }}
              aria-hidden="true"
            />
          )}
          {targetRect.right < vw && (
            <div
              className="ww-tour-scrim"
              style={{
                top: `${targetRect.top}px`,
                left: `${targetRect.right}px`,
                right: 0,
                height: `${targetRect.height}px`
              }}
              aria-hidden="true"
            />
          )}
          <div
            className="ww-tour-ring"
            style={{
              top: `${targetRect.top}px`,
              left: `${targetRect.left}px`,
              width: `${targetRect.width}px`,
              height: `${targetRect.height}px`
            }}
            aria-hidden="true"
          />
        </>
      ) : (
        <div
          className="ww-tour-scrim"
          style={{ inset: 0 }}
          aria-hidden="true"
        />
      )}

      {/* Spotlight Coachmark Dialog */}
      <div
        ref={cardRef}
        className="ww-tour-card animate-fade-in"
        style={cardStyle}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ww-tour-title"
        tabIndex={-1}
      >
        <div className="ww-tour-header">
          <div className="ww-tour-step-pill">
            <StepIcon step={step} />
            <span className="tabular-nums">Step {step} of 4</span>
          </div>

          <div className="ww-tour-dots" role="group" aria-label="Setup guide steps">
            {([1, 2, 3, 4] as TourStep[]).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  if (s === 1 || s === 2) {
                    if (activeTab !== "dashboard") onNavigateTab("dashboard");
                  }
                  onStepChange(s);
                }}
                aria-label={`Jump to step ${s}`}
                aria-current={step === s ? "step" : undefined}
                className={`ww-tour-dot ${step === s ? "is-active" : stepDoneFlags[s] ? "is-done" : ""}`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={onSkip}
            className="ww-tour-close"
            aria-label="Close guided tour"
            title="Close guide (Esc)"
          >
            <XIcon size={15} />
          </button>
        </div>

        <div className="ww-tour-title-row">
          <h2 id="ww-tour-title" className="ww-tour-title">
            {stepMeta.title}
          </h2>
          {stepMeta.doneLabel && (
            <span className="ww-tour-done-pill tabular-nums">
              <CheckIcon size={11} className="shrink-0" />
              <span>{stepMeta.doneLabel}</span>
            </span>
          )}
        </div>

        <p className="ww-tour-desc">{stepMeta.description}</p>

        <button
          type="button"
          onClick={() => onPrimaryAction(step)}
          className="btn-vercel-primary ww-tour-cta min-h-[44px]"
        >
          <span>{stepMeta.ctaLabel}</span>
        </button>

        <div className="ww-tour-footer">
          <div className="ww-tour-nav-group">
            {step > 1 && (
              <button
                type="button"
                onClick={() => {
                  const prevStep = (step - 1) as TourStep;
                  if (prevStep <= 2 && activeTab !== "dashboard") {
                    onNavigateTab("dashboard");
                  } else if (prevStep === 3 && activeTab === "analysis") {
                    onNavigateTab("appliances");
                  }
                  onStepChange(prevStep);
                }}
                className="btn-vercel-ghost ww-tour-nav-btn min-h-[44px]"
              >
                <ChevronLeftIcon size={14} className="shrink-0" />
                <span>Back</span>
              </button>
            )}
            <button
              type="button"
              onClick={onSkip}
              className="btn-vercel-ghost ww-tour-skip-btn min-h-[44px]"
            >
              Skip for now
            </button>
          </div>

          {step < 4 ? (
            <button
              type="button"
              onClick={() => {
                const nextStep = (step + 1) as TourStep;
                if (nextStep === 3 && activeTab !== "appliances") {
                  onNavigateTab("dashboard");
                }
                onStepChange(nextStep);
              }}
              className="btn-vercel-secondary ww-tour-next-btn min-h-[44px]"
            >
              <span>Next</span>
              <ChevronRightIcon size={14} className="shrink-0" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onComplete}
              className="btn-vercel-secondary ww-tour-next-btn min-h-[44px]"
            >
              <CheckIcon size={14} className="shrink-0" />
              <span>Done</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
});
GuidedSetupSpotlight.displayName = "GuidedSetupSpotlight";
