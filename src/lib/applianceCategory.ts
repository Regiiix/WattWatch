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

/**
 * Classifies an appliance name into functional categories for combo synergy rules.
 */
export function getApplianceCategory(name: string): ApplianceCategory {
  const lower = (name || "").toLowerCase().trim();

  // 1. Laptop / Computing (must check laptop model series before generic charger)
  if (
    lower.includes("laptop") ||
    lower.includes("macbook") ||
    lower.includes("notebook") ||
    lower.includes("chromebook") ||
    lower.includes("thinkpad") ||
    lower.includes("thinkbook") ||
    lower.includes("vivobook") ||
    lower.includes("zenbook") ||
    lower.includes("ideapad") ||
    lower.includes("legion") ||
    lower.includes("predator") ||
    lower.includes("rog") ||
    lower.includes("alienware") ||
    lower.includes("surface") ||
    lower.includes("aspire") ||
    lower.includes("latitude") ||
    lower.includes("inspiron") ||
    lower.includes("pavilion") ||
    lower.includes("omen") ||
    lower.includes("pc") ||
    lower.includes("computer") ||
    lower.includes("desktop")
  ) {
    return "computing";
  }

  // 2. Audio & Entertainment (checked before generic charger so "speaker charger" maps to entertainment)
  if (
    lower.includes("speaker") ||
    lower.includes("sound") ||
    lower.includes("audio") ||
    lower.includes("soundbar") ||
    lower.includes("amplifier") ||
    lower.includes("subwoofer") ||
    lower.includes("soundbox") ||
    lower.includes("karaoke") ||
    lower.includes("videoke")
  ) {
    return "tv_media";
  }

  // 3. Charger & Mobile Accessories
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

  // 4. Air Conditioning
  if (
    lower.includes("aircon") ||
    lower.includes("air con") ||
    lower.includes("air conditioner") ||
    /\bac\b/i.test(lower) ||
    lower.includes("hvac")
  ) {
    return "ac";
  }

  // 5. Electric Fan
  if (
    lower.includes("fan") ||
    lower.includes("blower") ||
    lower.includes("ventilator") ||
    lower.includes("cooler")
  ) {
    return "fan";
  }

  // 6. Refrigerator / Freezer
  if (
    lower.includes("fridge") ||
    lower.includes("refrigerator") ||
    lower.includes("freezer") ||
    lower.includes("chiller")
  ) {
    return "refrigerator";
  }

  // 7. Cooking & Thermal Heating
  if (
    lower.includes("cooker") ||
    lower.includes("rice") ||
    lower.includes("kettle") ||
    lower.includes("water heater") ||
    lower.includes("room heater") ||
    lower.includes("space heater") ||
    lower.includes("heater") ||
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

  // 8. Television & Entertainment
  if (
    lower.includes("tv") ||
    lower.includes("television") ||
    lower.includes("monitor") ||
    lower.includes("screen") ||
    lower.includes("display") ||
    lower.includes("console")
  ) {
    return "tv_media";
  }

  // 9. Laundry & Cleaning
  if (
    lower.includes("wash") ||
    lower.includes("dryer") ||
    lower.includes("laundry") ||
    lower.includes("iron")
  ) {
    return "laundry";
  }

  // 10. Lighting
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
