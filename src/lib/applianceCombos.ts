import type { ApplianceRecord } from "@/types";
import { calculateMonthlyEnergyKwh, calculateMonthlyCost } from "./calculations.ts";
import { formatPhp, formatWatts } from "./formatters.ts";

export type ApplianceCategory =
  | "charger"
  | "computing"
  | "fan"
  | "ac"
  | "refrigerator"
  | "cooking_thermal"
  | "tv_media"
  | "laundry"
  | "lighting"
  | "general";

export interface ComboSavingTip {
  id: string;
  title: string;
  category:
    | "phantom_vampire_load"
    | "airflow_thermostat_convection"
    | "heat_buffer_compressor"
    | "entertainment_standby"
    | "stagger_high_heat"
    | "gan_charger_consolidation"
    | "dominant_power_hog"
    | "group_reduction";
  categoryBadge: string;
  description: string;
  actionableStep: string;
  impactBadge: string;
  involvedAppliances: string[];
}

export interface CombinedAppliancesSummary {
  appliances: ApplianceRecord[];
  totalWatts: number;
  averageHours: number;
  dailyKwh: number;
  dailyCost: number;
  weeklyKwh: number;
  weeklyCost: number;
  monthlyKwh: number;
  monthlyCost: number;
  annualCost: number;
  dominantAppliance: {
    appliance: ApplianceRecord;
    percentage: number;
    monthlyCost: number;
  } | null;
  tips: ComboSavingTip[];
}

/**
 * Classifies an appliance name into functional categories for combo synergy rules.
 */
export function getApplianceCategory(name: string): ApplianceCategory {
  const lower = (name || "").toLowerCase().trim();

  // 1. Phone / Mobile / Charger (must check laptop before generic charger)
  if (
    lower.includes("laptop") ||
    lower.includes("macbook") ||
    lower.includes("pc") ||
    lower.includes("computer") ||
    lower.includes("desktop")
  ) {
    return "computing";
  }

  if (
    lower.includes("phone") ||
    lower.includes("charger") ||
    lower.includes("mobile") ||
    lower.includes("smartphone") ||
    lower.includes("tablet") ||
    lower.includes("ipad") ||
    lower.includes("power bank") ||
    lower.includes("powerbank")
  ) {
    return "charger";
  }

  // 2. Air Conditioning
  if (
    lower.includes("aircon") ||
    lower.includes("air con") ||
    lower.includes("air conditioner") ||
    lower.includes("ac ") ||
    lower.endsWith("ac") ||
    lower.startsWith("ac") ||
    lower.includes("hvac")
  ) {
    return "ac";
  }

  // 3. Electric Fan
  if (
    lower.includes("fan") ||
    lower.includes("blower") ||
    lower.includes("ventilator") ||
    lower.includes("cooler")
  ) {
    return "fan";
  }

  // 4. Refrigerator / Freezer
  if (
    lower.includes("fridge") ||
    lower.includes("refrigerator") ||
    lower.includes("freezer") ||
    lower.includes("chiller")
  ) {
    return "refrigerator";
  }

  // 5. Cooking & Thermal Heating
  if (
    lower.includes("cooker") ||
    lower.includes("rice") ||
    lower.includes("kettle") ||
    lower.includes("water heater") ||
    lower.includes("boiler") ||
    lower.includes("microwave") ||
    lower.includes("oven") ||
    lower.includes("stove") ||
    lower.includes("fryer") ||
    lower.includes("pot") ||
    lower.includes("induction") ||
    lower.includes("toaster") ||
    lower.includes("thermos") ||
    lower.includes("dispenser")
  ) {
    return "cooking_thermal";
  }

  // 6. Television & Entertainment
  if (
    lower.includes("tv") ||
    lower.includes("television") ||
    lower.includes("monitor") ||
    lower.includes("screen") ||
    lower.includes("display") ||
    lower.includes("console") ||
    lower.includes("sound") ||
    lower.includes("speaker")
  ) {
    return "tv_media";
  }

  // 7. Laundry & Cleaning
  if (
    lower.includes("wash") ||
    lower.includes("dryer") ||
    lower.includes("laundry") ||
    lower.includes("iron")
  ) {
    return "laundry";
  }

  // 8. Lighting
  if (
    lower.includes("bulb") ||
    lower.includes("light") ||
    lower.includes("lamp") ||
    lower.includes("led")
  ) {
    return "lighting";
  }

  return "general";
}

