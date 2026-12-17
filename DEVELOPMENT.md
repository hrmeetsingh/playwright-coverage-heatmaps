# Development Guide

## Project Structure

```
src/
├── config.ts              # Configuration types, defaults, env overrides/config channel
├── types.ts               # TypeScript interfaces for data models and JSON export
├── utils.ts               # URL normalization, color interpolation
├── routes.ts              # Route keys, glob/param matching, URL filters, manifests, unvisited routes
├── fixtures.ts            # createTrackedTest, automatic page/popup tracking, custom fixtures
├── page-tracker.ts        # Session storage and aggregation by normalized URL
├── heatmap.ts             # Pixel-space SVG heatmap generation with Gaussian kernel
├── report-generator.ts    # Self-contained HTML report + coverage-data.json export
├── zip.ts                 # Zero-dependency zip writer/reader and safe archive replacement
├── merge.ts               # Shard merge readers/merger and merged report generator
├── cli.ts                 # `playwright-coverage-heatmaps merge` CLI entry point
├── reporter.ts            # Playwright Reporter implementation
└── index.ts               # Public API entry point

tests/
├── heatmap.spec.ts        # Local sample app integration tests using trackedPage
├── framework.spec.ts      # Unit tests for URL normalization, heatmap, tracker, report
├── features.spec.ts       # Config/env, routes, viewport, report/JSON, zip, merge/CLI, reporter, nested fixture e2e
├── index.html             # Sample app page 1 (home)
├── dashboard.html         # Sample app page 2 (dashboard)
├── sample-app.html        # Copy of sample app home page
└── server.js              # Local HTTP server for tests

examples/basic/
├── app/                   # Standalone sample app (home, dashboard, SPA route)
├── tests/fixtures.ts      # createTrackedTest(base) wrapper + custom testUser fixture
├── tests/coverage.spec.ts # Example tests using normal page fixture
├── playwright.config.ts   # Reporter config, expectedRoutes, webServer on port 3100
├── .npmrc                 # install-links=true for local file dependency
└── package.json           # Standalone example package

demo/
├── app/                   # 7-screen Orbit demo app + redirect server (port 3200)
├── tests/coverage-demo.spec.ts # Demo tests covering all screens and flows
├── playwright.config.ts   # Reporter config, webServer on port 3200
├── package.json           # Depends on published playwright-coverage-heatmaps (^0.1.1)
└── package-lock.json      # Resolved from the npm registry

LICENSE                    # MIT license
INSTRUCTIONS.md            # Original requirements/acceptance criteria
```

## Building

```bash
npm run build              # TypeScript → JavaScript (includes dist/cli.js bin)
npm run dev                # Watch mode
```

## Testing

The framework includes local, deterministic integration and unit tests:

```bash
npm test                   # Build + run all Playwright tests (local only, no network)
```

This will:
1. Build `src/` to `dist/`
2. Start a local HTTP server serving the sample app on port 3000
3. Run local sample scenarios (home, dashboard via link click, return home, SPA history route) with the `trackedPage` fixture
4. Run framework unit tests (URL normalization, config propagation, heatmap localization, hover weighting, aggregation/failed marking, report generation)
5. Run feature tests covering config/env precedence, route/URL filters, unvisited routes, per-page viewport fidelity, report summaries/JSON export, zip roundtrip/safety, shard merge + CLI, reporter env/manifest/zip integration, and a nested Playwright run verifying automatic page tracking, custom base test wrapping, popups, failed-test marking, URL exclusion, viewport preservation, forced viewport, env overrides, and zip archival
6. Aggregate session data by normalized URL
7. Create an interactive HTML report in `heatmap-report/index.html` plus `coverage-data.json`

The sample suite intentionally has no external network dependency.

### Example project

`examples/basic` is a standalone Playwright project that consumes the plugin through its public package imports (`playwright-coverage-heatmaps`, `playwright-coverage-heatmaps/reporter`) instead of relative `dist/` paths. It wraps a custom base test with `createTrackedTest`, keeps tests on the normal `page` fixture, and lists `/profile.html` as an unvisited expected route.

```bash
npm run test:example      # build plugin, refresh local copy in example, run 4 example tests
```

