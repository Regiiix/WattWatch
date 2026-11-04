---
name: vercel-design
description: Design principles, typography, color palettes, component patterns, and UI/UX conventions from the Vercel Design System (Geist) and web design guidelines.
---

# Vercel Design System & UI/UX Guidelines (Geist)

Use this skill when designing, styling, or refining UI components, layouts, typography, and micro-interactions according to Vercel's design aesthetic.

## 1. Aesthetic Foundations

- **Monochrome & High Contrast**:
  - The foundation is dark mode: deep blacks (`#000000`), subtle dark grays (`#0a0a0a`, `#111111`, `#171717`), and crisp text (`#ffffff` primary, `#a1a1a1` secondary, `#737373` muted).
  - Use 1px subtle borders (`rgba(255, 255, 255, 0.1)` or `#262626`) to define containers without visual clutter.
- **Functional Accents**:
  - Blue (`#0070f3`) for primary actions and focus indicators.
  - Emerald (`#10b981`) for connected status, energy savings, and live metrics.
  - Amber (`#f59e0b`) for warnings, rate confirmations, and cautionary loads.
  - Crimson (`#ef4444`) for critical errors, over-budget alerts, and dangerous loads.

## 2. Typography & Numerical Data

- **Primary Typeface**: Geist Sans / Space Grotesk / Inter (`sans-serif`).
- **Numerical & Telemetry Readouts**:
  - Use tabular figures (`font-variant-numeric: tabular-nums;` or monospace fonts like Geist Mono / IBM Plex Mono) for live numbers (voltage, current, power, energy, pesos).
  - This prevents layout shifts and wobbling when live sensor readings update.

## 3. Elevation & Surfaces

- **Base Layer**: Background canvas (`#000000` or `#0a0a0a`).
- **Card / Surface Layer**: Glassmorphic panels (`background: rgba(17, 17, 17, 0.85); backdrop-filter: blur(12px); border: 1px solid rgba(255, 255, 255, 0.08);`).
- **Floating Modals / Popovers**: Elevated surfaces (`background: #171717; border: 1px solid rgba(255, 255, 255, 0.15); box-shadow: 0 20px 40px rgba(0, 0, 0, 0.6);`).

## 4. Spacing & Border Radii

- **Border Radii**:
  - Small elements (badges, buttons, tags): `6px` to `8px`.
  - Medium cards & panels: `10px` to `12px`.
  - Large modals & dialogs: `16px`.
- **Spacing Grid**: Multiples of 4px (`4px`, `8px`, `12px`, `16px`, `24px`, `32px`).

## 5. Micro-Interactions & Transitions

- Keep animations fast and physical: `transition: border-color 0.15s ease, background-color 0.15s ease, transform 0.15s ease;`.
- Avoid heavy, sluggish animations. Hover states should feel immediate:
  ```css
  .card:hover {
    border-color: rgba(255, 255, 255, 0.2);
  }
  ```
- Focus states must have an accessible ring:
  ```css
  button:focus-visible {
    outline: 2px solid #0070f3;
    outline-offset: 2px;
  }
  ```
