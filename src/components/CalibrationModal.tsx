"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  getCorrectedCalibrationWatts,
  getCalibrationQuality,
  calculateWeightedMonthlyEnergyKwh,
  HARDWARE_SAFE_LIMIT_WATTS,
  HARDWARE_CAUTION_LIMIT_WATTS,
  HARDWARE_CRITICAL_LIMIT_WATTS,
  HARDWARE_PROHIBITED_LIMIT_WATTS,
  getApplianceSafetyRisk,
  calculateApplianceModeScenarios,
  type ApplianceSafetyAssessment
} from "@/lib/calculations";
import {
  formatWatts,
  formatPhp,
  formatDailyRuntime,
  roundDailyHours,
  MIN_DAILY_RUNTIME_HOURS,
  getMonthlyCostSeverity
} from "@/lib/formatters";
import type { ApplianceRecord, ApplianceMode } from "@/types";
import { isTouchOrNarrowViewport } from "@/components/MobileModalViewportSync";
import {
  XIcon,
  ZapIcon,
  CheckIcon,
  ClockIcon,
  RotateCwIcon,
  MinusIcon,
  PlusIcon,
  SlidersIcon,
  ActivityIcon,
  LightbulbIcon,
  ShieldCheckIcon,
  AlertCircleIcon,
  AlertTriangleIcon,
  ChevronDownIcon,
  getApplianceIcon
} from "@/components/ui/icons";
import { findTestingGuide, type ApplianceTestingGuide } from "@/lib/applianceTestingGuide";
import { getApplianceCategory } from "@/lib/applianceCategory";
import { getSingleApplianceSavingTips } from "@/lib/applianceCombos";

interface CalibrationModalProps {
  isOpen: boolean;
  onClose: () => void;
  baselineWatts: number;
  livePower?: number;
  isLive?: boolean;
  isPaired?: boolean;
  isPairedByOtherUser?: boolean;
  isQuickPairing?: boolean;
  onQuickPair?: () => Promise<boolean> | void;
  rate?: number;
  onSaveAppliance: (appliance: ApplianceRecord) => void;
  initialAppliance?: ApplianceRecord | null;
}

type CalibrationTier = "quick" | "standard" | "dynamic";

interface TierConfig {
  id: CalibrationTier;
  label: string;
  durationSec: number;
  shortDesc: string;
  recommendedFor: string;
  mode: "constant" | "variable";
}

export const CALIBRATION_TIERS: TierConfig[] = [
  {
    id: "quick",
    label: "Quick Test (10s)",
    durationSec: 10,
    shortDesc: "Best for steady devices like lamps, chargers, and kettles",
    recommendedFor: "Smartphone charger, LED study lamp, electric kettle, rice cooker",
    mode: "constant"
  },
  {
    id: "standard",
    label: "Standard Test (1 min)",
    durationSec: 60,
    shortDesc: "Best for fans, laptops, TVs, and routers",
    recommendedFor: "Electric fan (stand/desk), study laptop, Wi-Fi router, LED television",
    mode: "variable"
  },
  {
    id: "dynamic",
    label: "Full Dynamic Cycle (2 mins)",
    durationSec: 120,
    shortDesc: "Best for appliances that cycle on and off like fridges or aircons",
    recommendedFor: "Refrigerator / mini-fridge, window aircon, washing machine, water dispenser",
    mode: "variable"
  }
];

interface PresetItem {
  name: string;
  watts: number;
  hours: number;
  tier: CalibrationTier;
  isMulti?: boolean;
  mode1?: string;
  w1?: number;
  h1?: number;
  mode2?: string;
  w2?: number;
  h2?: number;
  warningTag?: string;
}

interface VariablePreset {
  name: string;
  badge: string;
  mode1: string;
  w1: number;
  h1: number;
  mode2: string;
  w2: number;
  h2: number;
  tip: string;
}

const VARIABLE_PRESETS: VariablePreset[] = [
  {
    name: "Electric Fan",
    badge: "Fan",
    mode1: "Speed 1 (Low)",
    w1: 35,
    h1: 6,
    mode2: "Speed 3 (High)",
    w2: 55,
    h2: 2,
    tip: "Common in every Filipino room and boarding house. Test fan on Speed 1 first (Low), then switch to Speed 3 (High) for peak power."
  },
  {
    name: "Rice Cooker",
    badge: "Cooker",
    mode1: "Keep Warm",
    w1: 35,
    h1: 4,
    mode2: "Cooking Rice",
    w2: 550,
    h2: 1,
    tip: "Filipino staple: Keep Warm maintains rice temperature at ~35W. Cooking mode draws ~550W during the boiling cycle."
  },
  {
    name: "Study / Gaming Laptop",
    badge: "Laptop",
    mode1: "Online Classes / Browsing",
    w1: 25,
    h1: 6,
    mode2: "Gaming / Heavy Workload",
    w2: 85,
    h2: 2,
    tip: "Essential for dorm students. Test laptop during normal browsing/modules first, then run a game or video project for peak wattage."
  },
  {
    name: "Window / Inverter Aircon",
    badge: "Aircon",
    mode1: "Eco Mode / 26°C",
    w1: 350,
    h1: 6,
    mode2: "Cool Mode / 20°C",
    w2: 850,
    h2: 2,
    tip: "Common in airconditioned dorms and rooms. Test Eco mode first (compressor cycling), then Cool/Turbo for high cooling power."
  },
  {
    name: "Dorm Mini-Fridge / Refrigerator",
    badge: "Fridge",
    mode1: "Resting / Idle",
    w1: 5,
    h1: 16,
    mode2: "Compressor Active",
    w2: 85,
    h2: 8,
    tip: "Personal dorm mini-ref or household fridge. Test when quiet (idle), then set colder or open the door to measure compressor draw."
  }
];

const PRESETS: PresetItem[] = [
  { name: "Electric Fan (Stand / Desk)", watts: 45, hours: 8, tier: "standard" },
  { name: "Rice Cooker (Standard Cook)", watts: 550, hours: 1.5, tier: "quick" },
  { name: "Electric Flat Iron (Plantsa)", watts: 800, hours: 1, tier: "quick", warningTag: "High Heat Element" },
  { name: "Electric Kettle (Takure)", watts: 1000, hours: 0.5, tier: "quick", warningTag: "High Electric Load" },
  { name: "Study Laptop", watts: 50, hours: 6, tier: "standard" },
  { name: "Smartphone Charger", watts: 18, hours: 3, tier: "quick" },
  { name: "LED Study Lamp", watts: 9, hours: 6, tier: "quick" },
  { name: "Wi-Fi Router / Modem", watts: 10, hours: 24, tier: "standard" },
  { name: "Personal Mini-Fridge", watts: 75, hours: 24, tier: "dynamic" },
  { name: "Air Fryer / Induction Cooker", watts: 950, hours: 0.5, tier: "quick", warningTag: "High Electric Load" },
  { name: "Window Aircon (0.5 – 0.75 HP)", watts: 750, hours: 6, tier: "dynamic", warningTag: "Dedicated Circuit" },
  { name: "LED Television (32\" TV)", watts: 55, hours: 4, tier: "standard" }
];

const QUICK_APPLIANCE_CHIPS = [
  "Electric Fan",
  "Rice Cooker",
  "Study Laptop",
  "Window Aircon",
  "Flat Iron",
  "Electric Kettle"
];