Report output: `examples/basic/heatmap-report/index.html` and `coverage-data.json` (3 unique visited pages: home, dashboard, `/#/settings`; `/profile.html` reported unvisited). The example uses `.npmrc` with `install-links=true` so the local `file:../..` dependency is packed as a copy and shares the example's `@playwright/test` instance.

### Demo project

`demo` is a standalone multi-screen Playwright project. It depends on the published npm package (`"playwright-coverage-heatmaps": "^0.1.1"`), not a local `file:` or relative `dist/` import.

```bash
npm run test:demo         # install demo deps from npm and run 7 demo tests
```

Report output: `demo/heatmap-report/index.html` (7 unique pages: Home, Dashboard, Projects, Tasks, Analytics, Workspace `/#/workspace`, Billing `/#/workspace/billing`).

## Publishing

`package.json` exposes typed entry points (`playwright-coverage-heatmaps`, `playwright-coverage-heatmaps/reporter`, `playwright-coverage-heatmaps/fixtures`, `playwright-coverage-heatmaps/cli`), a `bin` entry (`playwright-coverage-heatmaps` → `dist/cli.js`), and whitelists package contents with `"files"` (`dist`, `CHANGELOG.md`, `LICENSE`; npm also includes `README.md` and `package.json`). Package version is `0.2.0`.

Lifecycle scripts:

- `prepack` runs `npm run build`, so `npm pack` and `npm publish` always include a fresh `dist/`.
- `prepublishOnly` runs `npm test`, so publishing is blocked if the suite fails.

Verify the package contents before publishing:

```bash
npm pack --dry-run
npm login
npm publish
```

The package name `playwright-coverage-heatmaps` is owned/published on npm. Publishing requires the account holder's 2FA OTP. If publishing under a scope, use `npm publish --access public`.

## Key Components

### Config propagation and env overrides

`HeatmapReporter` resolves reporter options with `resolveConfigWithEnv()` and writes the final config to the `PLAYWRIGHT_HEATMAP_CONFIG` environment variable before Playwright spawns workers. Fixtures read that config via `getConfigFromEnv()`. Documented env vars are resolved again (same priority) and override reporter options. Custom `outputDir`, viewport, JPEG quality, filters, route coverage, hover behavior, radius, opacity, URL normalization, and zip settings all apply consistently to fixtures and report generation.

Config priority: defaults < reporter options < documented env overrides. `PLAYWRIGHT_HEATMAP_CONFIG` remains an internal JSON channel for reporter→worker propagation.

### Tracking integration

- `test` exported by the plugin is `createTrackedTest(base)`. An automatic fixture starts tracking for every test and instruments the primary `page` plus any same-context pages (`context.on('page')`, popups, `context.newPage()`).
- `createTrackedTest<T extends TestType<any, any>>(baseTest)` preserves the base test's custom fixture types via conditional type extraction and returns a test with an added `trackedPage` fixture for compatibility.
- Fixtures capture actual viewport sizes per visit from `page.viewportSize()` with `window.innerWidth/innerHeight` fallback. `forceViewport` defaults to `false`; when true the fixture calls `page.setViewportSize({ width: viewportWidth, height: viewportHeight })`.
- Interactions are recorded through context-level `exposeBinding`; a browser-side pending-binding queue is awaited in teardown so last-moment interactions are not lost.
- A per-document instrumentation guard plus re-installation on navigation commit/load handles popups opened directly at a URL (where the context init script can run against the initial empty document).
- Pending browser bindings are flushed at teardown; session records include test name, status, project/browser name, worker index, and retry index.

### `Interaction` Data Model

Tracks user interactions in document coordinates with element metadata:

```typescript
{
  x: number;              // Document X coordinate
  y: number;              // Document Y coordinate
  type: 'click'|'focus'|'hover';
  timestamp: number;
  elementTag?: string;    // HTML tag (BUTTON, INPUT, etc.)
  elementSelector?: string; // CSS class info
  elementId?: string;
  elementLabel?: string;  // aria-label/title
  elementTestId?: string; // data-testid/data-test
  elementText?: string;   // Short element text label
  viewportWidth?: number;
  viewportHeight?: number;
  weight?: number;        // Hover defaults to 0.25; clicks/focus 1
}
```

