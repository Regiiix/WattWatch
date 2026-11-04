# Skills Applied

**Date:** 2026-10-27

This record documents the skills discovered and applied through the `find-skills` workflow.

## Discovery

- `vercel-labs/agent-skills@web-design-guidelines` - 788.8K installs; dashboard accessibility and interface audit.
- `adamlipecz/esp32-firmware-engineer-skill@esp32-firmware-engineer` - 1.3K installs; firmware review and hardware-context checklist.
- `anthropics/skills@doc-coauthoring` - 94.7K installs; reader-oriented documentation quality guidance.
- `firebase/agent-skills@firebase-security-rules-auditor` - 139K installs; Firebase Realtime Database authorization review and privilege-bypass checks.
- `mattpocock/skills@tdd` - 1.2M installs; behavior-first testing and public-interface test design.
- `mattpocock/skills@code-review` - 801.7K installs; standards and specification review for future diffs.
- The exact capstone-documentation search did not return a credible capstone-specific skill. A broader technical-writing search returned `anthropics/skills@doc-coauthoring`, which was used for the existing Markdown documentation.
- The IoT-security search did not return a reputable, high-adoption skill suitable for this project. Offensive Bluetooth and penetration-testing results were not installed.

All six selected skills are installed for GitHub Copilot under `C:\Users\Laptop\.agents\skills`. The installer also reported that PromptScript does not support global installation; this did not prevent the GitHub Copilot installation. The firmware skill scanner reported **High Risk**, so its instructions were treated as review guidance only and no external scripts or firmware changes were executed from the skill package. The Firebase, TDD, and web-design skills were reported as safe or low risk; code-review was reported as safe with medium Snyk risk.

## Changes made

### Dashboard UI and UX

- Added `name`, `autocomplete`, and `spellcheck` metadata to rate, budget, search, pairing, and calibration controls in `dashboard/index.html`.
- Changed the appliance search placeholder to use an ellipsis and preserved its existing accessible label.
- Replaced the broad `transition: all` declaration on the primary view tabs with explicit transition properties in `dashboard/styles.css`.
- Confirmed existing skip-link, visible `:focus-visible` states, polite live regions, semantic buttons, reduced-motion handling, and labeled authentication controls during the audit.

### Hardware and firmware documentation

- Added an Arduino-framework engineering preflight to `firmware/README.md`.
- Added an evidence table to `firmware/HARDWARE_VALIDATION.md` for the exact ESP32 variant, board revision, framework version, flash/partition settings, power arrangement, and firmware revision.
- Explicitly separated software contract-test results from physical hardware acceptance. No board-specific firmware behavior was changed because the exact target variant, board revision, and physical evidence are not present in the repository.

### Capstone documentation

- Applied the documentation skill's reader-testing principle by keeping acceptance evidence, pending physical checks, limitations, and the accuracy-claim boundary explicit in the existing acceptance report and migration notes.
- Added this file as the traceable record of discovered skills, source quality, applied guidance, edits, and verification.

### Additional project skills

- Supabase security and RLS policies apply to `supabase/schema.sql`, device ownership, pairing leases, authenticated user data, and validation rules.
- TDD applies to `tests/unit.test.js`, `tests/integration.test.js`, and `tests/acceptance.test.js`. Future behavior changes should add a failing public-contract test before implementation where practical.
- Code review applies to future dashboard, firmware, Firebase, and documentation diffs. It separates repository standards review from specification compliance review.

## Responsive UX implementation

The dashboard recommendations were implemented incrementally:

- Added accessible, keyboard-navigable tabs with URL-persistent view state.
- Reduced desktop header density by grouping Help and theme controls under More.
- Added modal scroll locking, safe-area spacing, and contained overscroll.
- Kept calibration actions visible on mobile and emphasized primary actions.
- Added field-level account and pairing errors with focus recovery.
- Converted the reading log to a mobile bottom sheet.
- Prioritized live telemetry before projected cost on smaller screens.
- Added `Intl.NumberFormat` PHP formatting and synchronized browser theme metadata.
- Added `tests/responsive.test.js` for responsive and accessibility contracts.

## Validation

The following checks passed after the dashboard edits:

```text
node tests\unit.test.js
node tests\integration.test.js
node tests\acceptance.test.js
```

Physical sensor accuracy, ESP32 authentication, pairing, mains safety, exact board compatibility, and firmware compilation remain pending hardware/toolchain evidence as listed in `firmware/HARDWARE_VALIDATION.md`.

## Workspace Project Skills (Installed in `.agents/skills/`)

To support ongoing maintenance, testing, and capstone presentation, the following tailored workspace skills were created in `.agents/skills/`:

1. **`esp32-firmware-engineering`**: Board settings, pin assignments, Huge APP 3MB partition scheme, WiFiManager captive portal setup, and AC pre-flight safety checklist.
2. **`appliance-calibration-validation`**: Protocols for measuring ESP32 idle baseline, running constant/variable load tests, and conducting error analysis against reference power meters.
3. **`firebase-security-rules-audit`**: Security policies, role-based checks (`role == 'device'`), lease heartbeat validation, and rules deployment guide.
4. **`device-provisioning-workflow`**: Running `npm run provision` with Firebase Admin SDK, managing `service-account.json`, and writing tokens to `firmware/smart_meter/secrets.h`.
5. **`capstone-manuscript-reviewer`**: Academic rigor, boundary definitions (appliance-level awareness vs. utility bill replacement), and defense preparation alignment.
6. **`dashboard-ui-ux-testing`**: Responsive contract testing, mobile viewport checkpoints, touch targets, and WCAG accessibility validation.

