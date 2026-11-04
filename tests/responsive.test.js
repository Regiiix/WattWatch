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
assert.match(appliances, /Measure ESP32 Baseline/);
assert.match(appliances, /Calibrate Appliance/);

// Responsive styling contracts
assert.match(css, /@media\s*\(max-width:\s*768px\)/);
assert.match(css, /\.modal-backdrop/);
assert.match(css, /\.gauges-section/);
assert.match(css, /\.tabs-switcher/);

// Verify redundant burger menu is purged and dedicated mobile bottom nav is active
assert.doesNotMatch(header, /mobile-burger-btn/);
assert.doesNotMatch(header, /mobile-nav-drawer/);
assert.match(header, /mobile-bottom-nav/);
assert.match(css, /\.mobile-bottom-nav/);

console.log("Responsive contract tests passed: Next.js layout, viewport, responsive CSS, and mobile breakpoints verified");