### `PageData` Aggregation

Groups all visits/interactions for a unique normalized URL:

```typescript
{
  url: string;            // First-seen original URL
  normalizedUrl: string;  // Normalized grouping key
  screenshots: string[];  // Base64 JPEGs, one per visit
  interactions: Interaction[];
  visitCount: number;
  firstSeenAt: number;    // Earliest visit timestamp
  title?: string;         // Actual page title
  failed?: boolean;       // Includes failed-test data
  failedTests?: string[]; // Failed test names
  screenshotScroll?: { x: number; y: number };
  viewportWidth?: number; // Actual viewport dimensions for heatmap alignment
  viewportHeight?: number;
}
```

### Heatmap Generation Algorithm

1. **Pixel-space grid** — Cell size scales from `heatmapRadius` (default `floor(radius / 6)`)
2. **Gaussian kernel** — Each interaction contributes a Gaussian blob; sigma is `radius / 2` CSS pixels, support is 2.8 sigma
3. **Weights** — Clicks/focus = 1, hover = 0.25 (if hover tracking enabled)
4. **Viewport filtering** — Uses the page's recorded `viewportWidth`/`viewportHeight` (fallback to config) and excludes interactions recorded at a different viewport size
5. **Alignment** — Interaction document coordinates are converted into screenshot viewport space using the captured scroll offset
6. **Normalization** — Values scaled to 0–1 with visibility threshold to avoid full-page wash
7. **Counts** — Per-cell interaction counts emitted as `data-count` attributes for report tooltips
8. **Color Mapping** — Blue (0) → Green (0.5) → Red (1)
9. **SVG Rendering** — Localized circles with interpolated colors

Color scale formula:
- t ∈ [0, 1] represents normalized density
- If t < 0.5: interpolate from blue to green
- If t ≥ 0.5: interpolate from green to red

### Report + JSON Export

`report-generator.ts` produces a single self-contained `index.html` plus `coverage-data.json`:

- Summary cards, visited-routes table, unvisited-routes list, interaction breakdown, and top controls
- Page SVG data embedded once as JSON (`<script id="heatmap-report-data">`) with `data.pages[].svg`
- Timeline built at runtime for unique visited pages in first-seen order
- Failed-test badges, hover interaction count tooltips, SVG/PNG export, JSON download link
- `coverage-data.json` includes version, generatedAt, summary, expectedRoutes, unvisitedRoutes, visitedRoutes, topElements, and full pages (screenshots/interactions) for export and merging
- No external dependencies or images required for `index.html`

### Zip Archival

`zip.ts` implements a pure-Node zip writer/reader using `zlib.deflateRawSync`/`inflateRawSync` and CRC32:

- `zipDirectory(sourceDir, archivePath)` rejects archive paths inside `sourceDir`
- `readZipEntries(archivePath)` is used by merge input loading
- `archiveReportDirectory(outputDir, zipPath?)` writes the archive first and only then removes the report directory; default path is `<resolved outputDir>.zip`
- Reporter and merged-report generation archive automatically when `config.zip` is true; archive failures leave the report directory intact

### Shard Merge + CLI

`merge.ts` reads `coverage-data.json` from JSON files, zip archives, or report directories, merges pages by normalized URL (summing visits, concatenating screenshots/interactions, unioning failed tests/expected routes, preserving earliest-seen order), and regenerates a merged report (with optional zip). `cli.ts` implements:

```bash
playwright-coverage-heatmaps merge <inputs...> [-o <dir>] [--zip|--no-zip] [--zip-path <path>]
```

The CLI also supports `-h/--help` and `-v/--version`. `package.json` maps the `playwright-coverage-heatmaps` bin to `dist/cli.js`.

## Interaction Tracking Flow

