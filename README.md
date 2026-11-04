# WattWatch: IoT Appliance Energy Monitor & Awareness System (Next.js + Supabase Edition)

**WattWatch** is an Internet of Things (IoT) appliance energy-monitoring and awareness platform built on **Next.js (App Router, TypeScript)** and **Supabase (PostgreSQL, Row-Level Security, Realtime, and Email/Password Auth)**. It measures real-time electrical parameters (voltage, current, active power, total energy, frequency, and power factor) from an appliance connected to a monitored extension-wire circuit, ingests telemetry via a permanent, non-expiring `DEVICE_API_KEY` on an ESP32 microcontroller, and presents actionable consumption insights and cost projections through an accessible web dashboard.

---

## Repository Structure

```
Smart Electricity/
├── .agents/                   # Project-specific AI Assistant Skills & Customizations
│   └── skills/
│       ├── appliance-calibration-validation/ # Calibration & reference-meter benchmarking SOP
│       ├── capstone-manuscript-reviewer/     # Academic rigor, boundary & defense Q&A guidelines
│       ├── dashboard-ui-ux-testing/          # Responsive layout, touch targets & a11y testing
│       ├── device-provisioning-workflow/     # Permanent device API key generation & lifecycle
│       ├── esp32-firmware-engineering/       # ESP32 pinout, partitions, flashing & safety
│       └── codebase-cleaner/                 # Automated codebase audit, dead code & dependency cleaner
│
├── supabase/                  # Supabase PostgreSQL Schema, RLS Policies & RPC Functions
│   └── schema.sql             # Full DDL, non-anonymous RLS, Realtime & telemetry RPCs
│
├── src/                       # Next.js App Router (TypeScript & React)
│   ├── app/
│   │   ├── api/device/        # Serverless Route Handlers (ingest, pair, provision)
│   │   ├── globals.css        # Vercel Geist design system stylesheet
│   │   ├── layout.tsx         # Root layout with Vercel dot canvas
│   │   ├── not-found.tsx      # Accessible 404 page
│   │   └── page.tsx           # Pure Next.js React Dashboard Page
│   ├── components/            # Modular React components
│   │   ├── ui/                # SvgArcGauge, Toast, Cards, Badges, Icons
│   │   ├── features/          # Telemetry, Analysis, Appliances
│   │   ├── Header.tsx         # Vercel navigation bar & status
│   │   ├── DashboardView.tsx  # Live meter, persistent gauges, NILM & budget tracker
│   │   ├── AnalysisView.tsx   # Rate config, projections, print summary & savings simulator
│   │   ├── AppliancesView.tsx # Appliance inventory & baseline subtraction
│   │   ├── AuthView.tsx       # Modern email/password sign-in & sign-up view
│   │   ├── PairModal.tsx      # 6-digit OLED code pairing modal
│   │   ├── BaselineModal.tsx  # Dedicated ESP32 idle baseline calibration
│   │   └── CalibrationModal.tsx # Multi-step appliance calibration wizard
│   ├── hooks/                 # React hooks (useDeviceTelemetry, useMediaQuery)
│   ├── lib/                   # Pure utilities (calculations, formatters, applianceCombos, supabase)
│   └── types/                 # Centralized TypeScript definitions (telemetry, appliance, database)
│
├── firmware/                  # ESP32 Embedded Firmware (Arduino C++)
│   ├── smart_meter/
│   │   ├── smart_meter.ino    # Firmware sketch (PZEM-004T UART, OLED, WiFiManager, Supabase RPC)
│   │   ├── partitions.csv     # Custom 3MB APP partition scheme
│   │   ├── secrets.example.h  # Template for permanent Supabase device authentication
│   │   └── secrets.h          # Generated permanent device key & Supabase URL (git-ignored)
│   ├── README.md              # Wiring, libraries, and compilation instructions
│   └── HARDWARE_VALIDATION.md # Hardware preflight checklist & testing protocols
│
├── device-provisioning/       # Permanent Device Key Provisioning
│   ├── provision-device.js    # Generates/writes permanent DEVICE_API_KEY + SHA-256 hash
│   └── package.json           # Provisioning scripts
│
├── docs/                      # Project Documentation & Capstone Artifacts
│   ├── capstone/
│   │   ├── chapters-1-3-draft.md     # Academic thesis working draft (Chapters 1–3)
│   │   └── acceptance-test-report.md # System acceptance criteria & evaluation log
│   ├── defense/
│   │   └── defense-questions.md      # Panel defense Q&A preparation
│   ├── MIGRATION_NOTES.md            # Next.js + Supabase migration & architecture logs
│   └── SKILLS_APPLIED.md             # Applied engineering skills and guidelines
│
├── tests/                     # Automated Test Suites
│   ├── unit.test.js           # Unit tests for core calculations & baseline subtraction
│   ├── responsive.test.js     # Responsive layout and accessibility contract tests
│   ├── features.test.js       # 12-scenario interactive UI feature and button test suite
│   ├── integration.test.js    # Next.js + Supabase contract integration tests
│   ├── acceptance.test.js     # End-to-end acceptance validation
│   ├── e2e.test.mjs           # 19-assertion automated end-to-end client contract tests
│   └── serve.js               # Local HTTP preview server
│
├── .env.example               # Template for Next.js + Supabase environment variables
├── next.config.mjs            # Next.js configuration and static asset rewrites
├── tsconfig.json              # TypeScript configuration
├── package.json               # Root scripts and Next.js + Supabase dependencies
└── README.md                  # Main repository overview
```

