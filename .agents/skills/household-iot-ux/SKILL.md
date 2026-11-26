---
name: household-iot-ux
description: >-
  Everyday household IoT UX guidelines for WattWatch. Use when designing, simplifying, or reviewing
  dashboard views, appliance lists, energy analysis screens, onboarding steps, or calibration results
  to minimize cognitive load and keep actionable Peso savings within 0–1 interactions.
---

# WattWatch Everyday Household IoT UX Standard

This skill codifies the post-defense UI/UX principles for WattWatch so everyday Filipino households—many of whom have never used an IoT electricity monitor—can immediately understand their costs and act on ways to save without wading through engineering telemetry.

## 1. Peso & Action First, Engineering Telemetry Second

- Lead every top-level screen with the two questions households actually ask:
  1. **How much is this costing me in Pesos (₱)?**
  2. **What simple action lowers my bill right now?**
- Never force users to scan Volts, Amperes, Hz, accumulated kWh, plug idle offsets, or NILM match percentages before seeing their monthly Peso estimate and saving tips.

## 2. Zero-Hop Savings Visibility

- Whenever a household has at least one calibrated/saved appliance:
  - **Dashboard** surfaces top actionable saving tips and a 1-tap path to the Savings Simulator directly on the home screen.
  - **Calibration Step 3 (Review & Save)** previews the #1 saving tip for the newly calibrated appliance before the modal closes.
  - **My Appliances** provides a direct 1-tap **"Ways to Save"** action per appliance that opens Energy Analysis pre-selected on that exact device.
  - **Energy Analysis** defaults to the user's saved appliances (`Combined` for 2+, or the single saved appliance) rather than `"Live Smart Plug"`, so saving tips and bill forecasts are useful immediately on arrival.

## 3. Progressive Disclosure for Technical Details

- Tuck electrical engineering and diagnostic data behind a clear, 1-tap disclosure toggle (`aria-expanded`, persisted per user):
  - Wall voltage (`V`), electric current (`A`), grid frequency (`Hz`), total accumulated `kWh`, empty plug idle offset, recognition confidence (`%`), live sparkline graph, diagnostic status strips, and empty offline logs.
  - Secondary historical rollups (e.g., 7-day / 30-day measured session analytics) start as a compact summary row and expand on demand.
- Never hide urgent safety alerts (e.g., `>= 1800 W` high-load caution or `>= 2200 W` overload warning) or active outage counts inside collapsed drawers.

## 4. Plain Everyday English Glossary

Use clear, warm, everyday English—avoid academic or electrical-engineering phrasing on primary labels while preserving screen-reader parity and automated test contracts:

| Avoid on Primary Surfaces | Prefer |
|---|---|
| Appliance-Level Electricity Monitoring & Consumption Awareness | Track Your Power & Lower Your Electric Bill |
| Tariff Rate (repetitive inline inputs) | Electric Rate (compact display + 1-tap edit) |
| Recognition Confidence / Active Match | Move into Technical Details; show appliance name clearly |
| Empty Plug Offset / Plug Idle Deducted | Move into Technical Details once calibrated |
| Preview Executive Report (as primary green CTA) | Print Report (calm secondary action) |
| Measured Session Analytics (always expanded) | Actual Plug Usage (collapsible summary bar) |

- **Zero raw emojis** in `src/**/*.{ts,tsx}` (use icons from `src/components/ui/icons.tsx` exclusively).
- **Typography discipline**: Reserve `font-mono tabular-nums` strictly for numeric readings, prices, wattages, percentages, and timers — keep navigation tabs, section headers, buttons, badges, and helper prose in `var(--font-sans)`. Never let decorative background watermarks or 3D artwork intersect foreground progress bars or copy.

## 5. One Primary Action Per View & 2-Tier Surface Architecture

- **2-Tier Hero Bento + Unified Solid Workspace Sheet**: Reserve elevated `luminora-card` bento cards strictly for the **3 Dashboard Hero Cards** (`Monthly Bill`, `Smart Plug`, `Appliances`). Everywhere else (Dashboard secondary bands, Energy Analysis ledger/breakdown/history, and My Appliances cost table), avoid both multi-card bento clutter and transparent text over patterned canvases: wrap cohesive view sections inside a single **Unified Solid Workspace Sheet** (`.ww-workspace-sheet`, opaque `var(--surface)` with `1px solid var(--border)` and `overflow: visible` so popovers never clip), partitioned internally by `1px` structural dividers (`.ww-sheet-band`, `.ww-sheet-band--savings`, `.ww-sheet-band--flush`), and use opaque **Solid Metric Rails** (`.ww-metric-rail`, or `.ww-metric-rail--inset` inside an existing sheet) for compact telemetry/cost summaries so information never blends into the `--bg` backdrop in Light or Dark mode.
- **No nested control containers & responsive breakpoint discipline**: Render pill toolbars directly without wrapping bordered boxes inside bordered boxes (keep sibling toolbar buttons uniform in height, radius, and font). Align wide multi-column table→list transitions (`>= 1024px`) with actual table column requirements so `768px` tablets render clean accordion lists without horizontal clipping.
- Every page header or toolbar gets **one** primary action (`btn-vercel-primary`).
- Secondary tools (`Print Report`, `Export CSV`, `Empty Plug Check` once already measured) use calm secondary/ghost styling so they never compete visually with primary household goals (`Add Appliance`, `Connect Smart Plug`, `Open Savings Calculator`).
- Never apply hover border highlights to static, non-interactive sections.

## 6. Verification Checklist Before Shipping UI Changes

1. **Interaction count**: Can a user with saved appliances see how to save in **0 clicks** on Dashboard and **1 click** from My Appliances or Calibration?
2. **Mobile & Narrow Viewport**: Verify `320×568` and `375×667` have zero horizontal overflow, ≥44px touch targets, and 1-tap savings presets (`-30m`, `-1h`, `-2h`) alongside range sliders.
3. **Contracts & Accessibility**: Run `npm test` (`unit.test.mjs`, `responsive.test.js`, `features.test.js`), `npm run build`, and verify keyboard focus (`:focus-visible`), `aria-expanded`, `prefers-reduced-motion`, and WCAG AA contrast in both Light and Dark themes.
