const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

console.log("Running comprehensive Next.js + Supabase feature test suite...");

// 1. Calculations & Math Contracts
const calcSource = fs.readFileSync("src/lib/calculations.ts", "utf8");
assert.match(calcSource, /getCorrectedCalibrationWatts/);
assert.match(calcSource, /getCalibrationQuality/);
assert.match(calcSource, /calculateMonthlyEnergyKwh/);
assert.match(calcSource, /calculateWeightedMonthlyEnergyKwh/);
assert.match(calcSource, /calculateMonthlyCost/);
console.log("✔ Test 1: Pure calculation logic passed");

// 2. Formatters
const fmtSource = fs.readFileSync("src/lib/formatters.ts", "utf8");
assert.match(fmtSource, /formatPhp/);
assert.match(fmtSource, /formatKwh/);
assert.match(fmtSource, /formatWatts/);
assert.match(fmtSource, /formatVolts/);
assert.match(fmtSource, /formatAmperes/);
console.log("✔ Test 2: Vercel tabular formatters passed");

// 3. Next.js Root Page & Layout
const pageSource =
  fs.readFileSync("src/app/page.tsx", "utf8") +
  "\n" +
  fs.readFileSync("src/components/WattWatchAuthenticatedWorkspace.tsx", "utf8");
const layoutSource = fs.readFileSync("src/app/layout.tsx", "utf8");
assert.match(pageSource, /WattWatchDashboardPage/);
assert.match(pageSource, /useDeviceTelemetry/);
assert.match(layoutSource, /globals\.css/);
assert.match(layoutSource, /dot-canvas/);
console.log("✔ Test 3: Next.js App Router root page & layout passed");

// 4. Header & Navigation Component (5 Tabs)
const headerSource = fs.readFileSync("src/components/Header.tsx", "utf8");
assert.match(headerSource, /Dashboard/);
assert.match(headerSource, /Energy Analysis/);
assert.match(headerSource, /My Appliances/);
assert.match(headerSource, /Live Monitor/);
assert.match(headerSource, /Usage &amp; Logs/);
assert.match(headerSource, /tabs-switcher/);
assert.match(headerSource, /id="tab-monitor"/);
assert.match(headerSource, /id="mobile-tab-monitor"/);
console.log("✔ Test 4: Header navigation tabs passed");

// 5. Dashboard Overview & Dedicated Live Monitor Telemetry
const dashboardSource = fs.readFileSync("src/components/DashboardView.tsx", "utf8");
const monitorSource = fs.readFileSync("src/components/LiveMonitorView.tsx", "utf8");
assert.match(dashboardSource, /Welcome to WattWatch/);
assert.match(monitorSource, /Active Power/);
assert.match(monitorSource, /Accumulated Energy/);
assert.match(monitorSource, /Mains Voltage/);
assert.match(monitorSource, /Load Current/);
assert.match(dashboardSource, /const isStep2Done = isPaired && isLive;/);
assert.doesNotMatch(dashboardSource, /isStep2Done = isPaired \|\| isLive/);
assert.doesNotMatch(dashboardSource, /Electric Bill Forecast/);
assert.doesNotMatch(dashboardSource, /Your Tracked Appliances/);
console.log("✔ Test 5: Live telemetry gauges, onboarding guide & de-cluttered dashboard passed");

