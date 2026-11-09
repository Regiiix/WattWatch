"use client";

import React, { useState, useMemo, useEffect, useRef } from "react";
import {
  APPLIANCE_TESTING_GUIDES,
  type ApplianceTestingGuide
} from "@/lib/applianceTestingGuide";
import {
  XIcon,
  SearchIcon,
  CheckIcon,
  LightbulbIcon,
  SlidersIcon,
  ZapIcon,
  AlertTriangleIcon,
  getApplianceIcon
} from "@/components/ui/icons";

interface ApplianceTestingGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectAppliance: (guide: ApplianceTestingGuide) => void;
  currentApplianceName?: string;
}

const CATEGORIES = [
  { id: "all", label: "All Appliances" },
  { id: "cooking", label: "Kitchen & Cooking" },
  { id: "cooling", label: "Cooling & Climate" },
  { id: "laundry", label: "Laundry & Ironing" },
  { id: "entertainment", label: "TV & Entertainment" },
  { id: "computing", label: "Computers & Chargers" },
  { id: "general", label: "General & Dorm" }
];

export const ApplianceTestingGuideModal: React.FC<ApplianceTestingGuideModalProps> = ({
  isOpen,
  onClose,
  onSelectAppliance,
  currentApplianceName = ""
}) => {
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const backdropMouseDownRef = useRef(false);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  // Auto-expand card if current appliance matches
  useEffect(() => {
    if (isOpen && currentApplianceName) {
      const match = APPLIANCE_TESTING_GUIDES.find(
        (g) =>
          g.name.toLowerCase().includes(currentApplianceName.toLowerCase()) ||
          currentApplianceName.toLowerCase().includes(g.name.toLowerCase())
      );
      if (match) {
        setExpandedId(match.id);
      }
    }
  }, [isOpen, currentApplianceName]);

  const filteredGuides = useMemo(() => {
    return APPLIANCE_TESTING_GUIDES.filter((guide) => {
      const matchesCategory =
        selectedCategory === "all" ||
        guide.category === selectedCategory ||
        (selectedCategory === "general" && !["cooking", "cooling", "laundry", "entertainment", "computing"].includes(guide.category));

      const query = search.trim().toLowerCase();
      const matchesSearch =
        !query ||
        guide.name.toLowerCase().includes(query) ||
        guide.recommendedSetting.toLowerCase().includes(query) ||
        guide.shortTip.toLowerCase().includes(query) ||
        guide.aliases.some((a) => a.includes(query));

      return matchesCategory && matchesSearch;
    });
  }, [selectedCategory, search]);

  if (!isOpen) return null;

  return (
    <div
      className="dialog-backdrop modal-backdrop fixed inset-0 z-[1100] flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="appliance-guide-title"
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
        className="dialog-box modal-content max-w-2xl w-full max-h-[90vh] flex flex-col bg-[var(--surface-card)] border border-[var(--border)] rounded-2xl shadow-2xl overflow-hidden animate-dialog-enter"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)] bg-[var(--surface)] shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-500 border border-amber-500/30 flex items-center justify-center shrink-0">
              <LightbulbIcon size={18} />
            </div>
            <div>
              <h2 id="appliance-guide-title" className="text-base font-bold text-[var(--text-heading)]">
                Appliance Testing Guide
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Recommended switch, button, and thermostat positions for accurate calibration
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)] transition-colors"
            aria-label="Close guide"
          >
            <XIcon size={18} />
          </button>
        </div>

        {/* Search & Category Filter Bar */}
        <div className="p-4 border-b border-[var(--border)] bg-[var(--surface-sunken)]/50 space-y-3 shrink-0">
          {/* Search Input */}
          <div className="relative">
            <SearchIcon size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search appliance (e.g. Rice Cooker, Aircon, Fan, Washing Machine, TV)..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="form-input text-xs sm:text-sm pl-9 pr-8 py-2 w-full bg-[var(--surface)] border-[var(--border)] focus:border-sky-500 rounded-xl"
              autoFocus
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[var(--text-heading)] p-1 text-xs"
                aria-label="Clear search"
              >
                <XIcon size={13} />
              </button>
            )}
          </div>

          {/* Category Chips Scroll */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            {CATEGORIES.map((cat) => {
              const isActive = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`text-xs px-2.5 py-1 rounded-lg font-medium whitespace-nowrap transition-all border ${
                    isActive
                      ? "bg-sky-500 text-white border-sky-600 shadow-sm"
                      : "bg-[var(--surface)] text-slate-600 dark:text-slate-300 border-[var(--border)] hover:border-[var(--border-hover)] hover:text-[var(--text-heading)]"
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Appliance List Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-3 custom-scrollbar">
          {filteredGuides.length > 0 ? (
            filteredGuides.map((guide) => {
              const isExpanded = expandedId === guide.id;
              return (
                <div
                  key={guide.id}
                  className={`p-3.5 sm:p-4 rounded-xl border transition-all ${
                    isExpanded
                      ? "bg-[var(--surface)] border-sky-500/50 shadow-md ring-1 ring-sky-500/20"
                      : "bg-[var(--surface)] border-[var(--border)] hover:border-[var(--border-hover)]"
                  }`}
                >
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border)] flex items-center justify-center shrink-0 text-sky-600 dark:text-sky-400 mt-0.5">
                        {getApplianceIcon(guide.name, 18, "", guide.category)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm font-bold text-[var(--text-heading)]">
                            {guide.name}
                          </h3>
                          <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded-md bg-[var(--surface-sunken)] text-slate-600 dark:text-slate-300 border border-[var(--border)] font-semibold">
                            {guide.categoryLabel}
                          </span>
                          {guide.isMultiModeRecommended && (
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 font-semibold inline-flex items-center gap-1">
                              <SlidersIcon size={10} />
                              <span>Multi-Mode Recommended</span>
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                          {guide.shortTip}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        onSelectAppliance(guide);
                        onClose();
                      }}
                      className="btn-vercel-primary text-xs px-3 py-1.5 font-semibold shrink-0 shadow-sm inline-flex items-center gap-1.5"
                      title={`Apply ${guide.name} settings to calibration wizard`}
                    >
                      <CheckIcon size={12} />
                      <span className="hidden sm:inline">Use This Setting</span>
                      <span className="sm:hidden">Select</span>
                    </button>
                  </div>

                  {/* Recommended Setting Highlight Pill Box */}
                  <div className="mt-3 p-2.5 rounded-lg bg-sky-500/10 border border-sky-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-sky-500/20 text-sky-700 dark:text-sky-300 border border-sky-500/30 shrink-0">
                        Test State
                      </span>
                      <strong className="text-slate-800 dark:text-slate-100 font-semibold">
                        {guide.recommendedSetting}
                      </strong>
                    </div>
                    <span className="font-mono text-xs font-bold text-sky-600 dark:text-sky-400 shrink-0">
                      Expected: {guide.expectedWattsRange}
                    </span>
                  </div>

                  {/* Expand / Details Toggle */}
                  <div className="mt-2.5 pt-2 border-t border-[var(--border)] flex items-center justify-between text-xs">
                    <span className="text-slate-500 text-[11px] font-mono">
                      Suggested daily use: <strong>{guide.defaultHours} hrs/day</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : guide.id)}
                      className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                    >
                      {isExpanded ? "Hide testing steps ▲" : "View testing steps & pitfalls ▼"}
                    </button>
                  </div>

                  {/* Expanded Testing Steps & Pitfall Warning */}
                  {isExpanded && (
                    <div className="mt-3 pt-3 border-t border-[var(--border)] space-y-2.5 text-xs animate-fade-in">
                      <div className="space-y-1.5">
                        <span className="font-bold text-[var(--text-heading)] block">
                          Step-by-step instructions:
                        </span>
                        <ol className="list-decimal list-inside space-y-1 text-slate-700 dark:text-slate-300 leading-relaxed pl-1">
                          {guide.stepByStep.map((step, idx) => (
                            <li key={idx} className="pl-1">
                              <span>{step}</span>
                            </li>
                          ))}
                        </ol>
                      </div>

                      {/* Pitfall Warning Box */}
                      <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-800 dark:text-amber-200 flex items-start gap-2 leading-relaxed">
                        <AlertTriangleIcon size={14} className="text-amber-500 shrink-0 mt-0.5" />
                        <div>
                          <strong className="font-semibold">Common Mistake: </strong>
                          <span>{guide.pitfallWarning}</span>
                        </div>
                      </div>

                      {/* Multi-mode Advice if available */}
                      {guide.multiModeDetails && (
                        <div className="p-2.5 rounded-lg bg-[var(--surface-sunken)] border border-[var(--border)] text-slate-700 dark:text-slate-300 space-y-1 font-mono text-[11px]">
                          <div className="flex items-center gap-1.5 text-sky-600 dark:text-sky-400 font-bold">
                            <SlidersIcon size={12} />
                            <span>Recommended 2-Stage Profiles:</span>
                          </div>
                          <div className="grid grid-cols-2 gap-2 text-slate-800 dark:text-slate-200">
                            <div>Mode 1: <strong>{guide.multiModeDetails.mode1} (~{guide.multiModeDetails.w1}W)</strong></div>
                            <div>Mode 2: <strong>{guide.multiModeDetails.mode2} (~{guide.multiModeDetails.w2}W)</strong></div>
                          </div>
                          <p className="text-[11px] text-slate-500 font-sans pt-1">
                            {guide.multiModeDetails.tip}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          ) : (
            <div className="p-8 text-center text-slate-500 font-sans space-y-2">
              <ZapIcon size={24} className="mx-auto text-slate-400" />
              <p className="font-medium text-[var(--text-heading)]">No appliance guide found for &quot;{search}&quot;</p>
              <p className="text-xs">
                Try searching for general terms like &quot;Cooker&quot;, &quot;Fan&quot;, &quot;Aircon&quot;, &quot;Heater&quot;, or browse all categories.
              </p>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3 border-t border-[var(--border)] bg-[var(--surface)] flex items-center justify-between text-xs text-slate-500 shrink-0">
          <span>Click &quot;Use This Setting&quot; to auto-fill the test wizard.</span>
          <button
            type="button"
            onClick={onClose}
            className="btn-vercel-secondary text-xs px-3.5 py-1.5 font-medium"
          >
            Close Guide
          </button>
        </div>
      </div>
    </div>
  );
};
