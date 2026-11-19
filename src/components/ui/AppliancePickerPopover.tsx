"use client";

import React, { useState, useMemo, useEffect, useRef, useLayoutEffect } from "react";
import { createPortal } from "react-dom";
import type { ApplianceRecord } from "@/types";
import { getApplianceCategory } from "@/lib/applianceCategory";
import { formatWatts } from "@/lib/formatters";
import { getApplianceIcon, SearchIcon, XIcon, CheckIcon } from "@/components/ui/icons";

interface TopOptionConfig {
  label: string;
  description: string;
  isSelected: boolean;
  onSelect: () => void;
}

interface HeaderActionConfig {
  label: string;
  onClick: () => void;
}

interface AppliancePickerPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  appliances: ApplianceRecord[];
  selectedIds: string[];
  onToggleOrSelect: (id: string) => void;
  title: string;
  trailingLabel?: string;
  subtitle?: string;
  mode?: "single" | "multi";
  align?: "left" | "right";
  topOption?: TopOptionConfig;
  headerAction?: HeaderActionConfig;
  topSlot?: React.ReactNode;
  footerSlot?: React.ReactNode;
  footerReservePx?: number;
  triggerRef?: React.RefObject<HTMLElement | null>;
  minMultiSelected?: number;
  ariaLabel?: string;
}

const CATEGORY_DISPLAY_LABELS: Record<string, string> = {
  All: "All",
  tv_media: "TV & Media",
  cooking_thermal: "Heating",
  cooling: "Cooling",
  computing: "Computing",
  charger: "Charger",
  fan: "Fan",
  lighting: "Lighting",
  general: "General",
};

/**
 * Formats internal category keys into clean human-readable labels for filter chips.
 */
