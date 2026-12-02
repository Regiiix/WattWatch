"use client";

import React, { useEffect, useState, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import type { User } from "@supabase/supabase-js";
import {
  WattWatchLogo,
  ZapIcon,
  SunIcon,
  MoonIcon,
  ActivityIcon,
  TrendingDownIcon,
  CheckIcon,
  WifiIcon,
  DownloadIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClockIcon,
  GaugeIcon,
  MenuIcon,
  XIcon,
  PlugIcon
} from "@/components/ui/icons";
import {
  DEFAULT_SOLECO_FALLBACK_PERIOD,
  DEFAULT_SOLECO_FALLBACK_RATE,
  formatExactTariffInput,
  formatServicePeriodLabel,
  getSolecoRateLabel,
  type SolecoConsumerType,
  type SolecoTariffSnapshot,
  type TariffSource
} from "@/lib/solecoTariff";

export type AppTab = "dashboard" | "analysis" | "appliances" | "monitor" | "logs";

const TAB_LABELS: Record<AppTab, string> = {
  dashboard: "Dashboard",
  analysis: "Energy Analysis",
  appliances: "My Appliances",
  monitor: "Live Monitor",
  logs: "Usage & Logs"
};

function getTabLabel(tab: AppTab): string {
  return TAB_LABELS[tab];
}

interface HeaderProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  onPrefetchTab?: (tab: AppTab) => void;
  isLive: boolean;
  isPaired: boolean;
  user: User | null;
  householdName?: string;
  rate?: number;
  tariffSource?: TariffSource;
  solecoConsumerType?: SolecoConsumerType;
  solecoInfo?: SolecoTariffSnapshot;
  isRateConfirmed?: boolean;
  onRateChange?: (newRate: number, source?: TariffSource) => void;
  appliancesCount?: number;
  logsCount?: number;
  onOpenPairModal: () => void;
  onOpenAccountModal: () => void;
  onOpenTariffModal?: () => void;
  preferTariffModal?: boolean;
  showInstallApp?: boolean;
  onInstallApp?: () => void;
}

const TABS: AppTab[] = [
  "dashboard",
  "analysis",
  "appliances",
  "monitor",
  "logs"
];

