---
name: nextjs-modular-architecture
description: Guidelines and blueprints for structuring Next.js App Router applications into scalable, modular, feature-based slices with clean separation of concerns.
---

# Next.js Modular Architecture & Code Organization Runbook

Use this skill when architecting, reorganizing, or decomposing complex Next.js App Router applications into clean, maintainable, modular components and domain slices.

## 1. Feature-Driven Directory Structure (`src/`)

```
src/
├── app/                       # Routing only (thin entry points)
│   ├── (dashboard)/           # Route groups for layout isolation
│   │   ├── page.tsx           # Page composition
│   │   └── loading.tsx        # Suspense fallback skeleton
│   ├── api/                   # Route handlers (REST / Webhooks)
│   │   └── [feature]/route.ts # Feature-scoped endpoint
│   ├── layout.tsx             # Root layout & global providers
│   └── not-found.tsx          # Accessible 404 page
│
├── components/
│   ├── ui/                    # Primitive design system (headless / reusable)
│   │   ├── button.tsx         # Accessible buttons
│   │   ├── modal.tsx          # Dialogs & focus trap
│   │   ├── gauge.tsx          # Reusable SVG gauges
│   │   └── tabs.tsx           # Accessible segmented tabs
│   │
│   └── features/              # Domain-specific feature modules
│       ├── telemetry/         # Live voltage, current, power readings
│       │   ├── live-gauges.tsx
│       │   └── status-badge.tsx
│       ├── appliances/        # Calibration & appliance tray
│       │   ├── appliance-tray.tsx
│       │   └── calibration-wizard.tsx
│       └── analysis/          # Projections & coach
│           ├── cost-projections.tsx
│           └── savings-coach.tsx
│
├── hooks/                     # Custom reusable React hooks
│   ├── use-device-telemetry.ts# Subscribes to Supabase Realtime changes
│   ├── use-app-auth.ts        # Manages Supabase session & paired lease
│   └── use-media-query.ts     # Window breakpoint observer
│
├── lib/                       # Pure utilities (framework-agnostic)
│   ├── calculations.ts        # Math, baseline subtraction & projections
│   ├── supabase.ts            # Browser & server client factories
│   └── formatters.ts          # Intl.NumberFormat currency & date helpers
│
└── types/                     # Centralized TypeScript declarations
    ├── telemetry.ts           # Sensor payloads & live reading models
    ├── appliance.ts           # Calibration records & monthly caps
    └── database.ts            # Supabase generated database types
```

## 2. Core Architectural Rules

1. **Keep Pages Thin**:
   - `page.tsx` should only compose feature components. Do not write 500-line monolithic JSX trees inside route files.
2. **Strict Server vs. Client Boundary**:
   - Isolate `'use client'` to the leaves of your component tree (e.g. interactive modals, realtime hooks, buttons) rather than marking whole page hierarchies as client components.
3. **Colocation & Barrel Exports**:
   - Export related utilities and components through `index.ts` within feature directories for clean imports:
     ```typescript
     import { LiveGauges, StatusBadge } from "@/components/features/telemetry";
     ```
4. **Zero Circular Dependencies**:
   - Utilities in `lib/` must never import from `components/` or `app/`.
   - Feature slices in `components/features/` should consume primitives from `components/ui/` and logic from `hooks/` or `lib/`.
