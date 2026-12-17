# Project Instructions — Playwright Coverage Heatmaps

## What this project is meant to be

A zero-dependency Playwright plugin that turns test runs into visual coverage heatmaps:

- Add `HeatmapReporter` to Playwright config and use the `trackedPage` fixture in tests.
- For every page/URL visited during tests:
  - capture a screenshot of the page,
  - record click, focus, and optionally hover interactions,
  - render a density heatmap overlay (blue = cold, green = medium, red = hot).
- Group visits to the same page into one aggregated view while preserving test timeline order.
- Generate a single self-contained HTML report with page timeline, thumbnails, zoomed heatmaps, interaction counts, and SVG/PNG export.
- All supported configuration options must actually work.

## Clarified requirements (from user Q&A)

### 1. Navigation tracking
Track **all navigations** as page visits, not just explicit `page.goto()` calls:

- `page.goto()` and full document loads
- link/button-click navigations
- redirects
- browser back/forward
- form submissions
- SPA route/history changes (`pushState`, `replaceState`, `popstate`, route hash changes)

No visited page may be silently missed, and interactions must be attributed to the URL/document where they happened.

### 2. URL normalization and grouping
- Default grouping strips query parameters (configurable via `normalizeUrlParams`), including query params inside hash routes.
- Be hash-route aware: hash-router routes such as `/#/dashboard` and `/#/settings` are **distinct pages**.
- Normal in-page anchor fragments on normal pages should not create separate pages.
- Canonicalize directory index URLs (`/index.html` → `/`, `/app/index.html` → `/app/`).
- Works with absolute URLs and relative URLs resolved against `baseURL`/current page URL.

### 3. Events and weighting
- **Clicks and focus** are the primary heatmap signals and are tracked by default.
- **Hover is optional and off by default**; hover must not flood or dominate real actions. If explicitly enabled, hover must be weighted below click/focus.

### 4. Heatmap appearance
- Proper **localized Gaussian hotspots**: `heatmapRadius` is in real pixels, with smooth blue → green → red density coloring.
- No full-page wash or smeared overlay; cold areas stay cold.
- **Show interaction counts on hover** (tooltip/label at hotspots).
- Element-outline highlighting and per-event-type colors were **not** selected and are out of scope.

### 5. Screenshots
- Capture screenshot per page visit **after the page has loaded/stabilized**, at the top of the page.
- Interaction coordinates must align with the captured screenshot (account for scrolling/viewport vs document coordinates).
- Every visit's screenshot is stored; the report must use the right screenshot per page.

### 6. Report layout
- One entry per unique normalized URL, ordered by **first-seen order** (not alphabetical/file order).
- Each page shows visit count and its aggregated heatmap.
- Timeline reflects actual test execution order.
- Use actual page title where available (fallback to readable URL).
- Report remains a **single self-contained HTML file**.
- SVG and PNG export must work.

### 7. Screenshot format
- Screenshots are **JPEG** and honor `screenshotQuality` (0–100, default 80).
- Update documentation/data model that currently claims PNG where inconsistent.

### 8. Element filtering
- `elementFilter` is **include-only**: only interactions on elements matching one of the provided CSS selectors are recorded.
- Empty list (`[]`) means track all elements.

### 9. Viewport support
- Works with any desktop viewport configured via `viewportWidth` / `viewportHeight`.
- The configured dimensions must be applied consistently to the browser/page, screenshots, and SVG heatmap canvas.
- Mobile-specific behavior/emulation is out of scope.

### 10. Test suite expectations
- Sample test suite must be **local-only and deterministic**: use the localhost sample app, no external network dependency.
- Remove or isolate the live `playwright.dev` example from the default test run.
- All default tests must pass.
- Add deterministic tests covering navigation tracking, config propagation, aggregation, filtering, and heatmap localization.
- Include a runnable standalone sample project under `examples/` that uses the public package imports and `trackedPage` fixture against its own local app.

### 11. Failed tests
- Interactions and screenshots from failed tests are still included in the report.
- Visits/data from failed tests must be **clearly marked** in the report so they can be distinguished from passing runs.

### 12. Instruction file
- This file is the source of truth: `INSTRUCTIONS.md` at the project root.

## Configuration requirements

All `HeatmapConfig` options must flow from the reporter options into the fixture/test execution across workers and must actually take effect:

| Option | Required behavior |
| --- | --- |
| `screenshotQuality` | JPEG quality 0–100 applied to screenshots |
| `elementFilter` | Include-only CSS selector list for tracked elements |
| `outputDir` | Used consistently by reporter and fixture for temp data/report |
| `viewportWidth` / `viewportHeight` | Applied to page/screenshot/SVG rendering |
| `heatmapRadius` | Gaussian radius in real pixels |
| `heatmapOpacity` | Overlay opacity 0–1 |
| `includeHoverEvents` | Default `false`; optional hover tracking with lower weight |
| `normalizeUrlParams` | Controls query-param stripping in URL grouping |

No silent fallback to defaults when reporter config is supplied.

## Known defects from the initial audit that must be resolved

- Click/SPA navigations were untracked because only `trackedPage.goto()` was wrapped; dashboard page was missing and dashboard clicks rendered on the home screenshot.
- In-page `__interactions` data was lost on document unload/navigation and misattributed to the previous `currentUrl`.
- Reporter configuration never reached fixtures: reporter wrote to `FullConfig.__heatmapConfig`, fixture read `BrowserContext.__heatmapConfig`.
- Heatmap kernel mixed pixel `radius` with cell offsets, spreading over ±radius cells and saturating the whole grid (4,128 circles for one page).
- `visitIndex` reset per test, so `firstSeenAt` ordering across tests was wrong.
- `PageData.title` was never captured; report labels were derived from URL path/hostname.
- Multiple screenshots per page were collected but only `screenshots[0]` was rendered.
- `screenshotQuality` and `elementFilter` were unused; screenshots were always PNG.
- Repeated SVG/base64 embedding bloated the report (4.7 MB, 23,472 circles for 3 pages).
- `exportSvg` revoked the object URL immediately after click.
- Hover was enabled by default with equal weighting and 100 ms throttling.
- `tests/example.spec.ts` failed against live playwright.dev due to outdated selector (`[aria-label="Search"]`).
- `package.json` `test:example` referenced missing `examples/basic`.
- `playwright.config.example.ts` used `npm run dev` (tsc watch) instead of starting the test server.
- Relative `goto('/path')` URLs were stored unnormalized.

## Definition of done / acceptance criteria

1. `npm test` runs local-only, deterministically, and passes offline.
2. Sample report contains all actually visited pages (home + dashboard, and every tested navigation), in first-seen order, with correct titles/screenshots/visit counts.
3. Dashboard interactions appear over the dashboard screenshot, never over home.
4. Heatmaps are localized around real interaction positions with working hot/cold scale and hover count tooltips.
5. Custom reporter config values visibly affect output (outputDir, dimensions, radius, opacity, filter, hover, JPEG quality, URL normalization).
6. Failed-test data appears with a clear failed-test marker.
7. SVG and PNG exports work.
8. Report is self-contained without redundant image/SVG duplication.
9. README, CHANGELOG, DEVELOPMENT docs match actual behavior.

## Constraints / non-goals

- Desktop viewports only (any configured size).
- Mobile emulation/aggregation is out of scope.
- No external visualization libraries (keep zero runtime dependencies).
- No tracking of programmatic app state changes beyond DOM events.