---

## Key Features

- **Appliance-Level Measurement**: Focuses on individual appliance profiling rather than aggregate utility billing.
- **ESP32 Baseline Subtraction**: Measures system idle draw before appliance testing and automatically subtracts it from calibration profiles (`getCorrectedCalibrationWatts(averageWatts, baselineWatts)`).
- **Permanent Hardware Authentication (No 1-Hour Expiry)**: The ESP32 authenticates directly with Supabase PostgreSQL RPC `public.ingest_device_telemetry` using a permanent `DEVICE_API_KEY` verified against a SHA-256 hash stored in `public.devices.device_key_hash`. Power outages, router reboots, or changing Wi-Fi networks via `WattWatch-Setup` never require reflashing a token.
- **Email/Password Authentication Only (Zero Anonymous Auth)**: Row-Level Security (`public.is_verified_user()`) strictly requires a verified non-anonymous Supabase account (`is_anonymous = false`).
- **24-Hour Continuous Hardware Lease & Keep-Alive**: When a signed-in user pairs via the 6-digit OLED code (`public.pair_device`), Supabase grants a 24-hour lease window (`active_until = now() + interval '24 hours'`). The dashboard client runs an automatic 15-minute background keep-alive heartbeat in `useDeviceTelemetry.ts`, ensuring live telemetry is never blocked during long-duration experiment monitoring while keeping multiple users isolated.
- **Multi-Device Cloud Synchronization**: Calibrated appliance profiles (`public.user_devices`) and preferences (`public.user_settings`) are persisted directly to PostgreSQL and synchronized in real time across mobile phones, laptops, and multiple browsers via Supabase Realtime WebSockets.
- **Persistent Standby Arc Gauges**: Active Power, Apparent Power, and Reactive Power gauges remain visible in all monitoring states, completely eliminating the "hidden gauges paradox" and layout shifts.
- **Telemetry Freshness & Animated Heartbeat Signal**: A 25-second watchdog continuously monitors telemetry freshness with a visual pulsing green heartbeat and an interactive diagnostic popover explaining hardware/network health when readings are delayed.
- **NILM Active Appliance Load Recognition**: Non-Intrusive Load Monitoring algorithms compare live power draw against saved appliance profiles within a $\pm 15\%$ tolerance band, displaying real-time active status badges and category icons.
- **Household Monthly Electricity Budget Tracker**: An interactive budget tracker displays monthly progress against user-configured targets with semantic alert tiers (Emerald $<80\%$, Amber $80\text{--}100\%$, Red Alert $>100\%$) and estimated monthly bill projections.
- **Tactile Toast Notification System**: Replaced intrusive browser alerts with accessible, animated toast notifications for all CRUD, tariff, budget, and baseline actions.
- **Executive Energy Summary (Print / PDF)**: One-click formatted print summary with `@media print` stylesheets for academic reports, documentation, and client exports.
- **Responsive & Accessible UI**: Mobile-first design with WCAG-compliant contrast, touch targets, and ARIA state synchronization.

---

## Getting Started

### 1. Database Setup (Supabase)
1. Create a new project in [Supabase](https://supabase.com/dashboard).
2. Open **SQL Editor** and run [`supabase/schema.sql`](supabase/schema.sql) to create all 7 tables, Row-Level Security policies, Realtime publications, and RPC functions (`pair_device` and `ingest_device_telemetry`).
3. Under **Authentication → Providers → Email**, ensure Email/Password sign-in is enabled and **Anonymous Sign-Ins** are disabled.
4. Copy `.env.example` to `.env.local` and fill in `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `DEVICE_API_KEY`.

### 2. Provisioning the ESP32 Device
Run the provisioning command to write your `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and permanent `DEVICE_API_KEY` into `firmware/smart_meter/secrets.h`:
```bash
npm run provision
```
*(Optional)* To rotate the hardware secret key and generate a new SHA-256 hash for `public.devices`:
```bash
node device-provisioning/provision-device.js --rotate
```

### 3. Running Automated Tests
Run the unit, responsive, and 12-scenario interactive feature tests:
```bash
npm test
```
Run the automated 19-assertion end-to-end client contract test suite:
```bash
npm run test:e2e
```
Run all 6 test suites (including Next.js + Supabase integration, acceptance, and E2E contracts):
```bash
npm run test:all
```

### 4. Running & Deploying the Web Application
Start the local Next.js development server:
```bash
npm run dev
```
Or start the static dashboard preview server:
```bash
npm run serve
```

### 5. Deploying to Vercel
Deploy the Next.js application to Vercel (free, instant deployment with serverless API routes):
```bash
npx vercel
```
Or push to GitHub and connect the repository in your [Vercel Dashboard](https://vercel.com). Add the environment variables from `.env.local` (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `DEVICE_API_KEY`) under **Project Settings > Environment Variables**.