1. **Reporter constructor** resolves config (including env overrides) and stores it in `process.env.PLAYWRIGHT_HEATMAP_CONFIG`.
2. **Fixture setup** reads config, creates per-test `PageTracker`, registers context-level bindings/init scripts, starts tracking the primary page and existing context pages, and attaches `context.on('page')` for popups/new pages. `forceViewport` applies configured dimensions only when enabled.
3. **Interactions** — In-page listeners record clicks, focus, and optional hover (100ms throttle) with document coordinates, URL, viewport dimensions, and element metadata, tracking the binding promise so teardown can flush it. `elementFilter` is applied include-only via `closest()`.
4. **Navigations** — Node listens to `page.on('framenavigated')` plus injected `history.pushState`/`replaceState`/`popstate`/`hashchange` notifications for SPA routes. Duplicate SPA reports are collapsed. URL filters are applied to both visits and interactions.
5. **Screenshots** — Each navigation captures a JPEG screenshot after load (or after two animation frames for SPA transitions), along with title, scroll offsets, and actual viewport dimensions. Popup documents are instrumented on navigation commit/load.
6. **Test end** — Pending captures settle, pending browser binding promises are awaited, then interactions and visits are tagged with test status/name/project/browser/retry metadata and saved as a session file. Failed tests are marked but still included.
7. **Reporter onBegin/onEnd** — Clears stale temp data at start; aggregates sessions, loads expected routes from `routeManifest` + `expectedRoutes`, generates the report and JSON export, cleans `.tmp`, and optionally archives/removes the report directory.

## Configuration Options

All options in `config.ts`:

```typescript
interface HeatmapConfig {
  screenshotQuality: number;      // JPEG quality 0-100
  elementFilter: string[];        // CSS selectors to track (include-only; empty = all)
  outputDir: string;              // Report output path
  viewportWidth: number;          // Default/fallback width (default 1280); forced only with forceViewport
  viewportHeight: number;         // Default/fallback height (default 720)
  forceViewport: boolean;         // Force viewport dimensions on tracked pages (default false)
  heatmapRadius: number;          // Hotspot radius in CSS pixels
  heatmapOpacity: number;         // Overlay opacity 0-1
  includeHoverEvents: boolean;    // Track mousemove events (default: false)
  normalizeUrlParams: boolean;    // Strip query params when grouping
  includeUrls: string[];          // Track only matching URL/route patterns
  excludeUrls: string[];          // Exclude matching URL/route patterns
  expectedRoutes: string[];       // Routes expected to be covered
  routeManifest: string;          // Path to JSON array/{routes} or text route manifest
  zip: boolean;                   // Archive report and remove output directory
  zipPath: string;                // Custom archive path (must be outside outputDir)
}
```

Environment overrides are documented in `DOCUMENTED_ENV_VARS` in `src/config.ts` and the root README.

## Common Tasks

### Adding Custom Element Filtering

Set `elementFilter` in config to only track matching elements (target or ancestor matches):

```typescript
elementFilter: ['button', '.action-button', '[data-track]']
```

### Adding Route Coverage Gaps

```typescript
expectedRoutes: ['/', '/dashboard.html', '/projects/:id', '/#/settings'],
routeManifest: './routes.json',
```

### Adjusting Heatmap Sensitivity

- **Larger `heatmapRadius`** (default 30) → wider, more blurred hotspots
- **Larger `heatmapOpacity`** (default 0.6) → more opaque overlay

### Handling Dynamic Content

The fixture injects tracking scripts before page load and re-installs per document on navigation, so it captures:
- Static page interactions ✓
- Dynamically added buttons/forms ✓
- Link/button navigation ✓
- Popups and extra same-context pages ✓
- SPA route changes via history/hash changes ✓
- Note: Does NOT track programmatic state changes (Redux, Zustand, etc.)

## Performance Considerations

- **Screenshot capture** dominates test runtime
- **Report generation** is O(n) where n = number of interactions × kernel support cells
- Localized Gaussian support keeps per-interaction work small (for default radius 30, ~361 cells max)
- `coverage-data.json` includes base64 screenshots, so report files can grow with visit count
- For very large test suites (1000+ URLs):
  - Consider sampling interactions
  - Or increasing `heatmapRadius` to reduce grid resolution
  - Use sharding + merge to build each shard in parallel

## Future Enhancements

- [ ] Multi-viewport aggregation strategies
- [ ] Before/after comparison reports
- [ ] Filtering and search in timeline/route tables
- [ ] Threshold-based alerts (untested regions)
- [ ] Performance metrics overlay
- [ ] Recording of interaction sequences
