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
│   │   ├── api/device/        # Serverless Route Handlers (ingest, pair)
│   │   ├── globals.css        # Vercel Geist design system stylesheet
│   │   ├── layout.tsx         # Root layout with Vercel dot canvas
│   │   ├── not-found.tsx      # Accessible 404 page
│   │   └── page.tsx           # Pure Next.js React Dashboard Page
│   ├── components/            # Modular React components
│   │   ├── ui/                # Toast, Cards, Badges, Icons
│   │   ├── Header.tsx         # Navigation bar, tariff selector & status
│   │   ├── DashboardView.tsx  # Live meter, persistent gauges, NILM & budget tracker
│   │   ├── AnalysisView.tsx   # Rate config, projections, print summary & savings simulator
│   │   ├── AppliancesView.tsx # Appliance inventory & baseline subtraction
│   │   ├── AuthView.tsx       # Modern email/password sign-in & sign-up view
│   │   ├── PairModal.tsx      # 1-Click hardware pairing & optional PIN verification modal
│   │   ├── BaselineModal.tsx  # Dedicated ESP32 idle baseline calibration
│   │   └── CalibrationModal.tsx # Multi-step appliance calibration wizard
│   ├── hooks/                 # React hooks (useDeviceTelemetry, useApplianceSessions, useMediaQuery)
│   ├── lib/                   # Pure utilities (calculations, nilmEngine, sessionTracker, sessionAnalytics, supabase)
│   └── types/                 # Centralized TypeScript definitions (telemetry, appliance, database)
│
├── firmware/                  # ESP32 Embedded Firmware (Arduino C++)
│   ├── smart_meter/
│   │   ├── smart_meter.ino    # Dual-core FreeRTOS sketch (Core 1 metrology/OLED, Core 0 cloud sync)
│   │   ├── config.h           # Pins, thresholds (1800W/2200W), queue & timing constants
│   │   ├── oled_ui.h          # SSD1306 128x64 I2C OLED views & Wi-Fi portal status screen
│   │   ├── offline_queue.h    # 60-slot offline telemetry ring buffer
│   │   ├── cloud_sync.h       # Persistent TLS client & Supabase RPC dispatcher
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
├── doc/                       # Capstone Documentation, Hardware Specs & System Diagrams
│   ├── Hardware/              # HARDWARE_SPECIFICATIONS_AND_WIRING.md
│   └── diagrams/              # Context, DFD Level 0/1 & ERD markdown + SVG/PNG artifacts
│
├── tests/                     # Automated Test Suites
│   ├── unit.test.mjs          # Unit tests for core calculations, NILM analytics & alerts
│   ├── responsive.test.js     # Responsive layout and accessibility contract tests
│   ├── features.test.js       # 18-scenario interactive UI feature and contract suite
│   ├── nilm-replay.test.mjs   # Physics-aware 4-stage NILM & Session FSM replay tests
│   ├── integration.test.js    # Next.js + Supabase contract integration tests
│   ├── acceptance.test.js     # End-to-end acceptance validation
│   ├── e2e.test.mjs           # Automated end-to-end client contract tests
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
- **24-Hour Continuous Hardware Lease & Keep-Alive**: When a signed-in user connects via 1-Click Direct Pairing (`public.claim_device_lease`) or optional PIN pairing (`public.pair_device`), Supabase grants a 24-hour lease window (`active_until = now() + interval '24 hours'`), renewed server-side via `public.renew_device_lease`. The dashboard client monitors telemetry freshness in `useDeviceTelemetry.ts`, ensuring live readings persist seamlessly across long runs while keeping multiple users isolated.
- **Multi-Device Cloud Synchronization**: Calibrated appliance profiles (`public.user_devices`) and preferences (`public.user_settings`) are persisted directly to PostgreSQL and synchronized in real time across mobile phones, laptops, and multiple browsers via Supabase Realtime WebSockets.
- **Persistent Standby Arc Gauges**: Active Power, Apparent Power, and Reactive Power gauges remain visible in all monitoring states, completely eliminating the "hidden gauges paradox" and layout shifts.
- **Telemetry Freshness & Animated Heartbeat Signal**: A 3-state presence detector (`ONLINE <= 15s`, `DELAYED 15-30s`, `OFFLINE > 30s`) monitors telemetry freshness with a visual pulsing green heartbeat and interactive diagnostic status.
- **4-Stage Physics-Aware NILM Load Disaggregation**: Combines ZIP voltage normalization, `(P, PF, Q, I)` scoring, transient inrush rejection, and bounded 0-1 subset-sum solver with a $\pm 20\%$ default tolerance envelope, displaying real-time active status badges and category icons.
- **Household Monthly Electricity Budget Tracker**: An interactive budget tracker displays monthly progress against user-configured targets with semantic alert tiers (Emerald $<80\%$, Amber $80\text{--}100\%$, Red Alert $>100\%$) and estimated monthly bill projections.
- **Tactile Toast Notification System**: Replaced intrusive browser alerts with accessible, animated toast notifications for all CRUD, tariff, budget, and baseline actions.
- **Executive Energy Summary (Print / PDF)**: One-click formatted print summary with `@media print` stylesheets for audit reports, documentation, and client exports.
- **Responsive & Accessible UI**: Mobile-first design with WCAG-compliant contrast, touch targets, and ARIA state synchronization.

---

## Getting Started

### 1. Database Setup (Supabase)
1. Create a new project in [Supabase](https://supabase.com/dashboard).
2. Open **SQL Editor** and run [`supabase/schema.sql`](supabase/schema.sql) to create all 8 `public.*` tables (9 total with `auth.users`), Row-Level Security policies, Realtime publications, and RPC functions (`claim_device_lease`, `pair_device`, `renew_device_lease`, `check_device_lease`, and `ingest_device_telemetry`).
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
Run the unit, responsive, and 18-scenario interactive feature tests:
```bash
npm test
```
Run the automated end-to-end client contract test suite:
```bash
npm run test:e2e
```
Run all test suites (unit, responsive, features, Next.js + Supabase integration, acceptance, and E2E contracts):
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