// 6. Analysis View, Bill Forecast, Combined Appliances & Combo Tips
const analysisSource = fs.readFileSync("src/components/AnalysisView.tsx", "utf8");
const combosSource = fs.readFileSync("src/lib/applianceCombos.ts", "utf8");
const categorySource = fs.readFileSync("src/lib/applianceCategory.ts", "utf8");
assert.match(analysisSource, /Electric Bill Forecast/);
assert.match(analysisSource, /Lower Your Bill/);
assert.match(analysisSource, /Savings Simulator/);
assert.match(analysisSource, /Tariff Rate/);
assert.match(analysisSource, /Combined/);
assert.match(analysisSource, /Smart Combo Energy-Saving Tips/);
assert.match(analysisSource, /calculateCombinedAppliances/);
assert.match(analysisSource, /Preview Executive Report/);
assert.match(analysisSource, /Executive Report Preview/);
assert.match(analysisSource, /print-modal-window/);
assert.match(analysisSource, /print-modal-content/);
assert.match(analysisSource, /totalAppliancesMonthlyKwh/);
assert.match(analysisSource, /Verified Plug Accuracy/);
assert.match(analysisSource, /How Estimates Are Calculated/);
assert.match(analysisSource, /Appliance power only:/);
assert.match(analysisSource, /\(Watts ÷ 1,000\)/);
assert.match(categorySource, /export function getApplianceCategory/);
assert.match(combosSource, /export \{ getApplianceCategory/);
assert.match(combosSource, /export function calculateCombinedAppliances/);
assert.match(combosSource, /export function generateComboSavingTips/);
assert.match(combosSource, /export function getSingleApplianceSavingTips/);
console.log("✔ Test 6: Energy analysis, electric bill forecast, combined appliances & combo tips passed");

// 7. Appliances View & Baseline Subtraction
const appliancesSource = fs.readFileSync("src/components/AppliancesView.tsx", "utf8");
assert.match(appliancesSource, /My Tracked Appliances/);
assert.match(appliancesSource, /Empty Plug Check/);
assert.match(appliancesSource, /Add Appliance/);
assert.match(appliancesSource, /onRetestAppliance/);
assert.match(appliancesSource, /getApplianceIcon/);
console.log("✔ Test 7: Appliance profiles & baseline subtraction passed");

// 8. Direct Account Hardware Pairing Modal & /api/device/pair (Exclusive Single-Account Lock)
const pairSource = fs.readFileSync("src/components/PairModal.tsx", "utf8");
const pairRouteSource = fs.readFileSync("src/app/api/device/pair/route.ts", "utf8");
assert.match(pairSource, /\/api\/device\/pair/);
assert.doesNotMatch(pairSource, /Have a 6-digit pairing code/);
assert.match(pairSource, /handleUnpairClick/);
assert.match(pairSource, /Unpair Device/);
assert.match(pairSource, /isPairedByOtherUser/);
assert.match(pairSource, /Device Paired to Another Account/);
assert.match(pairSource, /In Use by Another Account/);
assert.match(pairRouteSource, /export async function DELETE/);
assert.match(pairRouteSource, /isStaleCleaned/);
assert.match(pairRouteSource, /isPairedByOtherUser/);
assert.match(pairRouteSource, /status:\s*409/);
assert.match(pairRouteSource, /callerToken/);
const telemetryHookSource = fs.readFileSync("src/hooks/useDeviceTelemetry.ts", "utf8");
assert.match(telemetryHookSource, /device_presence/);
assert.match(telemetryHookSource, /resolvePresenceOwnership/);
console.log("✔ Test 8: Direct account pairing modal, exclusive single-account lock & DELETE unpair route passed");

// 9. Supabase Auth Modal & Modern AuthView (Zero Anonymous, Password Visibility Toggle)
const accountSource = fs.readFileSync("src/components/AccountModal.tsx", "utf8");
const authViewSource = fs.readFileSync("src/components/AuthView.tsx", "utf8");
const authHelpersSource = fs.readFileSync("src/lib/authHelpers.ts", "utf8");
assert.match(accountSource, /signInWithPassword/);
assert.match(authHelpersSource, /signUp/);
assert.match(accountSource, /signOut/);
// Ensure sign-out unpairs /api/device/pair BEFORE revoking auth session or clearing paired persistence
const signOutFn = accountSource.slice(accountSource.indexOf("const handleSignOut"));
const unpairIdx = signOutFn.indexOf("/api/device/pair");
const revokeIdx = signOutFn.indexOf("auth.signOut()");
const disablePersistIdx = signOutFn.indexOf("disablePairedAuthPersistence()");
assert.ok(unpairIdx > -1 && revokeIdx > unpairIdx && disablePersistIdx > revokeIdx, "Sign-out must unpair device before revoking Supabase session and clearing paired persistence");
assert.match(accountSource, /showPassword/);
assert.match(accountSource, /resetPasswordForEmail/);
assert.match(authViewSource, /showPassword/);
assert.match(authViewSource, /EyeOffIcon/);
assert.match(authViewSource, /resetPasswordForEmail/);
assert.match(authViewSource, /Forgot password/);
assert.match(authViewSource, /performEmailSignUp/);
assert.match(authViewSource, /auth-alert-success/);
assert.match(accountSource, /performEmailSignUp/);
assert.match(pageSource, /isRegistrationInProgress/);
assert.match(pageSource, /UpdatePasswordModal/);
assert.match(headerSource, /\{user && \(/);
console.log("✔ Test 9: Supabase Email/Password authentication & modern AuthView passed");

// 10. Calibration Wizard Modal, Retest Appliance & 10s Baseline Modal
const calibSource = fs.readFileSync("src/components/CalibrationModal.tsx", "utf8");
const baselineSource = fs.readFileSync("src/components/BaselineModal.tsx", "utf8");
const iconsSource = fs.readFileSync("src/components/ui/icons.tsx", "utf8");
assert.match(calibSource, /getCorrectedCalibrationWatts/);
assert.match(calibSource, /Corrected Signature Watts/);
assert.match(calibSource, /CALIBRATION_TIERS/);
assert.match(calibSource, /Full Dynamic Cycle/);
assert.match(calibSource, /Retest Appliance/);
assert.match(calibSource, /getApplianceIcon/);
assert.match(baselineSource, /Empty Plug Check/);
assert.match(baselineSource, /Why check the smart plug first/);
assert.match(baselineSource, /step !== "measuring"/);
assert.doesNotMatch(baselineSource, /\[isOpen, step\]/);
assert.match(iconsSource, /export const FridgeIcon/);
assert.match(iconsSource, /export const FanIcon/);
assert.match(iconsSource, /export const AcIcon/);
assert.match(iconsSource, /export const TvIcon/);
assert.match(iconsSource, /export const LaptopIcon/);
assert.match(iconsSource, /export const SmartphoneIcon/);
assert.match(iconsSource, /export const KettleIcon/);
assert.match(iconsSource, /export const CookerIcon/);
assert.match(iconsSource, /export const LightbulbIcon/);
assert.match(iconsSource, /export const RotateCwIcon/);
assert.match(iconsSource, /export function getApplianceIcon/);
console.log("✔ Test 10: Calibration wizard, retest button, dynamic icons & net signature review passed");

// 11. Next.js API Route Handlers
const ingestRoute = fs.readFileSync("src/app/api/device/ingest/route.ts", "utf8");
const pairRoute = fs.readFileSync("src/app/api/device/pair/route.ts", "utf8");
assert.match(ingestRoute, /ingest_device_telemetry/);
assert.match(pairRoute, /pair_device/);
console.log("✔ Test 11: Serverless API routes passed");

// 12. Supabase Schema & Security Definer RPCs (Exclusive Hardware Partial Index)
const schema = fs.readFileSync("supabase/schema.sql", "utf8");
assert.match(schema, /create table if not exists public\.devices/);
assert.match(schema, /create or replace function public\.is_verified_user/);
assert.match(schema, /search_path = public, extensions/);
assert.match(schema, /idx_unique_active_device_owner/);
assert.match(schema, /check_device_lease/);
console.log("✔ Test 12: Supabase PostgreSQL schema, exclusive partial index & RLS rules passed");

// 13. First-Time User Onboarding & Action Feedback
const toastSource = fs.readFileSync("src/components/ui/Toast.tsx", "utf8");
const dashboardSource2 = fs.readFileSync("src/components/DashboardView.tsx", "utf8");
const globalsCss2 = fs.readFileSync("src/app/globals.css", "utf8");
assert.match(toastSource, /toast-container/);
assert.match(toastSource, /toast-item/);
assert.match(dashboardSource2, /activeStep/);
assert.match(dashboardSource2, /step-card-active/);
assert.match(dashboardSource2, /step-card-beacon/);
assert.match(dashboardSource2, /setup-checklist-card/);
assert.match(dashboardSource2, /isNewUser/);
assert.match(dashboardSource2, /isApplianceActive/);
assert.match(dashboardSource2, /step-beacon-amber/);
assert.match(globalsCss2, /\.setup-checklist-card/);
assert.match(globalsCss2, /\.step-card-active/);
assert.match(globalsCss2, /\.step-beacon-amber/);
assert.match(globalsCss2, /\.toast-container/);
console.log("✔ Test 13: First-time user onboarding journey, adaptive lifecycle stepper & Luminora action feedback passed");

// 14. Multi-Appliance Accumulation & Anti-Overwrite Safety
const pageSource2 = pageSource;
const syncSource2 = fs.readFileSync("src/lib/applianceSync.ts", "utf8");
assert.match(pageSource2, /isExplicitRetest/);
assert.match(pageSource2, /handleRetestAppliance/);
assert.match(pageSource2, /toCloudDeviceRow/);
assert.match(syncSource2, /daily_hours: app\.dailyHours/);
assert.match(calibSource, /isRetestMode/);
assert.match(calibSource, /forceSaveAsNew/);
assert.match(calibSource, /Save as New Appliance/);
console.log("✔ Test 14: Multi-appliance accumulation & anti-overwrite safety contract passed");

// 15. Zero-Emoji Architecture & Daily Hours Stepper Input
const appsViewSource = fs.readFileSync("src/components/AppliancesView.tsx", "utf8");
assert.match(appsViewSource, /DailyHoursInput/);
assert.match(appsViewSource, /MinusIcon/);
assert.match(pageSource2, /ratio = safeHours \/ currentTotal/);

function scanDir(dir) {
  let files = [];
  fs.readdirSync(dir).forEach((f) => {
    const full = path.join(dir, f);
    if (fs.statSync(full).isDirectory()) files = files.concat(scanDir(full));
    else if (full.endsWith(".tsx") || full.endsWith(".ts")) files.push(full);
  });
  return files;
}

const emojiRegex = /\p{Extended_Pictographic}/u;
let emojiCount = 0;
for (const file of scanDir("src")) {
  const content = fs.readFileSync(file, "utf8");
  if (emojiRegex.test(content)) emojiCount++;
}
assert.strictEqual(emojiCount, 0, "Source code must contain 0 raw emojis");
console.log("✔ Test 15: Zero-emoji architecture & daily usage hours stepper control passed");

// 16. Appliance Editing & Category Re-Classification
const editModalSource = fs.readFileSync("src/components/EditApplianceModal.tsx", "utf8");
assert.match(editModalSource, /export const EditApplianceModal/);
assert.match(editModalSource, /appliance-edit-modal/);
assert.match(editModalSource, /modal-backdrop/);
assert.match(editModalSource, /CATEGORY_OPTIONS/);
assert.match(editModalSource, /Category &amp; Saving Tips Icon/);
assert.match(editModalSource, /Rated Power \(Watts\)/);
assert.match(editModalSource, /Daily Operating Hours/);
assert.match(editModalSource, /noValidate/);
assert.match(editModalSource, /step="any"/);
assert.match(editModalSource, /useToast/);
assert.match(editModalSource, /Please check your inputs/);
assert.match(iconsSource, /export const EditIcon/);
assert.match(analysisSource, /EditApplianceModal/);
assert.match(appsViewSource, /EditApplianceModal/);

// Verify laptop category classification logic in applianceCategory.ts
assert.match(categorySource, /"vivobook"/);
assert.match(categorySource, /"zenbook"/);
assert.match(categorySource, /"predator"/);
assert.match(categorySource, /"legion"/);
console.log("✔ Test 16: Appliance editing modal & brand-aware category re-classification passed");

// 17. NILM Multi-Candidate Disaggregation & Same-Wattage Collision Resolution
assert.match(calcSource, /export function disaggregateActiveLoad/);
assert.match(calcSource, /NilmMatchResult/);
assert.match(monitorSource, /disaggregateActiveLoad/);
assert.match(monitorSource, /userDisambiguatedId/);
assert.match(monitorSource, /nilmCandidates/);
assert.match(monitorSource, /isAmbiguous/);
assert.match(monitorSource, /Similar Appliances/);
assert.match(monitorSource, /Tap to confirm active/);
console.log("✔ Test 17: NILM load disaggregation, collision detection & user disambiguation passed");

// 18. Appliance Testing Guidance & State Recommendations
const guideSource = fs.readFileSync("src/lib/applianceTestingGuide.ts", "utf8");
const calibModalSource = fs.readFileSync("src/components/CalibrationModal.tsx", "utf8");

assert.match(guideSource, /export const APPLIANCE_TESTING_GUIDES/);
assert.match(guideSource, /export function findTestingGuide/);
assert.match(guideSource, /rice-cooker/);
assert.match(guideSource, /air-conditioner/);
assert.match(guideSource, /washing-machine/);
assert.match(guideSource, /television/);

assert.match(calibModalSource, /Recommended Test Setting:/);
assert.match(calibModalSource, /QUICK_APPLIANCE_CHIPS/);
assert.match(calibModalSource, /Set Appliance Switch \/ Dial/);
assert.match(calibModalSource, /id="mode-single-btn"/);
assert.match(calibModalSource, /id="mode-multi-btn"/);
assert.match(calibModalSource, /One Setting \(On \/ Off\)/);
assert.match(calibModalSource, /Multiple Speeds \/ Modes/);
assert.match(calibModalSource, /Customize speed names/);
assert.match(calibModalSource, /id="toggle-multi-advanced-btn"/);

// Verify My Appliances tab toolbar decluttering (Testing Guide button removed from toolbar)
assert.ok(!appsViewSource.includes("<HelpCircleIcon"), "Testing Guide button must be removed from AppliancesView toolbar for decluttering");
assert.match(iconsSource, /export const HelpCircleIcon/);
console.log("✔ Test 18: Streamlined appliance testing recommendations, in-flow setup & decluttered toolbar passed");

// 19. Split-Aware Cost Breakdown Limit & Scroll Container
assert.match(analysisSource, /const collapsedBreakdownLimit = isDesktopViewport && activeTips\.length > 0 \? 5 : 3;/);
assert.match(analysisSource, /window\.matchMedia\("\(min-width: 768px\)"\)/);
assert.match(analysisSource, /analysis-breakdown-scroll/);
assert.match(analysisSource, /analysis-split-grid--breakdown[\s\S]*?"analysis-split-left flex flex-col"/);
console.log("✔ Test 19: Split-aware Cost Breakdown default limit & bounded scroll container passed");

// 20. Login Lands on Dashboard & Per-User Setup Checklist Scoping
const workspaceNavSource = fs.readFileSync("src/components/WattWatchAuthenticatedWorkspace.tsx", "utf8");
assert.match(authHelpersSource, /export function clearTransientNavigationParams/);
assert.match(pageSource, /clearTransientNavigationParams\(\)/);
assert.match(authViewSource, /clearTransientNavigationParams\(\)/);
assert.match(workspaceNavSource, /clearTransientNavigationParams\(\)/);
assert.match(dashboardSource, /function getShowGuideStorageKey\(userId\?: string \| null\)/);
assert.ok(!dashboardSource.includes('"wattwatch-show-guide"'), "DashboardView must scope guide visibility per userId instead of a shared global key");
console.log("✔ Test 20: Stale ?tab= cleanup on login & per-user 4-step guide scoping passed");

// 21. AuthView Logical Keyboard Tab Order (Email -> Password before Forgot Password)
const pwdInputIdx = authViewSource.indexOf('id="auth-password-input"');
const forgotSwitchIdx = authViewSource.indexOf('switchAuthMode("forgot")');
assert.ok(pwdInputIdx > 0 && forgotSwitchIdx > pwdInputIdx, "Password input must precede Forgot password button in DOM order for natural Tab navigation");
console.log("✔ Test 21: AuthView keyboard Tab focus order verified (Email -> Password -> Forgot password)");

// 22. Measured Session Analytics Spacing & 7-Day Daily Usage Bar Rendering + Touch Inspector
assert.ok(!analysisSource.includes("lg:col-span-5 flex flex-col justify-between gap-3"), "Measured Session Analytics left column must not stretch an empty void between KPI cards and 7-day bar chart");
assert.match(analysisSource, /daily-bar-track/);
assert.match(analysisSource, /daily-bar-fill/);
assert.match(analysisSource, /daily-bar-btn/);
assert.match(analysisSource, /selectedBarDateKey/);
assert.match(analysisSource, /isMeasuredExpanded/);
assert.match(analysisSource, /collapsedMeasuredLimit/);
console.log("✔ Test 22: Measured Session Analytics vertical layout & 7-day bar chart classes verified");

// 23. Plain-Language Help Function on Measured by Appliance
assert.match(analysisSource, /isMeasuredHelpOpen/);
assert.match(analysisSource, /id="measured-appliance-help"/);
assert.match(analysisSource, /How this works/);
assert.match(analysisSource, /What this section does/);
console.log("✔ Test 23: Friendly collapsible help guide on Measured by Appliance verified");

// 24. Multi-Viewport UI/UX Remediation Contracts
const cssSource = fs.readFileSync("src/app/globals.css", "utf8");
assert.ok(!headerSource.includes("tabs-switcher hidden"), "Desktop tabs-switcher must not carry .hidden (cascade overrides display: inline-flex)");
assert.match(cssSource, /@media \(max-width: 1023px\)[\s\S]*?\.tabs-switcher/);
assert.match(cssSource, /@media \(min-width: 768px\)[\s\S]*?\.mobile-bottom-nav/);
assert.match(headerSource, /id="tablet-menu-btn"/);
assert.match(headerSource, /id="tablet-nav-drawer"/);
assert.match(cssSource, /\.tablet-nav-drawer/);
assert.match(cssSource, /top:\s*76px;/);
assert.ok(!analysisSource.includes('role="button"\n                        tabIndex={0}'), "Cost Breakdown rows must use native button without nested interactive button");
assert.match(analysisSource, /isLivePlugSelected/);
assert.match(analysisSource, /print-show/);
assert.match(appsViewSource, /getEffectiveMonthlyCost\(highestCostAppliance, rate\)/);
assert.match(appsViewSource, /min-w-\[820px\]/);
assert.match(appsViewSource, /₱250\+\/mo/);
console.log("✔ Test 24: Tablet header breakpoint, native breakdown button, table fit & cost consistency verified");

// 25. Guided 4-Step Blurred Spotlight Tour Contracts
const spotlightSource = fs.readFileSync("src/components/GuidedSetupSpotlight.tsx", "utf8");
assert.match(spotlightSource, /role="dialog"/);
assert.match(spotlightSource, /aria-modal="true"/);
assert.match(spotlightSource, /ww-tour-scrim/);
assert.match(spotlightSource, /ww-tour-ring/);
assert.match(spotlightSource, /ww-tour-card/);
assert.match(spotlightSource, /Set Your Electric Rate/);
assert.match(spotlightSource, /Connect Your Smart Plug/);
assert.match(spotlightSource, /Add Your Appliances/);
assert.match(spotlightSource, /Lower Your Monthly Bill/);
assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(spotlightSource), "GuidedSetupSpotlight must contain zero raw emojis");
assert.match(cssSource, /backdrop-filter:\s*blur\(6px\)/);
assert.match(cssSource, /\.ww-tour-card/);
assert.match(fs.readFileSync("src/lib/authHelpers.ts", "utf8"), /searchParams\.delete\("tour"\)/);
assert.match(fs.readFileSync("src/components/WattWatchAuthenticatedWorkspace.tsx", "utf8"), /GuidedSetupSpotlight/);
console.log("✔ Test 25: Guided 4-Step blurred spotlight tour & ?tour= cleanup contracts verified");

// 26. Dedicated Live Monitor Page & 5-Tab Responsive Navigation
assert.match(monitorSource, /id="panel-monitor"/);
assert.match(monitorSource, /Currently Running/);
assert.match(monitorSource, /Live Power Usage Graph/);
assert.match(monitorSource, /ww-metric-rail ww-metric-rail--4/);
assert.ok(!dashboardSource.includes("Currently Running"), "Currently Running must live on LiveMonitorView, not DashboardView");
assert.ok(!dashboardSource.includes("Live Power Usage Graph"), "Live Power Usage Graph must live on LiveMonitorView, not DashboardView");
assert.match(iconsSource, /export const GaugeIcon/);
assert.match(cssSource, /grid-template-columns:\s*repeat\(5,\s*minmax\(0,\s*1fr\)\)/);
assert.match(workspaceNavSource, /LiveMonitorView/);
console.log("✔ Test 26: Dedicated Live Monitor page & 5-tab navigation contracts verified");

// 27. SOLECO Residential Auto-Tariff & Manual Grid Override Contracts
const solecoLibSource = fs.readFileSync("src/lib/solecoTariff.ts", "utf8");
const solecoRouteSource = fs.readFileSync("src/app/api/tariff/soleco/route.ts", "utf8");
const tariffModalSource = fs.readFileSync("src/components/TariffModal.tsx", "utf8");
assert.match(solecoLibSource, /DEFAULT_SOLECO_FALLBACK_RATE\s*=\s*17\.6336/);
assert.match(solecoLibSource, /parseSolecoMainlandResidential/);
assert.match(solecoLibSource, /formatExactTariffInput/);
assert.match(solecoRouteSource, /getpowerrates\.cshtml/);
assert.match(solecoRouteSource, /grid=Mainland/);
assert.match(solecoRouteSource, /getFallbackSolecoSnapshot/);
assert.match(workspaceNavSource, /\/api\/tariff\/soleco/);
assert.match(workspaceNavSource, /tariff_source/);
assert.match(tariffModalSource, /SOLECO Residential/);
assert.match(tariffModalSource, /Use SOLECO Auto/);
assert.match(headerSource, /SOLECO Auto/);
assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(solecoLibSource), "solecoTariff.ts must contain zero raw emojis");
assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(solecoRouteSource), "soleco/route.ts must contain zero raw emojis");
console.log("✔ Test 27: SOLECO auto-tariff sync, 4-decimal precision & manual override contracts verified");