/**
 * Calculates aggregated statistics across a list of combined appliances.
 */
export function calculateCombinedAppliances(
  appliances: ApplianceRecord[],
  rate = 14.83
): CombinedAppliancesSummary {
  if (!appliances || appliances.length === 0) {
    return {
      appliances: [],
      totalWatts: 0,
      averageHours: 0,
      dailyKwh: 0,
      dailyCost: 0,
      weeklyKwh: 0,
      weeklyCost: 0,
      monthlyKwh: 0,
      monthlyCost: 0,
      annualCost: 0,
      dominantAppliance: null,
      tips: []
    };
  }

  const totalWatts = appliances.reduce((sum, app) => sum + (app.signatureWatts || 0), 0);
  const totalDailyHours = appliances.reduce((sum, app) => sum + (app.dailyHours ?? 4), 0);
  const averageHours = totalDailyHours / appliances.length;

  // Individual usage calculations
  const perApplianceBreakdown = appliances.map((app) => {
    const h = app.dailyHours ?? 4;
    const dailyKwh = ((app.signatureWatts || 0) * h) / 1000;
    const dailyCost = dailyKwh * rate;
    const monthlyKwh = calculateMonthlyEnergyKwh(app.signatureWatts, h);
    const monthlyCost = calculateMonthlyCost(monthlyKwh, rate);
    return {
      app,
      dailyKwh,
      dailyCost,
      monthlyKwh,
      monthlyCost
    };
  });

  const dailyKwh = perApplianceBreakdown.reduce((sum, item) => sum + item.dailyKwh, 0);
  const dailyCost = perApplianceBreakdown.reduce((sum, item) => sum + item.dailyCost, 0);
  const weeklyKwh = dailyKwh * 7;
  const weeklyCost = dailyCost * 7;
  const monthlyKwh = perApplianceBreakdown.reduce((sum, item) => sum + item.monthlyKwh, 0);
  const monthlyCost = perApplianceBreakdown.reduce((sum, item) => sum + item.monthlyCost, 0);
  const annualCost = monthlyCost * 12;

  // Find dominant power hog
  let dominantAppliance: CombinedAppliancesSummary["dominantAppliance"] = null;
  if (monthlyCost > 0 && appliances.length > 1) {
    const sorted = [...perApplianceBreakdown].sort((a, b) => b.monthlyCost - a.monthlyCost);
    const top = sorted[0];
    const pct = Math.round((top.monthlyCost / monthlyCost) * 100);
    if (pct >= 55) {
      dominantAppliance = {
        appliance: top.app,
        percentage: pct,
        monthlyCost: top.monthlyCost
      };
    }
  }

  const tips = generateComboSavingTips(appliances, rate);

  return {
    appliances,
    totalWatts,
    averageHours,
    dailyKwh,
    dailyCost,
    weeklyKwh,
    weeklyCost,
    monthlyKwh,
    monthlyCost,
    annualCost,
    dominantAppliance,
    tips
  };
}

/**
 * Intelligent rule engine producing unique, context-aware saving tips
 * based specifically on the combination of calibrated appliances.
 */
