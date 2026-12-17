# Playwright Coverage Heatmaps

A Playwright plugin that captures test automation coverage as visual heatmaps. For every URL visited during test runs, this framework captures a JPEG screenshot and overlays click/focus interactions as a localized SVG heatmap where hotspots (frequently interacted areas) appear in red and cold areas appear in blue.

## Features

- **Automatic Screenshots** — Captures a JPEG screenshot after load for every visited page
- **Full Navigation Tracking** — Tracks `goto`, link clicks, redirects, back/forward, form submits, and SPA history/hash route changes
- **Localized Heatmaps** — Visualizes click and focus density with pixel-space Gaussian hotspots; optional lower-weight hover tracking
- **Timeline Report** — Self-contained HTML report showing unique pages in first-seen order with titles, visit counts, and failed-test badges
- **Smart URL Aggregation** — Groups visits by normalized path, strips query params by default, preserves hash-router routes, and canonicalizes `index.html`
- **Interaction Counts** — Hover any hotspot in the report to see its interaction count
- **Failed-Test Marking** — Coverage from failed tests is still included and clearly badged
- **Export Capabilities** — Download individual heatmaps as SVG or PNG
- **Highly Configurable** — Control JPEG quality, filters, viewport, heatmap radius/opacity, hover tracking, and URL normalization
- **Zero Dependencies** — Pure TypeScript/SVG, no external visualization libraries

## Installation

```bash
npm install --save-dev playwright-coverage-heatmaps @playwright/test
```

Requires Node.js 18+ and `@playwright/test` 1.40+. If browsers are not installed yet, run `npx playwright install`.

## Quick Start

### 1. Configure Playwright

Add the reporter to your `playwright.config.ts`:

```typescript
import { defineConfig } from '@playwright/test';

export default defineConfig({
  reporter: [
    ['html'],
    ['playwright-coverage-heatmaps/reporter', { outputDir: './heatmap-report' }],
  ],
  // ... rest of config
});
```

### 2. Use Tracked Pages in Tests

Import the `test` fixture and use `trackedPage` instead of `page`:

```typescript
import { test, expect } from 'playwright-coverage-heatmaps';

test('my user flow', async ({ trackedPage: page }) => {
  await page.goto('https://example.com');
  await page.click('button#submit');
  await expect(page).toHaveTitle('Success');
});
```

### 3. Run Tests

```bash
npx playwright test
```

### 4. View Report

Open `heatmap-report/index.html` in your browser. The report shows:
- One card per unique page in first-seen order, with page title and visit count
- Thumbnails of each page with heatmap overlays
- Failed-test badges when data came from a failed test
- Click any thumbnail to zoom in, hover hotspots for interaction counts
- Export individual heatmaps as SVG or PNG

## Sample Project

