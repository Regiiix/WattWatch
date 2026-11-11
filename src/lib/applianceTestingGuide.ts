/**
 * WattWatch Appliance Testing Recommendations & Operational Guidance
 *
 * Provides specific physical switch, dial, thermostat, and load state instructions
 * for Filipino household and dorm appliances so users know exactly what state to test
 * before recording power draw.
 */

export interface ApplianceTestingGuide {
  id: string;
  name: string;
  category: string;
  categoryLabel: string;
  recommendedSetting: string;
  expectedWattsRange: string;
  defaultWatts: number;
  defaultHours: number;
  recommendedTier: "quick" | "standard" | "dynamic";
  isMultiModeRecommended: boolean;
  multiModeDetails?: {
    mode1: string;
    w1: number;
    h1: number;
    mode2: string;
    w2: number;
    h2: number;
    tip: string;
  };
  shortTip: string;
  stepByStep: string[];
  pitfallWarning: string;
  aliases: string[];
}

export const APPLIANCE_TESTING_GUIDES: ApplianceTestingGuide[] = [
  {
    id: "rice-cooker",
    name: "Rice Cooker",
    category: "cooking",
    categoryLabel: "Cooking & Kitchen",
    recommendedSetting: "Press switch lever down to 'COOK' with water or rice inside",
    expectedWattsRange: "400W – 700W",
    defaultWatts: 550,
    defaultHours: 1.5,
    recommendedTier: "quick",
    isMultiModeRecommended: true,
    multiModeDetails: {
      mode1: "Keep Warm",
      w1: 35,
      h1: 4,
      mode2: "Cooking Rice",
      w2: 550,
      h2: 1,
      tip: "Test Keep Warm (~35W) first, then press down to Cook (~550W) for boiling power."
    },
    shortTip: "Set to COOK to capture boiling draw. 'Warm' is only maintenance heating (~35W).",
    stepByStep: [
      "Pour at least 1 cup of water or place rice into the inner pot.",
      "Plug into the smart plug and press the front lever down to 'COOK'.",
      "Confirm the red 'Cook' light glows and wait 5 seconds before recording."
    ],
    pitfallWarning: "Do not test on 'Warm' (only 35W). To track both 24/7 Warm and Cook, use Multiple Speeds mode.",
    aliases: ["rice", "cooker", "ricecooker", "sinaing", "kaldero"]
  },
  {
    id: "air-conditioner",
    name: "Window / Inverter Aircon",
    category: "cooling",
    categoryLabel: "Cooling & Climate",
    recommendedSetting: "Set thermostat to 24°C – 25°C on 'COOL' mode (Standard fan speed)",
    expectedWattsRange: "450W – 950W",
    defaultWatts: 750,
    defaultHours: 6,
    recommendedTier: "dynamic",
    isMultiModeRecommended: true,
    multiModeDetails: {
      mode1: "Eco Mode / 26°C",
      w1: 350,
      h1: 6,
      mode2: "Cool Mode / 20°C",
      w2: 850,
      h2: 2,
      tip: "Test Eco / high temperature first, then switch to Cool / low temp for compressor peak."
    },
    shortTip: "Wait 1 to 2 minutes for the compressor motor hum before recording cooling power.",
    stepByStep: [
      "Turn air conditioner ON and select 'COOL' mode (avoid 'Fan Only').",
      "Set thermostat to 24°C or your usual room comfort level.",
      "Wait 60–90 seconds until you hear the compressor hum and live reading jumps > 300W."
    ],
    pitfallWarning: "Inverter compressors ramp up slowly. Do not start recording while only the fan is blowing (~40W).",
    aliases: ["aircon", "air conditioner", "ac", "inverter", "window aircon", "split aircon", "carrier", "kondisyoner"]
  },
  {
    id: "washing-machine",
    name: "Washing Machine",
    category: "laundry",
    categoryLabel: "Laundry & Cleaning",
    recommendedSetting: "Run during active 'Wash Agitation' with clothes and water in the tub",
    expectedWattsRange: "300W – 550W",
    defaultWatts: 380,
    defaultHours: 1,
    recommendedTier: "dynamic",
    isMultiModeRecommended: false,
    shortTip: "Test with water and laundry inside; an empty tub draws artificially low motor power.",
    stepByStep: [
      "Add water and a batch of clothes to the wash tub.",
      "Turn wash timer to 5 minutes or start Normal wash cycle.",
      "Start recording while the agitator pulsator is actively turning."
    ],
    pitfallWarning: "Testing an empty wash tub draws only ~50W. A loaded drum reflects real 300W–500W mechanical resistance.",
    aliases: ["washing", "washer", "washing machine", "twin tub", "labahan", "spin dryer", "spinner"]
  },
  {
    id: "television",
    name: "LED / Smart Television",
    category: "entertainment",
    categoryLabel: "TV & Entertainment",
    recommendedSetting: "Turn TV ON and stream a video (YouTube / Netflix) at normal room volume",
    expectedWattsRange: "40W – 85W",
    defaultWatts: 55,
    defaultHours: 4,
    recommendedTier: "standard",
    isMultiModeRecommended: false,
    shortTip: "Play active video content at normal room brightness; standby power is under 1W.",
    stepByStep: [
      "Power ON television with the remote control.",
      "Open an active video or channel at your usual viewing brightness.",
      "Keep screen actively showing motion video while recording."
    ],
    pitfallWarning: "Do not test on standby or screensaver (less than 1W). Active backlight and speakers determine real usage.",
    aliases: ["tv", "television", "smart tv", "led tv", "telebisyon", "screen", "monitor"]
  },
  {
    id: "electric-fan",
    name: "Electric Fan (Stand / Desk)",
    category: "fan",
    categoryLabel: "Cooling & Climate",
    recommendedSetting: "Set to Speed 2 (Medium) or your typical speed with Oscillation (Swing) ON",
    expectedWattsRange: "35W – 60W",
    defaultWatts: 45,
    defaultHours: 8,
    recommendedTier: "standard",
    isMultiModeRecommended: true,
    multiModeDetails: {
      mode1: "Speed 1 (Low)",
      w1: 35,
      h1: 6,
      mode2: "Speed 3 (High)",
      w2: 55,
      h2: 2,
      tip: "Test Speed 1 (~35W) first, then switch to Speed 3 (~55W) for peak airflow."
    },
    shortTip: "Speed 1 uses ~35W, Speed 3 uses ~55W. Use Multiple Speeds mode for exact cost accuracy.",
    stepByStep: [
      "Turn fan ON to Speed 2 (or your preferred daily setting).",
      "Turn oscillation (swing knob) down if you normally have the fan swing.",
      "Allow blades to reach full rotation speed before clicking start."
    ],
    pitfallWarning: "If you change fan speeds frequently, choose 'Multiple Speeds / Modes' to calibrate both Low and High speeds.",
    aliases: ["fan", "electric fan", "stand fan", "desk fan", "clip fan", "bentilador", "wall fan", "exhaust fan"]
  },
  {
    id: "refrigerator",
    name: "Refrigerator / Mini-Fridge",
    category: "refrigeration",
    categoryLabel: "Kitchen & Cold Storage",
    recommendedSetting: "Dial at Normal (Level 3–4). Record when compressor hum is active (>60W)",
    expectedWattsRange: "65W – 120W",
    defaultWatts: 80,
    defaultHours: 24,
    recommendedTier: "dynamic",
    isMultiModeRecommended: true,
    multiModeDetails: {
      mode1: "Resting / Idle",
      w1: 5,
      h1: 16,
      mode2: "Compressor Active",
      w2: 85,
      h2: 8,
      tip: "Test idle state first, then open door briefly or adjust thermostat to trigger compressor."
    },
    shortTip: "Only record when you hear the compressor motor humming. When resting, it draws only 2W–5W.",
    stepByStep: [
      "Ensure the refrigerator thermostat dial is set to Normal / Mid level.",
      "Listen for the compressor motor hum (or check live wattage > 60W).",
      "If quiet (< 5W), open the door for 20 seconds to prompt the compressor to start."
    ],
    pitfallWarning: "A refrigerator compressor cycles ON and OFF throughout the day. Calibrating while resting will give an unrealistically low reading.",
    aliases: ["fridge", "ref", "refrigerator", "mini-fridge", "freezer", "chiller", "dorm ref", "refridgerator"]
  },
  {
    id: "electric-flat-iron",
    name: "Electric Flat Iron (Plantsa)",
    category: "laundry",
    categoryLabel: "Laundry & Cleaning",
    recommendedSetting: "Set temperature dial to Medium (Cotton / Linen)",
    expectedWattsRange: "800W – 1,100W",
    defaultWatts: 850,
    defaultHours: 1,
    recommendedTier: "quick",
    isMultiModeRecommended: false,
    shortTip: "Record only while the red indicator heating lamp is actively glowing ON.",
    stepByStep: [
      "Place iron safely on its upright heel rest.",
      "Turn temperature dial clockwise until the indicator light illuminates.",
      "Record power while the heating coil is drawing active electricity."
    ],
    pitfallWarning: "Once the iron reaches temperature, its thermostat automatically clicks OFF (0W). Record immediately while the light is lit.",
    aliases: ["iron", "flat iron", "plantsa", "plancha", "clothes iron", "garment steamer"]
  },
  {
    id: "electric-kettle",
    name: "Electric Kettle (Takure)",
    category: "cooking",
    categoryLabel: "Cooking & Kitchen",
    recommendedSetting: "Fill with water above minimum mark and press switch lever ON",
    expectedWattsRange: "800W – 1,500W",
    defaultWatts: 1000,
    defaultHours: 0.5,
    recommendedTier: "quick",
    isMultiModeRecommended: false,
    shortTip: "Fill with water before testing; high heating element draws full power until automatic click-off.",
    stepByStep: [
      "Pour at least 500 mL of tap water into the kettle.",
      "Place kettle firmly on its electric power base.",
      "Depress the power switch and begin 10-second test."
    ],
    pitfallWarning: "Never turn on an empty electric kettle. Heating elements can overheat and trigger thermal cutoffs.",
    aliases: ["kettle", "electric kettle", "takure", "water boiler", "heater", "hot water"]
  },
  {
    id: "speaker-audio",
    name: "Bluetooth / Party Speaker & Audio",
    category: "entertainment",
    categoryLabel: "Audio & Entertainment",
    recommendedSetting: "Power speaker ON and play audio at moderate/party volume (or connect charger while playing)",
    expectedWattsRange: "5W – 45W",
    defaultWatts: 15,
    defaultHours: 4,
    recommendedTier: "quick",
    isMultiModeRecommended: true,
    multiModeDetails: {
      mode1: "Low / Background Volume",
      w1: 8,
      h1: 4,
      mode2: "Party Volume / Bass Boost",
      w2: 30,
      h2: 2,
      tip: "Test at normal room volume first (~8W), then turn up bass/volume or connect fast charger for peak draw."
    },
    shortTip: "Connect while charging and playing audio; portable speakers draw ~8W–35W while charging and playing.",
    stepByStep: [
      "Plug the speaker charger or AC power cable firmly into the smart plug.",
      "Power the speaker ON and connect your phone via Bluetooth or AUX.",
      "Play audio at your typical listening volume and wait 5 seconds before recording."
    ],
    pitfallWarning: "When the speaker battery is completely full and volume is idle/muted, draw drops to under 2W.",
    aliases: [
      "speaker",
      "speakers",
      "party speaker",
      "sound party",
      "bluetooth speaker",
      "speaker charger",
      "soundbar",
      "sound system",
      "audio",
      "amplifier",
      "subwoofer",
      "soundbox",
      "karaoke",
      "videoke",
      "sound"
    ]
  },
  {
    id: "laptop-charger",
    name: "Study / Gaming Laptop Charger",
    category: "computing",
    categoryLabel: "Computers & Electronics",
    recommendedSetting: "Plug into laptop with screen ON, active browser/workload, and battery < 80%",
    expectedWattsRange: "35W – 90W",
    defaultWatts: 50,
    defaultHours: 6,
    recommendedTier: "standard",
    isMultiModeRecommended: true,
    multiModeDetails: {
      mode1: "Online Classes / Browsing",
      w1: 25,
      h1: 6,
      mode2: "Gaming / Heavy Workload",
      w2: 85,
      h2: 2,
      tip: "Test during light browsing/modules first, then launch a game or video render for peak draw."
    },
    shortTip: "Plug into laptop while actively working; an idle, fully charged laptop draws minimal wattage.",
    stepByStep: [
      "Ensure laptop battery is not at 100% (under 80% is ideal for full fast charge).",
      "Power laptop ON and open web browser or study materials.",
      "Connect DC charging barrel or USB-C plug and observe wattage rise."
    ],
    pitfallWarning: "When laptop battery is fully charged (100%) and sleeping, power draw drops to only 5W–10W.",
    aliases: [
      "laptop",
      "notebook",
      "laptop charger",
      "predator",
      "vivobook",
      "zenbook",
      "ideapad",
      "legion",
      "macbook",
      "pc charger",
      "computer charger"
    ]
  },
  {
    id: "phone-charger",
    name: "Smartphone Fast Charger",
    category: "computing",
    categoryLabel: "Mobile & Accessories",
    recommendedSetting: "Connect phone with battery under 70% and screen briefly illuminated",
    expectedWattsRange: "15W – 67W",
    defaultWatts: 18,
    defaultHours: 3,
    recommendedTier: "quick",
    isMultiModeRecommended: false,
    shortTip: "Connect phone at low battery; chargers throttle down to 2W–5W when battery reaches 90%.",
    stepByStep: [
      "Ensure smartphone battery level is below 70%.",
      "Plug USB charging cable into phone.",
      "Check that phone indicates 'Fast Charging' or 'Quick Charge' and start recording."
    ],
    pitfallWarning: "Modern phone chargers reduce wattage significantly when battery reaches 90%–100%.",
    aliases: [
      "phone",
      "smartphone",
      "cellphone",
      "phone charger",
      "type c",
      "fast charger",
      "android",
      "iphone",
      "powerbank",
      "charger",
      "usb charger"
    ]
  },
  {
    id: "microwave-airfryer",
    name: "Microwave Oven / Air Fryer",
    category: "cooking",
    categoryLabel: "Cooking & Kitchen",
    recommendedSetting: "Microwave: Medium-High (600W–800W) with water; Air Fryer: 180°C heating",
    expectedWattsRange: "700W – 1,400W",
    defaultWatts: 950,
    defaultHours: 0.5,
    recommendedTier: "quick",
    isMultiModeRecommended: false,
    shortTip: "Place a mug of water inside microwave; air fryer at 180°C captures active heating coil draw.",
    stepByStep: [
      "For microwave: place a microwave-safe cup of water inside.",
      "Set cooking power to Medium-High or start a 1-minute timer.",
      "Begin 10-second test while the magnetron / heating element is actively running."
    ],
    pitfallWarning: "Never run a microwave oven empty as it can damage the magnetron tube.",
    aliases: ["microwave", "air fryer", "airfryer", "oven", "toaster", "baking oven"]
  },
  {
    id: "wifi-router",
    name: "Wi-Fi Router / Fiber Modem",
    category: "general",
    categoryLabel: "Home Networking",
    recommendedSetting: "Normal operating mode with Wi-Fi signal transmitting",
    expectedWattsRange: "8W – 15W",
    defaultWatts: 10,
    defaultHours: 24,
    recommendedTier: "standard",
    isMultiModeRecommended: false,
    shortTip: "Draws constant 24/7 background power. Record in normal running state.",
    stepByStep: [
      "Ensure router is powered ON and internet status LEDs are steady green.",
      "Keep standard devices connected to Wi-Fi.",
      "Record stable 10-second power profile."
    ],
    pitfallWarning: "Wi-Fi routers consume constant power 24 hours a day, 30 days a month. Even 10W adds up to 7.2 kWh/month.",
    aliases: ["router", "modem", "wifi", "wi-fi", "pldt", "globe", "converge", "fiber"]
  },
  {
    id: "induction-cooker",
    name: "Induction Cooker",
    category: "cooking",
    categoryLabel: "Cooking & Kitchen",
    recommendedSetting: "Place induction pot with water on glass surface and set power to 800W – 1000W",
    expectedWattsRange: "800W – 1,500W",
    defaultWatts: 1000,
    defaultHours: 1,
    recommendedTier: "quick",
    isMultiModeRecommended: false,
    shortTip: "Requires magnetic cookware with water; induction cookers auto-shutoff with zero draw when empty.",
    stepByStep: [
      "Place an induction-compatible steel/iron pot containing water on cooking zone.",
      "Turn power ON and select Medium heating level (800W–1000W).",
      "Record power once fan starts and water begins warming."
    ],
    pitfallWarning: "Without compatible cookware on the surface, an induction stove will beep and draw 0W.",
    aliases: ["induction", "induction cooker", "induction stove", "electric stove", "hot plate"]
  },
  {
    id: "water-dispenser",
    name: "Water Dispenser (Hot & Cold)",
    category: "general",
    categoryLabel: "Kitchen & Office",
    recommendedSetting: "Turn ON both rear rocker switches (Hot & Cold) with water bottle loaded",
    expectedWattsRange: "400W – 550W (Heating) / 75W – 95W (Cooling)",
    defaultWatts: 450,
    defaultHours: 4,
    recommendedTier: "dynamic",
    isMultiModeRecommended: true,
    multiModeDetails: {
      mode1: "Cooling Only (Compressor)",
      w1: 85,
      h1: 8,
      mode2: "Heating Element Active",
      w2: 450,
      h2: 2,
      tip: "Heating draws ~450W while active; cooling compressor draws ~85W. Multi-mode monitors both cycles accurately."
    },
    shortTip: "Record while heating element light is red, or cooling compressor light is green.",
    stepByStep: [
      "Ensure water bottle is placed and water flows freely from both spouts.",
      "Turn rear red switch (Hot) and green switch (Cold) to ON position.",
      "Record power while the red heating indicator is active."
    ],
    pitfallWarning: "Never turn on heating switch before water has completely filled the internal hot tank.",
    aliases: ["dispenser", "water dispenser", "water cooler", "mineral water"]
  },
  {
    id: "study-lamp",
    name: "LED Study Lamp",
    category: "general",
    categoryLabel: "Lighting & Study",
    recommendedSetting: "Turn lamp ON at full / maximum brightness setting",
    expectedWattsRange: "6W – 15W",
    defaultWatts: 9,
    defaultHours: 6,
    recommendedTier: "quick",
    isMultiModeRecommended: false,
    shortTip: "Turn on at standard study brightness. LED draws a steady, continuous load.",
    stepByStep: [
      "Switch lamp ON to its standard reading brightness.",
      "Record 10-second power draw."
    ],
    pitfallWarning: "Dimmable lamps vary draw by brightness level; test at your typical everyday brightness.",
    aliases: ["lamp", "study lamp", "desk lamp", "led", "bulb", "light", "ilaw"]
  }
];

