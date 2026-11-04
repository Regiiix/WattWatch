---
name: dashboard-ui-ux-testing
description: >-
  Runbook and checklist for conducting UI/UX, responsive layout, and accessibility (WCAG) testing on the WattWatch web dashboard.
  Use when testing dashboard UI, validating mobile responsiveness, verifying ARIA accessibility, or running responsive contract tests.
---

# Dashboard UI/UX & Accessibility Testing Runbook

This skill outlines the standard procedures for validating the user experience, mobile responsiveness, and accessibility compliance of the WattWatch dashboard.

## 1. Automated Contract Testing

Run the automated contract suite to verify CSS rules, safe area insets, modal locking, and ARIA markup:

```bash
node tests/responsive.test.js
```

### What It Verifies
- [x] `@media (max-width: 520px)` mobile rules.
- [x] Fixed bottom navigation bar on mobile with `env(safe-area-inset-bottom)` spacing.
- [x] Modal scroll locking (`body.modal-open { overflow: hidden }`) and containment (`overscroll-behavior: contain`).
- [x] Touch target dimensions ($\ge 44\text{px}$ minimum height on actionable controls).
- [x] Dynamic `<meta name="theme-color">` synchronization for mobile browser bars.
- [x] Accessible naming and `aria-controls` bindings across all three primary views.

---

## 2. Responsive Viewport Checkpoints

When testing or reviewing layouts in Chrome DevTools Device Mode:

| Device Category | Target Viewport | Key Verification Items |
|---|---|---|
| **Desktop** | $1280 \times 800$ | Multi-column gauge layout, side drawer reading log, secondary controls grouped under **More**. |
| **Tablet** | $768 \times 1024$ | 2-column gauge grid, preserved chart aspect ratios, no horizontal clipping. |
| **Mobile** | $375 \times 667$ | Fixed bottom tab bar, live telemetry positioned above projections, touch targets $\ge 44\text{px}$. |
| **Narrow Mobile** | $320 \times 568$ | No horizontal scrollbars (`overflow-x: hidden`), modal wizards scroll vertically without cutoffs. |

---

## 3. Accessibility & Usability (WCAG 2.1 AA) Checklist

1. **Keyboard Navigation & Focus Management**:
   - Every interactive control must be reachable via `Tab` / `Shift + Tab`.
   - Active focus must display a high-contrast `:focus-visible` ring.
   - When modals open, focus should be trapped within the dialog and return to the trigger upon closing.
2. **Touch Targets & Spacing**:
   - All primary buttons, tab buttons, and wizard step selectors must measure at least $44 \times 44\text{ px}$.
   - Ensure adequate spacing between adjacent buttons to prevent accidental clicks.
3. **Contrast & Theme Support**:
   - Both Dark Mode (`data-theme="dark"`) and Light Mode (`data-theme="light"`) must maintain a minimum 4.5:1 text-to-background contrast ratio.
   - Visual progress bars must use semantic color progression:
     - Normal (< 75%): Green
     - Approaching (75%–99%): Amber
     - Exceeded ($\ge 100\%$): Red
4. **Accessible Semantics (ARIA)**:
   - Primary tabs must use `role="tab"`, `aria-selected="true|false"`, and `aria-controls`.
   - Modals must use `role="dialog"`, `aria-modal="true"`, and `aria-labelledby`.
   - Dynamic status updates (live readings, alerts) must announce via polite `aria-live` regions.

---

## 4. Execution Commands

- **Run all automated UI/UX checks**:
  ```bash
  npm test
  ```
- **Local browser inspection**:
  ```bash
  firebase serve
  ```
  Open `http://localhost:5000` and inspect with Chrome DevTools Device Emulation or Lighthouse.
