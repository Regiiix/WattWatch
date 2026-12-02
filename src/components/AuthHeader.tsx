"use client";

import React, { useState, useEffect } from "react";
import { WattWatchLogo, SunIcon, MoonIcon } from "@/components/ui/icons";

/**
 * Lightweight signed-out top bar so guest visits on `/` avoid bundling
 * the full 5-tab authenticated navigation rail, tablet drawer, and tariff controls.
 */
export const AuthHeader: React.FC = () => {
  const [theme, setTheme] = useState<"dark" | "light">("light");

  useEffect(() => {
    let savedTheme: "dark" | "light" = "light";
    if (typeof window !== "undefined") {
      const p = new URLSearchParams(window.location.search);
      const queryTheme = p.get("theme");
      if (queryTheme === "dark" || queryTheme === "light") {
        savedTheme = queryTheme;
      } else {
        try {
          const stored = localStorage.getItem("wattwatch-theme");
          if (stored === "dark" || stored === "light") {
            savedTheme = stored;
          }
        } catch {
          // Ignore storage access errors in restricted contexts
        }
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
    try {
      localStorage.setItem("wattwatch-theme", nextTheme);
    } catch {
      // Ignore storage write errors
    }
    document.documentElement.setAttribute("data-theme", nextTheme);
    if (nextTheme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
    window.dispatchEvent(new CustomEvent("wattwatch:theme-changed", { detail: { theme: nextTheme } }));
  };

  return (
    <header role="banner" className="ww-atelier-banner">
      <div className="sticky-header app-header">
        <div className="ww-atelier-header-inner w-full max-w-[1760px] mx-auto flex items-center justify-between gap-1 sm:gap-2.5 lg:gap-4 min-w-0">
          <div className="ww-atelier-nav-group flex items-center gap-1 sm:gap-2 md:gap-2 lg:gap-4 xl:gap-10 min-w-0 shrink">
            <div className="ww-atelier-rail-top flex items-center justify-between gap-1.5 min-w-0 shrink-0">
              <button
                type="button"
                className="header-brand-btn flex items-center gap-1 sm:gap-2 px-1 sm:px-2 lg:px-2.5 py-1 sm:py-1.5 min-h-[44px] rounded-2xl cursor-pointer text-left transition-all hover:bg-emerald-500/10 focus-visible:ring-2 focus-visible:ring-emerald-500 shrink-0"
                onClick={() => {
                  if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                title="WattWatch Home"
                aria-label="WattWatch Home"
              >
                <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 flex items-center justify-center font-bold shrink-0">
                  <WattWatchLogo size={18} />
                </div>
                <div className="ww-rail-label flex items-center gap-1 sm:gap-1.5 min-w-0">
                  <span className="header-brand-wordmark">WattWatch</span>
                  <span
                    className="header-brand-dot w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full transition-all shrink-0 bg-[var(--border-hover)]"
                    title="Smart Plug Standby"
                  />
                </div>
              </button>
            </div>
          </div>

          <div className="ww-atelier-actions-group flex items-center gap-1.5 sm:gap-2.5 md:gap-3 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              className="ww-header-theme-btn w-11 h-11 min-w-[44px] min-h-[44px] sm:w-10 sm:h-10 rounded-full inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)] transition-colors shrink-0"
              title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
            >
              {theme === "dark" ? <SunIcon size={16} className="shrink-0" /> : <MoonIcon size={16} className="shrink-0" />}
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};
