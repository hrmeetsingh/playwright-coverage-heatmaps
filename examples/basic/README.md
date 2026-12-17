# Basic Example Project

A standalone Playwright project that uses `playwright-coverage-heatmaps` against a small local app. It demonstrates:

- `playwright-coverage-heatmaps/reporter` configured with custom heatmap and expected-route options
- Existing-framework integration via `createTrackedTest(base)` — tests keep using the normal `page` fixture
- Custom fixture preservation (`testUser` is still typed and available alongside `page`)
- Link navigation, query-string grouping, form interactions, and an SPA `history.pushState` route
- Route-gap reporting (the configured `/profile.html` route is intentionally unvisited)
- A local-only sample app served by `app/server.js` on port `3100`

## Prerequisites

Build the plugin from the repository root first:

```bash
cd ../..
npm install
npm run build
```

The example launches Chrome via `channel: 'chrome'` (matching the root test config). If you do not have Chrome installed, remove `use: { channel: 'chrome' }` from `projects` in `playwright.config.ts` to use Playwright's default Chromium instead.

## Run

From the repository root:

```bash
npm run test:example
```

This builds the plugin, refreshes the packed local copy of `playwright-coverage-heatmaps` in `examples/basic/node_modules`, and runs the example tests.

Or run the example project directly:

```bash
cd examples/basic
npm install
npm test
```

The example's `.npmrc` sets `install-links=true` so the local `file:../..` dependency is installed as a packed copy alongside the example's own `@playwright/test`, avoiding a duplicate Playwright module error caused by symlink resolution. Re-run `npm install` after rebuilding the plugin (or use `npm run test:example` from the repository root, which does it automatically).

Either way, the tests run against `http://localhost:3100` and write `examples/basic/heatmap-report/index.html` and `coverage-data.json`.

Open the report in a browser:

```bash
open heatmap-report/index.html
```

You should see three unique visited pages in first-seen order:

1. `Sample Tasks - Heatmap Demo` at `/` (visits from multiple tests, including `/?ref=newsletter`, grouped together)
2. `Dashboard - Sample Tasks` at `/dashboard.html`
3. `Settings - Sample Tasks` at `/#/settings`

The report summary also lists `/profile.html` as an unvisited expected route, plus interaction counts, top controls, and a download link for `coverage-data.json`.

## Files

```
examples/basic/
├── app/
│   ├── index.html       # Home page + SPA settings view
│   ├── dashboard.html   # Dashboard page
│   └── server.js        # Local static file server (port 3100)
├── tests/
│   ├── fixtures.ts      # createTrackedTest(base) wrapper + custom testUser fixture
│   └── coverage.spec.ts # Tests using normal page + custom fixture
├── playwright.config.ts # Reporter config, expectedRoutes, webServer setup
├── .npmrc               # Installs the local plugin as a packed copy
└── package.json
```

## Configuration

The example's `playwright.config.ts` shows the main reporter options. Try changing them to see the report update:

- `viewportWidth` / `viewportHeight` — fallback/heatmap dimensions (the plugin respects each test's real viewport by default; set `forceViewport: true` to force these dimensions)
- `screenshotQuality` — JPEG quality (0–100)
- `heatmapRadius` / `heatmapOpacity` — hotspot size and overlay opacity
- `includeHoverEvents` — set to `true` to include lower-weighted hover tracking
- `elementFilter` — include-only CSS selectors (for example `['button', 'input']`)
- `normalizeUrlParams` — set to `false` to keep `/?ref=newsletter` as a separate page
- `expectedRoutes` / `routeManifest` — list routes to report as unvisited when tests do not visit them
- `includeUrls` / `excludeUrls` — filter which URLs are tracked
- `zip` / `zipPath` — create a CI zip artifact instead of leaving the report directory on disk

See the root `README.md` for environment-variable overrides, the `playwright-coverage-heatmaps merge` sharding CLI, and the full option reference.
