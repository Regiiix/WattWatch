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

function hasKeyword(lower: string, keywords: readonly string[]): boolean {
  return keywords.some((kw) => lower.includes(kw));
}

function hasWord(lower: string, words: readonly string[]): boolean {
  return words.some((word) => {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`\\b${escaped}\\b`, "i").test(lower);
  });
}

/**
 * Classifies an appliance name into functional categories for combo synergy rules.
 * Checks disambiguated multi-word intents and word boundaries first so manual
 * names (e.g. "Speaker Charger", "Mobile Hotspot", "Hair Dryer", "Water Heater")
 * do not collide with unrelated substrings.
 */
export function getApplianceCategory(name: string): ApplianceCategory {
  const lower = (name || "").toLowerCase().trim();
  if (!lower) return "general";

  // 0. Disambiguate networking gear & personal grooming before substring traps
  // ("hotspot" vs "pot", "hair dryer"/"curling iron" vs laundry "dryer"/"iron")
  if (
    hasKeyword(lower, [
      "hotspot",
      "pocket wifi",
      "router",
      "modem",
      "starlink",
      "repeater",
      "access point",
      "hair dryer",
      "blow dryer",
      "curling iron",
      "hair iron",
      "hair straightener"
    ]) ||
    hasWord(lower, ["mesh", "onu", "ups"])
  ) {
    return "general";
  }

  // 1. Audio & Entertainment (checked before laptop/charger so "speaker charger" stays audio/tv_media)
  if (
    hasKeyword(lower, [
      "speaker",
      "soundbar",
      "soundbox",
      "subwoofer",
      "amplifier",
      "karaoke",
      "videoke",
      "sound",
      "audio"
    ]) ||
    hasWord(lower, ["amp"])
  ) {
    return "tv_media";
  }

  // 2. Monitors, Displays, TVs & Consoles (checked before generic computing/lighting so "OLED TV" != lighting)
  if (
    hasKeyword(lower, [
      "television",
      "monitor",
      "screen",
      "display",
      "playstation",
      "xbox",
      "nintendo switch",
      "steam deck",
      "set-top",
      "tv box",
      "android box",
      "chromecast",
      "apple tv",
      "roku"
    ]) ||
    hasWord(lower, ["tv", "oled", "qled", "console", "ps4", "ps5"])
  ) {
    return "tv_media";
  }

  // 3. Laptop / Computing (must check laptop model series before generic charger)
  if (
    hasKeyword(lower, [
      "laptop",
      "macbook",
      "notebook",
      "chromebook",
      "thinkpad",
      "thinkbook",
      "vivobook",
      "zenbook",
      "ideapad",
      "legion",
      "predator",
      "alienware",
      "surface",
      "aspire",
      "latitude",
      "inspiron",
      "pavilion",
      "omen",
      "computer",
      "desktop",
      "workstation"
    ]) ||
    hasWord(lower, ["pc", "rog"])
  ) {
    return "computing";
  }

  // 4. Charger & Mobile Accessories
  if (
    hasKeyword(lower, [
      "phone",
      "charger",
      "mobile",
      "smartphone",
      "tablet",
      "ipad",
      "power bank",
      "powerbank",
      "earbuds",
      "airpods",
      "smartwatch"
    ]) ||
    hasWord(lower, ["watch"])
  ) {
    return "charger";
  }

  // 5. Air Conditioning
  if (
    hasKeyword(lower, ["aircon", "air con", "air conditioner", "air conditioning", "hvac"]) ||
    hasWord(lower, ["ac"])
  ) {
    return "ac";
  }

  // 6. Refrigerator / Freezer (checked before "cooler" fan rule for mini/beverage/wine coolers)
  if (
    hasKeyword(lower, [
      "fridge",
      "refrigerator",
      "freezer",
      "chiller",
      "beverage cooler",
      "wine cooler",
      "mini cooler",
      "beer cooler"
    ])
  ) {
    return "refrigerator";
  }

  // 7. Electric Fan / Evaporative Air Cooler
  if (
    hasKeyword(lower, ["blower", "ventilator", "air cooler", "cooler"]) ||
    hasWord(lower, ["fan"])
  ) {
    return "fan";
  }

  // 8. Cooking & Thermal Heating
  if (
    hasKeyword(lower, [
      "cooker",
      "rice",
      "kettle",
      "takure",
      "water heater",
      "room heater",
      "space heater",
      "heater",
      "boiler",
      "microwave",
      "oven",
      "stove",
      "fryer",
      "airfryer",
      "hotpot",
      "crockpot",
      "instant pot",
      "induction",
      "toaster",
      "thermos",
      "dispenser",
      "coffee maker",
      "espresso",
      "percolator",
      "waffle"
    ]) ||
    hasWord(lower, ["pot"])
  ) {
    return "cooking_thermal";
  }

  // 9. Laundry & Cleaning
  if (
    hasKeyword(lower, ["wash", "dryer", "laundry", "spinner", "plantsa", "flat iron", "steam iron"]) ||
    hasWord(lower, ["iron"])
  ) {
    return "laundry";
  }

  // 10. Lighting
  if (
    hasKeyword(lower, ["bulb", "light", "lamp", "fluorescent", "spotlight"]) ||
    hasWord(lower, ["led"])
  ) {
    return "lighting";
  }

  return "general";
}

export const APPLIANCE_ROOM_OPTIONS = [
  "Living Room",
  "Bedroom",
  "Kitchen",
  "Dining",
  "Office / Study",
  "Laundry",
  "Bathroom",
  "Other"
] as const;

export function sanitizeApplianceRoom(room: unknown): string | undefined {
  if (typeof room !== "string") return undefined;
  const cleaned = room.trim().replace(/\s+/g, " ").slice(0, 32);
  return cleaned || undefined;
}