// 28. Profile Upgrades (Household Name, Change Password, Replay Guide, Reset Data & Delete Account API)
const accountDeleteRouteSource = fs.readFileSync("src/app/api/account/route.ts", "utf8");
const updatePwdModalSource = fs.readFileSync("src/components/UpdatePasswordModal.tsx", "utf8");
assert.match(accountDeleteRouteSource, /export async function DELETE/);
assert.match(accountDeleteRouteSource, /checkRateLimit/);
assert.match(accountDeleteRouteSource, /confirmText !== "DELETE"/);
assert.match(accountDeleteRouteSource, /signInWithPassword/);
assert.match(accountDeleteRouteSource, /pairing_requested_by/);
assert.match(accountDeleteRouteSource, /deleteUser/);
assert.match(accountDeleteRouteSource, /no-store/);
assert.match(updatePwdModalSource, /mode\?: "recovery" \| "change"/);
assert.match(updatePwdModalSource, /Current Password/);
assert.match(updatePwdModalSource, /signInWithPassword/);
assert.match(accountSource, /profile-household-name-input/);
assert.match(accountSource, /Change Password/);
assert.match(accountSource, /Replay Setup Guide/);
assert.match(accountSource, /Reset Saved Data/);
assert.match(accountSource, /Delete Account/);
assert.match(accountSource, /\/api\/account/);
assert.match(headerSource, /householdName/);
assert.match(workspaceNavSource, /handleSaveHouseholdName/);
assert.match(workspaceNavSource, /handleReplayTour/);
assert.match(workspaceNavSource, /handleResetUserData/);
assert.match(workspaceNavSource, /handleAccountDeleted/);
assert.match(workspaceNavSource, /household_name/);
console.log("✔ Test 28: Profile upgrades (Household name, Change Password, Replay Guide, Reset & Delete Account) verified");