function formatCategoryLabel(category: string): string {
  if (CATEGORY_DISPLAY_LABELS[category]) return CATEGORY_DISPLAY_LABELS[category];
  return category
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/**
 * Searchable, category-filterable, viewport-aware appliance & mode picker popover.
 * Handles large appliance lists cleanly with instant client-side filtering,
 * viewport collision adjustment, and accessible listbox semantics.
 */
export const AppliancePickerPopover: React.FC<AppliancePickerPopoverProps> = ({
  isOpen,
  onClose,
  appliances,
  selectedIds,
  onToggleOrSelect,
  title,
  trailingLabel,
  subtitle,
  mode = "single",
  align = "left",
  topOption,
  headerAction,
  topSlot,
  footerSlot,
  footerReservePx = 0,
  triggerRef,
  minMultiSelected = 1,
  ariaLabel
}) => {
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<string>("All");
  const [listMaxHeight, setListMaxHeight] = useState<number>(280);
  const [floatingStyle, setFloatingStyle] = useState<React.CSSProperties>({});
  const [isMobileSheet, setIsMobileSheet] = useState<boolean>(false);
  const popoverRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) {
      setQuery("");
      setActiveCategory("All");
      return;
    }
    // Mobile / touch ergonomics: do NOT programmatically focus search input on mobile,
    // which summons the virtual keyboard and hides all options. Keep focus only on desktop.
    const isTouchOrNarrow =
      typeof window !== "undefined" &&
      (window.innerWidth < 768 || window.matchMedia("(pointer: coarse)").matches);
    if (isTouchOrNarrow) return;

    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus({ preventScroll: true });
    }, 20);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    const updatePlacement = () => {
      const anchorEl = triggerRef?.current || popoverRef.current?.parentElement;
      if (!anchorEl) return;
      const rect = anchorEl.getBoundingClientRect();
      const vv = window.visualViewport;
      const vh = vv?.height || window.innerHeight || 720;
      const vw = Math.max(280, Math.min(window.innerWidth || 390, document.documentElement?.clientWidth || 390, vv?.width || 390));
      const isMobile = vw < 768 || (typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches && vw < 1024);
      setIsMobileSheet(isMobile);

      if (isMobile) {
        // Centered mobile dialog bounded by visualViewport so virtual keyboard never covers options or search
        const sheetMaxH = Math.min(500, Math.max(220, Math.round(vh - 24)));
        setFloatingStyle({
          position: "fixed",
          left: "10px",
          right: "10px",
          top: "var(--ww-vvo, 0px)",
          bottom: "var(--ww-kb-bottom, 0px)",
          margin: "auto",
          width: "calc(100% - 20px)",
          maxWidth: "440px",
          height: "fit-content",
          boxSizing: "border-box",
          maxHeight: "min(500px, calc(var(--ww-vvh, 100dvh) - 24px))",
          borderRadius: "16px",
          zIndex: 9995,
          paddingBottom: "max(10px, env(safe-area-inset-bottom, 0px))"
        });

        // Reserve space for top option, topSlot, header, search & padding
        const sheetHeaderReserve = (topOption ? 64 : 0) + (topSlot ? 110 : 0) + 120 + Math.max(0, footerReservePx);
        const calcListH = Math.max(110, Math.min(340, sheetMaxH - sheetHeaderReserve));
        setListMaxHeight(calcListH);
        return;
      }

      // Desktop floating popover: anchored to trigger with boundary-clamped position
      const popoverW = Math.min(384, vw - 16);
      const desiredLeft = align === "right" ? rect.right - popoverW : rect.left;
      const clampedLeft = Math.max(8, Math.min(desiredLeft, vw - popoverW - 8));

      const topClearance = 70;
      const bottomClearance = 16;
      const spaceBelow = vh - rect.bottom - bottomClearance;
      const spaceAbove = rect.top - topClearance;
      const shouldFlip = spaceBelow < 240 && spaceAbove > spaceBelow;
      const availableSpace = Math.max(180, (shouldFlip ? spaceAbove : spaceBelow) - 8);

      setFloatingStyle({
        position: "fixed",
        left: `${Math.round(clampedLeft)}px`,
        right: "auto",
        width: `${Math.round(popoverW)}px`,
        maxWidth: `${Math.round(vw - 16)}px`,
        boxSizing: "border-box",
        marginTop: 0,
        marginBottom: 0,
        maxHeight: `${Math.round(availableSpace)}px`,
        zIndex: 9995,
        ...(shouldFlip
          ? {
              bottom: `${Math.round(Math.max(bottomClearance, vh - rect.top + 8))}px`,
              top: "auto"
            }
          : {
              top: `${Math.round(Math.max(topClearance, rect.bottom + 8))}px`,
              bottom: "auto"
            })
      });

      const headerReserve = (topOption ? 195 : 135) + (topSlot ? 110 : 0) + Math.max(0, footerReservePx);
      setListMaxHeight(Math.max(100, Math.min(320, Math.floor(availableSpace - headerReserve))));
    };

    updatePlacement();
    window.addEventListener("resize", updatePlacement);
    window.addEventListener("scroll", updatePlacement, { passive: true, capture: true });
    return () => {
      window.removeEventListener("resize", updatePlacement);
      window.removeEventListener("scroll", updatePlacement, { capture: true });
    };
  }, [isOpen, triggerRef, align, topOption, topSlot, footerReservePx]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        triggerRef?.current?.focus?.();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose, triggerRef]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const app of appliances) {
      set.add(app.category || getApplianceCategory(app.name));
    }
    const sorted = Array.from(set).sort();
    return sorted.length > 1 ? ["All", ...sorted] : [];
  }, [appliances]);

  const filteredAppliances = useMemo(() => {
    const q = query.trim().toLowerCase();
    return appliances.filter((app) => {
      const cat = app.category || getApplianceCategory(app.name);
      if (activeCategory !== "All" && cat !== activeCategory) return false;
      if (!q) return true;
      if (app.name.toLowerCase().includes(q)) return true;
      if (cat.toLowerCase().includes(q)) return true;
      if (formatCategoryLabel(cat).toLowerCase().includes(q)) return true;
      if (String(Math.round(app.signatureWatts)).includes(q)) return true;
      if (app.modes?.some((m) => m.name.toLowerCase().includes(q))) return true;
      return false;
    });
  }, [appliances, query, activeCategory]);

  if (!isOpen) return null;

  const selectedSet = new Set(selectedIds);
  const showSearch = appliances.length >= 3 || Boolean(query.trim());

  const popoverNode = (
    <div
      ref={popoverRef}
      role="listbox"
      data-appliance-picker-portal="true"
      aria-multiselectable={mode === "multi" ? "true" : undefined}
      aria-label={ariaLabel || title}
      className={`analysis-popover ${isMobileSheet ? "analysis-popover-sheet" : ""}`}
      style={floatingStyle}
    >
      {isMobileSheet && (
        <div className="w-full flex items-center justify-center pt-2.5 pb-1 shrink-0">
          <div className="w-12 h-1 rounded-full bg-slate-300 dark:bg-slate-600" />
        </div>
      )}

      {topOption && (
        <div className="p-2.5 border-b-2 border-sky-500/25 bg-gradient-to-r from-sky-500/10 via-slate-50 to-emerald-500/10 dark:from-sky-500/14 dark:via-slate-800/90 dark:to-emerald-500/12">
          <button
            type="button"
            role="option"
            aria-selected={topOption.isSelected}
            onClick={() => {
              topOption.onSelect();
              onClose();
            }}
            className={`analysis-popover-item ${topOption.isSelected ? "is-selected" : ""}`}
          >
            <div className="min-w-0">
              <span className="block font-semibold text-xs sm:text-[13px] font-sans">
                {topOption.label}
              </span>
              <span className="block text-xs font-sans text-[var(--text-muted)]">
                {topOption.description}
              </span>
            </div>
            {topOption.isSelected && <CheckIcon size={14} className="shrink-0 text-sky-600 dark:text-sky-400" />}
          </button>
        </div>
      )}

      {topSlot && (
        <div className="border-b border-[var(--border)] bg-[var(--surface-sunken)]/60">
          {topSlot}
        </div>
      )}

      <div className="analysis-popover-header">
        <div className="w-full flex items-center justify-between gap-2">
          <span className="text-xs font-mono uppercase tracking-wider font-bold text-[var(--text-heading)] truncate">
            {title}
            {query.trim() || activeCategory !== "All"
              ? ` (${filteredAppliances.length}/${appliances.length})`
              : ` (${appliances.length})`}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {headerAction ? (
              <button
                type="button"
                onClick={headerAction.onClick}
                className="text-xs font-mono text-sky-600 dark:text-sky-400 hover:underline font-bold shrink-0 min-h-[44px] sm:min-h-[36px] px-2 -my-1 inline-flex items-center"
              >
                {headerAction.label}
              </button>
            ) : trailingLabel ? (
              <span className="text-xs font-mono font-bold text-[var(--text-muted)] shrink-0">
                {trailingLabel}
              </span>
            ) : null}
            {isMobileSheet && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close bottom sheet"
                className="ww-touch-btn p-1.5 -mr-1 rounded-full text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center"
              >
                <XIcon size={16} />
              </button>
            )}
          </div>
        </div>

        {subtitle && (
          <p className="text-xs text-[var(--text-muted)] leading-snug">
            {subtitle}
          </p>
        )}

        {showSearch && (
          <search className="relative flex items-center w-full">
            <label htmlFor="appliance-picker-search" className="sr-only">
              Search saved appliances or modes
            </label>
            <SearchIcon
              size={14}
              className="absolute left-3 text-[var(--text-muted)] pointer-events-none shrink-0"
            />
            <input
              id="appliance-picker-search"
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, watts, or mode..."
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              className="analysis-popover-search w-full min-w-0 block text-left rounded-lg text-[var(--text-heading)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-sky-600 focus:ring-2 focus:ring-sky-500/25"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  searchInputRef.current?.focus();
                }}
                aria-label="Clear search"
                className="absolute right-0.5 touch-target rounded-md text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)]"
              >
                <XIcon size={14} />
              </button>
            )}
          </search>
        )}

        {categories.length > 0 && appliances.length >= 6 && (
          <div className="w-full flex flex-wrap items-center justify-start gap-1.5 pt-0.5">
            {categories.map((cat) => {
              const active = activeCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`analysis-popover-cat-btn rounded-full text-xs font-mono font-semibold whitespace-nowrap border transition-colors ${
                    active
                      ? "bg-sky-600 text-white border-sky-700 dark:bg-sky-500/25 dark:text-sky-200 dark:border-sky-400/60 shadow-xs"
                      : "bg-white dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600 hover:border-sky-500 hover:text-sky-700 dark:hover:text-sky-300"
                  }`}
                >
                  {formatCategoryLabel(cat)}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div
        className="analysis-popover-list overscroll-contain"
        style={{ maxHeight: `${listMaxHeight}px` }}
      >
        {filteredAppliances.length === 0 ? (
          <div className="px-3 py-6 text-center space-y-2">
            <p className="text-xs font-medium text-[var(--text-muted)]">
              No saved appliances match &ldquo;{query.trim() || activeCategory}&rdquo;.
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setActiveCategory("All");
              }}
              className="ww-touch-btn px-3 py-1.5 min-h-[44px] sm:min-h-[32px] text-xs font-mono font-bold text-sky-700 dark:text-sky-300 hover:underline rounded-lg"
            >
              Reset Filter
            </button>
          </div>
        ) : (
          filteredAppliances.map((app) => {
            const isSelected = selectedSet.has(app.id);
            const cat = app.category || getApplianceCategory(app.name);
            const hasModes = Array.isArray(app.modes) && app.modes.length > 1;
            const modeMin = hasModes ? Math.min(...app.modes!.map((m) => m.watts)) : app.signatureWatts;
            const modeMax = hasModes ? Math.max(...app.modes!.map((m) => m.watts)) : app.signatureWatts;
            const lockedMinimum = mode === "multi" && isSelected && selectedIds.length <= minMultiSelected;

            return (
              <button
                key={app.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                disabled={lockedMinimum}
                onClick={() => {
                  onToggleOrSelect(app.id);
                  if (mode === "single") {
                    onClose();
                  }
                }}
                className={`analysis-popover-item ${isSelected ? "is-selected" : ""} ${
                  lockedMinimum ? "opacity-75 cursor-not-allowed" : ""
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span className="shrink-0 text-sky-600 dark:text-sky-400">
                    {getApplianceIcon(app.name, 15, "", app.category)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <span className="font-sans font-semibold text-[13px] leading-snug text-[var(--text-heading)] break-words [overflow-wrap:anywhere] line-clamp-2">
                      {app.name}
                    </span>
                    <span className="truncate block text-xs font-mono text-[var(--text-muted)] mt-0.5">
                      {hasModes
                        ? `${app.modes!.length} modes · ${Math.round(modeMin)}–${Math.round(modeMax)} W`
                        : `${formatCategoryLabel(cat)} · ${(app.dailyHours ?? 4).toFixed(1).replace(/\.0$/, "")}h/day`}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 text-right tabular-nums">
                  <span className="text-xs font-mono font-bold text-[var(--text-heading)]">
                    {formatWatts(app.signatureWatts)}
                  </span>
                  {isSelected && (
                    <CheckIcon size={14} className="text-sky-600 dark:text-sky-400 shrink-0" />
                  )}
                </div>
              </button>
            );
          })
        )}
      </div>
      {footerSlot && (
        <div className="border-t border-[var(--border)] bg-[var(--surface-sunken)]/70">
          {footerSlot}
        </div>
      )}
    </div>
  );

  const content = (
    <>
      {isMobileSheet && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-xs z-[9990] transition-opacity animate-fade-in"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      {popoverNode}
    </>
  );

  if (typeof document !== "undefined") {
    return createPortal(content, document.body);
  }
  return content;
};