A runnable standalone example lives in [`examples/basic`](https://github.com/hrmeetsingh/playwright-coverage-heatmaps/tree/main/examples/basic). It uses a small local app on port `3100` and demonstrates reporter config via the package path, `trackedPage` fixture usage, link navigation, query-string grouping, form interactions, and an SPA hash route.

```bash
# from the repository root
npm install
npm run test:example
open examples/basic/heatmap-report/index.html
```

Or run it directly from the example project:

```bash
cd examples/basic
npm install
npm test
```

A larger multi-screen demo lives in [`demo`](https://github.com/hrmeetsingh/playwright-coverage-heatmaps/tree/main/demo). It automates a 7-screen local app (Home, Dashboard, Projects, Tasks, Analytics, plus two SPA hash routes) and installs `playwright-coverage-heatmaps` from the npm registry instead of the local source tree.

```bash
# from the repository root
npm run test:demo
open demo/heatmap-report/index.html
```

## Configuration

Pass options to `HeatmapReporter` to customize behavior. Reporter options are propagated to test workers and applied by the `trackedPage` fixture.

```typescript
['playwright-coverage-heatmaps/reporter', {
  screenshotQuality: 80,        // JPEG quality 0-100 (default: 80)
  elementFilter: [],            // CSS selectors to track; empty = all (include-only)
  outputDir: './heatmap-report', // Report output path (default: './heatmap-report')
  viewportWidth: 1280,          // Viewport/screenshot width (default: 1280)
  viewportHeight: 720,          // Viewport/screenshot height (default: 720)
  heatmapRadius: 30,            // Hotspot radius in CSS pixels (default: 30)
  heatmapOpacity: 0.6,          // SVG overlay opacity (default: 0.6)
  includeHoverEvents: false,    // Track mouse movements (default: false; weighted below click/focus)
  normalizeUrlParams: true,     // Strip query params when grouping URLs (default: true)
}]
```

### Element Filtering

`elementFilter` is **include-only**. When non-empty, interactions are recorded only when the event target (or an ancestor) matches one of the provided CSS selectors. An empty list tracks all elements.

### URL Normalization

- Query parameters are stripped for grouping when `normalizeUrlParams` is `true` (default).
- Hash-router routes like `/#/dashboard` and `/#/settings` remain distinct pages.
- Ordinary anchor fragments (`/docs#install`) do not create separate pages.
- Directory index URLs (`/index.html`) are canonicalized to their directory root (`/`).

## How It Works

1. **Tracking** — The `trackedPage` fixture injects event listeners and exposed bindings so clicks, focus, optional hover, SPA history changes, and navigation events are recorded in Node immediately. Interactions survive navigation/unload and are attributed to the actual document URL.
2. **Screenshots** — Each main-frame navigation or SPA route change captures a JPEG screenshot after load/stabilization. Interaction coordinates are stored in document space and aligned against the screenshot scroll offset.
3. **Aggregation** — Test sessions are written to temp files, merged per normalized URL in first-seen order, and tagged with title, visit count, and failed-test status.
4. **Heatmap Generation** — A pixel-space 2D density grid uses Gaussian kernels with `heatmapRadius` as the visible hotspot radius (`σ = radius / 2`), normalized to blue → green → red.
5. **Report Rendering** — A single self-contained HTML report embeds each page's SVG data once, renders the timeline/detail views, shows hover count tooltips, and supports SVG/PNG export.

### Color Scale

- **Blue** = Cold areas (low density)
- **Green** = Moderate activity
- **Red** = Hot areas (high density)

## Data Model

Each page in the report contains:

```typescript
interface PageData {
  url: string;              // First-seen original URL
  normalizedUrl: string;    // URL used for grouping
  screenshots: string[];    // Base64-encoded JPEGs (one per visit)
  interactions: Interaction[]; // Aggregated click/focus/hover events
  visitCount: number;       // Number of visits to this normalized URL
  firstSeenAt: number;      // Earliest visit timestamp (timeline ordering)
  title?: string;           // Actual page title when available
  failed?: boolean;         // True if any contributing test failed
  failedTests?: string[];   // Names of failed tests contributing data
  screenshotScroll?: { x: number; y: number }; // Scroll offset of first screenshot
}

interface Interaction {
  x: number;                // Document X coordinate (aligned via screenshotScroll)
  y: number;                // Document Y coordinate
  type: 'click' | 'focus' | 'hover';
  timestamp: number;        // When interaction occurred
  elementTag?: string;      // HTML element tag
  elementSelector?: string; // CSS class/selector info
  weight?: number;          // Optional weight (hover defaults to 0.25)
}
```

## Report Structure

```
heatmap-report/
├── index.html             # Self-contained report (no external deps)
└── .tmp/                  # Temporary session data (auto-cleaned after report generation)
    └── session-*.json
```

## Example Workflows

### Track user interactions on a SPA

```typescript
test('user signup flow', async ({ trackedPage: page }) => {
  await page.goto('/signup');
  await page.fill('input[name="email"]', 'user@example.com');
  await page.click('button[type="submit"]');
  await page.fill('input[name="password"]', 'secure123');
  await page.click('button#confirm');
  await expect(page).toHaveURL('/dashboard');
});
```

### Compare coverage across multiple user flows

Run multiple tests and view the timeline to see which areas of your app get tested most:

```bash
npx playwright test
open heatmap-report/index.html
```

### Export heatmaps for documentation

Click any page in the report and use "Download SVG" or "Download PNG" to save heatmaps for inclusion in test documentation or bug reports.

## Limitations

- **Desktop only** — Targets configured desktop viewports (default 1280x720); mobile emulation is not implemented
- **DOM events only** — Tracks synchronous DOM click/focus/hover and navigation events; does not track programmatic state changes (Redux, Zustand, etc.)
- **Viewport clipping** — Interactions that occur outside the captured viewport region are clipped from the viewport screenshot overlay
- **Memory** — For very long test suites (1000+ pages), report generation may take time

## Future Enhancements

- [ ] Mobile viewport support
- [ ] Multi-viewport aggregation
- [ ] Side-by-side comparison of multiple test runs
- [ ] Filtering/search in timeline
- [ ] Integration with CI/CD pipelines
- [ ] Threshold-based alerts (e.g., untested UI regions)

## Contributing

Contributions welcome! Please file issues or PRs on GitHub.

## License

MIT