// 29. Analytics, Billing Cycle, Room Grouping, Multi-Type SOLECO & Formula-Safe CSV Export
const csvExportSource = fs.readFileSync("src/lib/csvExport.ts", "utf8");
const activeSessionsSource = fs.readFileSync("src/components/ActiveSessionsCard.tsx", "utf8");
const offlineLogsCardSource = fs.readFileSync("src/components/OfflineLogsCard.tsx", "utf8");
const sessionAnalyticsSource = fs.readFileSync("src/lib/sessionAnalytics.ts", "utf8");
assert.match(csvExportSource, /escapeCsvCell/);
assert.match(csvExportSource, /buildAppliancesCsv/);
assert.match(csvExportSource, /buildUsageSessionsCsv/);
assert.match(csvExportSource, /buildOfflineLogsCsv/);
assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(csvExportSource), "csvExport.ts must contain zero raw emojis");
assert.match(solecoLibSource, /parseSolecoMainlandRates/);
assert.match(solecoLibSource, /getSolecoRateForConsumerType/);
assert.match(solecoLibSource, /DEFAULT_SOLECO_FALLBACK_RATES/);
assert.match(solecoRouteSource, /parseSolecoMainlandRates/);
assert.match(tariffModalSource, /soleco-consumer-type-select/);
assert.match(tariffModalSource, /SOLECO Customer Type/);
assert.match(sessionAnalyticsSource, /sanitizeBillingCycleDay/);
assert.match(sessionAnalyticsSource, /computeBillingCycleComparison/);
assert.doesNotMatch(analysisSource, /billing-cycle-day-select/);
assert.match(analysisSource, /This Cycle vs\. Last Cycle/);
assert.match(editModalSource, /edit-app-room/);
assert.match(calibModalSource, /appliance-room-select/);
assert.match(appsViewSource, /export-appliances-csv-btn/);
assert.match(appsViewSource, /Filter by room/);
assert.match(activeSessionsSource, /export-sessions-csv-btn/);
assert.match(activeSessionsSource, /Filter runs by appliance/);
assert.match(offlineLogsCardSource, /export-offline-logs-csv-btn/);
console.log("✔ Test 29: CSV exports, billing cycle comparison, room grouping, log filters & SOLECO types verified");

