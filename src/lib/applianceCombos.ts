import type { ApplianceRecord } from "@/types";
import {
  calculateMonthlyCost,
  calculateMonthlyEnergyKwh,
  getEffectiveDailyHours,
  getEffectiveDailyKwh,
  getEffectiveMonthlyCost,
  getEffectiveMonthlyKwh,
  getEffectiveWeightedWatts
} from "./calculations.ts";
import { formatPhp, formatWatts } from "./formatters.ts";
import {
  getApplianceCategory,
  type ApplianceCategory
} from "./applianceCategory.ts";

export { getApplianceCategory, type ApplianceCategory };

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
    | "group_reduction"
    | "maintenance_cleaning"
    | "habit_timing"
    | "power_settings";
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

  const totalWatts = appliances.reduce((sum, app) => sum + getEffectiveWeightedWatts(app), 0);
  const totalDailyHours = appliances.reduce((sum, app) => sum + getEffectiveDailyHours(app), 0);
  const averageHours = totalDailyHours / appliances.length;

  // Individual usage calculations (honoring multi-mode profiles when configured)
  const perApplianceBreakdown = appliances.map((app) => {
    const dailyKwh = getEffectiveDailyKwh(app);
    const dailyCost = dailyKwh * rate;
    const monthlyKwh = getEffectiveMonthlyKwh(app);
    const monthlyCost = getEffectiveMonthlyCost(app, rate);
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

  const tips =
    appliances.length === 1
      ? getSingleApplianceSavingTips(appliances[0], rate)
      : generateComboSavingTips(appliances, rate);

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

type ApplianceTipSubType =
  | "speaker_charger"
  | "audio_system"
  | "monitor_display"
  | "gaming_console"
  | "tv"
  | "rice_cooker"
  | "water_heater"
  | "water_dispenser"
  | "space_heater"
  | "kettle"
  | "oven_airfryer"
  | "cooking_general"
  | "iron_plantsa"
  | "washing_machine"
  | "clothes_dryer"
  | "desktop_pc"
  | "laptop_charger"
  | "laptop"
  | "charger_device"
  | "lighting_fixture"
  | "network_gear"
  | "hair_tool"
  | "general_device";

function hasWord(text: string, word: string): boolean {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\b${escaped}\\b`, "i").test(text);
}

function detectApplianceSubType(
  appliance: ApplianceRecord,
  cat: string
): ApplianceTipSubType {
  const lower = (appliance.name || "").toLowerCase().trim();

  if (cat === "tv_media") {
    const isAudio =
      lower.includes("speaker") ||
      lower.includes("soundbar") ||
      lower.includes("soundbox") ||
      lower.includes("subwoofer") ||
      lower.includes("amplifier") ||
      lower.includes("karaoke") ||
      lower.includes("videoke") ||
      lower.includes("sound") ||
      lower.includes("audio") ||
      hasWord(lower, "amp");
    if (isAudio) {
      return lower.includes("charger") || lower.includes("charging") || lower.includes("battery")
        ? "speaker_charger"
        : "audio_system";
    }
    if (
      lower.includes("console") ||
      lower.includes("playstation") ||
      lower.includes("xbox") ||
      lower.includes("nintendo switch") ||
      lower.includes("steam deck") ||
      hasWord(lower, "ps4") ||
      hasWord(lower, "ps5")
    ) {
      return "gaming_console";
    }
    if (
      lower.includes("monitor") ||
      lower.includes("display") ||
      lower.includes("screen")
    ) {
      return "monitor_display";
    }
    return "tv";
  }

  if (cat === "cooking_thermal") {
    if (lower.includes("rice") || lower.includes("rice cooker")) return "rice_cooker";
    if (lower.includes("water heater") || lower.includes("shower") || lower.includes("immersion")) {
      return "water_heater";
    }
    if (lower.includes("dispenser")) return "water_dispenser";
    if (lower.includes("room heater") || lower.includes("space heater") || lower.includes("heater")) {
      return "space_heater";
    }
    if (
      lower.includes("kettle") ||
      lower.includes("takure") ||
      lower.includes("thermos") ||
      lower.includes("boiler") ||
      lower.includes("water")
    ) {
      return "kettle";
    }
    if (
      lower.includes("air fryer") ||
      lower.includes("airfryer") ||
      lower.includes("microwave") ||
      lower.includes("oven") ||
      lower.includes("toaster")
    ) {
      return "oven_airfryer";
    }
    return "cooking_general";
  }

  if (cat === "laundry") {
    if (lower.includes("iron") || lower.includes("plantsa")) return "iron_plantsa";
    if (lower.includes("wash") || lower.includes("spinner") || lower.includes("laundry")) {
      return "washing_machine";
    }
    if (lower.includes("dryer")) return "clothes_dryer";
    return "washing_machine";
  }

  if (cat === "computing") {
    if (lower.includes("desktop") || lower.includes("workstation") || hasWord(lower, "pc")) {
      return "desktop_pc";
    }
    if (lower.includes("charger") || lower.includes("adapter")) return "laptop_charger";
    return "laptop";
  }

  if (cat === "charger") return "charger_device";
  if (cat === "lighting") return "lighting_fixture";

  if (
    lower.includes("router") ||
    lower.includes("modem") ||
    lower.includes("hotspot") ||
    lower.includes("pocket wifi") ||
    lower.includes("starlink") ||
    lower.includes("repeater") ||
    hasWord(lower, "mesh")
  ) {
    return "network_gear";
  }

  if (
    lower.includes("hair dryer") ||
    lower.includes("blow dryer") ||
    lower.includes("curling iron") ||
    lower.includes("hair iron") ||
    lower.includes("hair straightener")
  ) {
    return "hair_tool";
  }

  return "general_device";
}

/**
 * Produces friendly, tailored energy-saving advice for an individual appliance.
 * Written in accessible, practical language specifically for Filipino households and student dorms.
 */
export function getSingleApplianceSavingTips(
  appliance: ApplianceRecord,
  rate = 14.83
): ComboSavingTip[] {
  if (!appliance) return [];
  const tips: ComboSavingTip[] = [];
  const cat = appliance.category || getApplianceCategory(appliance.name);
  const subType = detectApplianceSubType(appliance, cat);
  const hours = appliance.dailyHours ?? 4;
  const watts = appliance.signatureWatts || 0;
  const monthlyCost = calculateMonthlyCost(calculateMonthlyEnergyKwh(watts, hours), rate);

  // 1. Electric Fan (Desk / Stand / Clip Fan)
  if (cat === "fan") {
    tips.push({
      id: `tip-fan-dust-${appliance.id}`,
      category: "maintenance_cleaning",
      categoryBadge: "Clean & Maintain",
      title: "Wipe Dust Off Fan Blades Every Month",
      description: `Dust and lint build up quickly on the fan blades and wire grill. This adds friction to the motor and slows down the breeze, making it draw more electricity while blowing less air.`,
      actionableStep: `Unplug the fan and wipe the blades and grill clean with a damp cloth once a month to restore full, cool airflow.`,
      impactBadge: "Blows cooler breeze with less power",
      involvedAppliances: [appliance.name]
    });

    const speedDiffWatts = Math.max(15, Math.round(watts * 0.35));
    const speedMonthlySavings = (speedDiffWatts * hours * 30 * rate) / 1000;

    tips.push({
      id: `tip-fan-speed-${appliance.id}`,
      category: "power_settings",
      categoryBadge: "Speed Setting",
      title: "Use Speed 1 When Sitting Close",
      description: `Running your fan on Speed 1 (Low) uses significantly less power than Speed 3 (High), while providing a quiet and comfortable breeze when working at your desk or sleeping.`,
      actionableStep: `Switch to Speed 1 when the fan is close to you to stay comfortably cool while saving around ${formatPhp(speedMonthlySavings)} every month.`,
      impactBadge: `Saves ~${formatPhp(speedMonthlySavings)}/mo`,
      involvedAppliances: [appliance.name]
    });

    tips.push({
      id: `tip-fan-crossbreeze-${appliance.id}`,
      category: "habit_timing",
      categoryBadge: "Room Airflow",
      title: "Point Fan Toward Open Window or Door for Fresh Air",
      description: `In the early morning or evening when outside air is cooler, pointing your fan towards an open doorway or window pulls in fresh outdoor air across your room.`,
      actionableStep: `Position your fan facing open spaces to push out trapped warm air and naturally ventilate your living space.`,
      impactBadge: "Naturally cools down your room",
      involvedAppliances: [appliance.name]
    });
    return tips;
  }

  // 2. Cooking & Thermal (Rice Cooker, Kettle, Water Heater, Dispenser, Air Fryer, Induction)
  if (cat === "cooking_thermal") {
    if (subType === "rice_cooker") {
      const keepWarmWatts = 35;
      const keepWarmHours = 16;
      const keepWarmSavings = (keepWarmWatts * keepWarmHours * 30 * rate) / 1000;

      tips.push({
        id: `tip-rice-warm-${appliance.id}`,
        category: "habit_timing",
        categoryBadge: "Unplug Habit",
        title: "Unplug Rice Cooker Once Rice is Cooked",
        description: `Leaving your rice cooker on "Keep Warm" mode draws 35W to 50W continuously. Keeping it plugged in all day can waste more electricity than cooking the rice itself!`,
        actionableStep: `Once the switch clicks to Warm, unplug the unit from the wall. The heavy inner pot and lid will keep your rice hot and fresh for 1 to 2 hours.`,
        impactBadge: `Saves up to ~${formatPhp(keepWarmSavings)}/mo`,
        involvedAppliances: [appliance.name]
      });

      tips.push({
        id: `tip-rice-timing-${appliance.id}`,
        category: "habit_timing",
        categoryBadge: "Meal Timing",
        title: "Cook Rice 30 Minutes Before Mealtime",
        description: `Cooking rice right before you eat means your rice is fresh and hot straight from the cooking cycle, with zero need for keep-warm mode.`,
        actionableStep: `Start cooking rice around 30 minutes before your meal when you begin preparing your dishes.`,
        impactBadge: "Zero keep-warm power waste",
        involvedAppliances: [appliance.name]
      });
      return tips;
    }

    if (subType === "water_heater") {
      tips.push({
        id: `tip-waterheater-off-${appliance.id}`,
        category: "habit_timing",
        categoryBadge: "Switch Off",
        title: "Turn Off Water Heater Immediately After Use",
        description: `Heating elements pull heavy power (often 1500W–3500W) and reheat stored water if left switched on between baths.`,
        actionableStep: `Turn the heater dial or breaker switch completely off right after stepping out of the shower, and keep the temperature dial on a moderate warm setting.`,
        impactBadge: "Avoids standby reheating cycles",
        involvedAppliances: [appliance.name]
      });
      return tips;
    }

    if (subType === "water_dispenser") {
      tips.push({
        id: `tip-dispenser-night-${appliance.id}`,
        category: "habit_timing",
        categoryBadge: "Hot Tank Switch",
        title: "Switch Off Hot Water Heating Overnight",
        description: `Water dispensers constantly cycle a 400W–550W heating coil all night to keep the hot tank boiling even while everyone is asleep.`,
        actionableStep: `Flip off the red Hot Tank switch on the back before sleeping (or whenever nobody needs hot coffee water).`,
        impactBadge: "Cuts 24/7 tank reheating waste",
        involvedAppliances: [appliance.name]
      });
      return tips;
    }

    if (subType === "space_heater") {
      tips.push({
        id: `tip-spaceheater-zone-${appliance.id}`,
        category: "habit_timing",
        categoryBadge: "Targeted Heating",
        title: "Close Doors & Set Heater Timer Instead of All-Night Run",
        description: `Electric space heaters pull continuous high wattage. Closing doors and windows traps warmth inside so the thermostat cycles off sooner.`,
        actionableStep: `Use the lower heat level once the room feels comfortable and set an auto-off timer before sleep.`,
        impactBadge: "Reduces high-draw heating minutes",
        involvedAppliances: [appliance.name]
      });
      return tips;
    }

    if (subType === "kettle") {
      tips.push({
        id: `tip-kettle-volume-${appliance.id}`,
        category: "habit_timing",
        categoryBadge: "Water Amount",
        title: "Only Boil the Exact Amount of Water You Need",
        description: `Boiling a full 1.5-liter kettle takes 4 to 5 minutes at heavy 1000W power. If you only need water for 1 mug of coffee or instant noodles, boiling 1 mug takes just 1 minute.`,
        actionableStep: `Measure water using your mug or bowl first before pouring into the kettle. You get boiling water 3 times faster and save up to 60% electricity.`,
        impactBadge: "Boils 3x faster & saves electricity",
        involvedAppliances: [appliance.name]
      });

      tips.push({
        id: `tip-kettle-descale-${appliance.id}`,
        category: "maintenance_cleaning",
        categoryBadge: "Descaling",
        title: "Clean White Scale with Calamansi or Vinegar",
        description: `White mineral scale builds up on the kettle heating plate over time. This crust insulates the heating element and makes water take much longer to boil.`,
        actionableStep: `Boil water with a splash of vinegar or calamansi juice once a month to dissolve mineral scale and keep heating fast.`,
        impactBadge: "Restores fast boiling speed",
        involvedAppliances: [appliance.name]
      });
      return tips;
    }

    if (subType === "oven_airfryer") {
      tips.push({
        id: `tip-airfryer-batch-${appliance.id}`,
        category: "habit_timing",
        categoryBadge: "Batch Cooking",
        title: "Cook Back-to-Back & Keep the Door/Basket Closed",
        description: `Opening the basket or oven door drops internal heat immediately, forcing the heating coil to run longer to recover temperature.`,
        actionableStep: `Preheat only for baking/pastries when required, peek through the window or shake quickly only once, and cook batches sequentially while already hot.`,
        impactBadge: "Skips wasted reheat cycles",
        involvedAppliances: [appliance.name]
      });
      return tips;
    }

    // Stovetop / Induction / Pot
    tips.push({
      id: `tip-cook-lid-${appliance.id}`,
      category: "habit_timing",
      categoryBadge: "Cooking Efficiency",
      title: "Cover Pots with Lids While Cooking",
      description: `Trapping heat inside with a lid cooks food up to 30% faster and stops excess heat and moisture from escaping into your room.`,
      actionableStep: `Keep pot lids on while boiling or simmering and use flat-bottomed cookware matched to the burner size.`,
      impactBadge: "Cuts cooking time by 30%",
      involvedAppliances: [appliance.name]
    });
    return tips;
  }

  // 3. Laundry & Flat Iron
  if (cat === "laundry") {
    if (subType === "iron_plantsa") {
      const batchSavings = monthlyCost * 0.35;
      tips.push({
        id: `tip-iron-batch-${appliance.id}`,
        category: "habit_timing",
        categoryBadge: "Batch Habit",
        title: "Iron Clothes in One Weekly Batch (\"Isahang Plantsahan\")",
        description: `Heating the metal iron plate from cold room temperature takes the most electricity (800W–1000W). Turning on the iron every morning for just 1 shirt wastes power.`,
        actionableStep: `Iron all your school uniforms, work clothes, and shirts together in one weekly session instead of heating up the iron every single day.`,
        impactBadge: `Saves ~${formatPhp(batchSavings)}/mo`,
        involvedAppliances: [appliance.name]
      });

      tips.push({
        id: `tip-iron-residual-${appliance.id}`,
        category: "power_settings",
        categoryBadge: "Stored Heat",
        title: "Unplug 5 Minutes Early for Thin Garments",
        description: `The metal soleplate holds strong heat for several minutes after being unplugged from the wall.`,
        actionableStep: `Unplug the iron before your last 2 or 3 lightweight clothes (handkerchiefs, thin shirts, school neckties) and finish them using the remaining stored heat.`,
        impactBadge: "Free heat for your last clothes",
        involvedAppliances: [appliance.name]
      });
      return tips;
    }

    if (subType === "clothes_dryer") {
      tips.push({
        id: `tip-dryer-lint-${appliance.id}`,
        category: "maintenance_cleaning",
        categoryBadge: "Airflow & Lint",
        title: "Clean the Lint Trap Before Every Drying Load",
        description: `A clogged lint screen blocks hot exhaust air and makes the heating element run much longer per load.`,
        actionableStep: `Clear the lint filter every cycle and hang towels or heavy denim outdoors whenever weather permits.`,
        impactBadge: "Shorter drying cycles",
        involvedAppliances: [appliance.name]
      });
      return tips;
    }

    tips.push({
      id: `tip-washer-cold-${appliance.id}`,
      category: "power_settings",
      categoryBadge: "Wash Settings",
      title: "Wash Full Loads Using Cold Water & Eco/Normal Spin",
      description: `Running half-empty loads or heated wash cycles uses almost the same electricity as a full load.`,
      actionableStep: `Wait until you have a full basket before running a wash cycle, use cold water, and skip extra-long spin times when hang-drying.`,
      impactBadge: "Cuts weekly wash cycles & water waste",
      involvedAppliances: [appliance.name]
    });
    return tips;
  }

  // 4. Refrigerator / Mini-Ref
  if (cat === "refrigerator") {
    tips.push({
      id: `tip-fridge-defrost-${appliance.id}`,
      category: "maintenance_cleaning",
      categoryBadge: "Defrosting",
      title: "Defrost When Ice Gets Thicker Than a Pencil",
      description: `In personal dorm fridges, thick frost acts like a heavy blanket over the cooling coils, forcing the motor to run non-stop to keep food cold.`,
      actionableStep: `Defrost your freezer whenever ice exceeds 1/4 inch (about the thickness of a pencil) to keep the motor running efficiently.`,
      impactBadge: "Prevents motor from running non-stop",
      involvedAppliances: [appliance.name]
    });

    tips.push({
      id: `tip-fridge-clearance-${appliance.id}`,
      category: "maintenance_cleaning",
      categoryBadge: "Air Clearance",
      title: "Leave 2–3 Inches of Space Behind the Fridge",
      description: `The back coils need room to release heat. If pushed flat against the wall, heat gets trapped and the cooling motor has to work overtime.`,
      actionableStep: `Pull your fridge 2 to 3 inches away from the wall so warm air can circulate freely away from the coils.`,
      impactBadge: "Keeps motor cool & saves electricity",
      involvedAppliances: [appliance.name]
    });

    tips.push({
      id: `tip-fridge-leftovers-${appliance.id}`,
      category: "habit_timing",
      categoryBadge: "Food Prep",
      title: "Let Cooked Meals Cool Down Before Storing",
      description: `Putting steaming hot food directly into the fridge immediately warms up the interior, forcing the compressor to run continuously for hours.`,
      actionableStep: `Let leftovers sit on the counter until they reach room temperature before placing them inside the fridge.`,
      impactBadge: "Protects cooling motor from straining",
      involvedAppliances: [appliance.name]
    });
    return tips;
  }

  // 5. Computing & Laptop / Desktop
  if (cat === "computing") {
    if (subType === "desktop_pc") {
      tips.push({
        id: `tip-pc-sleep-${appliance.id}`,
        category: "power_settings",
        categoryBadge: "Power & Sleep",
        title: "Enable Balanced Power Plan & 5-Minute Sleep Timeout",
        description: `Desktop towers and monitors draw steady watts while sitting idle during breaks or overnight.`,
        actionableStep: `Set your PC display off at 5 minutes, system sleep at 15 minutes, and flip off the desk power strip when finished for the night.`,
        impactBadge: "Eliminates idle desktop standby",
        involvedAppliances: [appliance.name]
      });
      return tips;
    }

    tips.push({
      id: `tip-laptop-eco-${appliance.id}`,
      category: "power_settings",
      categoryBadge: "Power Setting",
      title: "Use \"Balanced\" or \"Eco\" Mode for Study & Reading",
      description: `When researching online, reading PDFs, or typing documents, your laptop doesn't need high-performance mode. Eco or Balanced mode cuts plug power by half.`,
      actionableStep: `Click your battery or power icon and choose "Best Power Efficiency" or "Balanced" while doing schoolwork or browsing.`,
      impactBadge: "Cuts laptop power by half & stays cool",
      involvedAppliances: [appliance.name]
    });

    tips.push({
      id: `tip-laptop-brightness-${appliance.id}`,
      category: "power_settings",
      categoryBadge: "Screen Brightness",
      title: "Lower Screen Brightness to 70%",
      description: `Maximum screen brightness (100%) drains extra electricity and strains your eyes in room lighting.`,
      actionableStep: `Lower your brightness to 70%–80% for comfortable study while reducing power draw by 5W to 10W.`,
      impactBadge: "Saves 5W–10W & eases eye strain",
      involvedAppliances: [appliance.name]
    });

    if (subType === "laptop_charger") {
      tips.push({
        id: `tip-laptop-charger-unplug-${appliance.id}`,
        category: "phantom_vampire_load",
        categoryBadge: "Charger Habit",
        title: "Unplug Brick or Flip Switch Once Battery Hits 100%",
        description: `Keeping a high-wattage laptop power brick plugged in 24/7 keeps the adapter warm and pulls idle standby power.`,
        actionableStep: `Switch off the extension strip after charging finishes or cap maximum charge to 80% for desk use.`,
        impactBadge: "Stops overnight brick standby draw",
        involvedAppliances: [appliance.name]
      });
    } else {
      tips.push({
        id: `tip-laptop-sleep-${appliance.id}`,
        category: "habit_timing",
        categoryBadge: "Screen Timeout",
        title: "Set Screen to Turn Off After 5 Minutes",
        description: `Leaving your screen glowing while stepping away for lunch or talking with dorm-mates wastes continuous power.`,
        actionableStep: `Set your screen to automatically turn off after 5 minutes of inactivity in your system display settings.`,
        impactBadge: "Zero waste when away from desk",
        involvedAppliances: [appliance.name]
      });
    }
    return tips;
  }

  // 6. Air Conditioning (Window / Split AC)
  if (cat === "ac") {
    const timerSavings = (monthlyCost * 2.5) / Math.max(1, hours);

    tips.push({
      id: `tip-ac-timer-${appliance.id}`,
      category: "habit_timing",
      categoryBadge: "Timer Habit",
      title: "Set Aircon Timer to 4:00 AM & Switch to Fan",
      description: `Outdoor air is coolest right before dawn. Your room is already cold, so running the heavy compressor until morning is unnecessary.`,
      actionableStep: `Set your aircon timer to turn off at 4:00 AM and keep your electric fan running on low until you wake up.`,
      impactBadge: `Saves ~${formatPhp(timerSavings)}/month`,
      involvedAppliances: [appliance.name]
    });

    tips.push({
      id: `tip-ac-thermostat-${appliance.id}`,
      category: "airflow_thermostat_convection",
      categoryBadge: "Thermostat Sweet Spot",
      title: "Set Temperature to 25°C with an Electric Fan",
      description: `Setting your aircon to 18°C forces the motor to run non-stop. Setting it to 25°C while running an electric fan feels just as cool with much less power.`,
      actionableStep: `Set your thermostat to 24°C–25°C and let an electric fan circulate the breeze evenly around the room.`,
      impactBadge: "Each 1°C higher saves ~8% electricity",
      involvedAppliances: [appliance.name]
    });

    tips.push({
      id: `tip-ac-mesh-${appliance.id}`,
      category: "maintenance_cleaning",
      categoryBadge: "Filter Rinse",
      title: "Rinse Air Filter Mesh Every 2 Weeks",
      description: `Dust clogs the front mesh filter quickly, choking airflow and making the aircon take twice as long to cool your room.`,
      actionableStep: `Pop off the front grill, rinse the plastic mesh filter under the tap, let it air dry, and snap it back in.`,
      impactBadge: "Cools room much faster & saves electricity",
      involvedAppliances: [appliance.name]
    });
    return tips;
  }

  // 7. Smartphone Charger & Powerbank
  if (cat === "charger") {
    tips.push({
      id: `tip-charger-vampire-${appliance.id}`,
      category: "phantom_vampire_load",
      categoryBadge: "Unplug Habit",
      title: "Unplug Charger After Device Reaches 100%",
      description: `Fast chargers continue drawing a small amount of idle electricity and stay warm even after your device finishes charging or is disconnected.`,
      actionableStep: `Unplug the adapter from the wall or turn off the extension strip switch once your device reaches full battery.`,
      impactBadge: "Protects charger lifespan & cuts waste",
      involvedAppliances: [appliance.name]
    });
    return tips;
  }

  // 8. Audio, Monitors, Consoles & Television (Sub-type specific — never assume every media device is a TV!)
  if (cat === "tv_media") {
    if (subType === "speaker_charger") {
      tips.push({
        id: `tip-speaker-charger-unplug-${appliance.id}`,
        category: "phantom_vampire_load",
        categoryBadge: "Battery & Charger",
        title: "Unplug Speaker Charger Once Battery Hits 100%",
        description: `Leaving a portable speaker charger plugged in overnight keeps the adapter warm and draws continuous trickle and idle power long after the battery indicator turns full.`,
        actionableStep: `Unplug the speaker charger or switch off the extension outlet as soon as charging finishes instead of leaving it plugged in overnight.`,
        impactBadge: "Cuts idle adapter & trickle draw",
        involvedAppliances: [appliance.name]
      });

      tips.push({
        id: `tip-speaker-volume-cycles-${appliance.id}`,
        category: "power_settings",
        categoryBadge: "Audio Efficiency",
        title: "Keep Volume & Party Lights Moderate Indoors",
        description: `Max bass boost and built-in party LEDs drain portable speaker batteries much faster, doubling how often you need to recharge from the wall outlet.`,
        actionableStep: `Use 60%–75% volume indoors and switch off speaker party lights when not needed to stretch battery runtime between charges.`,
        impactBadge: "Fewer recharge cycles per week",
        involvedAppliances: [appliance.name]
      });
      return tips;
    }

    if (subType === "audio_system") {
      tips.push({
        id: `tip-audio-switch-${appliance.id}`,
        category: "entertainment_standby",
        categoryBadge: "Audio Standby",
        title: "Switch Off Amplifier or Speaker Strip After Listening",
        description: `Plug-in speakers, soundbars, and karaoke amps keep their internal power transformer energized in idle mode even with no music playing.`,
        actionableStep: `Flip the main power switch on the speaker or extension cord off when you finish listening.`,
        impactBadge: "Eliminates 24/7 amplifier idle draw",
        involvedAppliances: [appliance.name]
      });
      return tips;
    }

    if (subType === "monitor_display") {
      tips.push({
        id: `tip-monitor-sleep-${appliance.id}`,
        category: "power_settings",
        categoryBadge: "Display Power",
        title: "Set 5-Minute Display Sleep & Lower Brightness to ~75%",
        description: `External monitors pull 20W–50W continuously while glowing at 100% brightness or displaying a static lock screen.`,
        actionableStep: `Set your PC display timeout to 5 minutes, dial brightness down to 70%–75%, and press the monitor power button overnight.`,
        impactBadge: "Cuts screen watts & overnight standby",
        involvedAppliances: [appliance.name]
      });
      return tips;
    }

    if (subType === "gaming_console") {
      tips.push({
        id: `tip-console-rest-${appliance.id}`,
        category: "entertainment_standby",
        categoryBadge: "Rest Mode",
        title: "Use Full Shut Down Instead of Rest Mode Overnight",
        description: `Console Rest / Instant-On mode keeps network chips and USB charging active for hours when nobody is gaming.`,
        actionableStep: `Power off your console completely after your last match unless an active game download is queued.`,
        impactBadge: "Stops overnight console standby",
        involvedAppliances: [appliance.name]
      });
      return tips;
    }

    tips.push({
      id: `tip-tv-standby-${appliance.id}`,
      category: "entertainment_standby",
      categoryBadge: "Wall Switch",
      title: "Turn Off TV at Wall Switch, Not Just Remote",
      description: `Turning off the TV with a remote leaves it in active standby mode listening for signals, quietly consuming power 24/7.`,
      actionableStep: `Flip off the wall socket or extension switch when you finish watching for the night.`,
      impactBadge: "Eliminates 24/7 standby power draw",
      involvedAppliances: [appliance.name]
    });
    return tips;
  }

  // 9. Lighting
  if (cat === "lighting") {
    tips.push({
      id: `tip-lighting-zone-${appliance.id}`,
      category: "habit_timing",
      categoryBadge: "Room Lighting",
      title: "Switch Off Overhead Lights & Use Focused Task Lighting",
      description: `Bright ceiling lights stay on across empty areas when a small desk lamp provides cleaner light right where you study.`,
      actionableStep: `Turn off room lights whenever stepping out for more than 5 minutes and wipe dust off shades once a month.`,
      impactBadge: "Cuts unnecessary lighting hours",
      involvedAppliances: [appliance.name]
    });
    return tips;
  }

  // 10. Specific General Sub-Types (Networking Gear, Hair Styling Tools) & Fallback
  if (subType === "network_gear") {
    tips.push({
      id: `tip-network-vents-${appliance.id}`,
      category: "maintenance_cleaning",
      categoryBadge: "Cooling & Placement",
      title: "Keep Router Vents Clear & Elevate Away From Heat",
      description: `Routers and hotspots run 24/7. Stacking items on top traps heat and slightly increases power draw and thermal wear.`,
      actionableStep: `Place the router in an open spot off warm appliances, and use scheduled Wi-Fi sleep overnight if nobody needs late-night access.`,
      impactBadge: "Cooler 24/7 operation",
      involvedAppliances: [appliance.name]
    });
    return tips;
  }

  if (subType === "hair_tool") {
    tips.push({
      id: `tip-hairtool-towel-${appliance.id}`,
      category: "habit_timing",
      categoryBadge: "Dry Time",
      title: "Towel-Dry Thoroughly Before Turning On High Heat",
      description: `Hair dryers and styling irons draw 1000W–1800W on High heat. Removing excess moisture first cuts active run time almost in half.`,
      actionableStep: `Towel-dry for 2 minutes first, then finish quickly on Medium/Warm setting and unplug immediately when done.`,
      impactBadge: "Cuts high-heat minutes in half",
      involvedAppliances: [appliance.name]
    });
    return tips;
  }

  const oneHourDailySavings = ((watts / 1000) * 30 * rate);
  tips.push({
    id: `tip-general-unplug-${appliance.id}`,
    category: "habit_timing",
    categoryBadge: "Daily Habit",
    title: "Turn Off and Unplug When Not in Active Use",
    description: `Electronics left plugged into wall outlets quietly draw standby electricity throughout the day even when idle.`,
    actionableStep: `Make it a routine to switch off the outlet or unplug this device whenever you leave your room.`,
    impactBadge: `Saves ~${formatPhp(oneHourDailySavings)}/mo (cut 1 hr/day)`,
    involvedAppliances: [appliance.name]
  });

  return tips;
}

