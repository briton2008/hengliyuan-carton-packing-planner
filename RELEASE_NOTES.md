# Hengliyuan Carton Packing Planner v2.0.0

Major v2.0 release aligning the standalone open-source distribution with the Hengliyuan v2.0 web suite.

## Highlights

- Single-SKU uniform grid, mixed-SKU one-carton trial, and Recommend Optimal Carton tab scanning outer-to-inner corrugated cartons.
- Outer-dimension to inner-dimension auto deduction by wall thickness plus Carton Presets and OEM incoming handoffs.
- Interactive pointer-drag 3D SVG viewer with quick Iso/Front/Top pills, layer/SKU highlight filters, JSON/CSV export, and direct Container Loading handoff.
- Unified Hengliyuan v2.0 design system, mobile sticky result summary bar, JSON/CSV local project persistence, and cross-tool workflow handoffs.
- Upgraded standalone shell with 7-tool suite switcher, EN / 中文 toggle, interactive inquiry summary dialog, and offline PWA support (`manifest.webmanifest` + `sw.js`).
- Verified locally with unit tests, release security/provenance gate, production Vite build, and headless Chromium QA across desktop (1440px) and mobile (390px).
