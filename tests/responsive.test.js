const assert = require("node:assert/strict");
const fs = require("node:fs");

const layout = fs.readFileSync("src/app/layout.tsx", "utf8");
const page = fs.readFileSync("src/app/page.tsx", "utf8");
const css = fs.readFileSync("src/app/globals.css", "utf8");
const header = fs.readFileSync("src/components/Header.tsx", "utf8");
const appliances = fs.readFileSync("src/components/AppliancesView.tsx", "utf8");

// Verify Next.js App Router metadata and viewport configuration
assert.match(layout, /themeColor:\s*["']#000000["']/);
assert.match(layout, /viewportFit:\s*["']cover["']/);
assert.match(header, /Dashboard/);
assert.match(header, /Energy Analysis/);
assert.match(header, /My Appliances/);
assert.match(header, /Connect Device/);
assert.match(appliances, /Empty Plug Check/);
assert.match(appliances, /Add Appliance/);

// Responsive styling contracts
assert.match(css, /@media\s*\(max-width:\s*768px\)/);
assert.match(css, /\.modal-backdrop/);
assert.match(css, /\.gauges-section/);
assert.match(css, /\.tabs-switcher/);

// Verify mobile bottom nav is active (<768px) and tablet slide-over drawer is wired (768px-1023px)
assert.doesNotMatch(header, /mobile-burger-btn/);
assert.doesNotMatch(header, /mobile-nav-drawer/);
assert.match(header, /mobile-bottom-nav/);
assert.match(css, /\.mobile-bottom-nav/);
assert.match(header, /tablet-menu-btn/);
assert.match(header, /tablet-nav-drawer/);
assert.match(css, /\.tablet-nav-drawer/);

// Verify mobile modal & bottom sheet contracts
const popover = fs.readFileSync("src/components/ui/AppliancePickerPopover.tsx", "utf8");
const dashboard = fs.readFileSync("src/components/DashboardView.tsx", "utf8");

// 1. Mobile software keyboard avoidance (no auto-focus on touch/narrow)
assert.match(popover, /pointer:\s*coarse/);
assert.match(popover, /isTouchOrNarrow/);

// 2. Mobile bottom sheet mode with backdrop and safe-area padding
assert.match(popover, /analysis-popover-sheet/);
assert.match(css, /\.analysis-popover-sheet/);
assert.match(popover, /bg-black\/60/);

// 3. 3-Step Manual Lock Wizard, Result Modal & custom duration ergonomics + overflow containment
const lockWizard = fs.readFileSync("src/components/ManualLockConfirmModal.tsx", "utf8");
const lockResultModal = fs.readFileSync("src/components/ManualLockResultModal.tsx", "utf8");
assert.match(popover, /topSlot/);
assert.match(lockWizard, /Step 1 of 3/);
assert.match(lockWizard, /Step 2 of 3/);
assert.match(lockWizard, /Step 3 of 3/);
assert.match(lockWizard, /inputMode="decimal"/);
assert.match(lockWizard, /flex-1 min-w-0 overflow-hidden/);
assert.match(lockResultModal, /Done &amp; Dismiss/);
assert.match(lockResultModal, /flex-1 min-w-0 overflow-hidden/);
assert.match(css, /\.ww-modal-footer button,\s*\.ww-modal-footer a\s*\{[\s\S]*min-width:\s*0;[\s\S]*max-width:\s*100%;/);

// 4. Mode button and detection card responsive containment (moved to LiveMonitorView)
const monitorView = fs.readFileSync("src/components/LiveMonitorView.tsx", "utf8");
assert.match(monitorView, /sm:max-w-xs shrink/);
assert.match(monitorView, /flex-col sm:flex-row/);

console.log("Responsive contract tests passed: Next.js layout, viewport, responsive CSS, and mobile breakpoints verified");