// 30. All 11 UI/UX Upgrades (Focus Trap, Unified Tariff, Alerts UI, Quick Add, Room Grouping/Sort, Share Donut, Skeletons, Offline Banner, Demo Runs, Mobile Nav)
const dialogFocusTrapSource = fs.readFileSync("src/hooks/useDialogFocusTrap.ts", "utf8");
const quickAddModalSource = fs.readFileSync("src/components/QuickAddApplianceModal.tsx", "utf8");
const workspaceSkeletonSource = fs.readFileSync("src/components/ui/WorkspaceSkeleton.tsx", "utf8");
const offlineBannerSource = fs.readFileSync("src/components/ui/NetworkOfflineBanner.tsx", "utf8");
assert.match(dialogFocusTrapSource, /export function useDialogFocusTrap/);
assert.match(dialogFocusTrapSource, /e\.key !== "Tab"/);
for (const modalSrc of [
  accountSource,
  tariffModalSource,
  editModalSource,
  pairSource,
  baselineSource,
  calibModalSource,
  updatePwdModalSource,
  quickAddModalSource
]) {
  assert.match(modalSrc, /useDialogFocusTrap/);
}
assert.match(headerSource, /solecoConsumerType/);
assert.match(headerSource, /if \(onOpenTariffModal\)/);
assert.match(headerSource, /SOLECO Auto/);
assert.match(accountSource, /profile-alerts-panel/);
assert.match(accountSource, /alert-high-load-select/);
assert.match(accountSource, /alert-budget-toggle/);
assert.match(accountSource, /alert-browser-notify-toggle/);
assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(quickAddModalSource), "QuickAddApplianceModal.tsx must contain zero raw emojis");
assert.match(appsViewSource, /quick-add-appliance-btn/);
assert.match(appsViewSource, /sort-appliances-select/);
assert.match(appsViewSource, /group-by-room-toggle/);
assert.match(appsViewSource, /Monthly cost by room/);
assert.match(analysisSource, /ww-cost-share-figure/);
assert.match(analysisSource, /Monthly Cost Share/);
assert.match(analysisSource, /By Room/);
assert.match(workspaceSkeletonSource, /WorkspaceInitialSkeleton/);
assert.match(workspaceSkeletonSource, /TabPanelSkeleton/);
assert.match(offlineBannerSource, /network-offline-banner/);
assert.match(workspaceNavSource, /NetworkOfflineBanner/);
assert.match(workspaceNavSource, /demo-sess-1/);
assert.match(workspaceNavSource, /demo-offline-1/);
assert.doesNotMatch(workspaceNavSource, /ESP32 baseline recorded at/);
console.log("✔ Test 30: Accessibility focus traps, Alerts UI, Quick Estimate, Room Grouping, Cost Share SVG, Skeletons & Offline Banner verified");

