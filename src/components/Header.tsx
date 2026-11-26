"use client";

import React, { useEffect, useState, useRef } from "react";
import type { User } from "@supabase/supabase-js";
import {
  WattWatchLogo,
  ZapIcon,
  SunIcon,
  MoonIcon,
  UserIcon,
  ActivityIcon,
  TrendingDownIcon,
  CheckIcon,
  WifiIcon,
  DownloadIcon
} from "@/components/ui/icons";

interface HeaderProps {
  activeTab: "dashboard" | "analysis" | "appliances";
  onTabChange: (tab: "dashboard" | "analysis" | "appliances") => void;
  isLive: boolean;
  isPaired: boolean;
  user: User | null;
  rate?: number;
  isRateConfirmed?: boolean;
  onRateChange?: (newRate: number) => void;
  appliancesCount?: number;
  onOpenPairModal: () => void;
  onOpenAccountModal: () => void;
  showInstallApp?: boolean;
  onInstallApp?: () => void;
}

const TABS: Array<"dashboard" | "analysis" | "appliances"> = [
  "dashboard",
  "analysis",
  "appliances"
];

export const Header: React.FC<HeaderProps> = React.memo(({
  activeTab,
  onTabChange,
  isLive,
  isPaired,
  user,
  rate = 14.83,
  isRateConfirmed = false,
  onRateChange,
  appliancesCount = 0,
  onOpenPairModal,
  onOpenAccountModal,
  showInstallApp = false,
  onInstallApp
}) => {
  const [theme, setTheme] = useState<"dark" | "light">("light");
  const [isTariffOpen, setIsTariffOpen] = useState(false);
  const [rateDraft, setRateDraft] = useState<string>(String(rate));
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const tariffPopoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setRateDraft(String(rate));
  }, [rate]);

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

    const handleSyncedTheme = (e: Event) => {
      const next = (e as CustomEvent<{ theme?: string }>).detail?.theme;
      if (next === "dark" || next === "light") {
        setTheme(next);
      }
    };
    window.addEventListener("wattwatch:theme-sync", handleSyncedTheme);
    return () => window.removeEventListener("wattwatch:theme-sync", handleSyncedTheme);
  }, []);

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

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const currentIndex = TABS.indexOf(activeTab);
    if (e.key === "ArrowRight") {
      e.preventDefault();
      const nextTab = TABS[(currentIndex + 1) % TABS.length];
      onTabChange(nextTab);
      tabRefs.current[nextTab]?.focus();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const prevTab = TABS[(currentIndex - 1 + TABS.length) % TABS.length];
      onTabChange(prevTab);
      tabRefs.current[prevTab]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      const firstTab = TABS[0];
      onTabChange(firstTab);
      tabRefs.current[firstTab]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      const lastTab = TABS[TABS.length - 1];
      onTabChange(lastTab);
      tabRefs.current[lastTab]?.focus();
    }
  };

  return (
    <header role="banner" style={{ position: "sticky", top: 0, zIndex: 50 }}>
      <div className="sticky-header app-header">
        <div className="w-full max-w-[1760px] mx-auto flex items-center justify-between gap-1 sm:gap-2.5 lg:gap-4 min-w-0">
        {/* Left & Center: Luminora Seamless Typography Navigation Grouped with Brand */}
        <div className="flex items-center gap-1 sm:gap-2 md:gap-2 lg:gap-4 xl:gap-10 min-w-0 shrink">
          {/* Luminora Minimalist Clean Brand Logo with Ergonomic Touch Padding */}
          <button
            type="button"
            className="header-brand-btn flex items-center gap-1 sm:gap-2 px-1 sm:px-2 lg:px-2.5 py-1 sm:py-1.5 xl:-ml-3 min-h-[44px] rounded-2xl cursor-pointer text-left transition-all hover:bg-emerald-500/10 focus-visible:ring-2 focus-visible:ring-emerald-500 shrink-0"
            onClick={() => onTabChange("dashboard")}
            title="WattWatch Home"
            aria-label="WattWatch Home"
          >
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-gradient-to-br from-emerald-500/15 to-cyan-500/15 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 flex items-center justify-center font-bold shadow-sm shrink-0">
              <WattWatchLogo size={18} />
            </div>
            <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
              <span className="header-brand-wordmark">
                WattWatch
              </span>
              {/* Subtle Ambient Live Telemetry Dot */}
              <span
                className={`header-brand-dot w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full transition-all shrink-0 ${
                  isLive ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)] animate-pulse" : "bg-slate-300 dark:bg-slate-700"
                }`}
                title={isLive ? "Smart Plug Connected & Live" : "Smart Plug Standby"}
              />
            </div>
          </button>

          {/* Desktop Luminora Seamless Typography Navigation (Only when authenticated and header has >=960px width) */}
          {user ? (
            <nav
              className="segmented-nav tabs-switcher"
              role="tablist"
              aria-label="Dashboard views"
              onKeyDown={handleTabKeyDown}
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
              >
                Dashboard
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
                title="Energy Analysis"
              >
                Energy Analysis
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
                title="My Appliances"
              >
                <span>My Appliances</span>
                {appliancesCount > 0 && (
                  <span className="ww-nav-count-badge" aria-hidden="true">
                    {appliancesCount}
                  </span>
                )}
              </button>
            </nav>
          ) : (
            <div className="header-signed-out-badge">
              <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#0284c7", display: "inline-block" }} />
              <span>Sign in to access live gauges &amp; appliance tracking</span>
            </div>
          )}
        </div>

        {/* Right: Luminora Minimalist Action Bar */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 md:gap-3 shrink-0">
          {/* Subtle Tariff Rate Pill */}
          {user && (
            <div className="relative shrink-0" ref={tariffPopoverRef}>
              <button
                type="button"
                className="tariff-rate-btn min-h-[44px]"
                onClick={() => setIsTariffOpen((prev) => !prev)}
                aria-expanded={isTariffOpen}
                title="Click to view or edit electricity tariff rate"
              >
                <ZapIcon size={13} className="text-emerald-500 shrink-0" />
                <span>₱{rate.toFixed(2)}</span>
                <span className="header-tariff-suffix">/kWh</span>
              </button>

              {isTariffOpen && (
                <div className="tariff-popover" role="dialog" aria-label="Set electricity tariff rate">
                  <div className="flex items-center justify-between mb-1">
                    <div className="tariff-popover-title">
                      <ZapIcon size={14} className="text-emerald-600 dark:text-emerald-400" />
                      <span>Electricity Tariff Rate</span>
                    </div>
                    <span className="text-xs font-mono text-slate-700 dark:text-slate-300 inline-flex items-center gap-1 font-bold">
                      {isRateConfirmed && <CheckIcon size={12} className="text-emerald-500" />}
                      <span>{isRateConfirmed ? "Confirmed" : "Default Rate"}</span>
                    </span>
                  </div>
                  <p className="tariff-popover-desc">
                    Set your Peso cost per kWh from your electric bill:
                  </p>

                  <div className="tariff-input-row">
                    <div className="tariff-input-wrap">
                      <span className="tariff-currency-prefix">₱</span>
                      <input
                        id="tariff-popover-input"
                        type="text"
                        inputMode="decimal"
                        aria-label="Global electricity tariff rate in Pesos per kWh"
                        className="form-input tariff-input"
                        value={rateDraft}
                        onChange={(e) => {
                          setRateDraft(e.target.value);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            const parsed = parseFloat(rateDraft);
                            const finalVal = !Number.isNaN(parsed) && parsed > 0 ? parsed : rate;
                            if (onRateChange) onRateChange(finalVal);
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
                        if (onRateChange) onRateChange(finalVal);
                        setIsTariffOpen(false);
                      }}
                    >
                      <CheckIcon size={13} />
                      <span>Save</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {[
                      { label: "NCR", rateVal: 12.05 },
                      { label: "Provincial", rateVal: 14.83 },
                      { label: "Submeter", rateVal: 16.12 }
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setRateDraft(preset.rateVal.toFixed(2))}
                        className="tariff-preset-btn"
                      >
                        {preset.label} ₱{preset.rateVal.toFixed(2)}
                      </button>
                    ))}
                  </div>

                  <p className="text-xs font-mono text-[var(--text-muted)] pt-1 border-t border-[var(--border)] leading-relaxed">
                    Enter rate in ₱/kWh from your electric bill.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Always-Accessible Smart Plug Status & Pair Pill (Mobile + Tablet + Desktop) */}
          {user && (
            <button
              type="button"
              className={`header-plug-pill inline-flex items-center gap-1 sm:gap-1.5 font-sans font-semibold px-2.5 sm:px-3 py-1 sm:py-1.5 min-h-[44px] rounded-full border transition-colors shrink-0 ${
                isPaired && isLive
                  ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/15"
                  : isPaired
                  ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30 hover:bg-amber-500/15"
                  : "text-slate-700 dark:text-slate-200 border-[var(--border)] hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-800"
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
                <WifiIcon size={12} className="shrink-0" />
              )}
              <span className="inline xl:hidden">
                {isPaired ? "Plug" : "Pair"}
              </span>
              <span className="hidden xl:inline">
                {isPaired && isLive ? "Plug Live" : isPaired ? "Plug Standby" : "Connect Device"}
              </span>
            </button>
          )}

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
              <span className="hidden lg:inline">Install App</span>
              <span className="lg:hidden">Install</span>
            </button>
          )}

          {/* Instant 0-delay Theme Switcher (Circular Borderless Button) */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            className="w-11 h-11 min-w-[44px] min-h-[44px] sm:w-10 sm:h-10 rounded-full inline-flex items-center justify-center text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
            title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
          >
            {theme === "dark" ? <SunIcon size={16} /> : <MoonIcon size={16} />}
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
                {user.email ? user.email[0].toUpperCase() : "U"}
              </div>
              <span className="user-avatar-name hidden lg:inline">
                {user.email ? user.email.split("@")[0] : "Account"}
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
            type="button"
            role="tab"
            aria-selected={activeTab === "dashboard"}
            className={`mobile-bottom-nav-item ${activeTab === "dashboard" ? "active" : ""}`}
            onClick={() => onTabChange("dashboard")}
          >
            <ActivityIcon size={18} />
            <span>Dashboard</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "analysis"}
            className={`mobile-bottom-nav-item ${activeTab === "analysis" ? "active" : ""}`}
            onClick={() => onTabChange("analysis")}
          >
            <TrendingDownIcon size={18} />
            <span>Analysis</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "appliances"}
            aria-label={appliancesCount > 0 ? `Appliances (${appliancesCount})` : "Appliances"}
            className={`mobile-bottom-nav-item ${activeTab === "appliances" ? "active" : ""}`}
            onClick={() => onTabChange("appliances")}
          >
            <ZapIcon size={18} />
            <span className="inline-flex items-center justify-center gap-1 whitespace-nowrap">
              <span>Appliances</span>
              {appliancesCount > 0 && (
                <span className="ww-nav-count-badge" aria-hidden="true">
                  {appliancesCount}
                </span>
              )}
            </span>
          </button>
        </nav>
      )}
    </header>
  );
});
Header.displayName = "Header";
