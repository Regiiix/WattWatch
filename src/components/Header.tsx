"use client";

import React, { useEffect, useState, useRef } from "react";
import type { User } from "@supabase/supabase-js";
import {
  ZapIcon,
  SunIcon,
  MoonIcon,
  PlusIcon,
  UserIcon,
  ActivityIcon,
  TrendingDownIcon,
  CheckIcon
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
  onOpenPairModal: () => void;
  onOpenAccountModal: () => void;
}

const TABS: Array<"dashboard" | "analysis" | "appliances"> = [
  "dashboard",
  "analysis",
  "appliances"
];

const HEADER_RATE_PRESETS = [
  { label: "Meralco (~₱11.85)", value: 11.85 },
  { label: "Standard (₱14.83)", value: 14.83 },
  { label: "Co-op (~₱16.50)", value: 16.5 }
];

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onTabChange,
  isLive,
  isPaired,
  user,
  rate = 14.83,
  isRateConfirmed = false,
  onRateChange,
  onOpenPairModal,
  onOpenAccountModal
}) => {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [isTariffOpen, setIsTariffOpen] = useState(false);
  const [rateDraft, setRateDraft] = useState<string>(String(rate));
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const tariffPopoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setRateDraft(String(rate));
  }, [rate]);

  useEffect(() => {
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
  }, []);

  useEffect(() => {
    const savedTheme = (localStorage.getItem("wattwatch-theme") as "dark" | "light") || "light";
    setTheme(savedTheme);
    document.documentElement.setAttribute("data-theme", savedTheme);
    if (savedTheme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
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
        {/* Left & Center: Luminora Seamless Typography Navigation Grouped with Brand */}
        <div className="flex items-center gap-8 lg:gap-11">
          {/* Luminora Minimalist Clean Brand Logo with Ergonomic Touch Padding */}
          <button
            type="button"
            className="flex items-center gap-2.5 px-3 py-1.5 -ml-3 rounded-2xl cursor-pointer text-left transition-all hover:bg-emerald-500/10 focus-visible:ring-2 focus-visible:ring-emerald-500 shrink-0"
            onClick={() => onTabChange("dashboard")}
            title="WattWatch Home"
            aria-label="WattWatch Home"
          >
            <div className="w-8 h-8 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold shadow-sm">
              <ZapIcon size={17} />
            </div>
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-lg tracking-tight text-emerald-900 dark:text-emerald-200">
                WattWatch
              </span>
              {/* Subtle Ambient Live Telemetry Dot */}
              <span
                className={`w-2 h-2 rounded-full transition-all ${
                  isLive ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)] animate-pulse" : "bg-slate-300 dark:bg-slate-700"
                }`}
                title={isLive ? "Smart Plug Connected & Live" : "Smart Plug Standby"}
              />
            </div>
          </button>

          {/* Desktop Luminora Seamless Typography Navigation (Only when authenticated) */}
          {user ? (
            <nav
              className="segmented-nav tabs-switcher hidden md:inline-flex"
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
                title="Dashboard Overview"
              >
                <ActivityIcon
                  size={14}
                  className={`shrink-0 transition-colors ${
                    activeTab === "dashboard"
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-slate-400 dark:text-slate-500"
                  }`}
                />
                <span>Dashboard</span>
                {activeTab === "dashboard" && (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.9)] shrink-0 animate-fade-in"
                    aria-hidden="true"
                  />
                )}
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
                <TrendingDownIcon
                  size={14}
                  className={`shrink-0 transition-colors ${
                    activeTab === "analysis"
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-slate-400 dark:text-slate-500"
                  }`}
                />
                <span>Energy Analysis</span>
                {activeTab === "analysis" && (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.9)] shrink-0 animate-fade-in"
                    aria-hidden="true"
                  />
                )}
              </button>

              <button
                ref={(el) => { tabRefs.current.appliances = el; }}
                type="button"
                role="tab"
                id="tab-appliances"
                aria-controls="panel-appliances"
                aria-selected={activeTab === "appliances"}
                tabIndex={activeTab === "appliances" ? 0 : -1}
                className={`segmented-tab tab-btn ${activeTab === "appliances" ? "is-active" : ""}`}
                onClick={() => onTabChange("appliances")}
                title="My Appliances"
              >
                <ZapIcon
                  size={14}
                  className={`shrink-0 transition-colors ${
                    activeTab === "appliances"
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-slate-400 dark:text-slate-500"
                  }`}
                />
                <span>My Appliances</span>
                {activeTab === "appliances" && (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.9)] shrink-0 animate-fade-in"
                    aria-hidden="true"
                  />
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
        <div className="flex items-center gap-2.5 sm:gap-3.5">
          {/* Subtle Tariff Rate Pill */}
          {user && (
            <div className="relative" ref={tariffPopoverRef}>
              <button
                type="button"
                className="tariff-rate-btn"
                onClick={() => setIsTariffOpen((prev) => !prev)}
                aria-expanded={isTariffOpen}
                title="Click to view or edit electricity tariff rate"
              >
                <ZapIcon size={13} className="text-emerald-500" />
                <span>₱{rate.toFixed(2)}/kWh</span>
              </button>

              {isTariffOpen && (
                <div className="tariff-popover" role="dialog" aria-label="Set electricity tariff rate">
                  <div className="flex items-center justify-between mb-1">
                    <div className="tariff-popover-title">
                      <ZapIcon size={14} className="text-emerald-600 dark:text-emerald-400" />
                      <span>Electricity Tariff Rate</span>
                    </div>
                    <span className="text-[11px] font-mono text-[var(--text-muted)] inline-flex items-center gap-1 font-semibold">
                      {isRateConfirmed && <CheckIcon size={12} className="text-emerald-500" />}
                      <span>{isRateConfirmed ? "Confirmed" : "Default Rate"}</span>
                    </span>
                  </div>
                  <p className="tariff-popover-desc">
                    Every Peso (₱) calculation across all views multiplies kWh by this rate. Check your electric bill:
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
                      className="btn-vercel-primary tariff-save-btn"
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

                  <div className="tariff-presets-wrap">
                    <span className="tariff-presets-label">Quick Utility Presets:</span>
                    <div className="tariff-presets-grid">
                      {HEADER_RATE_PRESETS.map((preset) => {
                        const isSelected = Math.abs(rate - preset.value) < 0.01;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => {
                              setRateDraft(String(preset.value));
                              if (onRateChange) onRateChange(preset.value);
                              setIsTariffOpen(false);
                            }}
                            className={`tariff-preset-item ${isSelected ? "is-selected" : ""}`}
                          >
                            <span className="tariff-preset-name">{preset.label}</span>
                            <span className="tariff-preset-price">₱{preset.value.toFixed(2)}/kWh</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Connect Device Ghost Link (Hidden on small screens) */}
          {user && (
            <button
              type="button"
              className="hidden lg:inline-flex items-center gap-1.5 text-xs font-mono font-medium text-slate-700 dark:text-slate-200 hover:text-emerald-600 dark:hover:text-emerald-400 px-3.5 py-1.5 min-h-[36px] rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              onClick={onOpenPairModal}
              title="Connect physical WattWatch smart plug"
            >
              <PlusIcon size={13} />
              <span>{isPaired ? "Plug Connected" : "Connect Device"}</span>
            </button>
          )}

          {/* Instant 0-delay Theme Switcher (Circular Borderless Button) */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            className="w-9 h-9 rounded-full inline-flex items-center justify-center text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
          >
            {theme === "dark" ? <SunIcon size={16} /> : <MoonIcon size={16} />}
          </button>

          {/* Minimalist User Avatar Capsule (Always accessible across mobile, tablet, and desktop) */}
          {user && (
            <button
              type="button"
              className="user-avatar-pill"
              onClick={onOpenAccountModal}
              title="Manage profile & account settings"
              aria-label="Manage profile and account settings"
            >
              <div className="user-avatar-circle">
                {user.email ? user.email[0].toUpperCase() : "U"}
              </div>
              <span className="user-avatar-name hidden sm:inline">
                {user.email ? user.email.split("@")[0] : "Account"}
              </span>
            </button>
          )}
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
            <ActivityIcon size={18} className={activeTab === "dashboard" ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400"} />
            <span>Dashboard</span>
            {activeTab === "dashboard" && (
              <span className="w-1 h-1 rounded-full bg-emerald-500 shadow-[0_0_4px_rgba(16,185,129,0.9)] shrink-0" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "analysis"}
            className={`mobile-bottom-nav-item ${activeTab === "analysis" ? "active" : ""}`}
            onClick={() => onTabChange("analysis")}
          >
            <TrendingDownIcon size={18} className={activeTab === "analysis" ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400"} />
            <span>Analysis</span>
            {activeTab === "analysis" && (
              <span className="w-1 h-1 rounded-full bg-emerald-500 shadow-[0_0_4px_rgba(16,185,129,0.9)] shrink-0" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "appliances"}
            className={`mobile-bottom-nav-item ${activeTab === "appliances" ? "active" : ""}`}
            onClick={() => onTabChange("appliances")}
          >
            <ZapIcon size={18} className={activeTab === "appliances" ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400"} />
            <span>Appliances</span>
            {activeTab === "appliances" && (
              <span className="w-1 h-1 rounded-full bg-emerald-500 shadow-[0_0_4px_rgba(16,185,129,0.9)] shrink-0" aria-hidden="true" />
            )}
          </button>
        </nav>
      )}
    </header>
  );
};
