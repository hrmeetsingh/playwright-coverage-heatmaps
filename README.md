# Playwright Coverage Heatmaps

A zero-dependency Playwright plugin that captures test automation coverage as visual heatmaps. For every URL visited during test runs, it records a JPEG screenshot and overlays click/focus interactions as a localized SVG heatmap where hotspots (frequently interacted areas) appear in red and cold areas appear in blue.

Designed for both new suites and existing frameworks: wrap your existing Playwright base test once with `createTrackedTest(base)` and your tests can keep using the normal `{ page }` fixture.

## Preview

![Playwright Coverage Heatmap Report generated from the demo app](images/heatmap-demo.png)

*Report generated from the [`demo/`](https://github.com/hrmeetsingh/playwright-coverage-heatmaps/tree/main/demo) Orbit app — coverage summary, timeline of visited pages, and an interaction heatmap over the Home page.*

Enabling heatmap reporting in an existing suite takes two small changes:

```typescript
// playwright.config.ts — add the reporter
reporter: [
  ['html'],
  ['playwright-coverage-heatmaps/reporter', { outputDir: './heatmap-report' }],
],

// tests/fixtures.ts — wrap your shared base test once
import { test as base } from '@playwright/test';
import { createTrackedTest } from 'playwright-coverage-heatmaps/fixtures';

export const test = createTrackedTest(base);

// tests/example.spec.ts — existing tests stay unchanged
test('my user flow', async ({ page }) => {
  await page.goto('/');
  await page.click('#checkout');
});
```

Existing tests keep using the standard `{ page }` fixture. See [Quick Start](#quick-start) for the full setup, including custom fixtures and plugin-native projects.

## Features

- **Easy Existing-Framework Adoption** — Wrap a shared base test once with `createTrackedTest(base)`; existing tests keep `{ page }` and custom fixtures/types are preserved
- **Automatic Page Tracking** — Plugin `test` automatically tracks `page`; `trackedPage` remains available for backwards compatibility
- **Popups & Extra Pages** — Pages opened via popups, `context.newPage()`, or other same-context pages are tracked automatically
- **Full Navigation Tracking** — Tracks `goto`, link clicks, redirects, back/forward, form submits, and SPA history/hash route changes
- **Viewport Fidelity** — Respects each test's real viewport (project/device config, per-test `page.setViewportSize`) and records dimensions per visit; opt in to forced dimensions with `forceViewport`
- **Localized Heatmaps** — Visualizes click and focus density with pixel-space Gaussian hotspots; optional lower-weight hover tracking
- **Coverage Summary Report** — Summary cards, visited-route table, unvisited-route report, interaction breakdown, and top controls
- **JSON Data Export** — Writes `coverage-data.json` alongside the report and links it from the report header
- **CI Zip Artifacts** — Optionally auto-zip the report and replace the report directory with a single archive
- **Sharding Merge** — `playwright-coverage-heatmaps merge` CLI/API combines shard outputs in JSON, zip, or report-directory form
- **Smart URL Aggregation** — Groups visits by normalized path, strips query params by default, preserves hash-router routes, and canonicalizes `index.html`
- **URL & Route Filters** — Include/exclude glob filters and expected-route manifests with unvisited-route reporting
- **Interaction Counts** — Hover any hotspot in the report to see its interaction count
- **Failed-Test Marking** — Coverage from failed tests is still included and clearly badged
- **Export Capabilities** — Download individual visited heatmaps as SVG or PNG, plus report-wide JSON data
- **Highly Configurable** — Reporter options plus documented environment-variable overrides
- **Zero Dependencies** — Pure TypeScript/SVG and Node built-ins (`zlib` for zip), no external runtime libraries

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

### 2. Wire Tracking Into Tests

#### Existing framework/base test (recommended for existing suites)

Create or update your shared test file once:

```typescript
// tests/fixtures.ts
import { test as base } from '@playwright/test';
import { createTrackedTest } from 'playwright-coverage-heatmaps/fixtures';

export const test = createTrackedTest(base);
export { expect } from '@playwright/test';
```

Then keep writing/importing tests with the normal `page` fixture:

```typescript
// tests/example.spec.ts
import { test, expect } from './fixtures';

test('my user flow', async ({ page }) => {
  await page.goto('https://example.com');
  await page.click('button#submit');
  await expect(page).toHaveTitle('Success');
});
```

If you already extend `base` with custom fixtures, pass that extended test to `createTrackedTest` — your fixture types and standard test APIs (`test.describe`, `test.use`, hooks, annotations, etc.) are preserved:

```typescript
import { test as base, expect, Page } from '@playwright/test';
import { createTrackedTest } from 'playwright-coverage-heatmaps/fixtures';

const baseWithFixtures = base.extend<{ appPage: Page; user: string }>({
  user: async ({}, use) => {
    await use('ada');
  },
  appPage: async ({ page }, use) => {
    await page.goto('/');
    await use(page);
  },
});

export const test = createTrackedTest(baseWithFixtures);
export { expect };
```

This works for standard `@playwright/test` suites, custom fixture/base-test setups, BDD wrappers that receive a shared base test, multiple projects/browsers, and parallel workers. Wrap the base test once and share the exported wrapper across your tests.

#### New plugin-native projects

Import the plugin's `test` fixture directly and use the normal `page` fixture — it is tracked automatically:

```typescript
import { test, expect } from 'playwright-coverage-heatmaps';

test('my user flow', async ({ page }) => {
  await page.goto('https://example.com');
  await page.click('button#submit');
  await expect(page).toHaveTitle('Success');
});
```

The legacy `trackedPage` fixture still works for backwards compatibility:

```typescript
import { test, expect } from 'playwright-coverage-heatmaps';

test('my user flow', async ({ trackedPage: page }) => {
  await page.goto('https://example.com');
});
```

### 3. Run Tests

```bash
npx playwright test
```

### 4. View Report

Open `heatmap-report/index.html` in your browser. The report includes:

- Summary cards for pages visited, visits, interactions, failed pages, and expected-route coverage
- **Visited routes** table (title, route, visits, clicks, focus count, status)
- **Unvisited routes** list when `expectedRoutes` or `routeManifest` is configured
- **Interaction summary** with click/focus/hover totals and top controls
- Timeline of unique visited pages in first-seen order, with titles, visit counts, and thumbnails
- Failed-test badges when data came from a failed test
- Zoomed heatmap per visited page (SVG/PNG export) with hover interaction count tooltips
- A **Download JSON data** link for `coverage-data.json`

Visual heatmaps are generated only for visited pages (a screenshot is required). Configured routes that were not visited appear in the summary/unvisited-route report, not as heatmap cards.

## Sample Projects

A runnable standalone example lives in [`examples/basic`](https://github.com/hrmeetsingh/playwright-coverage-heatmaps/tree/main/examples/basic). It uses a small local app on port `3100` and demonstrates:

- `createTrackedTest(base)` with a typed custom `testUser` fixture
- Existing tests using the normal `{ page }` fixture
- Link navigation, query-string grouping, form interactions, and an SPA hash route
- Reporter config and unvisited route reporting via `expectedRoutes`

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

A larger multi-screen demo lives in [`demo`](https://github.com/hrmeetsingh/playwright-coverage-heatmaps/tree/main/demo). It automates a 7-screen local app (Home, Dashboard, Projects, Tasks, Analytics, plus two SPA hash routes) and installs the published `playwright-coverage-heatmaps` package from the npm registry instead of the local source tree.

```bash
# from the repository root
npm run test:demo
open demo/heatmap-report/index.html
```

## Configuration

Pass options to the reporter to customize behavior. Reporter options flow to test workers and are applied by the tracking fixture. Configuration priority is:

**zero-config defaults < reporter options < environment-variable overrides**

```typescript
['playwright-coverage-heatmaps/reporter', {
  outputDir: './heatmap-report', // Report output directory (default: './heatmap-report')
  screenshotQuality: 80,         // JPEG quality 0-100 (default: 80)
  elementFilter: [],             // Include-only CSS selectors; empty = all elements
  viewportWidth: 1280,           // Fallback/report viewport width; forced only when forceViewport is true
  viewportHeight: 720,           // Fallback/report viewport height; forced only when forceViewport is true
  forceViewport: false,          // Force viewportWidth x viewportHeight on tracked pages (default: false)
  heatmapRadius: 30,             // Hotspot radius in CSS pixels (default: 30)
  heatmapOpacity: 0.6,           // SVG overlay opacity 0-1 (default: 0.6)
  includeHoverEvents: false,     // Track mouse movement (default: false; weighted below click/focus)
  normalizeUrlParams: true,      // Strip query params when grouping URLs (default: true)
  includeUrls: [],               // Track only URLs/routes matching these patterns (empty = all)
  excludeUrls: [],               // Never track URLs/routes matching these patterns (wins over includeUrls)
  expectedRoutes: [],            // Routes expected to be covered; unvisited ones are listed in the report
  routeManifest: '',             // Path to a route manifest file (JSON array, { routes }, or line/comma text)
  zip: false,                    // Archive the report and remove the output directory after success
  zipPath: '',                   // Archive path; default is `<outputDir>.zip` (must be outside outputDir)
}]
```

### Viewport Behavior

By default the plugin **does not override your test viewport**. Each visit records the actual viewport used by the page (for example from project `use.viewport`, device presets, or a test's `page.setViewportSize()`), and heatmaps/SVGs are rendered using that page's recorded dimensions. `viewportWidth`/`viewportHeight` act as fallbacks when dimensions are unavailable and as the dimensions for PNG export metadata.

Set `forceViewport: true` if you want the plugin to set every tracked page to the configured `viewportWidth` x `viewportHeight` (the 0.1.x behavior). Mobile emulation remains out of scope, but responsive viewports captured from tests render correctly.

### Element Filtering

`elementFilter` is **include-only**. When non-empty, interactions are recorded only when the event target (or an ancestor) matches one of the provided CSS selectors. An empty list tracks all elements.

### URL Normalization

- Query parameters are stripped for grouping when `normalizeUrlParams` is `true` (default).
- Hash-router routes like `/#/dashboard` and `/#/settings` remain distinct pages.
- Ordinary anchor fragments (`/docs#install`) do not create separate pages.
- Directory index URLs (`/index.html`) are canonicalized to their directory root (`/`).

### URL Filters (`includeUrls` / `excludeUrls`)

Patterns are simple globs matched against the full URL and normalized route key:

- `*` matches any characters (including across path segments), `:param` matches one route segment (for example `/projects/:id`)
- Examples: `/app/*`, `**/logout`, `/#/settings`, `**/dashboard.html`
- `excludeUrls` wins over `includeUrls`; if `includeUrls` is non-empty, only matching URLs are tracked

### Expected Routes & Unvisited Routes

Provide routes via `expectedRoutes` and/or `routeManifest` (manifest formats: JSON array, `{ "routes": [...] }`, or newline/comma-separated text with `#` comments):

```typescript
expectedRoutes: ['/', '/dashboard.html', '/projects/:id', '/#/settings'],
routeManifest: './routes.json',
```

Route patterns support `:param` segments and `*` globs. A dynamic pattern like `/projects/:id` is considered covered when any matching concrete route such as `/projects/123` was visited. Unvisited expected routes are listed in the summary UI and in `coverage-data.json`; they do not receive heatmap cards because there is no visit or screenshot for them.

### Environment Variable Overrides

Environment variables override reporter options:

| Variable | Option |
| --- | --- |
| `PLAYWRIGHT_HEATMAP_OUTPUT_DIR` | `outputDir` |
| `PLAYWRIGHT_HEATMAP_ZIP` | `zip` |
| `PLAYWRIGHT_HEATMAP_ZIP_PATH` | `zipPath` |
| `PLAYWRIGHT_HEATMAP_ROUTE_MANIFEST` | `routeManifest` |
| `PLAYWRIGHT_HEATMAP_EXPECTED_ROUTES` | `expectedRoutes` |
| `PLAYWRIGHT_HEATMAP_INCLUDE_URLS` | `includeUrls` |
| `PLAYWRIGHT_HEATMAP_EXCLUDE_URLS` | `excludeUrls` |
| `PLAYWRIGHT_HEATMAP_FORCE_VIEWPORT` | `forceViewport` |
| `PLAYWRIGHT_HEATMAP_INCLUDE_HOVER` | `includeHoverEvents` |
| `PLAYWRIGHT_HEATMAP_NORMALIZE_URL_PARAMS` | `normalizeUrlParams` |

List values accept a JSON array (`'["/app/*","/docs/*"]'`) or comma/newline-separated values. Booleans accept `1/true/yes/on` and `0/false/no/off`; invalid values are ignored.

### CI Zip Artifacts

Set `zip: true` (or `PLAYWRIGHT_HEATMAP_ZIP=true`) to archive the generated report automatically:

```bash
PLAYWRIGHT_HEATMAP_ZIP=true PLAYWRIGHT_HEATMAP_ZIP_PATH=./artifacts/heatmap-report.zip npx playwright test
```

- Default archive path: `<outputDir>.zip` (for example `./heatmap-report.zip` in the project root)
- `zipPath` can point anywhere **outside** the report directory; an archive path inside the report directory is rejected
- The zip is written first and the report directory is removed only after archiving succeeds; on failure the report directory remains on disk for inspection
- Archives contain `index.html` and `coverage-data.json` at the root and work as merge inputs

### Sharding & Merging Reports

When running Playwright shards (for example with `--shard=1/4`), give each shard its own output directory or zip via env vars/CLI, upload them as CI artifacts, then merge them:

```bash
npx playwright-coverage-heatmaps merge \
  shard-1/coverage-data.json \
  shard-2/report.zip \
  shard-3/heatmap-report \
  -o ./merged-report
```

Merge inputs can be:
- A `coverage-data.json` file
- A report directory containing `coverage-data.json`
- A report zip archive (including merged zip outputs)

```bash
npx playwright-coverage-heatmaps merge shard-1.zip shard-2.zip \
  -o ./merged-report --zip --zip-path ./artifacts/heatmap-report.zip
```

Merge options:
- `-o, --output <dir>` — output report directory (default `./heatmap-report`)
- `--zip` / `--no-zip` — archive output (also respects `PLAYWRIGHT_HEATMAP_ZIP`/`PLAYWRIGHT_HEATMAP_ZIP_PATH`)
- `--zip-path <path>` — custom archive path
- `-h, --help`, `-v, --version`

The merge combines pages by normalized URL, sums visit counts, merges screenshots/interactions, unions failed-test names, expected routes, and titles, and regenerates the full report and JSON data.

Programmatic API:

```typescript
import {
  readCoverageData,
  mergeCoverageInputs,
  generateMergedReport,
} from 'playwright-coverage-heatmaps';

const data = readCoverageData('./shard-1/report.zip');
const merged = mergeCoverageInputs(['./shard-1/report.zip', './shard-2/heatmap-report']);
const result = generateMergedReport(
  ['./shard-1/report.zip', './shard-2/heatmap-report'],
  './merged-report',
  { zip: true, zipPath: './artifacts/heatmap-report.zip' }
);
```

## How It Works

1. **Tracking** — The tracking fixture starts automatically for every test and instruments the primary page plus any other pages in the same browser context (popups, `context.newPage()`). Context-level exposed bindings and init scripts record clicks, focus, optional hover, SPA history changes, and navigations in Node immediately, so interactions survive navigation/unload and are attributed to the actual document URL. A short deterministic flush awaits pending browser bindings at test teardown.
2. **Screenshots** — Each main-frame navigation or SPA route change captures a JPEG screenshot after load/stabilization (two animation frames for SPA transitions), along with page title, scroll offset, and actual viewport dimensions. Interaction coordinates are stored in document space and aligned against the screenshot scroll offset.
3. **Aggregation** — Test sessions (including retries and failed tests) are written to temp files, merged per normalized URL in first-seen order, and tagged with title, visit count, failed-test status, and metadata. Temp files are concurrency-safe for parallel workers.
4. **Heatmap Generation** — A pixel-space 2D density grid uses Gaussian kernels with `heatmapRadius` as the visible hotspot radius (`σ = radius / 2`), normalized to blue → green → red, rendered against the page's recorded viewport dimensions. Interactions recorded at a mismatched viewport for the page's primary dimensions are excluded from overlay alignment.
5. **Report Rendering** — A single self-contained `index.html` renders summary cards, visited/unvisited route lists, interaction summaries, the timeline, heatmaps, hover tooltips, and SVG/PNG export. `coverage-data.json` is written alongside it for JSON export, CI tooling, and shard merging.
6. **Optional Archival** — When `zip` is enabled, the report directory is zipped using Node's built-in `zlib` (no external zip dependency) and removed after a successful archive.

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
  viewportWidth?: number;   // Actual viewport width recorded for the page
  viewportHeight?: number;  // Actual viewport height recorded for the page
}

interface Interaction {
  x: number;                // Document X coordinate (aligned via screenshotScroll)
  y: number;                // Document Y coordinate
  type: 'click' | 'focus' | 'hover';
  timestamp: number;        // When interaction occurred
  elementTag?: string;      // HTML element tag
  elementSelector?: string; // CSS class/selector info
  elementId?: string;
  elementLabel?: string;    // aria-label/title when available
  elementTestId?: string;   // data-testid/data-test when available
  elementText?: string;     // Short element text label
  viewportWidth?: number;
  viewportHeight?: number;
  weight?: number;          // Optional weight (hover defaults to 0.25)
}
```

`coverage-data.json` exports:

```typescript
interface CoverageExportData {
  version: 1;
  generatedAt: string;
  summary: {
    pagesVisited: number;
    totalVisits: number;
    totalInteractions: number;
    clickCount: number;
    focusCount: number;
    hoverCount: number;
    failedPages: number;
    expectedRoutes: number;
    coveredExpectedRoutes: number;
    unvisitedRoutes: number;
  };
  expectedRoutes: string[];
  unvisitedRoutes: string[];
  visitedRoutes: RouteSummary[];
  topElements: { type: string; label: string; count: number }[];
  pages: PageData[];
}
```

The embedded report data (`<script id="heatmap-report-data">`) also includes per-page interaction counts and top controls so the UI renders without external requests.

## Report Structure

```
heatmap-report/
├── index.html             # Self-contained report (no external deps)
└── coverage-data.json     # JSON export + merge input (includes page data)
```

When `zip: true`, the report directory is archived to `heatmap-report.zip` (or `zipPath`) and removed, leaving:

```
heatmap-report.zip
├── index.html
└── coverage-data.json
```

During test execution, temporary session files are written under `<outputDir>/.tmp/` and cleaned after aggregation.

## Example Workflows

### Add coverage to an existing framework test suite

```typescript
// tests/fixtures.ts
import { test as base } from '@playwright/test';
import { createTrackedTest } from 'playwright-coverage-heatmaps/fixtures';

export const test = createTrackedTest(base);
export { expect } from '@playwright/test';
```

Existing specs only change their import path; they continue to use `{ page }`. Custom fixtures and fixture types remain intact.

### Track authenticated flows and popups

```typescript
test('user opens report in a new tab', async ({ page }) => {
  await page.goto('/login');
  await page.fill('#email', 'user@example.com');
  await page.click('button[type="submit"]');

  const popupPromise = page.waitForEvent('popup');
  await page.click('a[target="_blank"]');
  const popup = await popupPromise;
  await popup.click('#confirm');
});
```

Authentication/storage state comes from your normal Playwright project/fixture config; the plugin does not replace browser contexts. Both the main page and popup pages in the context are tracked.

### Compare coverage across multiple user flows

Run multiple tests/projects and view the timeline to see which areas of your app get tested most:

```bash
npx playwright test
open heatmap-report/index.html
```

### Export heatmaps for documentation

Click any visited page in the report and use "Download SVG" or "Download PNG" to save heatmaps for test documentation or bug reports. Use the header link or `coverage-data.json` for machine-readable data.

### CI + sharding example

```bash
# each shard runs with its own output (via env or per-shard config)
PLAYWRIGHT_HEATMAP_OUTPUT_DIR=./shard-1 PLAYWRIGHT_HEATMAP_ZIP=true npx playwright test --shard=1/2
PLAYWRIGHT_HEATMAP_OUTPUT_DIR=./shard-2 PLAYWRIGHT_HEATMAP_ZIP=true npx playwright test --shard=2/2

npx playwright-coverage-heatmaps merge shard-1.zip shard-2.zip -o merged-report --zip
```

## Limitations

- **Visited pages only for heatmaps** — Heatmaps require a captured visit/screenshot; unvisited expected routes are reported only in the summary/unvisited-route list (no screenshot or heatmap is generated for them)
- **DOM events only** — Tracks synchronous DOM click/focus/hover, popups in the same context, and navigation events; does not track programmatic state changes (Redux, Zustand, etc.), cross-origin iframes, or pages in separate browser contexts
- **Viewport clipping** — Interactions that occur outside the captured viewport region are clipped from the viewport screenshot overlay; for a given normalized page, interactions recorded at a different viewport size than the page's primary captured viewport are excluded from that overlay
- **Memory / report size** — JSON export and archived reports include base64 screenshots; very large suites (1000+ pages) may take time and memory to generate/merge
- **Desktop-oriented** — No mobile emulation/device orchestration is added by the plugin, though responsive viewports from your Playwright config/device presets are respected and rendered

## Future Enhancements

- [ ] Multi-viewport aggregation strategies
- [ ] Side-by-side comparison of multiple test runs
- [ ] Filtering/search in timeline and route tables
- [ ] Threshold-based alerts (e.g., untested UI regions)

## Contributing

Contributions welcome! Please file issues or PRs on GitHub.

## License

MIT
