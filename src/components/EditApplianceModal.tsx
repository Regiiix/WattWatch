"use client";

import React, { useState, useEffect } from "react";
import type { ApplianceRecord } from "@/types";
import type { ApplianceCategory } from "@/lib/applianceCombos";
import { getApplianceCategory } from "@/lib/applianceCombos";
import {
  XIcon,
  CheckIcon,
  MinusIcon,
  PlusIcon,
  LaptopIcon,
  SmartphoneIcon,
  FanIcon,
  AcIcon,
  FridgeIcon,
  CookerIcon,
  TvIcon,
  KettleIcon,
  ZapIcon
} from "@/components/ui/icons";

export interface EditApplianceModalProps {
  isOpen: boolean;
  appliance: ApplianceRecord | null;
  onClose: () => void;
  onSave: (updated: ApplianceRecord) => void;
}

interface CategoryOption {
  id: ApplianceCategory;
  name: string;
  badge: string;
  desc: string;
  icon: React.ReactElement;
}

const CATEGORY_OPTIONS: CategoryOption[] = [
  {
    id: "computing",
    name: "Laptop & Computing",
    badge: "Laptop",
    desc: "Laptops, notebooks, chargers, PCs & monitors",
    icon: <LaptopIcon size={18} />
  },
  {
    id: "charger",
    name: "Phone & Charger",
    badge: "Phone",
    desc: "Smartphones, tablets, fast chargers & power banks",
    icon: <SmartphoneIcon size={18} />
  },
  {
    id: "fan",
    name: "Electric Fan",
    badge: "Fan",
    desc: "Stand fan, desk fan, clip fan & wall fan",
    icon: <FanIcon size={18} />
  },
  {
    id: "ac",
    name: "Air Conditioner",
    badge: "Aircon",
    desc: "Window type, split inverter & room coolers",
    icon: <AcIcon size={18} />
  },
  {
    id: "refrigerator",
    name: "Refrigerator / Ref",
    badge: "Fridge",
    desc: "Dorm mini-fridge, 2-door ref & chest freezers",
    icon: <FridgeIcon size={18} />
  },
  {
    id: "cooking_thermal",
    name: "Cooking & Heating",
    badge: "Cooking",
    desc: "Rice cooker, kettle, microwave, air fryer & induction",
    icon: <CookerIcon size={18} />
  },
  {
    id: "tv_media",
    name: "TV & Entertainment",
    badge: "TV/Media",
    desc: "Smart TV, PlayStation, Xbox, speakers & monitors",
    icon: <TvIcon size={18} />
  },
  {
    id: "laundry",
    name: "Laundry & Ironing",
    badge: "Iron / Wash",
    desc: "Plantsa (flat iron), washing machine & spinner",
    icon: <KettleIcon size={18} />
  },
  {
    id: "general",
    name: "General Electronics",
    badge: "General",
    desc: "Wi-Fi router, LED study lamp & other devices",
    icon: <ZapIcon size={18} />
  }
];