/**
 * Finds the most relevant appliance testing guide based on name, brand, or alias keyword.
 * Case-insensitive fuzzy matcher.
 */
export function findTestingGuide(query: string): ApplianceTestingGuide | null {
  if (!query || typeof query !== "string") return null;
  const clean = query.trim().toLowerCase();
  if (clean.length < 2) return null;

  // 1. Exact match on full guide name
  const exact = APPLIANCE_TESTING_GUIDES.find(
    (g) => g.name.toLowerCase() === clean
  );
  if (exact) return exact;

  const tokens = clean.split(/[\s\-_,./()]+/).filter(Boolean);

  let bestGuide: ApplianceTestingGuide | null = null;
  let bestScore = 0;

  for (const guide of APPLIANCE_TESTING_GUIDES) {
    let score = 0;
    const gName = guide.name.toLowerCase();

    // Query starts with or contains full guide name
    if (clean.startsWith(gName) || clean.includes(gName)) {
      score += 100;
    }

    for (const alias of guide.aliases) {
      const a = alias.toLowerCase();

      // Multi-word exact phrase match inside the query (e.g. "speaker charger", "party speaker", "laptop charger")
      if (a.includes(" ")) {
        if (clean === a) {
          score += 120;
        } else if (clean.includes(a)) {
          score += 80;
        }
      } else {
        // Single-word alias
        if (tokens.includes(a)) {
          // Exact token match
          if (a === "charger") {
            score += 15;
          } else {
            score += 45;
          }
        } else if (a.length >= 4 && clean.includes(a)) {
          // Substring match
          score += 10;
        }
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestGuide = guide;
    }
  }

  if (bestGuide && bestScore >= 15) {
    return bestGuide;
  }

  // Fallback: Category match
  const categoryMatch = APPLIANCE_TESTING_GUIDES.find(
    (g) => clean.includes(g.category) || g.categoryLabel.toLowerCase().includes(clean)
  );
  if (categoryMatch) return categoryMatch;

  return null;
}
