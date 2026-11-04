---
name: responsive-web-design
description: Standard operating procedures and patterns for fluid, accessible, and mobile-first responsive web design across all viewport sizes.
---

# Responsive Web Design & Fluid Layout Runbook

Use this skill when designing, styling, or debugging responsive layouts, mobile viewports, touch interactions, and CSS fluid systems.

## 1. Standard Breakpoint Scale (Mobile-First)

Always design for the smallest screen first (`320px`), then scale up using `min-width` media queries:

```css
/* Base styles: 320px to 480px (Narrow Mobile / Default) */

@media (min-width: 481px) {
  /* Mobile Landscape / Small Tablets (481px - 768px) */
}

@media (min-width: 769px) {
  /* Tablets / Small Desktops (769px - 1024px) */
}

@media (min-width: 1025px) {
  /* Standard Desktop (1025px - 1280px) */
}

@media (min-width: 1281px) {
  /* Widescreen / High-DPI Displays (1281px+) */
}
```

## 2. Touch Targets & WCAG 2.2 AAA Accessibility

- **Minimum Touch Target**: Interactive controls (buttons, links, form inputs, tab items) must be at least **44x44px** (or **48x48px** for optimal mobile comfort).
- **Adequate Spacing**: Provide at least `8px` of separation between adjacent interactive elements to prevent accidental taps.
- **Focus Rings**: Always preserve `:focus-visible` with high-contrast outlines (minimum 3:1 contrast ratio against the surrounding background).

## 3. Safe Area Insets & Dynamic Viewports

- **iOS Home Indicator & Notches**:
  ```css
  padding-top: max(16px, env(safe-area-inset-top));
  padding-bottom: max(16px, env(safe-area-inset-bottom));
  padding-left: max(16px, env(safe-area-inset-left));
  padding-right: max(16px, env(safe-area-inset-right));
  ```
- **Dynamic Viewport Units**:
  - Use `100dvh` (dynamic viewport height) for full-height modals or hero sections to avoid jumping when mobile browser URL bars expand or collapse.

## 4. Preventing Horizontal Scrolling & Overflow

- Set `max-width: 100%` and `box-sizing: border-box` on all images, SVGs, gauges, and table containers:
  ```css
  img, svg, canvas {
    max-width: 100%;
    height: auto;
  }
  ```
- Use `overflow-x: hidden` on root containers where appropriate, and wrap wide data tables in scrollable containers with `overflow-x: auto; -webkit-overflow-scrolling: touch;`.
- Use fluid typography with `clamp()`:
  ```css
  font-size: clamp(1rem, 2.5vw + 0.5rem, 2rem);
  ```