export const EditApplianceModal: React.FC<EditApplianceModalProps> = ({
  isOpen,
  appliance,
  onClose,
  onSave
}) => {
  const [name, setName] = useState("");
  const [category, setCategory] = useState<ApplianceCategory>("general");
  const [watts, setWatts] = useState<string>("0");
  const [hours, setHours] = useState<number>(4);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (appliance) {
      setName(appliance.name || "");
      const detectedCat = (appliance.category as ApplianceCategory) || getApplianceCategory(appliance.name);
      setCategory(detectedCat);
      setWatts(String(appliance.signatureWatts || 0));
      setHours(appliance.dailyHours ?? 4);
      setError(null);
    }
  }, [appliance, isOpen]);

  // Handle ESC key to dismiss
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !appliance) return null;

  const handleStepHours = (delta: number) => {
    const next = Math.min(24, Math.max(0.1, parseFloat((hours + delta).toFixed(1))));
    setHours(next);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError("Appliance name cannot be empty.");
      return;
    }

    const parsedWatts = parseFloat(watts);
    if (Number.isNaN(parsedWatts) || parsedWatts <= 0) {
      setError("Please enter a valid power rating in Watts.");
      return;
    }

    const updatedRecord: ApplianceRecord = {
      ...appliance,
      name: cleanName,
      category,
      signatureWatts: parseFloat(parsedWatts.toFixed(1)),
      dailyHours: Math.min(24, Math.max(0.1, parseFloat(hours.toFixed(1))))
    };

    onSave(updatedRecord);
    onClose();
  };

  const selectedCategoryMeta = CATEGORY_OPTIONS.find((c) => c.id === category) || CATEGORY_OPTIONS[0];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-appliance-title"
      data-testid="appliance-edit-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg bg-[var(--surface)] border border-[var(--border)] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-scale-up">
        {/* Modal Header */}
        <div className="p-4 sm:p-5 border-b border-[var(--border)] flex items-center justify-between bg-[var(--bg-subtle)]">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center border border-sky-500/30 shrink-0">
              {selectedCategoryMeta.icon}
            </span>
            <div>
              <h2 id="edit-appliance-title" className="text-base font-bold text-[var(--text-heading)] leading-snug">
                Edit Appliance Profile
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Update name, category type, power rating, and daily runtime
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)] transition-colors"
            title="Close modal (Esc)"
            aria-label="Close modal"
          >
            <XIcon size={18} />
          </button>
        </div>

        {/* Modal Body Form */}
        <form onSubmit={handleSave} className="p-4 sm:p-5 overflow-y-auto space-y-4">
          {error && (
            <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs font-semibold text-red-600 dark:text-red-400">
              {error}
            </div>
          )}

          {/* 1. Appliance Name Input */}
          <div>
            <label htmlFor="edit-app-name" className="block text-xs font-mono uppercase font-bold text-[var(--text-muted)] mb-1.5">
              Appliance Name
            </label>
            <input
              id="edit-app-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              placeholder="e.g. Asus Vivobook Laptop or Tough Mama Stand Fan"
              className="form-input text-xs sm:text-sm font-sans w-full px-3 py-2 rounded-lg bg-[var(--surface)] font-medium text-[var(--text-heading)] border border-[var(--border)] focus:border-sky-500 transition-colors"
              autoFocus
            />
          </div>

          {/* 2. Visual Category Selector */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-mono uppercase font-bold text-[var(--text-muted)]">
                Category &amp; Saving Tips Icon
              </label>
              <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                Active: {selectedCategoryMeta.badge}
              </span>
            </div>
            <p className="text-[11px] text-[var(--text-muted)] mb-2">
              Choosing the right category tailors energy-saving recommendations and displays the correct icon.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1">
              {CATEGORY_OPTIONS.map((cat) => {
                const isSelected = category === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.id)}
                    className={`p-2.5 rounded-xl border text-left flex flex-col justify-between transition-all select-none ${
                      isSelected
                        ? "bg-sky-500/15 border-sky-500 text-sky-700 dark:text-sky-300 ring-2 ring-sky-500/20"
                        : "bg-[var(--surface)] border-[var(--border)] text-[var(--text-muted)] hover:border-sky-400 hover:bg-[var(--surface-hover)]"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className={`shrink-0 ${isSelected ? "text-sky-600 dark:text-sky-400" : "text-slate-500 dark:text-slate-400"}`}>
                        {cat.icon}
                      </span>
                      {isSelected && (
                        <CheckIcon size={14} className="text-sky-600 dark:text-sky-400" />
                      )}
                    </div>
                    <div>
                      <span className="text-xs font-bold font-sans block text-[var(--text-heading)] leading-tight">
                        {cat.name}
                      </span>
                      <span className="text-[10px] text-[var(--text-muted)] block mt-0.5 line-clamp-1 leading-normal">
                        {cat.desc}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Power Rating & Daily Hours Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            {/* Net Power Rating (Watts) */}
            <div className="p-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)]">
              <label htmlFor="edit-app-watts" className="block text-xs font-mono uppercase font-bold text-[var(--text-muted)] mb-1">
                Rated Power (Watts)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="edit-app-watts"
                  type="number"
                  step="0.1"
                  min="0.1"
                  max="10000"
                  value={watts}
                  onChange={(e) => setWatts(e.target.value)}
                  className="w-full form-input text-sm font-mono font-bold px-2.5 py-1.5 rounded-lg bg-[var(--surface)] text-[var(--text-heading)] border border-[var(--border)] focus:border-sky-500"
                />
                <span className="text-xs font-mono font-bold text-[var(--text-muted)]">
                  W
                </span>
              </div>
              <span className="text-[10px] text-[var(--text-muted)] block mt-1">
                Calibrated net wattage draw
              </span>
            </div>

            {/* Daily Usage Hours Stepper */}
            <div className="p-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)]">
              <label className="block text-xs font-mono uppercase font-bold text-[var(--text-muted)] mb-1">
                Daily Operating Hours
              </label>
              <div className="flex items-center gap-2">
                <div className="daily-hours-stepper h-9 inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-hover)] focus-within:border-sky-500 transition-all shadow-sm overflow-hidden">
                  <button
                    type="button"
                    onClick={() => handleStepHours(-0.5)}
                    disabled={hours <= 0.5}
                    title="Decrease daily hours by 0.5h"
                    className="w-8 h-full flex items-center justify-center text-[var(--text-muted)] hover:text-sky-500 hover:bg-[var(--surface-hover)] disabled:opacity-25 transition-colors select-none"
                  >
                    <MinusIcon size={12} className="stroke-[2.5]" />
                  </button>
                  <div className="h-4 w-px bg-[var(--border)] shrink-0" />
                  <input
                    type="number"
                    min="0.1"
                    max="24"
                    step="0.5"
                    value={hours}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (!Number.isNaN(val)) setHours(Math.min(24, Math.max(0.1, val)));
                    }}
                    className="daily-hours-input w-12 h-full bg-transparent text-xs font-mono font-bold text-center text-[var(--text-heading)] border-0 outline-none p-0 m-0"
                    style={{ border: "none", outline: "none", boxShadow: "none", background: "transparent", backgroundColor: "transparent" }}
                  />
                  <div className="h-4 w-px bg-[var(--border)] shrink-0" />
                  <button
                    type="button"
                    onClick={() => handleStepHours(0.5)}
                    disabled={hours >= 24}
                    title="Increase daily hours by 0.5h"
                    className="w-8 h-full flex items-center justify-center text-[var(--text-muted)] hover:text-sky-500 hover:bg-[var(--surface-hover)] disabled:opacity-25 transition-colors select-none"
                  >
                    <PlusIcon size={12} className="stroke-[2.5]" />
                  </button>
                </div>
                <span className="text-xs font-mono text-[var(--text-muted)] whitespace-nowrap">
                  hrs / day
                </span>
              </div>
              <span className="text-[10px] text-[var(--text-muted)] block mt-1">
                Used to project monthly cost
              </span>
            </div>
          </div>

          {/* Modal Footer Actions */}
          <div className="pt-3 border-t border-[var(--border)] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-vercel-secondary text-xs font-mono px-3 py-2 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-vercel-primary text-xs font-mono px-4 py-2 rounded-lg font-bold inline-flex items-center gap-1.5 shadow-sm"
            >
              <CheckIcon size={14} />
              <span>Save Changes</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