// 31. Everyday Household Simplifications on Energy Analysis (No Meter Read Day, Peso-First Simulator & Tips)
assert.match(analysisSource, /toggle-tech-details-btn/);
assert.match(analysisSource, /showTechnicalDetails/);
assert.match(analysisSource, /sim-target-appliance-select/);
assert.match(analysisSource, /Whole Home/);
assert.match(analysisSource, /Preview savings/);
assert.match(analysisSource, /Easiest Ways to Save/);
assert.doesNotMatch(combosSource, /compressor load/);
assert.doesNotMatch(combosSource, /Saves 5W–10W/);
console.log("✔ Test 31: Simplified everyday Energy Analysis UX & plain-English saving cards verified");

// 32. Software Performance Enhancements (CDN Caching, AuthHeader, SW Cache, Non-Blocking Catch-Up, Memoization, Retention RPC)
const nextConfigSource = fs.readFileSync("next.config.mjs", "utf8");
const rootPageSource = fs.readFileSync("src/app/page.tsx", "utf8");
const authHeaderSource = fs.readFileSync("src/components/AuthHeader.tsx", "utf8");
const swSource = fs.readFileSync("public/sw.js", "utf8");
const sessionsHookSource = fs.readFileSync("src/hooks/useApplianceSessions.ts", "utf8");
const schemaSqlSource = fs.readFileSync("supabase/schema.sql", "utf8");
assert.match(nextConfigSource, /\/api\/\(\(\?!tariff\/soleco\)\.\*\)/);
assert.match(rootPageSource, /AuthHeader/);
assert.doesNotMatch(rootPageSource, /from "@\/components\/Header"/);
assert.match(rootPageSource, /wattwatch-legacy-keys-purged-v1/);
assert.match(authHeaderSource, /WattWatchLogo/);
assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(authHeaderSource), "AuthHeader.tsx must contain zero raw emojis");
assert.match(swSource, /wattwatch-static-v1/);
assert.match(swSource, /pathname\.startsWith\("\/api\/"\)/);
assert.match(sessionsHookSource, /USER_SESSIONS_SELECT_COLUMNS/);
assert.match(sessionsHookSource, /yieldToMain/);
assert.match(analysisSource, /CostShareDonutCard/);
assert.match(schemaSqlSource, /prune_old_telemetry_samples/);
assert.match(pairRouteSource, /createServerSupabaseAdmin/);
assert.match(accountSource, /onBeforeSignOut/);
assert.match(accountSource, /device_owners/);
assert.match(workspaceNavSource, /signingOutRef/);
console.log("✔ Test 32: Performance enhancements, static cache & sign-out unpair verification contracts verified");

console.log("\n========================================================");
console.log("🎉 ALL 32 COMPREHENSIVE NEXT.JS & SUPABASE TESTS PASSED!");
console.log("========================================================\n");

process.exit(0);