/**
 * Intelligent rule engine producing unique, context-aware saving tips
 * based specifically on the combination of calibrated appliances.
 */
export function generateComboSavingTips(
  appliances: ApplianceRecord[],
  rate = 14.83
): ComboSavingTip[] {
  if (!appliances || appliances.length === 0) return [];
  if (appliances.length === 1) {
    return getSingleApplianceSavingTips(appliances[0], rate);
  }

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
      description: `Both ${compApp.name} and ${chgApp.name} draw 1–3 W of idle power even after devices finish charging or are unplugged.`,
      actionableStep: `Turn off the wall switch or use a switched power strip when not actively charging.`,
      impactBadge: `Saves ~${formatPhp(annualPhantomCost)}/yr idle draw`,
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
      description: `Running ${fanApp.name} on low circulates cool air evenly, creating a natural wind-chill effect.`,
      actionableStep: `Set your AC to 24°C–25°C with the fan running to stay cool while easing compressor load.`,
      impactBadge: `Saves ~${formatPhp(estimatedMonthlySavings)}/mo on cooling`,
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
      description: `Placing hot food directly from ${cookApp.name} into ${fridgeApp.name} forces the compressor into overdrive.`,
      actionableStep: `Let warm meals cool to room temperature on the counter before placing them in the fridge.`,
      impactBadge: `Saves ~${formatPhp(potentialWaste)}/mo compressor load`,
      involvedAppliances: [fridgeApp.name, cookApp.name]
    });
  }

  // --------------------------------------------------------------------------
  // RULE 4: TV / Media + Computing / Chargers (Entertainment & Workspace)
  // --------------------------------------------------------------------------
  if (tvs.length > 0 && (computing.length > 0 || chargers.length > 0)) {
    const tvApp = tvs[0];
    const tvSubType = detectApplianceSubType(tvApp, "tv_media");
    const partnerApp = computing[0] || chargers[0];
    const tvYearlyStandbyCost = ((4 * 24 * 365) / 1000) * rate;
    const isAudioMedia = tvSubType === "speaker_charger" || tvSubType === "audio_system";

    tips.push({
      id: "tip-tv-media-workspace",
      category: "entertainment_standby",
      categoryBadge: "Media & Workspace Master Switch",
      title: isAudioMedia
        ? "Master Switch for Audio & Desk Standby"
        : "Master Switch for Screen & Workspace Standby",
      description: isAudioMedia
        ? `Your ${tvApp.name} and ${partnerApp.name} continue drawing idle adapter watts even when playback stops or charging reaches 100%.`
        : `Your ${tvApp.name} and ${partnerApp.name} stay in active standby even when sleeping or turned off with a remote.`,
      actionableStep: `Plug entertainment and desk gear into a switched extension strip and flip it off before sleep.`,
      impactBadge: `Saves ~${formatPhp(tvYearlyStandbyCost * 1.5)}/yr sleep draw`,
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
      description: `Running ${appA.name} and ${appB.name} together pulls a heavy combined load of ${formatWatts(combinedSpike)}.`,
      actionableStep: `Avoid running heavy heating and cooling appliances at the same time to prevent circuit strain.`,
      impactBadge: "Prevents circuit overloads & wire heating",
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
      description: `Multiple separate charger bricks plugged into the wall cause idle transformer power loss.`,
      actionableStep: `Use a single multi-port USB charger to charge your devices efficiently from one outlet.`,
      impactBadge: "Cuts transformer loss & cord clutter",
      involvedAppliances: [chgA.name, chgB.name]
    });
  }

  // --------------------------------------------------------------------------
  // RULE 7: Flat Iron + Aircon Conflict (Thermal Conflict)
  // --------------------------------------------------------------------------
  const irons = laundries.filter((l) => (l.name || "").toLowerCase().includes("iron") || (l.name || "").toLowerCase().includes("plantsa"));
  if (irons.length > 0 && acs.length > 0) {
    const ironApp = irons[0];
    const acApp = acs[0];

    tips.push({
      id: "tip-iron-ac-conflict",
      category: "heat_buffer_compressor",
      categoryBadge: "Room Thermal Comfort",
      title: "Iron Clothes Before Turning On Aircon",
      description: `A hot flat iron radiates 800W–1000W of heat directly into your room, forcing the air conditioner to work twice as hard to keep the room cool.`,
      actionableStep: `Iron your school or work clothes in an open, well-ventilated area with windows open before you turn on your aircon.`,
      impactBadge: "Eases heavy aircon compressor strain",
      involvedAppliances: [ironApp.name, acApp.name]
    });
  }

  // --------------------------------------------------------------------------
  // RULE 8: Kettle + Rice Cooker High-Draw Staggering
  // --------------------------------------------------------------------------
  const kettles = cooking.filter((c) => (c.name || "").toLowerCase().includes("kettle") || (c.name || "").toLowerCase().includes("takure"));
  const riceCookers = cooking.filter((c) => (c.name || "").toLowerCase().includes("rice"));
  if (kettles.length > 0 && riceCookers.length > 0) {
    const kettleApp = kettles[0];
    const riceApp = riceCookers[0];

    tips.push({
      id: "tip-kettle-rice-stagger",
      category: "stagger_high_heat",
      categoryBadge: "Safe Circuit Staggering",
      title: "Avoid Running Kettle & Rice Cooker at the Same Time",
      description: `Both pull heavy heating power (around 1500W combined). Running them together on the same wall socket or extension cord can trip dorm circuit breakers or overheat cords.`,
      actionableStep: `Finish boiling water in your kettle first before clicking your rice cooker on to cook.`,
      impactBadge: "Prevents tripped breakers & hot wires",
      involvedAppliances: [kettleApp.name, riceApp.name]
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
        description: `${highest.app.name} accounts for ${highestPct}% of this combo's monthly electricity cost.`,
        actionableStep: `Cutting just 1 hour of daily use saves ${formatPhp(oneHourCutSavings)}/month (${formatPhp(oneHourCutSavings * 12)}/year).`,
        impactBadge: `Saves ~${formatPhp(oneHourCutSavings)}/mo (cut 1 hr)`,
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
      description: `This active group draws ${formatWatts(totalWatts)} in total during regular daily operation.`,
      actionableStep: `Powering down or unplugging 1 hour earlier saves ${formatPhp(oneHourAllSavings)}/month (${formatPhp(oneHourAllSavings * 12)}/year).`,
      impactBadge: `Saves +${formatPhp(oneHourAllSavings)}/mo`,
      involvedAppliances: appliances.map((a) => a.name)
    });
  }

  return tips;
}
