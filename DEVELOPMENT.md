# Development Guide

## Project Structure

```
src/
├── config.ts              # Configuration types, defaults, env config channel
├── types.ts               # TypeScript interfaces for data models
├── utils.ts               # URL normalization, color interpolation
├── fixtures.ts            # Playwright test fixture with navigation/interaction tracking
├── page-tracker.ts        # Session storage and aggregation by normalized URL
├── heatmap.ts             # Pixel-space SVG heatmap generation with Gaussian kernel
├── report-generator.ts    # Self-contained HTML report builder
├── reporter.ts            # Playwright Reporter implementation
└── index.ts               # Public API entry point

tests/
├── heatmap.spec.ts        # Local sample app integration tests
├── framework.spec.ts      # Unit tests for URL normalization, heatmap, tracker, report
├── index.html             # Sample app page 1 (home)
├── dashboard.html         # Sample app page 2 (dashboard)
├── sample-app.html        # Copy of sample app home page
└── server.js              # Local HTTP server for tests

examples/basic/
├── app/                   # Standalone sample app (home, dashboard, SPA route)
├── tests/coverage.spec.ts # Example tests using package imports + trackedPage
├── playwright.config.ts   # Reporter config, webServer on port 3100
├── .npmrc                 # install-links=true for local file dependency
└── package.json           # Standalone example package

demo/
├── app/                   # 7-screen Orbit demo app + redirect server (port 3200)
├── tests/coverage-demo.spec.ts # Demo tests covering all screens and flows
├── playwright.config.ts   # Reporter config, webServer on port 3200
├── package.json           # Depends on published playwright-coverage-heatmaps
└── package-lock.json      # Resolved from the npm registry

LICENSE                    # MIT license
INSTRUCTIONS.md            # Source of truth for requirements and acceptance criteria
```

## Building

```bash
npm run build              # TypeScript → JavaScript
npm run dev                # Watch mode
```

## Testing

The framework includes local, deterministic integration and unit tests:

```bash
npm test                   # Build + run all Playwright tests (local only, no network)
```

This will:
1. Build `src/` to `dist/`
2. Start a local HTTP server serving the sample app
3. Run local sample scenarios (home, dashboard via link click, return home, SPA history route)
4. Run framework unit tests (URL normalization, config propagation, heatmap localization, hover weighting, aggregation/failed marking, report generation)
5. Aggregate session data by normalized URL
6. Create an interactive HTML report in `heatmap-report/index.html`

The sample suite intentionally has no external network dependency.

### Example project

`examples/basic` is a standalone Playwright project that consumes the plugin through its public package imports (`playwright-coverage-heatmaps` and `playwright-coverage-heatmaps/reporter`) instead of relative `dist/` paths.

```bash
npm run test:example      # build plugin, refresh local copy in example, run 4 example tests
```

Report output: `examples/basic/heatmap-report/index.html` (3 unique pages: home, dashboard, `/#/settings`). The example uses `.npmrc` with `install-links=true` so the local `file:../..` dependency is packed as a copy and shares the example's `@playwright/test` instance.

### Demo project

`demo` is a standalone multi-screen Playwright project. It depends on the published npm package (`"playwright-coverage-heatmaps": "^0.1.1"`), not a local `file:` or relative `dist/` import.

```bash
npm run test:demo         # install demo deps from npm and run 7 demo tests
```

Report output: `demo/heatmap-report/index.html` (7 unique pages: Home, Dashboard, Projects, Tasks, Analytics, Workspace `/#/workspace`, Billing `/#/workspace/billing`).

## Publishing

`package.json` exposes typed entry points (`playwright-coverage-heatmaps`, `playwright-coverage-heatmaps/reporter`, `playwright-coverage-heatmaps/fixtures`) and whitelists package contents with `"files"` (`dist`, `CHANGELOG.md`, `LICENSE`; npm also includes `README.md` and `package.json`).

Lifecycle scripts:

- `prepack` runs `npm run build`, so `npm pack` and `npm publish` always include a fresh `dist/`.
- `prepublishOnly` runs `npm test`, so publishing is blocked if the suite fails.

Verify the package contents before publishing:

```bash
npm pack --dry-run
npm login
npm publish
```

The package name `playwright-coverage-heatmaps` was checked against the public registry before these changes and was available. If publishing under a scope, use `npm publish --access public`.

## Key Components

### Config propagation

`HeatmapReporter` resolves options and writes them to the `PLAYWRIGHT_HEATMAP_CONFIG`
environment variable before Playwright spawns workers. The `trackedPage` fixture reads
that config via `getConfigFromEnv()`. Custom `outputDir`, viewport, JPEG quality,
filters, hover behavior, radius, opacity, and URL normalization settings all apply to
fixtures and report generation.