## 2026-10-28 Deep Codebase Audit & Remediation

Applied all six workspace skills to perform an end-to-end codebase scan and remediate 24 identified issues across UI, client logic, ESP32 firmware, Firebase security rules, and test harnesses:

- **Calibration & Baseline Subtraction (`appliance-calibration-validation`)**: Updated `getCorrectedCalibrationWatts(averageWatts, baselineWatts)` in `dashboard/app.js` to strictly subtract the measured ESP32 baseline wattage ($P_{\text{appliance}} = \max(0, P_{\text{measured\_avg}} - P_{\text{baseline}})$) and added unit assertions in `tests/unit.test.js`.
- **Daily History & Simulation Accuracy**: Fixed quadratic energy compounding in Demo Mode (`simulateReading`), preserved cumulative daily energy (`todayBaseKwh + relEnergy`) across browser refreshes, aligned daily date rollovers to `Asia/Manila` (UTC+8), and batched 30-day Firebase history reads into a single request.
- **ESP32 Firmware & Provisioning (`esp32-firmware-engineering`, `device-provisioning-workflow`)**: Added 6-digit pairing code output (`Code: %06u`) to the OLED waiting screen and Serial boot banner, made runtime Wi-Fi reconnection in `loop()` non-blocking via `WiFi.reconnect()`, fixed alphabetical JSON key parsing in `refreshPairingState()`, removed blocking `delay(1500)` calls in `loop()`, and bound persistent custom claims in `provision-device.js`.
- **Security Rules (`firebase-security-rules-audit`)**: Restricted `/devices/$deviceId/pairing` `.read` access to the authenticated device token while validating user-submitted pairing codes server-side via `root.child(...)` in `/deviceOwners/$deviceId/$uid`, removed client-side pairing code auto-fill in `dashboard/index.html`, and added schema validation rules for `devices`, `calibrations`, and `settings`.
- **UI/UX & Test Harness (`dashboard-ui-ux-testing`)**: Removed conflicting inline script overrides in `dashboard/index.html`, eliminated dead legacy DOM node creation in `renderDeviceBudgets`, added `max-width: 100%` mobile gauge safeguards in `dashboard/styles.css`, and ensured `tests/features.test.js` exits cleanly (`process.exit(0)`) so `npm test` and `npm run test:all` complete without hanging.

## 2026-10-30 Long-Duration Hardware Lease, Cloud Sync & UX Modernization

Applied the workspace engineering skills to modernize the WattWatch system architecture, solve long-duration telemetry lease requirements, enable cross-device cloud synchronization, and enhance UX:

- **Next.js Modular Architecture (`nextjs-modular-architecture`, `nextjs-app-router`)**: Structured client state around dedicated hooks (`useDeviceTelemetry`), modular UI components (`SvgArcGauge`, `Toast`, `LiveMetricsCard`, `ApplianceCard`, `CostProjectionCard`), and pure utility libraries (`calculations.ts`, `formatters.ts`, `applianceCombos.ts`).
- **PostgreSQL 24-Hour Lease & Cloud Persistence (`supabase-postgres-auth`)**: 
  - Updated `public.pair_device` RPC to grant a 24-hour continuous lease window (`active_until = now() + interval '24 hours'`), backed by a 15-minute background client keep-alive heartbeat in `useDeviceTelemetry.ts`.
  - Migrated appliance inventory and user preferences from browser `localStorage` to Supabase PostgreSQL (`public.user_devices`, `public.user_settings`), providing seamless multi-device synchronization via Supabase Realtime WebSocket channels while strictly enforcing Row-Level Security (`auth.uid() = user_id`).
- **Telemetry Freshness & Persistent Gauges (`dashboard-ui-ux-testing`, `vercel-design`)**:
  - Implemented persistent standby arc gauges for Active, Apparent, and Reactive Power, completely eliminating the "hidden gauges paradox" and layout shifts.
  - Implemented a 25-second telemetry watchdog with an animated pulsing green heartbeat signal and an interactive diagnostic popover explaining hardware/network state when readings are delayed.
- **NILM Active Load Matching & Budget Tracker (`appliance-calibration-validation`, `capstone-manuscript-reviewer`)**:
  - Added Non-Intrusive Load Monitoring (NILM) active appliance load recognition comparing live active wattage against calibrated appliance profiles within a $\pm 15\%$ tolerance band, displaying dynamic active status badges and category icons.
  - Added an interactive household monthly electricity budget tracker with semantic alert tiers (Emerald $<80\%$, Amber $80\text{--}100\%$, Red Alert $>100\%$) and estimated monthly bill projections.
  - Maintained strict academic boundaries: observed physical measurements are distinguished from projected estimates, and multi-load superposition boundaries are clearly stated.
- **Automated End-to-End Test Suite (`dashboard-ui-ux-testing`)**:
  - Created `tests/e2e.test.mjs` executing 19 end-to-end contract assertions covering telemetry freshness, persistent gauges, NILM matching, budget thresholds, appliance combinations, and 24-hour lease renewal.
  - Validated zero test regressions across all 6 test suites via `npm run test:all`.
