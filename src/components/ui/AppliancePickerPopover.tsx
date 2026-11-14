"use client";

import React, { useState, useMemo, useEffect, useRef, useLayoutEffect } from "react";
import type { ApplianceRecord } from "@/types";
import { getApplianceCategory } from "@/lib/applianceCombos";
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
  triggerRef?: React.RefObject<HTMLElement | null>;
  minMultiSelected?: number;
  ariaLabel?: string;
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
  triggerRef,
  minMultiSelected = 1,
  ariaLabel
}) => {
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<string>("All");
  const [openUpward, setOpenUpward] = useState(false);
  const [resolvedAlign, setResolvedAlign] = useState<"left" | "right">(align);
  const [listMaxHeight, setListMaxHeight] = useState<number>(280);
  const popoverRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) {
      setQuery("");
      setActiveCategory("All");
      return;
    }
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
      const vh = window.innerHeight || 720;
      const vw = window.innerWidth || 390;
      const popoverW = Math.min(372, vw - 24);
      if (align === "right" && rect.right < popoverW && vw - rect.left >= popoverW) {
        setResolvedAlign("left");
      } else if (align === "left" && vw - rect.left < popoverW && rect.right >= popoverW) {
        setResolvedAlign("right");
      } else {
        setResolvedAlign(align);
      }
      const spaceBelow = vh - rect.bottom - 16;
      const spaceAbove = rect.top - 16;
      const shouldFlip = spaceBelow < 240 && spaceAbove > spaceBelow;
      setOpenUpward(shouldFlip);
      const availableSpace = shouldFlip ? spaceAbove : spaceBelow;
      // Reserve ~130px for gradient header + search bar + category pills
      setListMaxHeight(Math.max(150, Math.min(300, Math.floor(availableSpace - 135))));
    };

    updatePlacement();
    window.addEventListener("resize", updatePlacement);
    return () => window.removeEventListener("resize", updatePlacement);
  }, [isOpen, triggerRef, align]);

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
      if (String(Math.round(app.signatureWatts)).includes(q)) return true;
      if (app.modes?.some((m) => m.name.toLowerCase().includes(q))) return true;
      return false;
    });
  }, [appliances, query, activeCategory]);

  if (!isOpen) return null;

  const selectedSet = new Set(selectedIds);
  const showSearch = appliances.length >= 3 || Boolean(query.trim());

  return (
    <div
      ref={popoverRef}
      role="listbox"
      aria-multiselectable={mode === "multi" ? "true" : undefined}
      aria-label={ariaLabel || title}
      className={`analysis-popover ${
        resolvedAlign === "right" ? "right-0 left-auto" : "left-0 right-auto"
      } ${openUpward ? "bottom-full top-auto mb-2 mt-0" : "top-full bottom-auto mt-2 mb-0"}`}
    >
      {topOption && (
        <div className="p-2 border-b border-[var(--border)] bg-gradient-to-r from-sky-500/8 via-slate-50/90 to-emerald-500/8 dark:from-sky-500/12 dark:via-slate-800/85 dark:to-emerald-500/10">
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

      <div className="analysis-popover-header flex-col items-stretch gap-2">
        <div className="w-full flex items-center justify-between gap-2">
          <span className="text-xs font-mono uppercase tracking-wider font-bold text-[var(--text-heading)] truncate">
            {title}
            {query.trim() || activeCategory !== "All"
              ? ` (${filteredAppliances.length}/${appliances.length})`
              : ` (${appliances.length})`}
          </span>
          {headerAction ? (
            <button
              type="button"
              onClick={headerAction.onClick}
              className="text-xs font-mono text-sky-600 dark:text-sky-400 hover:underline font-bold shrink-0"
            >
              {headerAction.label}
            </button>
          ) : trailingLabel ? (
            <span className="text-xs font-mono font-bold text-[var(--text-muted)] shrink-0">
              {trailingLabel}
            </span>
          ) : null}
        </div>

        {subtitle && (
          <p className="text-xs text-[var(--text-muted)] leading-snug">
            {subtitle}
          </p>
        )}

        {showSearch && (
          <search className="relative flex items-center">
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
              className="analysis-popover-search w-full pl-8 pr-8 rounded-lg border border-[var(--border)] bg-[var(--surface-card)] text-[var(--text-heading)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  searchInputRef.current?.focus();
                }}
                aria-label="Clear search"
                className="absolute right-2 p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)]"
              >
                <XIcon size={13} />
              </button>
            )}
          </search>
        )}

        {categories.length > 0 && appliances.length >= 6 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            {categories.map((cat) => {
              const active = activeCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`px-2.5 py-1 rounded-full text-xs font-mono font-semibold whitespace-nowrap border transition-colors ${
                    active
                      ? "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/45"
                      : "bg-[var(--surface-card)] text-[var(--text-muted)] border-[var(--border)] hover:text-[var(--text-heading)]"
                  }`}
                >
                  {cat}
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
              className="text-xs font-mono font-bold text-sky-600 dark:text-sky-400 hover:underline"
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
                    <span className="truncate block font-sans font-semibold text-[13px] text-[var(--text-heading)]">
                      {app.name}
                    </span>
                    <span className="truncate block text-xs font-mono text-[var(--text-muted)]">
                      {hasModes
                        ? `${app.modes!.length} modes · ${Math.round(modeMin)}–${Math.round(modeMax)} W`
                        : `${cat} · ${(app.dailyHours ?? 4).toFixed(1).replace(/\.0$/, "")}h/day`}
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
    </div>
  );
};