### `Interaction` Data Model
Tracks user interactions in document coordinates:
```typescript
{
  x: number;              // Document X coordinate
  y: number;              // Document Y coordinate
  type: 'click'|'focus'|'hover';
  timestamp: number;
  elementTag?: string;    // HTML tag (BUTTON, INPUT, etc.)
  elementSelector?: string; // CSS class info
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
}
```

### Heatmap Generation Algorithm
1. **Pixel-space grid** — Cell size scales from `heatmapRadius` (default `floor(radius / 6)`)
2. **Gaussian kernel** — Each interaction contributes a Gaussian blob; sigma is `radius / 2` CSS pixels, support is 2.8 sigma
3. **Weights** — Clicks/focus = 1, hover = 0.25 (if hover tracking enabled)
4. **Alignment** — Interaction document coordinates are converted into screenshot viewport space using the captured scroll offset
5. **Normalization** — Values scaled to 0–1 with visibility threshold to avoid full-page wash
6. **Counts** — Per-cell interaction counts emitted as `data-count` attributes for report tooltips
7. **Color Mapping** — Blue (0) → Green (0.5) → Red (1)
8. **SVG Rendering** — Localized circles with interpolated colors

Color scale formula:
- t ∈ [0, 1] represents normalized density
- If t < 0.5: interpolate from blue to green
- If t ≥ 0.5: interpolate from green to red

### Report Structure
The `report-generator.ts` produces a single self-contained `index.html` with:
- Embedded CSS/JS for interactivity
- Page SVG data embedded once as JSON (`<script id="heatmap-report-data">`)
- Timeline built at runtime for unique pages in first-seen order
- Failed-test badges, hover interaction count tooltips, SVG/PNG export
- No external dependencies or images required

## Interaction Tracking Flow

1. **Reporter constructor** resolves config and stores it in `process.env.PLAYWRIGHT_HEATMAP_CONFIG`.
2. **Fixture setup** reads config, applies viewport size, creates a `PageTracker`, registers exposed bindings, and injects init script listeners.
3. **Interactions** — In-page listeners record clicks, focus, and optional hover (100ms throttle) with document coordinates, URL, and element info, then call the Node binding immediately so data survives navigation/unload. `elementFilter` is applied include-only via `closest()`.
4. **Navigations** — Node listens to `page.on('framenavigated')` for main-frame/document navigations plus injected `history.pushState`/`replaceState`/`popstate`/`hashchange` notifications for SPA routes. Duplicate SPA reports are collapsed.
5. **Screenshots** — Each navigation captures a JPEG screenshot after load (or after two animation frames for SPA transitions), along with title and scroll offsets. Full navigations capture immediately on load to avoid racing subsequent test actions.
6. **Test end** — Pending captures settle, interactions and visits are tagged with test status/name, and one session file is saved. Failed tests are marked but still included.
7. **Reporter onBegin/onEnd** — Clears stale temp data at start; aggregates sessions, generates the report, and cleans `.tmp`.

## Configuration Options

All options in `config.ts`:

```typescript
interface HeatmapConfig {
  screenshotQuality: number;      // JPEG quality 0-100
  elementFilter: string[];        // CSS selectors to track (include-only; empty = all)
  outputDir: string;              // Report output path
  viewportWidth: number;          // Default: 1280
  viewportHeight: number;         // Default: 720
  heatmapRadius: number;          // Hotspot radius in CSS pixels
  heatmapOpacity: number;         // Overlay opacity 0-1
  includeHoverEvents: boolean;    // Track mousemove events (default: false)
  normalizeUrlParams: boolean;    // Strip query params when grouping
}
```

## Common Tasks

### Adding Custom Element Filtering
Set `elementFilter` in config to only track matching elements (target or ancestor matches):
```typescript
elementFilter: ['button', '.action-button', '[data-track]']
```

### Adjusting Heatmap Sensitivity
- **Larger `heatmapRadius`** (default 30) → wider, more blurred hotspots
- **Larger `heatmapOpacity`** (default 0.6) → more opaque overlay

### Handling Dynamic Content
The fixture injects tracking scripts before page load, so it captures:
- Static page interactions ✓
- Dynamically added buttons/forms ✓
- Link/button navigation ✓
- SPA route changes via history/hash changes ✓
- Note: Does NOT track programmatic state changes (Redux, Zustand, etc.)

## Performance Considerations

- **Screenshot capture** dominates test runtime
- **Report generation** is O(n) where n = number of interactions × kernel support cells
- Localized Gaussian support keeps per-interaction work small (for default radius 30, ~361 cells max)
- For very large test suites (1000+ URLs):
  - Consider sampling interactions
  - Or increasing `heatmapRadius` to reduce grid resolution

## Future Enhancements

- [ ] Mobile viewport support
- [ ] Multi-viewport aggregation strategies
- [ ] Before/after comparison reports
- [ ] Filtering and search in timeline
- [ ] CI/CD integration (artifact uploads)
- [ ] Threshold-based alerts (untested regions)
- [ ] Performance metrics overlay
- [ ] Recording of interaction sequences