export const Header: React.FC<HeaderProps> = React.memo(({
  activeTab,
  onTabChange,
  onPrefetchTab,
  isLive,
  isPaired,
  user,
  householdName = "",
  rate = DEFAULT_SOLECO_FALLBACK_RATE,
  tariffSource = "soleco-auto",
  solecoConsumerType = "RR",
  solecoInfo,
  isRateConfirmed = false,
  onRateChange,
  appliancesCount = 0,
  logsCount = 0,
  onOpenPairModal,
  onOpenAccountModal,
  onOpenTariffModal,
  preferTariffModal = false,
  showInstallApp = false,
  onInstallApp
}) => {
  const solecoRate =
    solecoInfo && typeof solecoInfo.rate === "number" && Number.isFinite(solecoInfo.rate) && solecoInfo.rate > 0
      ? solecoInfo.rate
      : DEFAULT_SOLECO_FALLBACK_RATE;
  const solecoPeriodLabel =
    solecoInfo?.periodLabel || formatServicePeriodLabel(DEFAULT_SOLECO_FALLBACK_PERIOD);

  const [theme, setTheme] = useState<"dark" | "light">("light");
  const [isTariffOpen, setIsTariffOpen] = useState(false);
  const [isRailCollapsed, setIsRailCollapsed] = useState(false);
  const [isTabletDrawerOpen, setIsTabletDrawerOpen] = useState(false);
  const [rateDraft, setRateDraft] = useState<string>(() => formatExactTariffInput(rate));
  const [draftSource, setDraftSource] = useState<TariffSource>(tariffSource);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const drawerTabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const tariffPopoverRef = useRef<HTMLDivElement | null>(null);
  const tabletMenuBtnRef = useRef<HTMLButtonElement | null>(null);
  const tabletDrawerCloseBtnRef = useRef<HTMLButtonElement | null>(null);

  const closeTabletDrawer = useCallback((restoreFocus = false) => {
    setIsTabletDrawerOpen(false);
    if (restoreFocus && typeof window !== "undefined") {
      window.requestAnimationFrame(() => {
        tabletMenuBtnRef.current?.focus();
      });
    }
  }, []);

  const handleDrawerTabSelect = (tab: AppTab) => {
    onTabChange(tab);
    setIsTabletDrawerOpen(false);
  };

  useEffect(() => {
    if (!user) {
      setIsTabletDrawerOpen(false);
    }
  }, [user]);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mql = window.matchMedia("(min-width: 768px) and (max-width: 1023px)");
    const handleMediaChange = (e: MediaQueryListEvent) => {
      if (!e.matches) {
        setIsTabletDrawerOpen(false);
      }
    };
    mql.addEventListener("change", handleMediaChange);
    return () => mql.removeEventListener("change", handleMediaChange);
  }, []);

  useEffect(() => {
    if (!isTabletDrawerOpen || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const rafId = window.requestAnimationFrame(() => {
      tabletDrawerCloseBtnRef.current?.focus();
    });
    const handleDrawerEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeTabletDrawer(true);
      }
    };
    window.addEventListener("keydown", handleDrawerEscape);
    return () => {
      window.cancelAnimationFrame(rafId);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleDrawerEscape);
    };
  }, [isTabletDrawerOpen, closeTabletDrawer]);

  useEffect(() => {
    setRateDraft(formatExactTariffInput(rate));
    setDraftSource(tariffSource);
  }, [rate, tariffSource]);

  useEffect(() => {
    if (!isTariffOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (tariffPopoverRef.current && !tariffPopoverRef.current.contains(target)) {
        setIsTariffOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsTariffOpen(false);
      }
    };
    window.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isTariffOpen]);

  useEffect(() => {
    let savedTheme: "dark" | "light" = "light";
    if (typeof window !== "undefined") {
      const p = new URLSearchParams(window.location.search);
      const queryTheme = p.get("theme");
      if (queryTheme === "dark" || queryTheme === "light") {
        savedTheme = queryTheme;
      } else {
        savedTheme = (localStorage.getItem("wattwatch-theme") as "dark" | "light") || "light";
      }
    }
    setTheme(savedTheme);
    document.documentElement.setAttribute("data-theme", savedTheme);
    if (savedTheme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }

    try {
      if (localStorage.getItem("wattwatch-rail-collapsed") === "true") {
        setIsRailCollapsed(true);
      }
    } catch {
      // Ignore storage access errors in restricted contexts
    }

    const handleSyncedTheme = (e: Event) => {
      const next = (e as CustomEvent<{ theme?: string }>).detail?.theme;
      if (next === "dark" || next === "light") {
        setTheme(next);
      }
    };
    window.addEventListener("wattwatch:theme-sync", handleSyncedTheme);
    return () => window.removeEventListener("wattwatch:theme-sync", handleSyncedTheme);
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (user) {
      document.documentElement.style.setProperty("--ww-rail-w", isRailCollapsed ? "76px" : "244px");
    } else {
      document.documentElement.style.removeProperty("--ww-rail-w");
    }
    return () => {
      document.documentElement.style.removeProperty("--ww-rail-w");
    };
  }, [user, isRailCollapsed]);

  const toggleTheme = () => {
    const nextTheme = theme === "dark" ? "light" : "dark";
    setTheme(nextTheme);
    localStorage.setItem("wattwatch-theme", nextTheme);
    document.documentElement.setAttribute("data-theme", nextTheme);
    if (nextTheme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
    window.dispatchEvent(new CustomEvent("wattwatch:theme-changed", { detail: { theme: nextTheme } }));
  };

  const toggleRailCollapsed = () => {
    setIsRailCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("wattwatch-rail-collapsed", String(next));
      } catch {
        // Ignore storage write errors
      }
      return next;
    });
  };

  const handleTabKeyDown = (
    e: React.KeyboardEvent<HTMLElement>,
    refsMap: React.MutableRefObject<Record<string, HTMLButtonElement | null>> = tabRefs
  ) => {
    const currentIndex = TABS.indexOf(activeTab);
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      const nextTab = TABS[(currentIndex + 1) % TABS.length];
      onTabChange(nextTab);
      refsMap.current[nextTab]?.focus();
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      const prevTab = TABS[(currentIndex - 1 + TABS.length) % TABS.length];
      onTabChange(prevTab);
      refsMap.current[prevTab]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      const firstTab = TABS[0];
      onTabChange(firstTab);
      refsMap.current[firstTab]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      const lastTab = TABS[TABS.length - 1];
      onTabChange(lastTab);
      refsMap.current[lastTab]?.focus();
    }
  };

  const renderTabIcon = (tab: AppTab, size = 17, className = "shrink-0") => {
    if (tab === "dashboard") return <ActivityIcon size={size} className={className} />;
    if (tab === "analysis") return <TrendingDownIcon size={size} className={className} />;
    if (tab === "appliances") return <PlugIcon size={size} className={className} />;
    if (tab === "monitor") return <GaugeIcon size={size} className={className} />;
    return <ClockIcon size={size} className={className} />;
  };

  return (
    <header
      role="banner"
      className={`ww-atelier-banner ${user ? "ww-atelier-banner--rail" : ""} ${
        user && isRailCollapsed ? "is-collapsed" : ""
      }`}
    >
      <div className="sticky-header app-header">
        <div className="ww-atelier-header-inner w-full max-w-[1760px] mx-auto flex items-center justify-between gap-1 sm:gap-2.5 lg:gap-4 min-w-0">
        {/* Left & Center: Brand & Primary Navigation */}
        <div className="ww-atelier-nav-group flex items-center gap-1 sm:gap-2 md:gap-2 lg:gap-4 xl:gap-10 min-w-0 shrink">
          <div className="ww-atelier-rail-top flex items-center justify-between gap-1.5 min-w-0 shrink-0">
            {user && (
              <button
                ref={tabletMenuBtnRef}
                id="tablet-menu-btn"
                type="button"
                className="tablet-menu-btn"
                onClick={() => setIsTabletDrawerOpen((prev) => !prev)}
                aria-expanded={isTabletDrawerOpen}
                aria-controls="tablet-nav-drawer"
                aria-label={isTabletDrawerOpen ? "Close navigation menu" : "Open navigation menu"}
                title="Navigation menu"
              >
                <MenuIcon size={19} className="shrink-0" />
              </button>
            )}

            <button
              type="button"
              className="header-brand-btn flex items-center gap-1 sm:gap-2 px-1 sm:px-2 lg:px-2.5 py-1 sm:py-1.5 min-h-[44px] rounded-2xl cursor-pointer text-left transition-all hover:bg-emerald-500/10 focus-visible:ring-2 focus-visible:ring-emerald-500 shrink-0"
              onClick={() => onTabChange("dashboard")}
              title="WattWatch Home"
              aria-label="WattWatch Home"
            >
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 flex items-center justify-center font-bold shrink-0">
                <WattWatchLogo size={18} />
              </div>
              <div className="ww-rail-label flex items-center gap-1 sm:gap-1.5 min-w-0">
                <span className="header-brand-wordmark">
                  WattWatch
                </span>
                {/* Subtle Ambient Live Telemetry Dot */}
                <span
                  className={`header-brand-dot w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full transition-all shrink-0 ${
                    isLive ? "bg-emerald-500 animate-pulse" : "bg-[var(--border-hover)]"
                  }`}
                  title={isLive ? "Smart Plug Connected & Live" : "Smart Plug Standby"}
                />
              </div>
            </button>

            {user && (
              <span className="tablet-active-page-pill" aria-hidden="true">
                {getTabLabel(activeTab)}
              </span>
            )}

            {user && (
              <button
                type="button"
                onClick={toggleRailCollapsed}
                className="ww-rail-collapse-btn hidden lg:inline-flex"
                aria-expanded={!isRailCollapsed}
                aria-label={isRailCollapsed ? "Expand navigation sidebar" : "Collapse navigation sidebar"}
                title={isRailCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              >
                {isRailCollapsed ? <ChevronRightIcon size={15} /> : <ChevronLeftIcon size={15} />}
              </button>
            )}
          </div>

          {/* Primary Navigation (Collapsible desktop left rail >=1024px) */}
          {user ? (
            <nav
              className="segmented-nav tabs-switcher"
              role="tablist"
              aria-label="Dashboard views"
              onKeyDown={(e) => handleTabKeyDown(e, tabRefs)}
            >
              <button
                ref={(el) => { tabRefs.current.dashboard = el; }}
                type="button"
                role="tab"
                id="tab-dashboard"
                aria-controls="panel-dashboard"
                aria-selected={activeTab === "dashboard"}
                tabIndex={activeTab === "dashboard" ? 0 : -1}
                className={`segmented-tab tab-btn ${activeTab === "dashboard" ? "is-active" : ""}`}
                onClick={() => onTabChange("dashboard")}
                title="Dashboard"
              >
                <ActivityIcon size={17} className="ww-nav-tab-icon shrink-0" />
                <span className="ww-rail-label">Dashboard</span>
              </button>

              <button
                ref={(el) => { tabRefs.current.analysis = el; }}
                type="button"
                role="tab"
                id="tab-analysis"
                aria-controls="panel-analysis"
                aria-selected={activeTab === "analysis"}
                tabIndex={activeTab === "analysis" ? 0 : -1}
                className={`segmented-tab tab-btn ${activeTab === "analysis" ? "is-active" : ""}`}
                onClick={() => onTabChange("analysis")}
                onMouseEnter={() => onPrefetchTab?.("analysis")}
                onFocus={() => onPrefetchTab?.("analysis")}
                title="Energy Analysis"
              >
                <TrendingDownIcon size={17} className="ww-nav-tab-icon shrink-0" />
                <span className="ww-rail-label">Energy Analysis</span>
              </button>

              <button
                ref={(el) => { tabRefs.current.appliances = el; }}
                type="button"
                role="tab"
                id="tab-appliances"
                aria-controls="panel-appliances"
                aria-selected={activeTab === "appliances"}
                tabIndex={activeTab === "appliances" ? 0 : -1}
                className={`segmented-tab tab-btn inline-flex items-center gap-1.5 ${activeTab === "appliances" ? "is-active" : ""}`}
                onClick={() => onTabChange("appliances")}
                onMouseEnter={() => onPrefetchTab?.("appliances")}
                onFocus={() => onPrefetchTab?.("appliances")}
                title="My Appliances"
              >
                <PlugIcon size={17} className="ww-nav-tab-icon shrink-0" />
                <span className="ww-rail-label">My Appliances</span>
                {appliancesCount > 0 && (
                  <span className="ww-nav-count-badge" aria-hidden="true">
                    {appliancesCount}
                  </span>
                )}
              </button>

              <button
                ref={(el) => { tabRefs.current.monitor = el; }}
                type="button"
                role="tab"
                id="tab-monitor"
                aria-controls="panel-monitor"
                aria-selected={activeTab === "monitor"}
                tabIndex={activeTab === "monitor" ? 0 : -1}
                className={`segmented-tab tab-btn inline-flex items-center gap-1.5 ${activeTab === "monitor" ? "is-active" : ""}`}
                onClick={() => onTabChange("monitor")}
                onMouseEnter={() => onPrefetchTab?.("monitor")}
                onFocus={() => onPrefetchTab?.("monitor")}
                title="Live Monitor"
              >
                <GaugeIcon size={17} className="ww-nav-tab-icon shrink-0" />
                <span className="ww-rail-label">Live Monitor</span>
                {isPaired && isLive && (
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0" aria-hidden="true" />
                )}
              </button>

              <button
                ref={(el) => { tabRefs.current.logs = el; }}
                type="button"
                role="tab"
                id="tab-logs"
                aria-controls="panel-logs"
                aria-selected={activeTab === "logs"}
                tabIndex={activeTab === "logs" ? 0 : -1}
                className={`segmented-tab tab-btn inline-flex items-center gap-1.5 ${activeTab === "logs" ? "is-active" : ""}`}
                onClick={() => onTabChange("logs")}
                onMouseEnter={() => onPrefetchTab?.("logs")}
                onFocus={() => onPrefetchTab?.("logs")}
                title="Usage & Logs"
              >
                <ClockIcon size={17} className="ww-nav-tab-icon shrink-0" />
                <span className="ww-rail-label">Usage &amp; Logs</span>
                {logsCount > 0 && (
                  <span className="ww-nav-count-badge" aria-hidden="true">
                    {logsCount}
                  </span>
                )}
              </button>
            </nav>
          ) : null}
        </div>

        {/* Right / Rail Footer: Utility & Account Action Bar */}
        <div className="ww-atelier-actions-group flex items-center gap-1.5 sm:gap-2.5 md:gap-3 shrink-0">
          <div className="ww-rail-status-group">
          {/* Subtle Tariff Rate Pill */}
          {user && (
            <div className="relative shrink-0 ww-atelier-tariff-wrap" ref={tariffPopoverRef}>
              <button
                id="header-tariff-btn"
                type="button"
                className="tariff-rate-btn min-h-[44px]"
                onClick={() => {
                  if (onOpenTariffModal) {
                    setIsTariffOpen(false);
                    onOpenTariffModal();
                  } else {
                    setIsTariffOpen((prev) => {
                      if (!prev) {
                        setRateDraft(formatExactTariffInput(rate));
                        setDraftSource(tariffSource);
                      }
                      return !prev;
                    });
                  }
                }}
                aria-expanded={onOpenTariffModal ? undefined : isTariffOpen}
                title={
                  tariffSource === "soleco-auto"
                    ? `SOLECO Auto (${getSolecoRateLabel(solecoConsumerType)} · ${solecoPeriodLabel}): ₱${formatExactTariffInput(rate)}/kWh — click to edit`
                    : `Custom electricity rate: ₱${formatExactTariffInput(rate)}/kWh — click to edit`
                }
              >
                <ZapIcon size={14} className="text-emerald-700 dark:text-emerald-400 shrink-0" />
                <span className="ww-rail-label font-sans tabular-nums">₱{rate.toFixed(2)}</span>
                <span className="header-tariff-suffix ww-rail-label">/kWh</span>
              </button>

              {isTariffOpen && (
                <div className="tariff-popover" role="dialog" aria-label="Set electricity tariff rate">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <div className="tariff-popover-title">
                      <ZapIcon size={14} className="text-emerald-600 dark:text-emerald-400" />
                      <span>Electricity Tariff Rate</span>
                    </div>
                    <span className="text-xs font-sans tabular-nums text-[var(--text-muted)] inline-flex items-center gap-1 font-bold shrink-0">
                      {(tariffSource === "soleco-auto" || isRateConfirmed) && (
                        <CheckIcon size={12} className="text-emerald-500" />
                      )}
                      <span>
                        {tariffSource === "soleco-auto"
                          ? `SOLECO Auto · ${solecoPeriodLabel}`
                          : isRateConfirmed
                          ? "Custom Rate"
                          : "Default Rate"}
                      </span>
                    </span>
                  </div>
                  <p className="tariff-popover-desc">
                    Auto-synced to SOLECO Residential for Maasin City, or enter any rate manually:
                  </p>

                  <div className="tariff-input-row">
                    <div className="tariff-input-wrap">
                      <span className="tariff-currency-prefix font-sans tabular-nums">₱</span>
                      <input
                        id="tariff-popover-input"
                        type="text"
                        inputMode="decimal"
                        aria-label="Global electricity tariff rate in Pesos per kWh"
                        className="form-input tariff-input font-sans tabular-nums"
                        value={rateDraft}
                        onChange={(e) => {
                          setRateDraft(e.target.value);
                          setDraftSource("manual");
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            const parsed = parseFloat(rateDraft);
                            const finalVal = !Number.isNaN(parsed) && parsed > 0 ? parsed : rate;
                            const cleanVal = Math.round(finalVal * 10000) / 10000;
                            if (onRateChange) onRateChange(cleanVal, draftSource);
                            setIsTariffOpen(false);
                          }
                        }}
                      />
                    </div>
                    <span className="tariff-unit-suffix">/kWh</span>
                    <button
                      type="button"
                      className="btn-vercel-primary tariff-save-btn min-h-[44px]"
                      onClick={() => {
                        const parsed = parseFloat(rateDraft);
                        const finalVal = !Number.isNaN(parsed) && parsed > 0 ? parsed : rate;
                        const cleanVal = Math.round(finalVal * 10000) / 10000;
                        if (onRateChange) onRateChange(cleanVal, draftSource);
                        setIsTariffOpen(false);
                      }}
                    >
                      <CheckIcon size={13} />
                      <span>Save</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {[
                      { label: "SOLECO Auto", rateVal: solecoRate, source: "soleco-auto" as TariffSource },
                      { label: "NCR", rateVal: 12.05, source: "manual" as TariffSource },
                      { label: "Submeter", rateVal: 16.12, source: "manual" as TariffSource }
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setRateDraft(formatExactTariffInput(preset.rateVal));
                          setDraftSource(preset.source);
                        }}
                        className="tariff-preset-btn font-sans tabular-nums"
                      >
                        {preset.label} ₱{preset.rateVal.toFixed(2)}
                      </button>
                    ))}
                  </div>

                  <p className="text-xs font-sans tabular-nums text-[var(--text-muted)] pt-1 border-t border-[var(--border)] leading-relaxed">
                    Enter your bill rate in ₱/kWh (up to 4 decimals) or select SOLECO Auto.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Always-Accessible Smart Plug Status & Pair Pill (Mobile + Tablet + Desktop) */}
          {user && (
            <button
              id="header-plug-btn"
              type="button"
              className={`header-plug-pill inline-flex items-center gap-1 sm:gap-1.5 font-sans font-semibold px-2.5 sm:px-3 py-1 sm:py-1.5 min-h-[44px] rounded-full border transition-colors shrink-0 ${
                isPaired && isLive
                  ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/15"
                  : isPaired
                  ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30 hover:bg-amber-500/15"
                  : "text-[var(--text-heading)] border-[var(--border)] hover:text-emerald-700 dark:hover:text-emerald-400 hover:bg-[var(--surface-hover)]"
              }`}
              onClick={onOpenPairModal}
              title={
                isPaired && isLive
                  ? "Smart plug connected and live — click to manage"
                  : isPaired
                  ? "Smart plug paired (standby) — click to manage"
                  : "Connect physical WattWatch smart plug"
              }
              aria-label={
                isPaired && isLive
                  ? "Smart plug live — manage hardware pairing"
                  : isPaired
                  ? "Smart plug paired on standby — manage hardware pairing"
                  : "Connect WattWatch smart plug"
              }
            >
              {isPaired ? (
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    isLive ? "bg-emerald-500 animate-pulse" : "bg-amber-500"
                  }`}
                />
              ) : (
                <WifiIcon size={14} className="shrink-0" />
              )}
              <span className="inline lg:hidden">
                {isPaired ? "Plug" : "Pair"}
              </span>
              <span className="hidden lg:inline ww-rail-label">
                {isPaired && isLive ? "Plug Live" : isPaired ? "Plug Standby" : "Connect Device"}
              </span>
            </button>
          )}
          </div>

          {/* Dedicated PWA Install Button (Desktop & Tablet) */}
          {showInstallApp && onInstallApp && (
            <button
              type="button"
              onClick={onInstallApp}
              className="ww-header-install-btn hidden md:inline-flex shrink-0"
              title="Install WattWatch app on your device"
              aria-label="Install WattWatch app"
            >
              <DownloadIcon size={14} className="shrink-0" />
              <span className="hidden lg:inline ww-rail-label">Install App</span>
              <span className="lg:hidden">Install</span>
            </button>
          )}

          {/* Instant 0-delay Theme Switcher */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            className="ww-header-theme-btn w-11 h-11 min-w-[44px] min-h-[44px] sm:w-10 sm:h-10 rounded-full inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)] transition-colors shrink-0"
            title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
          >
            {theme === "dark" ? <SunIcon size={16} className="shrink-0" /> : <MoonIcon size={16} className="shrink-0" />}
            <span className="ww-rail-only-label ww-rail-label">
              {theme === "dark" ? "Light Mode" : "Dark Mode"}
            </span>
          </button>

          {/* Minimalist User Avatar Capsule (Always accessible across mobile, tablet, and desktop) */}
          {user && (
            <button
              type="button"
              className="user-avatar-pill min-h-[44px]"
              onClick={onOpenAccountModal}
              title="Manage profile & account settings"
              aria-label="Manage profile and account settings"
            >
              <div className="user-avatar-circle">
                {(householdName.trim() || user.email || "U")[0].toUpperCase()}
              </div>
              <span className="user-avatar-name ww-rail-label hidden lg:inline">
                {householdName.trim() || (user.email ? user.email.split("@")[0] : "Account")}
              </span>
            </button>
          )}
        </div>
        </div>
      </div>

      {/* Ergonomic Mobile Sticky Bottom Navigation Bar (Only when user is signed in) */}
      {user && (
        <nav
          className="mobile-bottom-nav"
          style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}
          role="tablist"
          aria-label="Mobile bottom navigation"
        >
          <button
            id="mobile-tab-dashboard"
            type="button"
            role="tab"
            aria-label="Dashboard"
            aria-selected={activeTab === "dashboard"}
            className={`mobile-bottom-nav-item ${activeTab === "dashboard" ? "active" : ""}`}
            onClick={() => onTabChange("dashboard")}
          >
            <ActivityIcon size={18} />
            <span>Home</span>
          </button>
          <button
            id="mobile-tab-analysis"
            type="button"
            role="tab"
            aria-label="Energy Analysis"
            aria-selected={activeTab === "analysis"}
            className={`mobile-bottom-nav-item ${activeTab === "analysis" ? "active" : ""}`}
            onClick={() => onTabChange("analysis")}
            onTouchStart={() => onPrefetchTab?.("analysis")}
            onFocus={() => onPrefetchTab?.("analysis")}
          >
            <TrendingDownIcon size={18} />
            <span>Analysis</span>
          </button>
          <button
            id="mobile-tab-appliances"
            type="button"
            role="tab"
            aria-selected={activeTab === "appliances"}
            aria-label={appliancesCount > 0 ? `My Appliances (${appliancesCount})` : "My Appliances"}
            className={`mobile-bottom-nav-item ${activeTab === "appliances" ? "active" : ""}`}
            onClick={() => onTabChange("appliances")}
            onTouchStart={() => onPrefetchTab?.("appliances")}
            onFocus={() => onPrefetchTab?.("appliances")}
          >
            <PlugIcon size={18} />
            <span>Appliances</span>
            {appliancesCount > 0 && (
              <span className="ww-nav-count-badge" aria-hidden="true">
                {appliancesCount}
              </span>
            )}
          </button>
          <button
            id="mobile-tab-monitor"
            type="button"
            role="tab"
            aria-label={isPaired && isLive ? "Live Monitor (Live)" : "Live Monitor"}
            aria-selected={activeTab === "monitor"}
            className={`mobile-bottom-nav-item ${activeTab === "monitor" ? "active" : ""}`}
            onClick={() => onTabChange("monitor")}
            onTouchStart={() => onPrefetchTab?.("monitor")}
            onFocus={() => onPrefetchTab?.("monitor")}
          >
            <GaugeIcon size={18} />
            <span>Live</span>
          </button>
          <button
            id="mobile-tab-logs"
            type="button"
            role="tab"
            aria-selected={activeTab === "logs"}
            aria-label={logsCount > 0 ? `Usage and Logs (${logsCount})` : "Usage and Logs"}
            className={`mobile-bottom-nav-item ${activeTab === "logs" ? "active" : ""}`}
            onClick={() => onTabChange("logs")}
            onTouchStart={() => onPrefetchTab?.("logs")}
            onFocus={() => onPrefetchTab?.("logs")}
          >
            <ClockIcon size={18} />
            <span>Logs</span>
            {logsCount > 0 && (
              <span className="ww-nav-count-badge" aria-hidden="true">
                {logsCount}
              </span>
            )}
          </button>
        </nav>
      )}

      {typeof document !== "undefined" && user && isTabletDrawerOpen &&
        createPortal(
          <div className="tablet-nav-portal" role="presentation">
            <div
              className="tablet-nav-backdrop"
              onClick={() => closeTabletDrawer(true)}
              aria-hidden="true"
            />
            <aside
              id="tablet-nav-drawer"
              className="tablet-nav-drawer"
              role="dialog"
              aria-modal="true"
              aria-label="Navigation menu"
            >
              <div className="tablet-nav-drawer-header">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 flex items-center justify-center font-bold shrink-0">
                    <WattWatchLogo size={18} />
                  </div>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="header-brand-wordmark">WattWatch</span>
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        isLive ? "bg-emerald-500 animate-pulse" : "bg-[var(--border-hover)]"
                      }`}
                      aria-hidden="true"
                    />
                  </div>
                </div>
                <button
                  ref={tabletDrawerCloseBtnRef}
                  id="tablet-drawer-close-btn"
                  type="button"
                  className="tablet-drawer-close-btn"
                  onClick={() => closeTabletDrawer(true)}
                  aria-label="Close navigation menu"
                  title="Close navigation menu"
                >
                  <XIcon size={18} />
                </button>
              </div>

              <div
                className="tablet-nav-drawer-list"
                role="tablist"
                aria-label="Tablet dashboard views"
                onKeyDown={(e) => handleTabKeyDown(e, drawerTabRefs)}
              >
                {TABS.map((tab) => {
                  const isActive = activeTab === tab;
                  const countBadge =
                    tab === "appliances"
                      ? appliancesCount
                      : tab === "logs"
                      ? logsCount
                      : 0;
                  return (
                    <button
                      key={tab}
                      ref={(el) => {
                        drawerTabRefs.current[tab] = el;
                      }}
                      id={`drawer-tab-${tab}`}
                      type="button"
                      role="tab"
                      aria-controls={`panel-${tab}`}
                      aria-selected={isActive}
                      tabIndex={isActive ? 0 : -1}
                      className={`tablet-nav-drawer-item ${isActive ? "is-active" : ""}`}
                      onClick={() => handleDrawerTabSelect(tab)}
                      onMouseEnter={() => tab !== "dashboard" && onPrefetchTab?.(tab)}
                      onFocus={() => tab !== "dashboard" && onPrefetchTab?.(tab)}
                      onTouchStart={() => tab !== "dashboard" && onPrefetchTab?.(tab)}
                    >
                      {renderTabIcon(tab, 18)}
                      <span className="truncate">{getTabLabel(tab)}</span>
                      {tab === "monitor" && isPaired && isLive && (
                        <span
                          className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0 ml-auto"
                          aria-hidden="true"
                        />
                      )}
                      {countBadge > 0 && (
                        <span className="ww-nav-count-badge" aria-hidden="true">
                          {countBadge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="tablet-nav-drawer-footer">
                <button
                  type="button"
                  className="tablet-drawer-utility-btn"
                  onClick={() => {
                    closeTabletDrawer(false);
                    if (onOpenTariffModal) {
                      setIsTariffOpen(false);
                      onOpenTariffModal();
                    } else {
                      setIsTariffOpen(true);
                    }
                  }}
                >
                  <ZapIcon size={15} className="text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <span className="font-sans tabular-nums">₱{rate.toFixed(2)} /kWh</span>
                </button>

                <button
                  type="button"
                  className="tablet-drawer-utility-btn"
                  onClick={() => {
                    closeTabletDrawer(false);
                    onOpenPairModal();
                  }}
                >
                  {isPaired ? (
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        isLive ? "bg-emerald-500 animate-pulse" : "bg-amber-500"
                      }`}
                      aria-hidden="true"
                    />
                  ) : (
                    <WifiIcon size={15} className="shrink-0" />
                  )}
                  <span>
                    {isPaired && isLive ? "Plug Live" : isPaired ? "Plug Standby" : "Connect Device"}
                  </span>
                </button>

                {showInstallApp && onInstallApp && (
                  <button
                    type="button"
                    className="tablet-drawer-utility-btn"
                    onClick={() => {
                      closeTabletDrawer(false);
                      onInstallApp();
                    }}
                  >
                    <DownloadIcon size={15} className="shrink-0" />
                    <span>Install App</span>
                  </button>
                )}

                <button
                  type="button"
                  className="tablet-drawer-utility-btn"
                  onClick={() => {
                    closeTabletDrawer(false);
                    onOpenAccountModal();
                  }}
                >
                  <span className="user-avatar-circle shrink-0">
                    {user.email ? user.email[0].toUpperCase() : "U"}
                  </span>
                  <span className="truncate">
                    {user.email ? user.email.split("@")[0] : "Account"}
                  </span>
                </button>
              </div>
            </aside>
          </div>,
          document.body
        )}
    </header>
  );
});
Header.displayName = "Header";