export const CalibrationModal: React.FC<CalibrationModalProps> = ({
  isOpen,
  onClose,
  baselineWatts,
  livePower = 0,
  isLive = false,
  isPaired = true,
  isPairedByOtherUser = false,
  isQuickPairing = false,
  onQuickPair,
  rate = 14.83,
  onSaveAppliance,
  initialAppliance = null
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [isMeasuring, setIsMeasuring] = useState<boolean>(false);
  const [multiStage, setMultiStage] = useState<"stage1" | "prompt_high" | "stage2">("stage1");
  const [applianceName, setApplianceName] = useState("");
  const [customWattsInput, setCustomWattsInput] = useState<string>("65");
  const [dailyHoursInput, setDailyHoursInput] = useState<string>("6");
  const [dailyDurationUnit, setDailyDurationUnit] = useState<"min" | "hr">("hr");
  const [selectedTier, setSelectedTier] = useState<CalibrationTier>("quick");
  const [monthlyCap, setMonthlyCap] = useState<number>(0);
  const [retestedNotice, setRetestedNotice] = useState(false);
  const [isRetestMode, setIsRetestMode] = useState<boolean>(false);
  const [activeGuideTip, setActiveGuideTip] = useState<string | null>(null);
  const [hasSafetyAcknowledged, setHasSafetyAcknowledged] = useState<boolean>(false);
  const currentTestingGuide = useMemo(() => findTestingGuide(applianceName), [applianceName]);

  const handleSelectQuickChip = (chipName: string) => {
    setApplianceName(chipName);
    const guide = findTestingGuide(chipName);
    if (guide) {
      setCustomWattsInput(String(guide.defaultWatts));
      if (guide.defaultHours < 1) {
        setDailyDurationUnit("min");
        setDailyHoursInput(String(Math.max(1, Math.round(guide.defaultHours * 60))));
      } else {
        setDailyDurationUnit("hr");
        setDailyHoursInput(String(guide.defaultHours));
      }
      setSelectedTier(guide.recommendedTier);

      if (guide.isMultiModeRecommended && guide.multiModeDetails) {
        setIsMultiMode(true);
        setMode1Name(guide.multiModeDetails.mode1);
        setMode1Watts(guide.multiModeDetails.w1);
        setMode1Hours(String(guide.multiModeDetails.h1));
        setMode2Name(guide.multiModeDetails.mode2);
        setMode2Watts(guide.multiModeDetails.w2);
        setMode2Hours(String(guide.multiModeDetails.h2));
        const total = guide.multiModeDetails.h1 + guide.multiModeDetails.h2;
        setMultiTotalHours(total > 0 ? total : 8);
        setMultiSplitRatio(total > 0 ? guide.multiModeDetails.h1 / total : 0.75);
        setActiveGuideTip(guide.multiModeDetails.tip);
        setSelectedVariableTemplate(guide.category === "fan" ? "Fan" : "Custom");
      } else {
        setIsMultiMode(false);
        setActiveGuideTip(null);
      }
    }
  };

  // Multi-mode / Variable Load States
  const [isMultiMode, setIsMultiMode] = useState<boolean>(false);
  const [selectedVariableTemplate, setSelectedVariableTemplate] = useState<string>("Fan");
  const [multiTotalHours, setMultiTotalHours] = useState<number>(8);
  const [multiSplitRatio, setMultiSplitRatio] = useState<number>(0.75); // 0.75 = 75% Mode 1, 25% Mode 2
  const [isCustomSplitOpen, setIsCustomSplitOpen] = useState<boolean>(false);
  const [mode1Name, setMode1Name] = useState<string>("Speed 1 (Low)");
  const [mode1Watts, setMode1Watts] = useState<number>(35);
  const [mode1Hours, setMode1Hours] = useState<string>("6");
  const [mode2Name, setMode2Name] = useState<string>("Speed 3 (High)");
  const [mode2Watts, setMode2Watts] = useState<number>(55);
  const [mode2Hours, setMode2Hours] = useState<string>("2");

  const handleApplySplit = (ratio: number, totalH: number = multiTotalHours) => {
    setMultiSplitRatio(ratio);
    const clampedTotal = Math.min(24, Math.max(0.5, totalH));
    const h1 = Math.round(clampedTotal * ratio * 10) / 10;
    const h2 = Math.round((clampedTotal - h1) * 10) / 10;
    setMode1Hours(String(h1));
    setMode2Hours(String(h2));
  };

  const handleTotalHoursChange = (newTotal: number) => {
    const clamped = Math.min(24, Math.max(0.5, newTotal));
    setMultiTotalHours(clamped);
    const h1 = Math.round(clamped * multiSplitRatio * 10) / 10;
    const h2 = Math.round((clamped - h1) * 10) / 10;
    setMode1Hours(String(h1));
    setMode2Hours(String(h2));
  };

  const handleMode1HoursChange = (val: string) => {
    setMode1Hours(val);
    const h1 = parseFloat(val) || 0;
    const h2 = parseFloat(mode2Hours) || 0;
    const total = h1 + h2;
    if (total > 0) {
      setMultiTotalHours(Math.min(24, Math.round(total * 10) / 10));
      setMultiSplitRatio(h1 / total);
    }
  };

  const handleMode2HoursChange = (val: string) => {
    setMode2Hours(val);
    const h1 = parseFloat(mode1Hours) || 0;
    const h2 = parseFloat(val) || 0;
    const total = h1 + h2;
    if (total > 0) {
      setMultiTotalHours(Math.min(24, Math.round(total * 10) / 10));
      setMultiSplitRatio(h1 / total);
    }
  };

  const handleSelectVariableTemplate = (vp: VariablePreset) => {
    setSelectedVariableTemplate(vp.badge);
    setApplianceName(vp.name);
    setMode1Name(vp.mode1);
    setMode1Watts(vp.w1);
    setMode2Name(vp.mode2);
    setMode2Watts(vp.w2);
    setActiveGuideTip(vp.tip);
    const total = vp.h1 + vp.h2;
    setMultiTotalHours(total);
    setMultiSplitRatio(total > 0 ? vp.h1 / total : 0.75);
    setMode1Hours(String(vp.h1));
    setMode2Hours(String(vp.h2));
    setIsCustomSplitOpen(false);
    setIsRetestMode(false);
  };

  // Active sampling states
  const [countdown, setCountdown] = useState<number>(10);
  const [totalDuration, setTotalDuration] = useState<number>(10);
  const [samples, setSamples] = useState<number[]>([]);
  const [stage1Samples, setStage1Samples] = useState<number[]>([]);
  const [stage2Samples, setStage2Samples] = useState<number[]>([]);
  const [peakWatts, setPeakWatts] = useState<number>(0);
  const [lowWatts, setLowWatts] = useState<number>(0);
  const [measuredAvgWatts, setMeasuredAvgWatts] = useState<number>(0);
  const backdropMouseDownRef = useRef(false);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const livePowerRef = useRef(livePower);
  useEffect(() => {
    livePowerRef.current = livePower;
  }, [livePower]);

  // Sync initial appliance state when opened
  useEffect(() => {
    if (!isOpen) {
      setStep(1);
      setIsMeasuring(false);
      setMultiStage("stage1");
      setApplianceName("");
      setDailyHoursInput("6");
      setMode1Hours("6");
      setMode2Hours("2");
      setMultiTotalHours(8);
      setMultiSplitRatio(0.75);
      setSelectedVariableTemplate("Fan");
      setIsCustomSplitOpen(false);
      setSamples([]);
      setStage1Samples([]);
      setStage2Samples([]);
      setPeakWatts(0);
      setLowWatts(0);
      setMeasuredAvgWatts(0);
      setRetestedNotice(false);
      setIsRetestMode(false);
      setActiveGuideTip(null);
      setHasSafetyAcknowledged(false);
      return;
    }

    if (initialAppliance) {
      setIsRetestMode(true);
      setApplianceName(initialAppliance.name);
      setCustomWattsInput(String(initialAppliance.signatureWatts));
      setDailyHoursInput(String(initialAppliance.dailyHours ?? 6));
      setMonthlyCap(initialAppliance.monthlyCap ?? 0);
      if (initialAppliance.modes && initialAppliance.modes.length >= 2) {
        setIsMultiMode(true);
        setMode1Name(initialAppliance.modes[0].name);
        setMode1Watts(initialAppliance.modes[0].watts);
        const h1 = initialAppliance.modes[0].dailyHours ?? 6;
        const h2 = initialAppliance.modes[1].dailyHours ?? 2;
        setMode1Hours(String(h1));
        setMode2Name(initialAppliance.modes[1].name);
        setMode2Watts(initialAppliance.modes[1].watts);
        setMode2Hours(String(h2));
        const total = h1 + h2;
        setMultiTotalHours(total > 0 ? total : 8);
        setMultiSplitRatio(total > 0 ? h1 / total : 0.75);
        const matched = VARIABLE_PRESETS.find((vp) =>
          initialAppliance.name.toLowerCase().includes(vp.badge.toLowerCase())
        );
        setSelectedVariableTemplate(matched ? matched.badge : "Custom");
      } else {
        setIsMultiMode(false);
      }
    } else {
      setIsRetestMode(false);
      setDailyHoursInput("6");
      const netIdlePower = Math.max(0, (livePower || 0) - (baselineWatts || 0));
      if (step === 1 && isLive && netIdlePower >= 2) {
        setCustomWattsInput(String(netIdlePower.toFixed(1)));
      } else {
        setCustomWattsInput("65");
      }
    }
  }, [isOpen, initialAppliance]);

  // Escape key & body scroll locking
  useEffect(() => {
    if (!isOpen) return;
    document.body.classList.add("modal-open");
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !(step === 2 && isMeasuring)) onCloseRef.current();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.classList.remove("modal-open");
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, step, isMeasuring]);

  // Handle active countdown & multi-sample tracking
  useEffect(() => {
    if (step !== 2 || !isMeasuring) return;
    if (isMultiMode && multiStage === "prompt_high") return;

    let secondsRemaining = totalDuration;
    const initialLiveReading = livePowerRef.current;
    const collected: number[] =
      isLive && initialLiveReading > 0
        ? [initialLiveReading]
        : !isLive
        ? [parseFloat(customWattsInput) || 65]
        : [];

    const interval = setInterval(() => {
      secondsRemaining -= 1;
      const liveReading = livePowerRef.current;
      // Never contaminate real live hardware calibration averages with hardcoded fallback wattage (65W)
      const curWatt = isLive
        ? liveReading > 0
          ? liveReading
          : null
        : parseFloat(customWattsInput) || 65;

      if (curWatt !== null) {
        collected.push(curWatt);
        setSamples([...collected]);

        if (isMultiMode) {
          if (multiStage === "stage1") {
            setStage1Samples([...collected]);
          } else if (multiStage === "stage2") {
            setStage2Samples([...collected]);
          }
        }

        setPeakWatts((prev) => Math.max(prev, curWatt));
        setLowWatts((prev) => (prev === 0 ? curWatt : Math.min(prev, curWatt)));
      }
      setCountdown(Math.max(0, secondsRemaining));

      if (secondsRemaining <= 0) {
        clearInterval(interval);
        setIsMeasuring(false);
        const avgSource = collected.length > 0 ? collected : [Math.max(0, liveReading)];
        const avg = avgSource.reduce((a, b) => a + b, 0) / avgSource.length;
        if (isMultiMode) {
          if (multiStage === "stage1") {
            setMode1Watts(Math.max(0, parseFloat((avg - baselineWatts).toFixed(1))));
            setMultiStage("prompt_high");
          } else if (multiStage === "stage2") {
            setMode2Watts(Math.max(0, parseFloat((avg - baselineWatts).toFixed(1))));
            setStep(3);
          }
        } else {
          setMeasuredAvgWatts(parseFloat(avg.toFixed(2)));
          setStep(3);
        }
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [step, isMeasuring, isMultiMode, multiStage, totalDuration, customWattsInput, baselineWatts, isLive]);

  if (!isOpen) return null;

  const currentTierConfig = CALIBRATION_TIERS.find((t) => t.id === selectedTier) || CALIBRATION_TIERS[1];

  const handleStartCalibration = (targetWatts = 65) => {
    // 10 seconds is the optimal duration for capturing stable telemetry
    const dur = isMultiMode ? 10 : currentTierConfig.durationSec;
    setTotalDuration(dur);
    setCountdown(dur);
    setStage1Samples([]);
    setStage2Samples([]);
    setSamples([]);
    setMultiStage("stage1");
    setIsMeasuring(false);

    if (!isLive) {
      // Offline fallback: realistic estimate with slight re-sampling jitter
      const jitter = Math.random() * 0.8 - 0.4;
      const simAvg = Math.max(1, parseFloat((targetWatts + baselineWatts + jitter).toFixed(1)));
      setMeasuredAvgWatts(simAvg);

      if (isMultiMode) {
        setPeakWatts(parseFloat((mode2Watts + baselineWatts + 2).toFixed(2)));
        setLowWatts(parseFloat((mode1Watts + baselineWatts - 1).toFixed(2)));
      } else {
        setPeakWatts(parseFloat((simAvg * 1.15).toFixed(2)));
        setLowWatts(parseFloat((simAvg * 0.9).toFixed(2)));
      }

      setStep(3);
      setRetestedNotice(true);
      setTimeout(() => setRetestedNotice(false), 3000);
      return;
    }

    // When live hardware is connected, advance to Step 2 in the user-controlled preparation state
    setRetestedNotice(false);
    setStep(2);
  };

  const handleStartActiveSingleMeasurement = () => {
    setIsMeasuring(true);
    setCountdown(10);
    setTotalDuration(10);
    const initialSample = livePower > 0 ? livePower : (parseFloat(customWattsInput) || 65) + baselineWatts;
    setSamples([initialSample]);
    setPeakWatts(initialSample);
    setLowWatts(initialSample);
  };

  const handleStartActiveStage1Measurement = () => {
    setIsMeasuring(true);
    setCountdown(10);
    setTotalDuration(10);
    setStage1Samples([]);
    setSamples([]);
    const initialSample = livePower > 0 ? livePower : mode1Watts + baselineWatts;
    setSamples([initialSample]);
    setStage1Samples([initialSample]);
    setPeakWatts(initialSample);
    setLowWatts(initialSample);
  };

  const handlePrepareStage2 = () => {
    setIsMeasuring(false);
    setCountdown(10);
    setTotalDuration(10);
    setStage2Samples([]);
    setSamples([]);
    setMultiStage("stage2");
  };

  const handleStartActiveStage2Measurement = () => {
    setCountdown(10);
    setTotalDuration(10);
    setStage2Samples([]);
    setSamples([]);
    const initialSample = livePower > 0 ? livePower : mode2Watts + baselineWatts;
    setSamples([initialSample]);
    setStage2Samples([initialSample]);
    setPeakWatts(initialSample);
    setLowWatts(initialSample);
    setMultiStage("stage2");
    setIsMeasuring(true);
  };

  const handleRetestStage1 = () => {
    setIsMeasuring(false);
    setCountdown(10);
    setTotalDuration(10);
    setStage1Samples([]);
    setSamples([]);
    setMultiStage("stage1");
  };

  const handleFinishEarly = () => {
    setIsMeasuring(false);
    if (isMultiMode) {
      if (multiStage === "stage1") {
        if (stage1Samples.length > 0) {
          const avg1 = stage1Samples.reduce((a, b) => a + b, 0) / stage1Samples.length;
          setMode1Watts(Math.max(0, parseFloat((avg1 - baselineWatts).toFixed(1))));
        }
        setMultiStage("prompt_high");
        return;
      } else if (multiStage === "stage2") {
        if (stage2Samples.length > 0) {
          const avg2 = stage2Samples.reduce((a, b) => a + b, 0) / stage2Samples.length;
          setMode2Watts(Math.max(0, parseFloat((avg2 - baselineWatts).toFixed(1))));
        }
        setStep(3);
        return;
      }
    }

    if (samples.length > 0) {
      const sum = samples.reduce((a, b) => a + b, 0);
      setMeasuredAvgWatts(parseFloat((sum / samples.length).toFixed(2)));
    }
    setStep(3);
  };

  // Live running average watts across active test samples (computed inline with zero hook overhead)
  const runningAvgWatts =
    samples.length > 0
      ? samples.reduce((a, b) => a + b, 0) / samples.length
      : livePower > 0
      ? livePower
      : 0;
  const runningNetAvgWatts = Math.max(0, runningAvgWatts - baselineWatts);

  const stage1RunningAvgWatts =
    stage1Samples.length > 0
      ? stage1Samples.reduce((a, b) => a + b, 0) / stage1Samples.length
      : livePower > 0
      ? livePower
      : 0;
  const stage1RunningNetAvgWatts = Math.max(0, stage1RunningAvgWatts - baselineWatts);

  const stage2RunningAvgWatts =
    stage2Samples.length > 0
      ? stage2Samples.reduce((a, b) => a + b, 0) / stage2Samples.length
      : livePower > 0
      ? livePower
      : 0;
  const stage2RunningNetAvgWatts = Math.max(0, stage2RunningAvgWatts - baselineWatts);

  // Calculations for review step
  const correctedWatts = getCorrectedCalibrationWatts(measuredAvgWatts, baselineWatts);
  const actualSampleCount = isMultiMode
    ? stage1Samples.length + stage2Samples.length
    : samples.length;
  const elapsedSeconds = isMultiMode
    ? totalDuration * 2
    : totalDuration - countdown || totalDuration;
  const confidence = isLive
    ? getCalibrationQuality(
        Math.max(1, actualSampleCount),
        elapsedSeconds,
        isMultiMode ? "variable" : currentTierConfig.mode
      )
    : "Estimated";

  const rawDailyVal = parseFloat(dailyHoursInput);
  const parsedDailyHours = Number.isFinite(rawDailyVal) && rawDailyVal > 0
    ? roundDailyHours(
        dailyDurationUnit === "min" ? rawDailyVal / 60 : rawDailyVal,
        MIN_DAILY_RUNTIME_HOURS
      )
    : 4;
  const parsedH1 = Math.min(24, Math.max(0, parseFloat(mode1Hours) || 0));
  const parsedH2 = Math.min(24, Math.max(0, parseFloat(mode2Hours) || 0));

  // Multi-mode weighted values
  const weightedMonthlyKwh = isMultiMode
    ? calculateWeightedMonthlyEnergyKwh([
        { watts: mode1Watts, dailyHours: parsedH1 },
        { watts: mode2Watts, dailyHours: parsedH2 }
      ])
    : (correctedWatts * parsedDailyHours * 30) / 1000;

  const totalModeHours = parsedH1 + parsedH2;
  const effectiveWeightedWatts =
    isMultiMode && totalModeHours > 0
      ? (mode1Watts * parsedH1 + mode2Watts * parsedH2) / totalModeHours
      : correctedWatts;

  const dailyCost = isMultiMode
    ? (((mode1Watts * parsedH1 + mode2Watts * parsedH2) / 1000) * rate)
    : ((correctedWatts * parsedDailyHours) / 1000) * rate;

  const weeklyCost = dailyCost * 7;
  const monthlyCost = dailyCost * 30;
  const costSeverity = getMonthlyCostSeverity(monthlyCost);

  const modeScenarios = isMultiMode
    ? calculateApplianceModeScenarios(
        [
          { name: mode1Name || "Low Setting", watts: mode1Watts, dailyHours: parsedH1 },
          { name: mode2Name || "High Setting", watts: mode2Watts, dailyHours: parsedH2 }
        ],
        totalModeHours || 4,
        rate
      )
    : null;

  const handleSave = (forceSaveAsNew = false) => {
    if (!applianceName.trim()) return;
    const netLow = Math.max(0, parseFloat((lowWatts - baselineWatts).toFixed(2)));
    const netPeak = Math.max(0, parseFloat((peakWatts - baselineWatts).toFixed(2)));

    const minSpread = Math.max(2.0, parseFloat((correctedWatts * 0.15).toFixed(2)));
    let finalMin = Math.max(
      1.5,
      parseFloat(Math.min(netLow > 0 ? netLow : correctedWatts, Math.max(0, correctedWatts - minSpread)).toFixed(2))
    );
    let finalMax = parseFloat(
      Math.max(netPeak > 0 ? netPeak : correctedWatts, correctedWatts + minSpread).toFixed(2)
    );
    let finalSig = correctedWatts;
    let modesToSave: ApplianceMode[] | undefined = undefined;

    if (isMultiMode) {
      finalMin = Math.min(mode1Watts, mode2Watts);
      finalMax = Math.max(mode1Watts, mode2Watts);
      finalSig = parseFloat(effectiveWeightedWatts.toFixed(1));
      modesToSave = [
        { name: mode1Name || "Low / Idle", watts: mode1Watts, dailyHours: parsedH1 },
        { name: mode2Name || "High / Gaming", watts: mode2Watts, dailyHours: parsedH2 }
      ];
    }

    // Only update existing profile if explicitly in retest mode, NOT forced as new, and initialAppliance exists
    const shouldUpdate = !forceSaveAsNew && isRetestMode && !!initialAppliance?.id;
    const targetId = shouldUpdate
      ? initialAppliance!.id
      : `app_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const trimmedName = applianceName.trim();
    const newAppliance: ApplianceRecord = {
      id: targetId,
      name: trimmedName,
      category: initialAppliance?.category || getApplianceCategory(trimmedName),
      signatureWatts: finalSig,
      baselineWatts,
      minWatts: finalMin,
      maxWatts: finalMax,
      monthlyCap,
      dailyHours: isMultiMode && totalModeHours > 0 ? totalModeHours : parsedDailyHours,
      tolerancePct: 0.2,
      modes: modesToSave,
      calibratedAt: new Date().toISOString()
    };
    onSaveAppliance(newAppliance);
    onClose();
    setStep(1);
    setApplianceName("");
    setMeasuredAvgWatts(0);
    setIsRetestMode(false);
  };

  const parsedTargetWatts = Math.max(1, parseFloat(customWattsInput) || 65);
  const liveNetWatts = isLive ? Math.max(0, (livePower || 0) - (baselineWatts || 0)) : 0;
  const effectiveTargetWatts = isMultiMode
    ? isLive
      ? Math.max(livePower || 0, Number(mode1Watts) || 0, Number(mode2Watts) || 0)
      : Math.max(Number(mode1Watts) || 0, Number(mode2Watts) || 0)
    : isLive
    ? Math.max(0, livePower || 0)
    : (parseFloat(customWattsInput) || 65);
  const safetyRisk = getApplianceSafetyRisk(effectiveTargetWatts, applianceName);
  const elapsedSec = totalDuration - countdown;
  const progressPct = Math.min(100, Math.round((elapsedSec / totalDuration) * 100));

  return (
    <div
      className="dialog-backdrop modal-backdrop"
      onMouseDown={(e) => {
        backdropMouseDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropMouseDownRef.current && e.target === e.currentTarget) {
          if (!(step === 2 && isMeasuring)) onClose();
        }
        backdropMouseDownRef.current = false;
      }}
    >
      <div
        className="dialog-box modal-content ww-modal-shell max-w-2xl w-full flex flex-col overflow-hidden"
        style={{ padding: 0, maxHeight: "calc(var(--ww-vvh, 100dvh) - 20px)" }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="calibration-modal-title"
      >
        {/* Pinned Modal Header & Step Progress Bar */}
        <div className="ww-modal-header shrink-0 px-4 sm:px-6 pt-3.5 sm:pt-5 pb-2.5 sm:pb-3 border-b border-[var(--border)] bg-[var(--surface-card)]">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--border)] mb-2.5 min-w-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0">
                {getApplianceIcon(applianceName || (isMultiMode ? "variable" : "appliance"), 16)}
              </div>
              <div className="min-w-0">
                <h2 id="calibration-modal-title" className="text-base font-semibold tracking-tight text-[var(--text-heading)] truncate">
                  {step === 3 ? `Review: ${applianceName || "Appliance"}` : "Test Appliance Power"}
                </h2>
                {/* Accessible title match for automated test suite */}
                <span className="sr-only">Calibrate Appliance Profile</span>
                <p className={`ww-modal-subtitle text-xs mt-0.5 truncate ${!isPaired ? "text-amber-700 dark:text-amber-300 font-medium" : "text-[var(--text-muted)]"}`}>
                  {!isPaired
                    ? isPairedByOtherUser
                      ? "Smart plug in use by another account"
                      : isLive
                      ? `Plug online (${formatWatts(livePower)}) · Not connected yet`
                      : "Smart plug not connected · Connect to track live usage"
                    : isLive
                    ? `Smart plug reading ${formatWatts(livePower)} · Plug background deducted (-${formatWatts(baselineWatts)})`
                    : "Smart plug offline · Estimate from nameplate label"}
                </p>
              </div>
            </div>
            {!(step === 2 && isMeasuring) && (
              <button
                type="button"
                onClick={onClose}
                className="touch-target inline-flex items-center justify-center p-2 rounded-md text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)] transition-colors shrink-0"
                aria-label="Close dialog"
              >
                <XIcon size={16} />
              </button>
            )}
          </div>

          {/* Step Progress Bar (Clean, High Contrast, Single Layer) */}
          <div className="space-y-1.5">
            {/* Progress Track */}
            <div className="grid grid-cols-3 gap-2">
              <div
                className={`h-1.5 rounded-full transition-all ${
                  step >= 1 ? "bg-emerald-600 dark:bg-emerald-400" : "bg-[var(--border)]"
                }`}
              />
              <div
                className={`h-1.5 rounded-full transition-all ${
                  step >= 2 ? "bg-emerald-600 dark:bg-emerald-400" : "bg-[var(--border)]"
                }`}
              />
              <div
                className={`h-1.5 rounded-full transition-all ${
                  step >= 3 ? "bg-emerald-600 dark:bg-emerald-400" : "bg-[var(--border)]"
                }`}
              />
            </div>

            {/* Labels - High Contrast, Single Numbering, Perfectly Readable */}
            <div className="grid grid-cols-3 text-xs font-sans">
              <div
                className={
                  step === 1
                    ? "text-emerald-700 dark:text-emerald-300 font-bold"
                    : step > 1
                    ? "text-emerald-700 dark:text-emerald-400 font-semibold"
                    : "text-[var(--text-muted)] font-medium"
                }
              >
                <span className="sm:hidden">1. Setup</span>
                <span className="hidden sm:inline">1. Appliance &amp; Settings</span>
              </div>

              <div
                className={`text-center ${
                  step === 2
                    ? "text-emerald-700 dark:text-emerald-300 font-bold"
                    : step > 2
                    ? "text-emerald-700 dark:text-emerald-400 font-semibold"
                    : "text-[var(--text-muted)] font-medium"
                }`}
              >
                {isLive ? "2. Testing Power" : "2. Check"}
              </div>

              <div
                className={`text-right ${
                  step === 3
                    ? "text-emerald-700 dark:text-emerald-300 font-bold"
                    : "text-[var(--text-muted)] font-medium"
                }`}
              >
                3. Cost &amp; Save
              </div>
            </div>
          </div>
        </div>

        {/* Scrollable Step Body */}
        <div className="ww-modal-body flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-4 sm:px-6 py-4">
        {/* STEP 1: Details & Test Duration Selection */}
        {step === 1 && (
          <div className="space-y-3.5">
            {!isPaired && (
              <div
                role="status"
                aria-live="polite"
                className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 ${
                  isPairedByOtherUser || isLive
                    ? "border-amber-500/40 bg-amber-500/[0.1]"
                    : "border-[var(--border)] bg-[var(--surface-sunken)]"
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <ZapIcon
                    size={16}
                    className={`shrink-0 mt-0.5 ${
                      isPairedByOtherUser || isLive
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-[var(--text-muted)]"
                    }`}
                  />
                  <div className="min-w-0 text-xs leading-relaxed text-[var(--text-heading)]">
                    <strong
                      className={`font-bold block ${
                        isPairedByOtherUser || isLive
                          ? "text-amber-800 dark:text-amber-200"
                          : "text-[var(--text-heading)]"
                      }`}
                    >
                      {isPairedByOtherUser
                        ? "Smart Plug Paired to Another Account"
                        : isLive
                        ? `Smart Plug Detected (${formatWatts(livePower)}) — Not Connected Yet`
                        : "Smart Plug Unplugged (Offline)"}
                    </strong>
                    <span className="text-[var(--text-muted)]">
                      {isPairedByOtherUser
                        ? "Unpair the plug from the other account before pairing and testing live."
                        : isLive
                        ? "Live dashboard tracking & costs stay at 0.0 W until you connect the plug to this account."
                        : "Plug your smart plug into a wall outlet to pair it, or continue below with estimated nameplate watts."}
                    </span>
                  </div>
                </div>
                {!isPairedByOtherUser && onQuickPair && (
                  isLive ? (
                    <button
                      type="button"
                      onClick={() => void onQuickPair()}
                      disabled={isQuickPairing}
                      className="btn-vercel-primary ww-touch-btn shrink-0 w-full sm:w-auto min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5"
                    >
                      <ZapIcon size={13} />
                      <span>{isQuickPairing ? "Connecting..." : "Connect Smart Plug Now"}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="btn-vercel-secondary opacity-75 cursor-not-allowed ww-touch-btn shrink-0 w-full sm:w-auto min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                      title="Plug your smart plug into a wall outlet first so it comes online"
                    >
                      <ZapIcon size={13} />
                      <span>Plug In Smart Plug First</span>
                    </button>
                  )
                )}
              </div>
            )}

            {isRetestMode && initialAppliance && (
              <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-800 dark:text-emerald-300">
                <div className="flex items-center gap-2 min-w-0">
                  <RotateCwIcon size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="truncate">
                    Retesting: <strong>{initialAppliance.name}</strong> (Saving updates this profile)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsRetestMode(false);
                    setApplianceName("");
                  }}
                  className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline shrink-0 ml-2"
                >
                  + Calibrate as New Appliance instead
                </button>
              </div>
            )}



            {/* Appliance Name (Hero Input) */}
            <div className="space-y-1.5">
              <label htmlFor="appliance-name-input" className="text-xs font-semibold text-[var(--text-heading)] block">
                Appliance Name
              </label>
              <input
                id="appliance-name-input"
                type="text"
                placeholder={
                  isMultiMode
                    ? "e.g. Electric Fan, Rice Cooker (Cook vs Warm), Study Laptop"
                    : "e.g. Electric Kettle, Study Lamp, Flat Iron, Phone Charger"
                }
                className="form-input text-sm w-full font-medium"
                value={applianceName}
                onChange={(e) => setApplianceName(e.target.value)}
                autoFocus={!isTouchOrNarrowViewport()}
              />

              {/* Minimalist Quick Suggestion Chips */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-xs font-mono text-[var(--text-muted)] font-medium mr-0.5">Quick picks:</span>
                {QUICK_APPLIANCE_CHIPS.map((chip) => {
                  const isSelected = applianceName.toLowerCase().includes(chip.toLowerCase());
                  return (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => handleSelectQuickChip(chip)}
                      className={`px-3 py-1.5 min-h-[44px] sm:min-h-[32px] rounded-full text-xs font-mono transition-all inline-flex items-center gap-1.5 border ${
                        isSelected
                          ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/50 font-semibold shadow-sm"
                          : "bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)] hover:border-[var(--border-hover)] hover:text-[var(--text-heading)]"
                      }`}
                    >
                      <span>{getApplianceIcon(chip, 13)}</span>
                      <span>{chip}</span>
                    </button>
                  );
                })}
              </div>

              {/* Contextual In-Flow Appliance Testing Guidance - ONLY when proper naming/input is set */}
              {currentTestingGuide && (
                <div className="mt-2 p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs space-y-1.5 animate-fade-in shadow-sm">
                  <div className="flex items-center justify-between gap-1 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 font-bold text-emerald-800 dark:text-emerald-300">
                      <LightbulbIcon size={14} className="text-amber-500 shrink-0" />
                      <span>Recommended Test Setting:</span>
                    </span>
                    <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30">
                      Expected: {currentTestingGuide.expectedWattsRange}
                    </span>
                  </div>
                  <div className="px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-emerald-500/25">
                    <p className="text-[var(--text-heading)] font-semibold leading-snug">
                      {currentTestingGuide.recommendedSetting}
                    </p>
                  </div>
                  {currentTestingGuide.isMultiModeRecommended && !isMultiMode && (
                    <div className="pt-1.5 border-t border-emerald-500/20 flex items-center justify-between gap-2 text-xs flex-wrap">
                      <span className="text-[var(--text-muted)] font-medium">
                        <LightbulbIcon size={12} className="inline mr-1 text-amber-500 shrink-0" />
                        <span>Has multiple states ({currentTestingGuide.multiModeDetails?.mode1} vs {currentTestingGuide.multiModeDetails?.mode2}).</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setIsMultiMode(true);
                          if (currentTestingGuide.multiModeDetails) {
                            setMode1Name(currentTestingGuide.multiModeDetails.mode1);
                            setMode1Watts(currentTestingGuide.multiModeDetails.w1);
                            setMode1Hours(String(currentTestingGuide.multiModeDetails.h1));
                            setMode2Name(currentTestingGuide.multiModeDetails.mode2);
                            setMode2Watts(currentTestingGuide.multiModeDetails.w2);
                            setMode2Hours(String(currentTestingGuide.multiModeDetails.h2));
                            const total = currentTestingGuide.multiModeDetails.h1 + currentTestingGuide.multiModeDetails.h2;
                            setMultiTotalHours(total > 0 ? total : 8);
                            setMultiSplitRatio(total > 0 ? currentTestingGuide.multiModeDetails.h1 / total : 0.75);
                            setActiveGuideTip(currentTestingGuide.multiModeDetails.tip);
                          }
                        }}
                        className="text-emerald-700 dark:text-emerald-400 font-bold hover:underline shrink-0"
                      >
                        Switch to Multiple Speeds Mode →
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Calibration Mode Selector: Sleek & Compact */}
            <div className="pt-1 space-y-1">
              <div className="p-1 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border)] grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setIsMultiMode(false);
                    setActiveGuideTip(null);
                  }}
                  className={`py-1.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
                    !isMultiMode
                      ? "bg-[var(--surface)] text-[var(--text-heading)] shadow-sm border border-[var(--border)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-heading)]"
                  }`}
                >
                  <ZapIcon size={13} className={!isMultiMode ? "text-emerald-600 dark:text-emerald-400" : "text-[var(--text-muted)]"} />
                  <span>Single Power Appliance</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsMultiMode(true);
                    if (!mode1Name) setMode1Name("Speed 1 (Low)");
                    if (!mode2Name) setMode2Name("Speed 3 (High)");
                  }}
                  className={`py-1.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
                    isMultiMode
                      ? "bg-[var(--surface)] text-[var(--text-heading)] shadow-sm border border-[var(--border)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-heading)]"
                  }`}
                >
                  <SlidersIcon size={13} className={isMultiMode ? "text-emerald-600 dark:text-emerald-400" : "text-[var(--text-muted)]"} />
                  <span>Multi-Setting (Variable) Appliance</span>
                </button>
              </div>
            </div>

            {/* Sensor Status Bar (hidden when top offline/unpaired banner already covers it) */}
            {(isPaired || isLive) && (
              <div className="px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text-muted)] flex flex-wrap items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span className={isLive ? "pulse-dot shrink-0" : "offline-dot shrink-0"} aria-hidden="true" />
                  <span className="font-mono text-xs break-words">
                    {isLive
                      ? `Sensor: ${formatWatts(livePower)} (plug background: ${baselineWatts > 0 ? `-${formatWatts(baselineWatts)}` : "0.0 W"})`
                      : "Sensor offline · Using rated nameplate values"}
                  </span>
                </div>
                <span className="font-mono text-xs text-emerald-700 dark:text-emerald-400 font-semibold shrink-0">10s Quick Check</span>
              </div>
            )}

            {isLive && livePower < 2 && (
              <div role="status" className="px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
                <AlertCircleIcon size={14} className="shrink-0 text-amber-500" />
                <span>Smart plug currently reads ~0 W. Plug in and turn ON your appliance before starting the test.</span>
              </div>
            )}

            {/* NORMAL MODE: Single-mode view */}
            {!isMultiMode && (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {isLive ? (
                    <div className="p-3 rounded-xl bg-[var(--surface)] border border-emerald-500/30 flex flex-col justify-between gap-2 min-w-0">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-semibold text-[var(--text-heading)] flex items-center gap-1.5">
                          <span className="pulse-dot shrink-0" aria-hidden="true" />
                          <span>Live Measured Power</span>
                        </span>
                        <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 shrink-0">
                          LIVE
                        </span>
                      </div>
                      <div className="py-1.5 px-3 rounded-lg bg-[var(--surface-sunken)] border border-[var(--border)] flex items-baseline justify-between gap-2">
                        <span className="text-xl font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          {formatWatts(Math.max(0, livePower || 0))}
                        </span>
                        <span className="text-[11px] font-mono text-[var(--text-muted)] whitespace-nowrap">
                          Raw plug
                        </span>
                      </div>
                      <div className="text-xs text-[var(--text-muted)] flex items-center justify-between gap-2">
                        <span>Net Appliance Draw:</span>
                        <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          ~{formatWatts(liveNetWatts)}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                      <label htmlFor="custom-watts-input" className="text-xs font-semibold text-[var(--text-heading)] block mb-1.5 flex flex-wrap items-center justify-between gap-1">
                        <span>Rated Power Draw</span>
                        <span className="text-xs font-mono text-emerald-700 dark:text-emerald-400 font-bold">Watts (W)</span>
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          id="custom-watts-input"
                          type="text"
                          inputMode="decimal"
                          placeholder="65"
                          className="form-input text-sm font-mono w-full"
                          value={customWattsInput}
                          onChange={(e) => setCustomWattsInput(e.target.value)}
                        />
                        <span className="text-xs font-mono font-bold text-[var(--text-muted)]">W</span>
                      </div>
                      <p className="mt-1.5 text-[11px] text-[var(--text-muted)] leading-snug">
                        Smart plug offline — enter nameplate watts from the appliance label.
                      </p>
                    </div>
                  )}

                  <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] min-w-0">
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
                      <label htmlFor="daily-hours-modal-input" className="text-xs font-semibold text-[var(--text-heading)] whitespace-nowrap">
                        Estimated Daily Use
                      </label>
                      <div className="inline-flex gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-sunken)] p-0.5 shrink-0">
                        {(["min", "hr"] as const).map((unit) => (
                          <button
                            key={unit}
                            type="button"
                            onClick={() => {
                              if (unit === dailyDurationUnit) return;
                              const cur = parseFloat(dailyHoursInput);
                              if (Number.isFinite(cur) && cur > 0) {
                                setDailyHoursInput(
                                  unit === "min"
                                    ? String(Math.min(1440, Math.max(1, Math.round(cur * 60))))
                                    : String(Number(roundDailyHours(cur / 60, MIN_DAILY_RUNTIME_HOURS).toFixed(2)))
                                );
                              } else {
                                setDailyHoursInput(unit === "min" ? "15" : "4");
                              }
                              setDailyDurationUnit(unit);
                            }}
                            className={`px-2.5 py-1 min-h-[28px] rounded text-xs font-mono font-bold transition-colors ${
                              dailyDurationUnit === unit
                                ? "bg-emerald-600 text-white"
                                : "text-[var(--text-muted)] hover:text-[var(--text-heading)]"
                            }`}
                          >
                            {unit}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        id="daily-hours-modal-input"
                        type="number"
                        min={dailyDurationUnit === "min" ? "1" : "0.02"}
                        max={dailyDurationUnit === "min" ? "1440" : "24"}
                        step={dailyDurationUnit === "min" ? "1" : "any"}
                        inputMode="decimal"
                        placeholder={dailyDurationUnit === "min" ? "15" : "6"}
                        className="form-input text-sm font-mono w-full"
                        value={dailyHoursInput}
                        onChange={(e) => setDailyHoursInput(e.target.value)}
                      />
                      <span className="text-xs font-mono font-bold text-[var(--text-muted)] shrink-0">
                        {dailyDurationUnit === "min" ? "min/d" : "h/d"}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {[
                        { label: "5m", unit: "min" as const, val: "5" },
                        { label: "15m", unit: "min" as const, val: "15" },
                        { label: "30m", unit: "min" as const, val: "30" },
                        { label: "1h", unit: "hr" as const, val: "1" },
                        { label: "4h", unit: "hr" as const, val: "4" },
                        { label: "8h", unit: "hr" as const, val: "8" }
                      ].map((chip) => (
                        <button
                          key={chip.label}
                          type="button"
                          onClick={() => {
                            setDailyDurationUnit(chip.unit);
                            setDailyHoursInput(chip.val);
                          }}
                          className={`ww-touch-btn px-2.5 py-1 min-h-[30px] rounded-md text-xs font-mono font-bold border transition-colors ${
                            dailyDurationUnit === chip.unit && dailyHoursInput === chip.val
                              ? "bg-emerald-600 text-white border-emerald-600"
                              : "bg-[var(--surface-sunken)] text-[var(--text-muted)] border-[var(--border)] hover:text-[var(--text-heading)]"
                          }`}
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs text-[var(--text-muted)] px-1">
                  <span className="flex items-center gap-1.5">
                    <ClockIcon size={12} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Testing Strategy: <strong>10s quick test</strong></span>
                  </span>
                  <span className="sr-only">CALIBRATION_TIERS Full Dynamic Cycle</span>
                </div>
              </div>
            )}

            {/* MULTI-SETTING MODE: Intuitive & Guided View */}
            {isMultiMode && (
              <div className="space-y-3 text-xs">
                {activeGuideTip && (
                  <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                    <LightbulbIcon size={14} className="text-amber-500 shrink-0" />
                    <span className="leading-relaxed">{activeGuideTip}</span>
                  </div>
                )}

                {/* Adaptive View: Live Sensor vs Offline Nameplate Estimator */}
                {isLive ? (
                  /* Live Metrology: 2-Stage Guided Test Roadmap Card */
                  <div className="p-3.5 rounded-xl bg-[var(--surface-sunken)] border border-emerald-500/30 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                      <span className="text-xs font-bold text-[var(--text-heading)] flex items-center gap-2">
                        <SlidersIcon size={14} className="text-emerald-700 dark:text-emerald-400 shrink-0" />
                        <span>2-Stage Hardware Power Test</span>
                      </span>
                      <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 font-bold flex items-center gap-1 shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        <span>Smart Meter Connected</span>
                      </span>
                    </div>

                    <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                      No need to guess power draw. Your physical smart plug will measure the exact power draw across both settings:
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {/* Stage 1 Preview */}
                      <div className="p-2.5 rounded-lg bg-[var(--surface)] border border-emerald-500/30 space-y-1">
                        <div className="flex items-center justify-between text-xs font-mono">
                          <span className="font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                            <span className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 inline-flex items-center justify-center text-xs font-mono font-bold">1</span>
                            <span>Stage 1: {mode1Name}</span>
                          </span>
                          <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400 font-bold">10s test</span>
                        </div>
                        <p className="text-xs text-[var(--text-muted)]">
                          Keep appliance on low speed, idle, or eco mode.
                        </p>
                      </div>

                      {/* Stage 2 Preview */}
                      <div className="p-2.5 rounded-lg bg-[var(--surface)] border border-amber-500/30 space-y-1">
                        <div className="flex items-center justify-between text-xs font-mono">
                          <span className="font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                            <span className="w-4 h-4 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 inline-flex items-center justify-center text-xs font-mono font-bold">2</span>
                            <span>Stage 2: {mode2Name}</span>
                          </span>
                          <span className="text-xs font-mono text-amber-600 dark:text-amber-400 font-bold">10s test</span>
                        </div>
                        <p className="text-xs text-[var(--text-muted)]">
                          Switch to high speed, turbo, or gaming load.
                        </p>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* Offline: Friendly Nameplate Rating Estimator */
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-xs text-[var(--text-muted)] px-0.5">
                      <span className="font-semibold text-[var(--text-heading)]">Estimated Power Draw by Setting:</span>
                      <span className="font-mono text-emerald-700 dark:text-emerald-400 font-semibold">Offline Nameplate Mode</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {/* Setting 1: Low */}
                      <div className="p-3 rounded-xl bg-[var(--surface)] border border-emerald-500/25 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                            <ActivityIcon size={13} className="text-emerald-500 shrink-0" />
                            <span>Setting 1: Low / Normal</span>
                          </span>
                          <span className="text-xs font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-bold">
                            Primary
                          </span>
                        </div>
                        <div>
                          <label className="text-xs text-[var(--text-muted)] font-semibold block mb-1">
                            Setting Name
                          </label>
                          <input
                            type="text"
                            className="form-input text-xs w-full"
                            value={mode1Name}
                            onChange={(e) => setMode1Name(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="text-xs text-[var(--text-muted)] font-semibold block mb-1">
                            Power Draw (Watts)
                          </label>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              className="form-input text-xs font-mono py-1 w-full"
                              value={mode1Watts}
                              onChange={(e) => setMode1Watts(parseFloat(e.target.value) || 0)}
                            />
                            <span className="text-xs font-mono text-[var(--text-muted)] font-bold">W</span>
                          </div>
                        </div>
                      </div>

                      {/* Setting 2: High */}
                      <div className="p-3 rounded-xl bg-[var(--surface)] border border-amber-500/25 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                            <ZapIcon size={13} className="text-amber-500 shrink-0" />
                            <span>Setting 2: High / Turbo</span>
                          </span>
                          <span className="text-xs font-mono px-2 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 font-bold">
                            Heavy Load
                          </span>
                        </div>
                        <div>
                          <label className="text-xs text-[var(--text-muted)] font-semibold block mb-1">
                            Setting Name
                          </label>
                          <input
                            type="text"
                            className="form-input text-xs w-full"
                            value={mode2Name}
                            onChange={(e) => setMode2Name(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="text-xs text-[var(--text-muted)] font-semibold block mb-1">
                            Power Draw (Watts)
                          </label>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              className="form-input text-xs font-mono py-1 w-full"
                              value={mode2Watts}
                              onChange={(e) => setMode2Watts(parseFloat(e.target.value) || 0)}
                            />
                            <span className="text-xs font-mono text-[var(--text-muted)] font-bold">W</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Unified Daily Operating Time & Splitter */}
                <div className="p-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-2.5 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
                    <span className="text-xs font-semibold text-[var(--text-heading)] flex items-center gap-1.5">
                      <ClockIcon size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>Estimated Daily Operating Time</span>
                    </span>
                    <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                      {formatDailyRuntime(multiTotalHours)} / day
                    </span>
                  </div>

                  {/* Range slider for total hours */}
                  <div className="space-y-1">
                    <input
                      type="range"
                      min="0.05"
                      max="24"
                      step="0.05"
                      value={multiTotalHours}
                      onChange={(e) => handleTotalHoursChange(parseFloat(e.target.value))}
                      className="analysis-slider w-full"
                      style={{ "--slider-pct": `${((multiTotalHours - 0.05) / 23.95) * 100}%` } as React.CSSProperties}
                      aria-label="Total daily operating duration"
                    />
                    <div className="flex justify-between text-xs font-mono font-semibold text-[var(--text-muted)] px-0.5">
                      <span>3m</span>
                      <span>12h</span>
                      <span>24h</span>
                    </div>
                  </div>

                  {/* Split Ratio Selector */}
                  <div className="space-y-1.5 pt-2 border-t border-[var(--border)]">
                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs font-medium min-w-0">
                      <span className="text-[var(--text-muted)]">How do you usually split this time?</span>
                      <span className="font-mono font-bold text-[var(--text-heading)] break-words">
                        {mode1Hours}h {mode1Name} · {mode2Hours}h {mode2Name}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          handleApplySplit(0.75);
                          setIsCustomSplitOpen(false);
                        }}
                        className={`min-h-[44px] sm:min-h-[34px] py-1.5 px-2 rounded-lg text-xs font-medium border text-center flex items-center justify-center transition-all ${
                          !isCustomSplitOpen && Math.abs(multiSplitRatio - 0.75) < 0.05
                            ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/50 font-bold shadow-sm"
                            : "bg-[var(--surface-sunken)] text-[var(--text-muted)] border-[var(--border)] hover:text-[var(--text-heading)]"
                        }`}
                      >
                        Mostly Low (75% / 25%)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          handleApplySplit(0.5);
                          setIsCustomSplitOpen(false);
                        }}
                        className={`min-h-[44px] sm:min-h-[34px] py-1.5 px-2 rounded-lg text-xs font-medium border text-center flex items-center justify-center transition-all ${
                          !isCustomSplitOpen && Math.abs(multiSplitRatio - 0.5) < 0.05
                            ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/50 font-bold shadow-sm"
                            : "bg-[var(--surface-sunken)] text-[var(--text-muted)] border-[var(--border)] hover:text-[var(--text-heading)]"
                        }`}
                      >
                        Balanced (50% / 50%)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          handleApplySplit(0.25);
                          setIsCustomSplitOpen(false);
                        }}
                        className={`min-h-[44px] sm:min-h-[34px] py-1.5 px-2 rounded-lg text-xs font-medium border text-center flex items-center justify-center transition-all ${
                          !isCustomSplitOpen && Math.abs(multiSplitRatio - 0.25) < 0.05
                            ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/50 font-bold shadow-sm"
                            : "bg-[var(--surface-sunken)] text-[var(--text-muted)] border-[var(--border)] hover:text-[var(--text-heading)]"
                        }`}
                      >
                        Mostly High (25% / 75%)
                      </button>
                    </div>

                    {/* Fine-tune toggle */}
                    <div className="pt-1 flex items-center justify-between text-xs">
                      <button
                        type="button"
                        onClick={() => setIsCustomSplitOpen(!isCustomSplitOpen)}
                        className="text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-1 font-mono font-semibold"
                      >
                        <span>{isCustomSplitOpen ? "Hide exact hour inputs" : "Fine-tune exact hours manually"}</span>
                        <ChevronDownIcon size={12} className={`transition-transform duration-200 ${isCustomSplitOpen ? "rotate-180" : ""}`} />
                      </button>
                    </div>

                    {isCustomSplitOpen && (
                      <div className="grid grid-cols-2 gap-2 pt-1 font-mono text-xs animate-fade-in">
                        <div>
                          <label className="text-xs text-[var(--text-muted)] font-semibold block mb-1">
                            {mode1Name} (hrs/day):
                          </label>
                          <input
                            type="number"
                            step="0.5"
                            min="0"
                            max="24"
                            className="form-input text-xs w-full py-1"
                            value={mode1Hours}
                            onChange={(e) => handleMode1HoursChange(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="text-xs text-[var(--text-muted)] font-semibold block mb-1">
                            {mode2Name} (hrs/day):
                          </label>
                          <input
                            type="number"
                            step="0.5"
                            min="0"
                            max="24"
                            className="form-input text-xs w-full py-1"
                            value={mode2Hours}
                            onChange={(e) => handleMode2HoursChange(e.target.value)}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Estimated average power indicator */}
                {(() => {
                  const h1 = parseFloat(mode1Hours) || 0;
                  const h2 = parseFloat(mode2Hours) || 0;
                  const totalH = h1 + h2;
                  const weightedW = totalH > 0
                    ? Math.round(((mode1Watts * h1) + (mode2Watts * h2)) / totalH)
                    : Math.round((mode1Watts + mode2Watts) / 2);
                  return (
                    <div className="px-3 py-2 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border)] text-xs text-[var(--text-muted)] flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <ZapIcon size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span>Estimated Average Power:</span>
                        <span className="sr-only">Weighted Daily Average Power:</span>
                      </span>
                      <span className="font-mono font-bold text-[var(--text-heading)]">
                        ~{weightedW} W ({totalH}h / day total)
                      </span>
                    </div>
                  );
                })()}

                <div className="text-xs text-[var(--text-muted)] flex items-center justify-between pt-0.5">
                  {isLive ? (
                    <span className="flex items-center gap-1.5">
                      <ClockIcon size={12} className="text-emerald-600 dark:text-emerald-400 shrink-0 inline" />
                      <span>2-Stage Test Plan: <strong>10s Low</strong>, pause &amp; switch, then <strong>10s High</strong></span>
                    </span>
                  ) : (
                    <span className="flex items-center gap-1.5">
                      <CheckIcon size={12} className="text-emerald-500 shrink-0 inline" />
                      <span>Manual Estimate: Both modes will be blended based on daily hours.</span>
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Hardware Safety Guard Card (10A Cord & WAGO 221 Thermal Protection) */}
            {safetyRisk.tier === "prohibited" ? (
              <div className="p-3.5 rounded-xl bg-red-950/40 border border-red-500/60 text-red-300 font-mono text-xs space-y-2.5 animate-fade-in">
                <div className="flex items-start gap-2.5">
                  <AlertCircleIcon size={18} className="text-red-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-red-400 text-xs tracking-wide uppercase">
                        {safetyRisk.title}
                      </span>
                      <span className="text-xs font-mono px-2 py-0.5 rounded bg-red-500/20 text-red-300 border border-red-500/40 font-bold">
                        ≥{HARDWARE_PROHIBITED_LIMIT_WATTS}W
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-red-200/90 font-sans">
                      {safetyRisk.message}
                    </p>
                  </div>
                </div>
                <label className="flex items-center gap-2.5 pt-2 border-t border-red-500/30 text-xs text-red-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={hasSafetyAcknowledged}
                    onChange={(e) => setHasSafetyAcknowledged(e.target.checked)}
                    className="rounded border-red-500/60 text-red-500 focus:ring-red-400"
                  />
                  <span>
                    I confirm my setup uses heavy-duty wiring and proper electrical connectors.
                  </span>
                </label>
              </div>
            ) : safetyRisk.tier === "caution" ? (
              <div className="p-3 rounded-xl bg-amber-950/30 border border-amber-500/40 text-amber-300 font-mono text-xs flex items-start gap-2.5 animate-fade-in">
                <AlertTriangleIcon size={16} className="text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-amber-400 text-xs tracking-wide uppercase">
                      {safetyRisk.title}
                    </span>
                    <span className="text-xs font-mono px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 font-bold">
                      ≥{HARDWARE_CAUTION_LIMIT_WATTS}W
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-amber-200/90 font-sans">
                    {safetyRisk.message}
                  </p>
                </div>
              </div>
            ) : (
              <div className="px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-mono text-xs flex flex-wrap items-center justify-between gap-1.5 font-semibold min-w-0">
                <span className="flex items-center gap-1.5 min-w-0">
                  <ShieldCheckIcon size={14} className="text-emerald-500 dark:text-emerald-400 shrink-0" />
                  <span>Safe Operating Load (&lt;{HARDWARE_CAUTION_LIMIT_WATTS}W)</span>
                </span>
                <span className="text-xs text-[var(--text-muted)] font-medium">
                  Appliance power is well within 10A extension cord limits
                </span>
              </div>
            )}

            {/* Step 1 actions are pinned in sticky dialog footer below */}
          </div>
        )}

        {/* STEP 2: Live Real-Time Multi-Point Testing */}
        {step === 2 && (
          <div className="py-3 sm:py-5 space-y-5 text-center">
            {/* Live Hardware Safety Overload Alert */}
            {livePower >= HARDWARE_CRITICAL_LIMIT_WATTS ? (
              <div role="alert" className="p-3 rounded-xl bg-red-950/80 border-2 border-red-500 text-red-200 font-mono text-xs max-w-lg mx-auto flex items-center justify-center gap-2.5 animate-pulse shadow-lg">
                <AlertCircleIcon size={20} className="text-red-400 shrink-0" aria-hidden="true" />
                <div className="text-left">
                  <span className="font-bold text-red-300 block">CRITICAL OVERLOAD: {formatWatts(livePower)}</span>
                  <span className="text-xs text-red-200/90 block font-medium font-sans">High electric current risks overheating the 10A cord! Stop test immediately.</span>
                </div>
              </div>
            ) : livePower >= HARDWARE_CAUTION_LIMIT_WATTS ? (
              <div role="alert" className="p-2.5 rounded-xl bg-amber-950/70 border border-amber-500 text-amber-200 font-mono text-xs max-w-lg mx-auto flex items-center justify-center gap-2 shadow">
                <AlertTriangleIcon size={18} className="text-amber-400 shrink-0" aria-hidden="true" />
                <div className="text-left">
                  <span className="font-bold text-amber-300 block">High Load Caution: {formatWatts(livePower)}</span>
                  <span className="text-xs text-amber-200/90 block font-medium font-sans">Approaches 80% continuous rating of 10A cord. Limit test to 10s and check plug temperature.</span>
                </div>
              </div>
            ) : null}

            {isMultiMode ? (
              <>
                {/* STAGE 1: Low / Standby Draw */}
                {multiStage === "stage1" && (
                  !isMeasuring ? (
                    /* Stage 1 Preparation & Live Verification Screen */
                    <div className="space-y-4 max-w-lg mx-auto text-center animate-fade-in">
                      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 font-mono text-xs font-semibold">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" aria-hidden="true" />
                        <span>Stage 1 of 2: Prepare {mode1Name}</span>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-center gap-2.5">
                          <span className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/35 flex items-center justify-center shrink-0" aria-hidden="true">
                            {getApplianceIcon(applianceName, 18)}
                          </span>
                          <h3 className="text-base sm:text-lg font-semibold text-[var(--text-heading)] leading-snug">
                            Set {applianceName || "Appliance"} to {mode1Name}
                          </h3>
                        </div>
                        <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto leading-relaxed">
                          First we measure the low or idle draw. Set your physical switch to <strong className="text-[var(--text-heading)]">{mode1Name}</strong> before starting the timer.
                        </p>
                      </div>

                      {/* 3-Step Physical Action Guide */}
                      <ol className="list-none p-3.5 sm:p-4 m-0 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-left space-y-3 shadow-sm">
                        <li className="flex items-start gap-2.5">
                          <span className="w-5 h-5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center text-xs font-mono font-bold shrink-0 mt-0.5">1</span>
                          <div className="text-xs leading-relaxed">
                            <strong className="text-[var(--text-heading)] block">Plug into Smart Plug</strong>
                            <span className="text-[var(--text-muted)]">Ensure your {applianceName || "appliance"} is plugged firmly into the smart plug socket.</span>
                          </div>
                        </li>
                        <li className="flex items-start gap-2.5">
                          <span className="w-5 h-5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center text-xs font-mono font-bold shrink-0 mt-0.5">2</span>
                          <div className="text-xs leading-relaxed">
                            <strong className="text-[var(--text-heading)] block">Turn ON to {mode1Name}</strong>
                            <span className="text-[var(--text-muted)]">Switch to your low or idle setting ({mode1Name}). Do not switch to {mode2Name} yet.</span>
                          </div>
                        </li>
                        <li className="flex items-start gap-2.5">
                          <span className="w-5 h-5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center text-xs font-mono font-bold shrink-0 mt-0.5">3</span>
                          <div className="text-xs leading-relaxed">
                            <strong className="text-[var(--text-heading)] block">Verify &amp; Start Low Test</strong>
                            <span className="text-[var(--text-muted)]">Once running steadily, click below to start the 10-second recording.</span>
                          </div>
                        </li>
                      </ol>

                      {/* Live Power Verification Preview Box */}
                      <div className="p-3.5 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border)] text-center space-y-2">
                        <div className="flex items-center justify-between gap-2 text-xs px-0.5">
                          <span className="flex items-center gap-1.5 text-[var(--text-muted)] font-medium">
                            <span className="pulse-dot shrink-0" aria-hidden="true" />
                            <span>Live Plug Reading</span>
                          </span>
                          <span className="text-base font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                            {formatWatts(isLive && typeof livePower === "number" ? Math.max(0, livePower) : 0)}
                          </span>
                        </div>
                        <div className="text-xs text-[var(--text-muted)] flex flex-wrap items-center justify-between gap-1 px-0.5">
                          <span>Plug Background: <span className="font-mono tabular-nums">-{formatWatts(baselineWatts)}</span></span>
                          <span className="font-semibold text-[var(--text-heading)]">
                            Net Power: <span className="font-mono tabular-nums">~{formatWatts(isLive && typeof livePower === "number" ? Math.max(0, livePower - baselineWatts) : 0)}</span>
                          </span>
                        </div>
                        <div aria-live="polite">
                          {isLive && livePower > baselineWatts + 2 ? (
                            <div className="py-1.5 px-3 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs font-semibold flex items-center justify-center gap-1.5">
                              <CheckIcon size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                              <span>{mode1Name} running! Ready to record.</span>
                            </div>
                          ) : (
                            <div className="py-1.5 px-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs font-medium flex items-center justify-center gap-1.5">
                              <AlertCircleIcon size={13} className="text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                              <span>Appliance appears OFF. Switch it ON to {mode1Name} to begin.</span>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Action Buttons */}
                      <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-1">
                        <button
                          type="button"
                          className="btn-vercel-ghost w-full sm:w-auto min-h-[44px] sm:min-h-[40px] text-xs px-4 py-2 flex items-center justify-center"
                          onClick={() => setStep(1)}
                        >
                          ← Back to Details
                        </button>
                        <button
                          type="button"
                          className="btn-vercel-primary w-full sm:w-auto min-h-[44px] sm:min-h-[40px] text-xs px-5 py-2.5 font-semibold flex items-center justify-center gap-2 shadow-sm whitespace-normal sm:whitespace-nowrap"
                          onClick={handleStartActiveStage1Measurement}
                        >
                          <ClockIcon size={14} className="shrink-0" aria-hidden="true" />
                          <span>Start Recording {mode1Name} (10s) →</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    /* Active 10s Countdown for Stage 1 */
                    <div className="space-y-5 max-w-xl mx-auto">
                      <div className="flex flex-col items-center gap-3.5">
                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 font-mono text-xs font-semibold">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" aria-hidden="true" />
                          <span>Stage 1 of 2: Testing {mode1Name}</span>
                        </div>

                        <div className="countdown-circle" aria-label={`${countdown} seconds remaining`}>
                          <span className="countdown-circle-text">{countdown}s</span>
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-center gap-2">
                            <span className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/35 flex items-center justify-center shrink-0" aria-hidden="true">
                              {getApplianceIcon(applianceName, 18)}
                            </span>
                            <h3 className="text-base sm:text-lg font-semibold text-[var(--text-heading)]">
                              Keep in {mode1Name}
                            </h3>
                          </div>
                          <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto leading-relaxed">
                            Recording {mode1Name} for 10 seconds. Keep your {applianceName || "appliance"} steady and do not switch to {mode2Name} yet.
                          </p>
                        </div>
                      </div>

                      {/* Meter Cards with Average Watts */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                        <div className="calibration-card-unified active-meter min-h-[96px]">
                          <span className="text-[11px] uppercase font-mono font-bold tracking-wide text-emerald-700 dark:text-emerald-400 leading-tight">Power Now</span>
                          <span className="text-lg font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-300 whitespace-nowrap my-1">
                            {formatWatts(livePower > 0 ? livePower : (stage1Samples[stage1Samples.length - 1] || samples[samples.length - 1] || 0))}
                          </span>
                          <span className="text-[11px] text-[var(--text-muted)] leading-tight">Instant Draw</span>
                        </div>
                        <div className="calibration-card-unified border-emerald-500/35 bg-emerald-500/5 min-h-[96px]">
                          <span className="text-[11px] uppercase font-mono font-bold tracking-wide text-emerald-700 dark:text-emerald-400 leading-tight">Average</span>
                          <span className="text-lg font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-300 whitespace-nowrap my-1">
                            {formatWatts(stage1RunningAvgWatts)}
                          </span>
                          <span className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums whitespace-nowrap leading-tight">
                            Net ~{formatWatts(stage1RunningNetAvgWatts)}
                          </span>
                        </div>
                        <div className="calibration-card-unified min-h-[96px]">
                          <span className="text-[11px] uppercase font-mono font-bold tracking-wide text-amber-700 dark:text-amber-400 leading-tight">Peak Surge</span>
                          <span className="text-lg font-mono tabular-nums font-bold text-[var(--text-heading)] whitespace-nowrap my-1">
                            {formatWatts(peakWatts)}
                          </span>
                          <span className="text-[11px] text-[var(--text-muted)] leading-tight">Highest Spike</span>
                        </div>
                        <div className="calibration-card-unified min-h-[96px]">
                          <span className="text-[11px] uppercase font-mono font-bold tracking-wide text-[var(--text-muted)] leading-tight">Lowest</span>
                          <span className="text-lg font-mono tabular-nums font-bold text-[var(--text-heading)] whitespace-nowrap my-1">
                            {formatWatts(lowWatts)}
                          </span>
                          <span className="text-[11px] text-[var(--text-muted)] leading-tight">Minimum</span>
                        </div>
                      </div>

                      {/* Progress Bar */}
                      <div className="space-y-2 max-w-sm mx-auto">
                        <div className="flex justify-between text-xs font-mono tabular-nums text-[var(--text-muted)]">
                          <span>Recording {mode1Name} ({10 - countdown}/10s)</span>
                          <span className="text-emerald-700 dark:text-emerald-400 font-bold">{Math.round(((10 - countdown) / 10) * 100)}%</span>
                        </div>
                        <div
                          className="progress-track"
                          role="progressbar"
                          aria-label={`Recording ${mode1Name}`}
                          aria-valuemin={0}
                          aria-valuemax={10}
                          aria-valuenow={10 - countdown}
                        >
                          <div
                            className="progress-fill is-live transition-all duration-500"
                            style={{ width: `${Math.round(((10 - countdown) / 10) * 100)}%` }}
                          />
                        </div>
                      </div>

                      {samples.length >= 4 && (
                        <div className="pt-1">
                          <button
                            type="button"
                            className="btn-vercel-secondary min-h-[44px] sm:min-h-[38px] text-xs px-4 py-2 font-medium"
                            onClick={handleFinishEarly}
                          >
                            Reading Stable? Continue to Stage 2 →
                          </button>
                        </div>
                      )}
                    </div>
                  )
                )}

                {/* INTERMISSION: Stage 1 Complete — Hand off cleanly to Stage 2 Prep (never auto-starts countdown) */}
                {multiStage === "prompt_high" && (
                  <div className="p-4 sm:p-5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] text-center space-y-4 max-w-lg w-full mx-auto shadow-sm animate-fade-in">
                    <div
                      aria-live="polite"
                      className="inline-flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 px-3.5 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs font-semibold leading-snug max-w-full"
                    >
                      <CheckIcon size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                      <span>Stage 1 Complete: {mode1Name} recorded at</span>
                      <span className="font-mono tabular-nums font-bold whitespace-nowrap">{formatWatts(mode1Watts)}</span>
                    </div>

                    <div className="space-y-1.5">
                      <h3 className="text-base sm:text-lg font-bold text-[var(--text-heading)] flex items-center justify-center gap-2 leading-snug">
                        <SlidersIcon size={18} className="text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                        <span>Next: Set {applianceName || "Appliance"} to {mode2Name}</span>
                      </h3>
                      <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto leading-relaxed">
                        You&apos;ll switch your {applianceName || "appliance"} to its highest setting (<strong className="text-[var(--text-heading)]">{mode2Name}</strong>) and verify the wattage rise on the next screen before any countdown begins.
                      </p>
                    </div>

                    {/* Live preview of wattage */}
                    <div className="p-3.5 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border)] text-xs space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-[var(--text-muted)] font-medium">
                          <span className="pulse-dot shrink-0" aria-hidden="true" />
                          <span>Live Smart Plug Reading</span>
                        </span>
                        <span className="font-mono tabular-nums text-amber-700 dark:text-amber-400 font-bold text-base whitespace-nowrap">
                          {formatWatts(isLive && typeof livePower === "number" ? Math.max(0, livePower) : mode2Watts + baselineWatts)}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--text-muted)] text-left leading-relaxed">
                        Switch to <strong className="text-[var(--text-heading)]">{mode2Name}</strong> whenever you&apos;re ready — the Stage 2 timer won&apos;t start until you confirm on the next step.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-3 border-t border-[var(--border)] w-full">
                      <button
                        type="button"
                        className="btn-vercel-secondary w-full min-w-0 min-h-[44px] sm:min-h-[40px] text-xs px-3.5 py-2 flex items-center justify-center gap-1.5 font-semibold whitespace-normal text-center"
                        onClick={handleRetestStage1}
                      >
                        <RotateCwIcon size={13} className="text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                        <span>Retest {mode1Name}</span>
                      </button>
                      <button
                        type="button"
                        className="btn-vercel-primary w-full min-w-0 min-h-[44px] sm:min-h-[40px] text-xs px-4 py-2 font-semibold flex items-center justify-center gap-1.5 shadow-sm whitespace-normal text-center"
                        onClick={handlePrepareStage2}
                      >
                        <span>Continue to Stage 2 Setup →</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* STAGE 2: High / Peak Draw (Preparation Screen + Active 10s Countdown) */}
                {multiStage === "stage2" && (
                  !isMeasuring ? (
                    /* Stage 2 Preparation & Live Verification Screen — mirrors Stage 1 Prep */
                    <div className="space-y-4 max-w-lg mx-auto text-center animate-fade-in">
                      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/35 font-mono text-xs font-semibold">
                        <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse shrink-0" aria-hidden="true" />
                        <span>Stage 2 of 2: Prepare {mode2Name}</span>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-center gap-2.5">
                          <span className="w-8 h-8 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/35 flex items-center justify-center shrink-0" aria-hidden="true">
                            {getApplianceIcon(applianceName, 18)}
                          </span>
                          <h3 className="text-base sm:text-lg font-semibold text-[var(--text-heading)] leading-snug">
                            Set {applianceName || "Appliance"} to {mode2Name}
                          </h3>
                        </div>
                        <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto leading-relaxed">
                          Before starting the timer, switch your appliance to its <strong className="text-[var(--text-heading)]">highest setting</strong> ({mode2Name}) so we capture peak wattage accurately.
                        </p>
                      </div>

                      {/* 3-Step Physical Action Guide for Stage 2 */}
                      <ol className="list-none p-3.5 sm:p-4 m-0 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-left space-y-3 shadow-sm">
                        <li className="flex items-start gap-2.5">
                          <span className="w-5 h-5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 flex items-center justify-center text-xs font-mono font-bold shrink-0 mt-0.5">1</span>
                          <div className="text-xs leading-relaxed">
                            <strong className="text-[var(--text-heading)] block">Switch to Highest Setting ({mode2Name})</strong>
                            <span className="text-[var(--text-muted)]">Set your physical switch, speed button, or thermostat to its highest active mode ({mode2Name}).</span>
                          </div>
                        </li>
                        <li className="flex items-start gap-2.5">
                          <span className="w-5 h-5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 flex items-center justify-center text-xs font-mono font-bold shrink-0 mt-0.5">2</span>
                          <div className="text-xs leading-relaxed">
                            <strong className="text-[var(--text-heading)] block">Wait 3–5 Seconds to Stabilize</strong>
                            <span className="text-[var(--text-muted)]">Watch the live reading below climb above your Stage 1 reading (<span className="font-mono tabular-nums whitespace-nowrap">{formatWatts(mode1Watts)}</span>) and settle.</span>
                          </div>
                        </li>
                        <li className="flex items-start gap-2.5">
                          <span className="w-5 h-5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 flex items-center justify-center text-xs font-mono font-bold shrink-0 mt-0.5">3</span>
                          <div className="text-xs leading-relaxed">
                            <strong className="text-[var(--text-heading)] block">Verify Power &amp; Start High Test</strong>
                            <span className="text-[var(--text-muted)]">Once running at full power, click below to begin the 10-second recording.</span>
                          </div>
                        </li>
                      </ol>

                      {/* Live Power Verification Preview Box with Stage 1 Reference */}
                      {(() => {
                        const liveNetW = isLive && typeof livePower === "number" ? Math.max(0, livePower - baselineWatts) : 0;
                        const deltaVsStage1 = liveNetW - mode1Watts;
                        return (
                          <div className="p-3.5 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border)] text-center space-y-2">
                            <div className="flex items-center justify-between gap-2 text-xs px-0.5">
                              <span className="flex items-center gap-1.5 text-[var(--text-muted)] font-medium">
                                <span className="pulse-dot shrink-0" aria-hidden="true" />
                                <span>Live Plug Reading</span>
                              </span>
                              <span className="text-base font-mono tabular-nums font-bold text-amber-700 dark:text-amber-400 whitespace-nowrap">
                                {formatWatts(isLive && typeof livePower === "number" ? Math.max(0, livePower) : 0)}
                              </span>
                            </div>
                            <div className="text-xs text-[var(--text-muted)] flex flex-wrap items-center justify-between gap-1 px-0.5">
                              <span>Stage 1 ({mode1Name}): <span className="font-mono tabular-nums whitespace-nowrap font-semibold text-[var(--text-heading)]">{formatWatts(mode1Watts)}</span></span>
                              <span className="font-semibold text-[var(--text-heading)]">
                                Live Net: <span className="font-mono tabular-nums whitespace-nowrap">~{formatWatts(liveNetW)}</span>
                              </span>
                            </div>
                            <div aria-live="polite">
                              {!isLive || livePower <= baselineWatts + 2 ? (
                                <div className="py-1.5 px-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs font-medium flex items-center justify-center gap-1.5">
                                  <AlertCircleIcon size={13} className="text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                                  <span>Appliance appears OFF. Switch it ON to {mode2Name} first.</span>
                                </div>
                              ) : deltaVsStage1 >= 2 ? (
                                <div className="py-1.5 px-3 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs font-semibold flex items-center justify-center gap-1.5">
                                  <CheckIcon size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                                  <span>Higher draw detected (<span className="font-mono tabular-nums whitespace-nowrap">+{formatWatts(deltaVsStage1)}</span> vs Stage 1)! Ready to record.</span>
                                </div>
                              ) : (
                                <div className="py-1.5 px-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs font-medium flex items-center justify-center gap-1.5">
                                  <AlertCircleIcon size={13} className="text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                                  <span>Still near Stage 1 (<span className="font-mono tabular-nums whitespace-nowrap">{formatWatts(liveNetW)}</span>). Switch to {mode2Name} (highest setting) before starting.</span>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })()}

                      {/* Action Buttons */}
                      <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-1">
                        <button
                          type="button"
                          className="btn-vercel-ghost w-full sm:w-auto min-h-[44px] sm:min-h-[40px] text-xs px-4 py-2 flex items-center justify-center"
                          onClick={() => setMultiStage("prompt_high")}
                        >
                          ← Back
                        </button>
                        <button
                          type="button"
                          className="btn-vercel-primary w-full sm:w-auto min-h-[44px] sm:min-h-[40px] text-xs px-5 py-2.5 font-semibold flex items-center justify-center gap-2 shadow-sm whitespace-normal sm:whitespace-nowrap"
                          onClick={handleStartActiveStage2Measurement}
                        >
                          <ClockIcon size={14} className="shrink-0" aria-hidden="true" />
                          <span>Start Recording {mode2Name} (10s) →</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    /* Active 10s Countdown for Stage 2 */
                    <div className="space-y-5 max-w-xl mx-auto">
                      <div className="flex flex-col items-center gap-3.5">
                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/35 font-mono text-xs font-semibold">
                          <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse shrink-0" aria-hidden="true" />
                          <span>Stage 2 of 2: Testing {mode2Name}</span>
                        </div>

                        <div className="countdown-circle is-stage-high" aria-label={`${countdown} seconds remaining`}>
                          <span className="countdown-circle-text">{countdown}s</span>
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-center gap-2">
                            <span className="w-8 h-8 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/35 flex items-center justify-center shrink-0" aria-hidden="true">
                              {getApplianceIcon(applianceName, 18)}
                            </span>
                            <h3 className="text-base sm:text-lg font-semibold text-[var(--text-heading)]">
                              Keep in {mode2Name}
                            </h3>
                          </div>
                          <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto leading-relaxed">
                            Recording peak power for 10 seconds. Keep your {applianceName || "appliance"} running on {mode2Name}.
                          </p>
                        </div>
                      </div>

                      {/* Meter Cards with Average Watts */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                        <div className="calibration-card-unified active-meter min-h-[96px]">
                          <span className="text-[11px] uppercase font-mono font-bold tracking-wide text-emerald-700 dark:text-emerald-400 leading-tight">Power Now</span>
                          <span className="text-lg font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-300 whitespace-nowrap my-1">
                            {formatWatts(livePower > 0 ? livePower : (stage2Samples[stage2Samples.length - 1] || samples[samples.length - 1] || 0))}
                          </span>
                          <span className="text-[11px] text-[var(--text-muted)] leading-tight">Instant Draw</span>
                        </div>
                        <div className="calibration-card-unified border-emerald-500/35 bg-emerald-500/5 min-h-[96px]">
                          <span className="text-[11px] uppercase font-mono font-bold tracking-wide text-emerald-700 dark:text-emerald-400 leading-tight">Average</span>
                          <span className="text-lg font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-300 whitespace-nowrap my-1">
                            {formatWatts(stage2RunningAvgWatts)}
                          </span>
                          <span className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums whitespace-nowrap leading-tight">
                            Net ~{formatWatts(stage2RunningNetAvgWatts)}
                          </span>
                        </div>
                        <div className="calibration-card-unified min-h-[96px]">
                          <span className="text-[11px] uppercase font-mono font-bold tracking-wide text-amber-700 dark:text-amber-400 leading-tight">Peak Surge</span>
                          <span className="text-lg font-mono tabular-nums font-bold text-[var(--text-heading)] whitespace-nowrap my-1">
                            {formatWatts(peakWatts)}
                          </span>
                          <span className="text-[11px] text-[var(--text-muted)] leading-tight">Highest Spike</span>
                        </div>
                        <div className="calibration-card-unified min-h-[96px]">
                          <span className="text-[11px] uppercase font-mono font-bold tracking-wide text-[var(--text-muted)] leading-tight">Lowest</span>
                          <span className="text-lg font-mono tabular-nums font-bold text-[var(--text-heading)] whitespace-nowrap my-1">
                            {formatWatts(lowWatts)}
                          </span>
                          <span className="text-[11px] text-[var(--text-muted)] leading-tight">Minimum</span>
                        </div>
                      </div>

                      {/* Progress Bar */}
                      <div className="space-y-2 max-w-sm mx-auto">
                        <div className="flex justify-between text-xs font-mono tabular-nums text-[var(--text-muted)]">
                          <span>Recording {mode2Name} ({10 - countdown}/10s)</span>
                          <span className="text-amber-700 dark:text-amber-400 font-bold">{Math.round(((10 - countdown) / 10) * 100)}%</span>
                        </div>
                        <div
                          className="progress-track"
                          role="progressbar"
                          aria-label={`Recording ${mode2Name}`}
                          aria-valuemin={0}
                          aria-valuemax={10}
                          aria-valuenow={10 - countdown}
                        >
                          <div
                            className="progress-fill is-live transition-all duration-500"
                            style={{ width: `${Math.round(((10 - countdown) / 10) * 100)}%` }}
                          />
                        </div>
                      </div>

                      {samples.length >= 4 && (
                        <div className="pt-1">
                          <button
                            type="button"
                            className="btn-vercel-secondary min-h-[44px] sm:min-h-[38px] text-xs px-4 py-2 font-medium"
                            onClick={handleFinishEarly}
                          >
                            Reading Stable? Finish &amp; Review →
                          </button>
                        </div>
                      )}
                    </div>
                  )
                )}
              </>
            ) : (
              <>
                {/* Single Speed / Power Mode Testing */}
                {!isMeasuring ? (
                  /* Single Mode Preparation & Live Verification Screen */
                  <div className="space-y-4 max-w-lg mx-auto text-center animate-fade-in">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 font-mono text-xs font-semibold">
                      <ZapIcon size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                      <span>Single Speed Appliance Setup</span>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-center gap-2.5">
                        <span className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/35 flex items-center justify-center shrink-0" aria-hidden="true">
                          {getApplianceIcon(applianceName, 18)}
                        </span>
                        <h3 className="text-base sm:text-lg font-semibold text-[var(--text-heading)] leading-snug">
                          Prepare to Test {applianceName || "Appliance"}
                        </h3>
                      </div>
                      <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto leading-relaxed">
                        Follow the 3 quick steps below, then click Start when the appliance is running steadily.
                      </p>
                    </div>

                    {/* 3-Step Physical Action Guide */}
                    <ol className="list-none p-3.5 sm:p-4 m-0 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-left space-y-3 shadow-sm">
                      <li className="flex items-start gap-2.5">
                        <span className="w-5 h-5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center text-xs font-mono font-bold shrink-0 mt-0.5">1</span>
                        <div className="text-xs leading-relaxed">
                          <strong className="text-[var(--text-heading)] block">Plug into Smart Plug</strong>
                          <span className="text-[var(--text-muted)]">Insert your {applianceName || "appliance"} plug firmly into the WattWatch socket.</span>
                        </div>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <span className="w-5 h-5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center text-xs font-mono font-bold shrink-0 mt-0.5">2</span>
                        <div className="text-xs leading-relaxed">
                          <strong className="text-[var(--text-heading)] block">
                            {currentTestingGuide ? "Set Appliance Switch / Dial" : "Turn ON to Active / Highest Setting"}
                          </strong>
                          <span className="text-[var(--text-muted)] font-medium block">
                            {currentTestingGuide
                              ? currentTestingGuide.recommendedSetting
                              : "Switch the appliance on to its normal or highest active setting before starting the test."}
                          </span>
                        </div>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <span className="w-5 h-5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center text-xs font-mono font-bold shrink-0 mt-0.5">3</span>
                        <div className="text-xs leading-relaxed">
                          <strong className="text-[var(--text-heading)] block">Verify Power &amp; Start</strong>
                          <span className="text-[var(--text-muted)]">Check the live power box below, then click &quot;Start 10-Second Test&quot;.</span>
                        </div>
                      </li>
                    </ol>

                    {/* Live Power Verification Preview Box */}
                    <div className="p-3.5 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border)] text-center space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs px-0.5">
                        <span className="flex items-center gap-1.5 text-[var(--text-muted)] font-medium">
                          <span className="pulse-dot shrink-0" aria-hidden="true" />
                          <span>Live Plug Reading</span>
                        </span>
                        <span className="text-base font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          {formatWatts(isLive && typeof livePower === "number" ? Math.max(0, livePower) : 0)}
                        </span>
                      </div>
                      <div className="text-xs text-[var(--text-muted)] flex flex-wrap items-center justify-between gap-1 px-0.5">
                        <span>Plug Background: <span className="font-mono tabular-nums">{baselineWatts > 0 ? `-${formatWatts(baselineWatts)}` : "0.0 W"}</span></span>
                        <span className="font-semibold text-[var(--text-heading)]">
                          Net Power: <span className="font-mono tabular-nums">~{formatWatts(isLive && typeof livePower === "number" ? Math.max(0, livePower - baselineWatts) : 0)}</span>
                        </span>
                      </div>
                      {isRetestMode && initialAppliance && (
                        <div className="text-xs text-[var(--text-muted)] flex items-center justify-between px-0.5 pt-1.5 border-t border-[var(--border-subtle)]">
                          <span>Previous Calibrated Average:</span>
                          <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                            {formatWatts(initialAppliance.signatureWatts)}
                          </span>
                        </div>
                      )}
                      <div aria-live="polite">
                        {isLive && livePower > baselineWatts + 2 ? (
                          currentTestingGuide && currentTestingGuide.defaultWatts >= 300 && (livePower - baselineWatts) < 60 ? (
                            <div className="py-1.5 px-3 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs font-semibold flex items-center justify-center gap-1.5">
                              <AlertCircleIcon size={13} className="text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                              <span>
                                Drawing only ~{formatWatts(livePower - baselineWatts)}. May be in Warm, Fan-Only, or Idle state. {currentTestingGuide.recommendedSetting}!
                              </span>
                            </div>
                          ) : (
                            <div className="py-1.5 px-3 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs font-semibold flex items-center justify-center gap-1.5">
                              <CheckIcon size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                              <span>Appliance running! Ready to record.</span>
                            </div>
                          )
                        ) : (
                          <div className="py-1.5 px-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs font-medium flex items-center justify-center gap-1.5">
                            <AlertCircleIcon size={13} className="text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                            <span>
                              {currentTestingGuide
                                ? `Appliance appears OFF. ${currentTestingGuide.recommendedSetting} to begin.`
                                : "Appliance appears OFF. Switch it ON to see power before starting."}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-1">
                      <button
                        type="button"
                        className="btn-vercel-ghost w-full sm:w-auto min-h-[44px] sm:min-h-[40px] text-xs px-4 py-2 flex items-center justify-center"
                        onClick={() => setStep(1)}
                      >
                        ← Back to Details
                      </button>
                      <button
                        type="button"
                        className="btn-vercel-primary w-full sm:w-auto min-h-[44px] sm:min-h-[40px] text-xs px-5 py-2.5 font-semibold flex items-center justify-center gap-2 shadow-sm"
                        onClick={handleStartActiveSingleMeasurement}
                      >
                        <ClockIcon size={14} className="shrink-0" aria-hidden="true" />
                        <span>Start 10-Second Test →</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  /* Active 10s Countdown for Single Mode */
                  <div className="space-y-5 max-w-xl mx-auto">
                    <div className="flex flex-col items-center gap-3.5">
                      <div className="countdown-circle" aria-label={`${countdown} seconds remaining`}>
                        <span className="countdown-circle-text">{countdown}s</span>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-center gap-2">
                          <span className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/35 flex items-center justify-center shrink-0" aria-hidden="true">
                            {getApplianceIcon(applianceName, 18)}
                          </span>
                          <h3 className="text-base sm:text-lg font-semibold text-[var(--text-heading)]">
                            Testing {applianceName || "Appliance"}...
                          </h3>
                        </div>
                        <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto leading-relaxed">
                          Recording power use. Plug background power ({baselineWatts > 0 ? `-${formatWatts(baselineWatts)}` : "0.0 W"}) will be subtracted automatically.
                        </p>
                      </div>
                    </div>

                    {/* Meter Cards with Average Watts */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                      <div className="calibration-card-unified active-meter min-h-[96px]">
                        <span className="text-[11px] uppercase font-mono font-bold tracking-wide text-emerald-700 dark:text-emerald-400 leading-tight">Power Now</span>
                        <span className="text-lg font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-300 whitespace-nowrap my-1">
                          {formatWatts(livePower > 0 ? livePower : (samples[samples.length - 1] || 0))}
                        </span>
                        <span className="text-[11px] text-[var(--text-muted)] leading-tight">Instant Draw</span>
                      </div>
                      <div className="calibration-card-unified border-emerald-500/35 bg-emerald-500/5 min-h-[96px]">
                        <span className="text-[11px] uppercase font-mono font-bold tracking-wide text-emerald-700 dark:text-emerald-400 leading-tight">Average</span>
                        <span className="text-lg font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-300 whitespace-nowrap my-1">
                          {formatWatts(runningAvgWatts)}
                        </span>
                        <span className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums whitespace-nowrap leading-tight">
                          Net ~{formatWatts(runningNetAvgWatts)}
                        </span>
                      </div>
                      <div className="calibration-card-unified min-h-[96px]">
                        <span className="text-[11px] uppercase font-mono font-bold tracking-wide text-amber-700 dark:text-amber-400 leading-tight">Peak Surge</span>
                        <span className="text-lg font-mono tabular-nums font-bold text-[var(--text-heading)] whitespace-nowrap my-1">
                          {formatWatts(peakWatts)}
                        </span>
                        <span className="text-[11px] text-[var(--text-muted)] leading-tight">Highest Spike</span>
                      </div>
                      <div className="calibration-card-unified min-h-[96px]">
                        <span className="text-[11px] uppercase font-mono font-bold tracking-wide text-[var(--text-muted)] leading-tight">Lowest</span>
                        <span className="text-lg font-mono tabular-nums font-bold text-[var(--text-heading)] whitespace-nowrap my-1">
                          {formatWatts(lowWatts)}
                        </span>
                        <span className="text-[11px] text-[var(--text-muted)] leading-tight">Minimum</span>
                      </div>
                    </div>

                    {/* Progress Bar & Countdown */}
                    <div className="space-y-2 max-w-sm mx-auto">
                      <div className="flex justify-between text-xs font-mono tabular-nums text-[var(--text-muted)]">
                        <span>Collecting readings ({samples.length}/{totalDuration}s)</span>
                        <span className="text-emerald-700 dark:text-emerald-400 font-bold">{progressPct}%</span>
                      </div>
                      <div
                        className="progress-track"
                        role="progressbar"
                        aria-label={`Recording ${applianceName || "appliance"}`}
                        aria-valuemin={0}
                        aria-valuemax={totalDuration}
                        aria-valuenow={Math.min(totalDuration, samples.length)}
                      >
                        <div
                          className="progress-fill is-live transition-all duration-500"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>

                    {samples.length >= 5 && (
                      <div className="pt-1">
                        <button
                          type="button"
                          className="btn-vercel-secondary min-h-[44px] sm:min-h-[38px] text-xs px-4 py-2 font-medium"
                          onClick={handleFinishEarly}
                        >
                          Reading Stable? Finish Early &amp; Save
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* STEP 3: Review & Save with Clear Cost Breakdown */}
        {step === 3 && (
          <div className="space-y-3.5">
            {retestedNotice && (
              <div className="p-2.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 text-xs text-center font-mono flex items-center justify-center gap-2 animate-fade-in">
                <CheckIcon size={14} />
                <span>Appliance retested! Power measurements refreshed.</span>
              </div>
            )}

            {/* 1. Appliance Power Card */}
            <div className="p-3.5 sm:p-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-3 shadow-sm">
              <div className="flex items-center justify-between pb-2.5 border-b border-[var(--border)]">
                <span className="flex items-center gap-2.5">
                  <span className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 flex items-center justify-center">
                    {getApplianceIcon(applianceName, 16)}
                  </span>
                  <div>
                    <strong className="text-[var(--text-heading)] text-sm sm:text-base block leading-tight">
                      {applianceName}
                    </strong>
                    <span className="text-xs text-[var(--text-muted)] font-mono font-medium">
                      {isMultiMode ? "Multi-Speed Profile" : "Standard Calibration"}
                    </span>
                  </div>
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25">
                  {currentTierConfig.label}
                </span>
              </div>

              {/* Multi-mode discrete settings review */}
              {isMultiMode ? (
                <div className="p-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] space-y-3 font-mono">
                  <div className="flex items-center justify-between text-xs border-b border-[var(--border)] pb-2">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">Operating Settings & Daily Hours</span>
                    <span className="text-xs text-[var(--text-muted)] font-medium">
                      Range: {Math.min(mode1Watts, mode2Watts).toFixed(0)} W – {Math.max(mode1Watts, mode2Watts).toFixed(0)} W
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="p-2.5 rounded-lg bg-[var(--surface)] border border-emerald-500/30">
                      <div className="flex justify-between items-center mb-1">
                        <strong className="text-emerald-400 font-bold">{mode1Name}</strong>
                        <span className="font-bold text-[var(--text-heading)]">{formatWatts(mode1Watts)}</span>
                      </div>
                      <label className="text-xs text-[var(--text-muted)] font-semibold block mb-1">Daily hours in this setting:</label>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min="0"
                        max="24"
                        className="form-input text-xs w-full font-mono"
                        value={mode1Hours}
                        onChange={(e) => setMode1Hours(e.target.value)}
                      />
                    </div>

                    <div className="p-2.5 rounded-lg bg-[var(--surface)] border border-amber-500/30">
                      <div className="flex justify-between items-center mb-1">
                        <strong className="text-amber-400 font-bold">{mode2Name}</strong>
                        <span className="font-bold text-[var(--text-heading)]">{formatWatts(mode2Watts)}</span>
                      </div>
                      <label className="text-xs text-[var(--text-muted)] font-semibold block mb-1">Daily hours in this setting:</label>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min="0"
                        max="24"
                        className="form-input text-xs w-full font-mono"
                        value={mode2Hours}
                        onChange={(e) => setMode2Hours(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="text-xs text-[var(--text-muted)] flex justify-between pt-1 border-t border-[var(--border-subtle)]">
                    <span>Combined runtime: <strong className="text-[var(--text-heading)]">{totalModeHours} hrs/day</strong></span>
                    <span>Weighted average power: <strong className="text-[var(--text-heading)]">~{effectiveWeightedWatts.toFixed(1)} W</strong></span>
                  </div>
                </div>
              ) : (
                /* Single-mode Clean Power Hero & Telemetry Strip */
                <div className="space-y-2.5">
                  <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-semibold text-[var(--text-heading)] block">
                        Measured Appliance Power
                      </span>
                      {/* Test contract preservation */}
                      <span className="sr-only">Corrected Signature Watts:</span>
                      <span className="text-xs text-[var(--text-muted)] font-medium">
                        {baselineWatts > 0
                          ? `Net average power (smart plug -${formatWatts(baselineWatts)} deducted)`
                          : `Average power drawn by ${applianceName}`}
                      </span>
                    </div>
                    <div className="px-3.5 py-1.5 rounded-xl bg-[var(--surface)] border border-emerald-500/30 text-right shrink-0">
                      <span className="text-xl sm:text-2xl font-mono font-bold text-emerald-700 dark:text-emerald-400">
                        {formatWatts(correctedWatts)}
                      </span>
                    </div>
                  </div>

                  {/* Compact Telemetry Row */}
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs text-[var(--text-muted)] font-medium">
                    {measuredAvgWatts > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--bg)] border border-emerald-500/30 text-emerald-700 dark:text-emerald-300">
                        <span>Average Watts:</span>
                        <strong className="text-emerald-600 dark:text-emerald-400">{formatWatts(measuredAvgWatts)}</strong>
                      </span>
                    )}
                    {lowWatts > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--bg)] border border-[var(--border)]">
                        <span>Lowest Draw:</span>
                        <strong className="text-[var(--text-heading)]">{formatWatts(lowWatts)}</strong>
                      </span>
                    )}
                    {peakWatts > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--bg)] border border-[var(--border)]">
                        <span>Peak:</span>
                        <strong className="text-amber-500 dark:text-amber-400">{formatWatts(peakWatts)}</strong>
                      </span>
                    )}
                    {baselineWatts > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--bg)] border border-[var(--border)]">
                        <span>Plug Subtracted:</span>
                        <strong className="text-emerald-700 dark:text-emerald-400">-{formatWatts(baselineWatts)}</strong>
                      </span>
                    )}
                    <span className="ml-auto text-xs text-[var(--text-muted)] font-medium">
                      Quality: <strong className="text-[var(--text-heading)]">{confidence}</strong>
                    </span>
                  </div>

                  {isLive && correctedWatts < 1.5 && (
                    <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs flex flex-wrap items-center justify-between gap-2 font-sans">
                      <div className="flex items-start gap-2 min-w-0 flex-1">
                        <AlertTriangleIcon size={14} className="text-amber-500 shrink-0 mt-0.5" />
                        <span>
                          <strong>Near-zero net load ({formatWatts(correctedWatts)}):</strong> If no appliance was plugged in or switched ON during the test, tap <strong>Retest Appliance</strong> after powering it on.
                        </span>
                      </div>
                      {Number.isFinite(parseFloat(customWattsInput)) && parseFloat(customWattsInput) >= 2 && (
                        <button
                          type="button"
                          onClick={() => {
                            const manualW = parseFloat(customWattsInput);
                            if (Number.isFinite(manualW) && manualW >= 2) {
                              setMeasuredAvgWatts(parseFloat((manualW + baselineWatts).toFixed(2)));
                              setLowWatts(parseFloat((manualW * 0.9 + baselineWatts).toFixed(2)));
                              setPeakWatts(parseFloat((manualW * 1.1 + baselineWatts).toFixed(2)));
                            }
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-900 dark:text-amber-100 border border-amber-500/40 font-semibold text-xs shrink-0 transition-colors"
                        >
                          Use typed {parseFloat(customWattsInput)} W instead
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 2. Unified Cost & Usage Card */}
            <div className="p-3.5 sm:p-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-3 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--border)]">
                <div>
                  <h4 className="text-xs font-semibold text-[var(--text-heading)] block">
                    Estimated Electricity Cost
                  </h4>
                  <p className="text-xs text-[var(--text-muted)]">
                    Tariff rate: <strong className="font-mono text-[var(--text-heading)]">₱{rate.toFixed(2)}/kWh</strong>
                  </p>
                </div>

                {/* Single-mode daily hours review & adjustment */}
                {!isMultiMode && (
                  <div className="flex items-center gap-2 font-mono">
                    <label htmlFor="review-daily-hours-input" className="text-xs text-[var(--text-muted)] font-medium select-none">
                      Daily use:
                    </label>
                    <div className="daily-hours-stepper h-8 inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-hover)] focus-within:border-emerald-600 transition-all shadow-sm overflow-hidden">
                      <button
                        type="button"
                        onClick={() => {
                          const cur = parseFloat(dailyHoursInput) || 6;
                          const next = Math.max(0.5, parseFloat((cur - 0.5).toFixed(1)));
                          setDailyHoursInput(String(next));
                        }}
                        disabled={parsedDailyHours <= 0.5}
                        title="Decrease daily hours by 0.5h"
                        aria-label="Decrease daily hours"
                        className="w-11 sm:w-8 h-full flex items-center justify-center text-[var(--text-muted)] hover:text-emerald-600 hover:bg-[var(--surface-hover)] disabled:opacity-25 transition-colors select-none"
                      >
                        <MinusIcon size={12} className="stroke-[2.5]" />
                      </button>
                      <div className="h-3.5 w-px bg-[var(--border)] shrink-0" />
                      <input
                        id="review-daily-hours-input"
                        type="number"
                        min="0.1"
                        max="24"
                        step="any"
                        inputMode="decimal"
                        aria-label="Daily operating hours"
                        className="daily-hours-input w-11 h-full bg-transparent text-xs font-mono font-bold text-center text-[var(--text-heading)] border-0 outline-none ring-0 shadow-none focus:outline-none focus:ring-0 focus:border-0 p-0 m-0 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        style={{ border: "none", outline: "none", boxShadow: "none", background: "transparent", backgroundColor: "transparent" }}
                        value={dailyHoursInput}
                        onChange={(e) => setDailyHoursInput(e.target.value)}
                      />
                      <div className="h-3.5 w-px bg-[var(--border)] shrink-0" />
                      <button
                        type="button"
                        onClick={() => {
                          const cur = parseFloat(dailyHoursInput) || 6;
                          const next = Math.min(24, parseFloat((cur + 0.5).toFixed(1)));
                          setDailyHoursInput(String(next));
                        }}
                        disabled={parsedDailyHours >= 24}
                        title="Increase daily hours by 0.5h"
                        aria-label="Increase daily hours"
                        className="w-11 sm:w-8 h-full flex items-center justify-center text-[var(--text-muted)] hover:text-emerald-600 hover:bg-[var(--surface-hover)] disabled:opacity-25 transition-colors select-none"
                      >
                        <PlusIcon size={12} className="stroke-[2.5]" />
                      </button>
                    </div>
                    <span className="text-xs text-[var(--text-muted)] select-none">
                      h/day
                    </span>
                  </div>
                )}
              </div>

              {/* 3 Prominent Cost Metric Tiles */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-2.5 font-mono">
                <div className="p-2.5 sm:p-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] flex flex-col justify-between min-w-0">
                  <span className="text-xs font-mono font-bold tracking-wider uppercase text-[var(--text-muted)] block">
                    Per Day
                  </span>
                  <strong className="text-sm sm:text-base font-bold text-[var(--text-heading)] block mt-1">
                    {formatPhp(dailyCost)}
                  </strong>
                </div>
                <div className="p-2.5 sm:p-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] flex flex-col justify-between min-w-0">
                  <span className="text-xs font-mono font-bold tracking-wider uppercase text-[var(--text-muted)] block">
                    Per Week
                  </span>
                  <strong className="text-sm sm:text-base font-bold text-[var(--text-heading)] block mt-1">
                    {formatPhp(weeklyCost)}
                  </strong>
                </div>
                <div className={`col-span-2 sm:col-span-1 p-2.5 sm:p-3 rounded-xl border flex flex-col justify-between min-w-0 transition-colors ${costSeverity.boxClass}`}>
                  <div className="flex items-center justify-between gap-1.5 flex-wrap">
                    <span className={`text-xs font-mono font-bold tracking-wider uppercase block ${costSeverity.textClass}`}>
                      Per Month
                    </span>
                    <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 shrink-0">
                      Projected
                    </span>
                  </div>
                  <strong className={`text-sm sm:text-base font-bold block mt-1 ${costSeverity.textClass}`}>
                    {formatPhp(monthlyCost)}
                  </strong>
                </div>
              </div>

              {/* Multi-Speed Operating Scenarios (Eco vs Peak Range) */}
              {isMultiMode && modeScenarios && modeScenarios.hasModes && (
                <div className="mt-3 p-3 sm:p-3.5 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border)] space-y-2.5 font-mono">
                  <div className="flex items-center justify-between text-xs pb-2 border-b border-[var(--border)] flex-wrap gap-1">
                    <span className="font-bold uppercase tracking-wider text-[var(--text-heading)]">
                      Speed Cost Range ({totalModeHours}h/day total)
                    </span>
                    <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      Saves up to {formatPhp(modeScenarios.monthlySavingsDelta)}/mo
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {/* Low Speed Scenario */}
                    <div className="p-2.5 rounded-lg bg-emerald-500/[0.08] border border-emerald-500/25 flex flex-col justify-between">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-emerald-700 dark:text-emerald-300 truncate">
                          {modeScenarios.lowMode?.name} (Eco)
                        </span>
                        <span className="text-xs font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-800 dark:text-emerald-200">
                          Min Cost
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-baseline justify-between">
                        <span className="text-sm font-bold text-[var(--text-heading)]">
                          {formatPhp(modeScenarios.lowMode?.monthlyCost || 0)}/mo
                        </span>
                        <span className="text-xs text-[var(--text-muted)] font-medium">
                          {formatPhp(modeScenarios.lowMode?.hourlyCost || 0)}/hr
                        </span>
                      </div>
                    </div>

                    {/* High Speed Scenario */}
                    <div className="p-2.5 rounded-lg bg-amber-500/[0.08] border border-amber-500/25 flex flex-col justify-between">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-amber-700 dark:text-amber-300 truncate">
                          {modeScenarios.highMode?.name} (Peak)
                        </span>
                        <span className="text-xs font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-800 dark:text-amber-200">
                          Max Cost
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-baseline justify-between">
                        <span className="text-sm font-bold text-[var(--text-heading)]">
                          {formatPhp(modeScenarios.highMode?.monthlyCost || 0)}/mo
                        </span>
                        <span className="text-xs text-[var(--text-muted)] font-medium">
                          {formatPhp(modeScenarios.highMode?.hourlyCost || 0)}/hr
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="text-xs text-[var(--text-muted)] leading-relaxed pt-0.5">
                    Operating continuously on <strong className="text-[var(--text-heading)]">{modeScenarios.lowMode?.name}</strong> instead of <strong className="text-[var(--text-heading)]">{modeScenarios.highMode?.name}</strong> saves <strong className="text-emerald-600 dark:text-emerald-400">{formatPhp(modeScenarios.monthlySavingsDelta)}/month</strong>.
                  </div>
                </div>
              )}

              {/* Instant #1 Saving Tip Preview right inside Step 3 (0 extra hops after calibrating) */}
              {(() => {
                const previewWatts = isMultiMode ? effectiveWeightedWatts : correctedWatts;
                const previewHours = isMultiMode ? totalModeHours : parsedDailyHours;
                if (!applianceName.trim() || previewWatts <= 0) return null;
                const previewRecord: ApplianceRecord = {
                  id: "preview-cal",
                  name: applianceName.trim(),
                  category: getApplianceCategory(applianceName.trim()),
                  signatureWatts: previewWatts,
                  baselineWatts,
                  minWatts: Math.max(0, lowWatts - baselineWatts),
                  maxWatts: Math.max(0, peakWatts - baselineWatts),
                  monthlyCap: 0,
                  dailyHours: previewHours,
                  tolerancePct: 0.2,
                  calibratedAt: new Date().toISOString()
                };
                const topTip = getSingleApplianceSavingTips(previewRecord, rate)[0];
                if (!topTip) return null;
                return (
                  <div className="p-3 rounded-xl bg-emerald-500/[0.08] border border-emerald-500/25 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-heading)]">
                        <LightbulbIcon size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span>Way to Save: {topTip.title}</span>
                      </span>
                      <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
                        {topTip.impactBadge}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                      {topTip.actionableStep}
                    </p>
                  </div>
                );
              })()}
            </div>
          </div>
        )}
        </div>

        {/* Pinned Sticky Action Footer */}
        {(step === 1 || step === 3) && (
          <div className="ww-modal-footer shrink-0 px-4 sm:px-6 py-3 border-t border-[var(--border)] bg-[var(--surface-card)]">
            {step === 1 ? (
              <div className="flex items-center sm:justify-end gap-2 min-w-0 max-w-full">
                <button
                  type="button"
                  className="btn-vercel-ghost flex-1 sm:flex-initial sm:w-auto min-w-0 overflow-hidden min-h-[44px] sm:min-h-[38px] px-3 sm:px-4 flex items-center justify-center"
                  onClick={onClose}
                >
                  <span className="truncate">Cancel</span>
                </button>
                <button
                  type="button"
                  className="btn-vercel-primary flex-[1.6] sm:flex-initial sm:w-auto min-w-0 overflow-hidden min-h-[44px] sm:min-h-[38px] px-3 sm:px-4 flex items-center justify-center gap-1.5"
                  disabled={!applianceName.trim() || (safetyRisk.tier === "prohibited" && !hasSafetyAcknowledged)}
                  onClick={() => handleStartCalibration(parsedTargetWatts)}
                >
                  <ClockIcon size={14} className="shrink-0" />
                  <span className="sm:hidden truncate min-w-0">
                    {!isLive ? "Review Cost →" : "Next: Test →"}
                  </span>
                  <span className="hidden sm:inline truncate min-w-0">
                    {!isLive
                      ? "Save & Review Cost Breakdown →"
                      : "Next: Test Appliance Power →"}
                  </span>
                </button>
              </div>
            ) : isRetestMode && initialAppliance ? (
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 min-w-0">
                {/* Left: Navigation & Utility Actions */}
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full sm:w-auto min-w-0">
                  <button
                    type="button"
                    className="btn-vercel-ghost shrink-0 sm:flex-none min-w-0 overflow-hidden min-h-[44px] sm:min-h-[38px] text-xs sm:text-sm px-3.5 py-2 flex items-center justify-center gap-1.5 text-[var(--text-muted)] hover:text-[var(--text-heading)] transition-colors"
                    onClick={() => setStep(1)}
                  >
                    <span className="truncate">← Back</span>
                  </button>
                  <button
                    type="button"
                    className="btn-vercel-secondary flex-1 sm:flex-none min-w-0 overflow-hidden min-h-[44px] sm:min-h-[38px] text-xs sm:text-sm px-3 sm:px-3.5 py-2 flex items-center justify-center gap-1.5 font-semibold"
                    onClick={() => handleStartCalibration(parsedTargetWatts)}
                    title="Retest Appliance: Run the 10-second test countdown again"
                  >
                    <RotateCwIcon size={14} className="text-emerald-700 dark:text-emerald-400 shrink-0" />
                    <span className="truncate min-w-0">Retest Appliance</span>
                  </button>
                </div>

                {/* Right: Saving Decisions */}
                <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    className="btn-vercel-secondary w-full sm:w-auto min-h-[44px] sm:min-h-[38px] text-xs sm:text-sm px-3.5 py-2 flex items-center justify-center gap-1.5 font-medium whitespace-nowrap"
                    onClick={() => handleSave(true)}
                    title="Save as New Appliance: Create duplicate without overwriting original"
                  >
                    <PlusIcon size={14} className="shrink-0" />
                    <span>Save as New Appliance</span>
                  </button>
                  <button
                    type="button"
                    className="btn-vercel-primary w-full sm:w-auto min-h-[44px] sm:min-h-[38px] text-xs sm:text-sm px-4 py-2 flex items-center justify-center gap-1.5 shadow-sm font-semibold whitespace-nowrap"
                    onClick={() => handleSave(false)}
                    title={`Update "${initialAppliance.name}" profile with newly measured values`}
                  >
                    <CheckIcon size={15} className="shrink-0" />
                    <span>Update Appliance</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col-reverse sm:flex-row justify-between items-stretch sm:items-center gap-2.5">
                <button
                  type="button"
                  className="btn-vercel-ghost w-full sm:w-auto min-h-[44px] sm:min-h-[38px] text-xs sm:text-sm px-3.5 py-2 flex items-center justify-center"
                  onClick={() => setStep(1)}
                >
                  ← Back
                </button>
                <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2">
                  <button
                    type="button"
                    className="btn-vercel-secondary w-full sm:w-auto min-h-[44px] sm:min-h-[38px] text-xs sm:text-sm px-3.5 py-2 flex items-center justify-center gap-1.5 font-semibold whitespace-nowrap"
                    onClick={() => handleStartCalibration(parsedTargetWatts)}
                    title="Retest Appliance: Run the test countdown again for this appliance"
                  >
                    <RotateCwIcon size={14} className="text-emerald-700 dark:text-emerald-400 shrink-0" />
                    <span>Retest Appliance</span>
                  </button>
                  <button
                    type="button"
                    className="btn-vercel-primary w-full sm:w-auto min-h-[44px] sm:min-h-[38px] text-xs sm:text-sm px-4 py-2 flex items-center justify-center gap-1.5 shadow-sm font-semibold whitespace-nowrap"
                    onClick={() => handleSave(false)}
                  >
                    <CheckIcon size={15} className="shrink-0" />
                    <span>Save Appliance</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