export function generateComboSavingTips(
  appliances: ApplianceRecord[],
  rate = 14.83
): ComboSavingTip[] {
  if (!appliances || appliances.length < 2) return [];

  const tips: ComboSavingTip[] = [];

  // Group appliances by detected category
  const categoriesMap = new Map<ApplianceCategory, ApplianceRecord[]>();
  for (const app of appliances) {
    const cat = getApplianceCategory(app.name);
    if (!categoriesMap.has(cat)) {
      categoriesMap.set(cat, []);
    }
    categoriesMap.get(cat)!.push(app);
  }

  const chargers = categoriesMap.get("charger") || [];
  const computing = categoriesMap.get("computing") || [];
  const fans = categoriesMap.get("fan") || [];
  const acs = categoriesMap.get("ac") || [];
  const fridges = categoriesMap.get("refrigerator") || [];
  const cooking = categoriesMap.get("cooking_thermal") || [];
  const tvs = categoriesMap.get("tv_media") || [];
  const laundries = categoriesMap.get("laundry") || [];

  // --------------------------------------------------------------------------
  // RULE 1: Laptop + Phone Charger / Chargers + Computing (Phantom Standby)
  // --------------------------------------------------------------------------
  if (chargers.length > 0 && computing.length > 0) {
    const compApp = computing[0];
    const chgApp = chargers[0];
    const estimatedPhantomWatts = (chargers.length + computing.length) * 1.5;
    const annualPhantomKwh = (estimatedPhantomWatts * 24 * 365) / 1000;
    const annualPhantomCost = annualPhantomKwh * rate;

    tips.push({
      id: "tip-phantom-chargers-computing",
      category: "phantom_vampire_load",
      categoryBadge: "Dual Standby & Vampire Draw",
      title: "Eliminate Dual Charger 'Vampire Electricity'",
      description: `Both your ${compApp.name} (${formatWatts(compApp.signatureWatts)}) and ${chgApp.name} (${formatWatts(chgApp.signatureWatts)}) continue drawing 0.5 W to 3 W of trickle power even when disconnected from your device or fully charged at 100%. Left plugged in 24/7, empty charging bricks waste electricity continuously.`,
      actionableStep: `Plug both chargers into a single switched extension strip or turn off the wall outlet once your devices reach 80%–100%. Unplugging empty charger bricks extends battery lifespan and prevents excess heat.`,
      impactBadge: `Saves ~${formatPhp(annualPhantomCost)}/year in idle wall draw`,
      involvedAppliances: [compApp.name, chgApp.name]
    });
  }

  // --------------------------------------------------------------------------
  // RULE 2: Air Conditioner + Electric Fan (Convection & Thermostat Boost)
  // --------------------------------------------------------------------------
  if (acs.length > 0 && fans.length > 0) {
    const acApp = acs[0];
    const fanApp = fans[0];
    // A 2°C raise on AC saves roughly 16% of AC consumption
    const acMonthlyCost = calculateMonthlyCost(
      calculateMonthlyEnergyKwh(acApp.signatureWatts, acApp.dailyHours ?? 8),
      rate
    );
    const estimatedMonthlySavings = acMonthlyCost * 0.16;

    tips.push({
      id: "tip-ac-fan-convection",
      category: "airflow_thermostat_convection",
      categoryBadge: "Thermostat & Airflow Synergy",
      title: "Boost Cooling with Fan Airflow & Raise AC by 2°C",
      description: `Your ${fanApp.name} draws only ${formatWatts(fanApp.signatureWatts)}, whereas your ${acApp.name} consumes ${formatWatts(acApp.signatureWatts)}. Running an electric fan on low alongside your aircon circulates cold air evenly across the room, creating an instant wind-chill effect.`,
      actionableStep: `Set your air conditioner thermostat to 24°C–25°C instead of 20°C–22°C with your ${fanApp.name} circulating the air. The room stays just as cool, while your aircon compressor works significantly less!`,
      impactBadge: `Saves ~${formatPhp(estimatedMonthlySavings)}/month on aircon bills`,
      involvedAppliances: [acApp.name, fanApp.name]
    });
  }

  // --------------------------------------------------------------------------
  // RULE 3: Refrigerator + Hot Cooking (Heat Buffer & Compressor Protection)
  // --------------------------------------------------------------------------
  if (fridges.length > 0 && cooking.length > 0) {
    const fridgeApp = fridges[0];
    const cookApp = cooking[0];
    const fridgeMonthlyCost = calculateMonthlyCost(
      calculateMonthlyEnergyKwh(fridgeApp.signatureWatts, fridgeApp.dailyHours ?? 12),
      rate
    );
    const potentialWaste = fridgeMonthlyCost * 0.12;

    tips.push({
      id: "tip-fridge-cooking-heat",
      category: "heat_buffer_compressor",
      categoryBadge: "Thermal Buffer & Compressor Life",
      title: "Cool Down Cooked Food Before Refrigerating",
      description: `Putting warm food or boiling liquid from your ${cookApp.name} directly into your ${fridgeApp.name} instantly heats up the interior air. This forces the refrigerator compressor into overdrive for 2 to 3 straight hours trying to restore its chilling temperature.`,
      actionableStep: `Always allow freshly prepared food from your ${cookApp.name} to cool down to room temperature on the counter before placing it inside the fridge. Also keep boiling appliances at least 1 meter away from the fridge exterior.`,
      impactBadge: `Saves ~${formatPhp(potentialWaste)}/month in compressor overdrive`,
      involvedAppliances: [fridgeApp.name, cookApp.name]
    });
  }

  // --------------------------------------------------------------------------
  // RULE 4: TV / Media + Computing / Chargers (Entertainment & Workspace)
  // --------------------------------------------------------------------------
  if (tvs.length > 0 && (computing.length > 0 || chargers.length > 0)) {
    const tvApp = tvs[0];
    const partnerApp = computing[0] || chargers[0];
    const tvYearlyStandbyCost = ((4 * 24 * 365) / 1000) * rate;

    tips.push({
      id: "tip-tv-media-workspace",
      category: "entertainment_standby",
      categoryBadge: "Media & Workspace Master Switch",
      title: "Master Switch for Screen & Workspace Standby",
      description: `Your ${tvApp.name} (${formatWatts(tvApp.signatureWatts)}) and ${partnerApp.name} maintain active standby sensors, power converter warmth, and instant-on circuitry even when switched off with the remote control.`,
      actionableStep: `Plug your entertainment unit and computer desk into a dedicated power strip with a master rocker switch. Turn off the master switch before sleeping to bring resting draw down to absolute zero Watts.`,
      impactBadge: `Saves ~${formatPhp(tvYearlyStandbyCost * 1.5)}/year in entertainment sleep draw`,
      involvedAppliances: [tvApp.name, partnerApp.name]
    });
  }

  // --------------------------------------------------------------------------
  // RULE 5: Multiple High-Draw Thermal Devices (Peak Staggering)
  // --------------------------------------------------------------------------
  const highDrawApps = appliances.filter((a) => (a.signatureWatts || 0) >= 600);
  if (highDrawApps.length >= 2) {
    const appA = highDrawApps[0];
    const appB = highDrawApps[1];
    const combinedSpike = appA.signatureWatts + appB.signatureWatts;

    tips.push({
      id: "tip-stagger-high-draw",
      category: "stagger_high_heat",
      categoryBadge: "Peak Load & Circuit Staggering",
      title: "Stagger High-Wattage Heating & Cooling Cycles",
      description: `Running ${appA.name} (${formatWatts(appA.signatureWatts)}) and ${appB.name} (${formatWatts(appB.signatureWatts)}) simultaneously pulls a combined ${formatWatts(combinedSpike)} from your household wiring. Simultaneous high draw heats up wires, raises room temperature, and can trip circuit breakers.`,
      actionableStep: `Avoid running heavy appliances at the exact same minute. For example, finish boiling water or rice cooking before running heavy laundry or high cooling modes.`,
      impactBadge: "Prevents circuit breaker trips & minimizes thermal heatup",
      involvedAppliances: [appA.name, appB.name]
    });
  }

  // --------------------------------------------------------------------------
  // RULE 6: Multiple Chargers (Charger Consolidation)
  // --------------------------------------------------------------------------
  if (chargers.length >= 2) {
    const chgA = chargers[0];
    const chgB = chargers[1];

    tips.push({
      id: "tip-gan-charger-consolidation",
      category: "gan_charger_consolidation",
      categoryBadge: "Multi-Port USB Efficiency",
      title: "Consolidate Multiple USB Wall Bricks",
      description: `You have multiple chargers (${chgA.name} and ${chgB.name}) plugged into separate wall outlets. Each individual transformer brick has internal power loss and heats up your wall sockets.`,
      actionableStep: `Consider upgrading to a single multi-port GaN (Gallium Nitride) wall charger. One compact brick charges all your phones and tablets simultaneously at 90%+ energy efficiency while taking up only one outlet.`,
      impactBadge: "Cuts transformer energy loss & declutters extension cords",
      involvedAppliances: [chgA.name, chgB.name]
    });
  }

  // --------------------------------------------------------------------------
  // RULE 7: Dominant Power Hog Synergy
  // --------------------------------------------------------------------------
  const appCosts = appliances.map((a) => ({
    app: a,
    cost: calculateMonthlyCost(
      calculateMonthlyEnergyKwh(a.signatureWatts, a.dailyHours ?? 4),
      rate
    )
  }));
  const totalGroupCost = appCosts.reduce((s, c) => s + c.cost, 0);

  if (totalGroupCost > 0) {
    const sorted = [...appCosts].sort((a, b) => b.cost - a.cost);
    const highest = sorted[0];
    const lowest = sorted[sorted.length - 1];
    const highestPct = Math.round((highest.cost / totalGroupCost) * 100);

    if (highestPct >= 50 && sorted.length >= 2 && highest.app.id !== lowest.app.id) {
      const oneHourCutSavings =
        (highest.app.signatureWatts / 1000) * 30 * rate;

      tips.push({
        id: "tip-dominant-power-hog",
        category: "dominant_power_hog",
        categoryBadge: "Highest-Impact Appliance Priority",
        title: `Focus on ${highest.app.name} for 80% of Your Savings`,
        description: `Among your selected appliances, ${highest.app.name} accounts for ${highestPct}% of your combined electricity cost (${formatPhp(highest.cost)}/mo vs ${formatPhp(lowest.cost)}/mo for ${lowest.app.name}). Energy habits applied to ${highest.app.name} yield drastically higher Peso savings.`,
        actionableStep: `Prioritize managing ${highest.app.name}'s daily runtime. Cutting just 1 hour of use per day from ${highest.app.name} alone saves ${formatPhp(oneHourCutSavings)} every month (${formatPhp(oneHourCutSavings * 12)}/year).`,
        impactBadge: `Saves ~${formatPhp(oneHourCutSavings)}/month by trimming 1 hour`,
        involvedAppliances: [highest.app.name]
      });
    }
  }

  // --------------------------------------------------------------------------
  // RULE 8: Combined Runtime Reduction Tip (Group Synergy)
  // --------------------------------------------------------------------------
  const totalWatts = appliances.reduce((sum, a) => sum + (a.signatureWatts || 0), 0);
  const oneHourAllSavings = (totalWatts / 1000) * 30 * rate;

  if (oneHourAllSavings > 10) {
    tips.push({
      id: "tip-group-runtime-reduction",
      category: "group_reduction",
      categoryBadge: "Combined Daily Savings",
      title: "Turn Off This Combined Group 1 Hour Earlier",
      description: `Your combined group draws ${formatWatts(totalWatts)} in total. If you turn off or unplug these appliances just 60 minutes earlier every day, the combined savings add up rapidly across the month.`,
      actionableStep: `Set an evening reminder or smart timer plug to shut off these devices when your active hours wrap up.`,
      impactBadge: `Saves +${formatPhp(oneHourAllSavings)}/month (${formatPhp(oneHourAllSavings * 12)}/year)`,
      involvedAppliances: appliances.map((a) => a.name)
    });
  }

  return tips;
}
