# Changelog

All notable changes to this project will be documented in this file.

## [0.2.0] - 2026-12-17

### Added
- `createTrackedTest(base)` to wrap an existing Playwright base test once; tests keep using the standard `page` fixture while tracking happens automatically, custom fixtures/types are preserved, and `trackedPage` remains backwards compatible.
- Automatic tracking of popups and extra same-context pages (`context.newPage()`, `window.open`) using context-level bindings/init scripts with per-document instrumentation and pending-binding flushing at teardown.
- Actual viewport dimensions captured per visit/page (`viewportWidth`/`viewportHeight`); heatmaps render with each page's real viewport and ignore interactions recorded at mismatched viewport sizes. New `forceViewport` option (default `false`) opt-in to forcing configured dimensions.
- Richer report UI: summary cards, visited-routes table, unvisited-routes list, interaction breakdown, top controls, failed-page counts, and expected-route coverage.
- Route coverage configuration: `expectedRoutes` and `routeManifest` (JSON array, `{ "routes": [...] }`, or newline/comma text with `#` comments) with glob and `:param` pattern support; unvisited routes are reported in the summary and JSON data. Heatmaps remain limited to visited pages.
- URL filtering via `includeUrls` / `excludeUrls` glob patterns (exclude wins; include is allow-only).
- JSON data export: `coverage-data.json` is written alongside `index.html` and linked from the report header.
- Env variable overrides for output dir, zip, zip path, route manifest, expected routes, include/exclude URL filters, force viewport, hover tracking, and URL normalization, with priority defaults < reporter options < env overrides.
- Zero-dependency zip archival (`zlib` + CRC32) with `zip` and `zipPath` options: report directory is archived then removed only after a successful write; default archive path is `<outputDir>.zip`; archive paths inside the output directory are rejected.
- Shard merge support: `playwright-coverage-heatmaps merge` CLI and `readCoverageData` / `mergeCoverageInputs` / `generateMergedReport` APIs accepting JSON files, zip archives, or report directories; `package.json` now exposes a `playwright-coverage-heatmaps` bin and `./cli` export.
- Element metadata on interactions: tag, selector, id, label, test id, short text; session records include project/browser/worker/retry metadata.
- Standalone `examples/basic` now demonstrates `createTrackedTest` with a typed custom fixture, automatic `page` tracking, expected routes/unvisited reporting, and related config options.
- Tests covering config/env precedence, route filters/manifests, viewport fidelity, report/JSON export, zip roundtrip and failure safety, merge/CLI, reporter integration, and a nested Playwright run covering auto page/custom base test/popups/failures/filters/forced viewport/env/zip.
- README, DEVELOPMENT, and CHANGELOG documentation for existing-framework integration, new config/env options, JSON export, CI zip artifacts, and sharding merge.

### Changed
- Fixtures now respect each test's actual viewport by default instead of forcing the reporter viewport dimensions; set `forceViewport: true` to restore the 0.1.x behavior.
- `ReportGenerator.generate(pages, options?)` accepts expected routes options; reports remain self-contained `index.html` files and now expose JSON export data for merging/tooling.
- `HeatmapReporter` resolves config with env overrides, loads route manifests, merges expected routes, and archives/removes the report directory when zip is enabled.
- Merge CLI explicit `-o/--output` always determines the merged output directory even when output-dir env vars are set.

### Fixed
- `forceViewport: true` now also applies the configured viewport to popups and other tracked pages in the same context, not just the primary page.
- Prevented loss of the last interactions at test teardown by awaiting browser-side binding promises before collecting session data.
- Bounded pending-binding waits during fixture teardown so a back/forward-cache restore cannot hang test teardown.
- Fixed popup interaction capture when a popup opens directly at a URL (instrumentation now guards per document and re-installs on navigation commit/load).
- Failed zip archival no longer deletes the report directory.

## [0.1.1] - 2026-12-17

### Added
- Standalone sample project in `examples/basic` with its own local app, server, Playwright config, package, and tests importing the public `playwright-coverage-heatmaps` / `playwright-coverage-heatmaps/reporter` entry points. Run it from the root with `npm run test:example`.
- Multi-screen `demo/` project that installs `playwright-coverage-heatmaps` from npm and covers 7 screens (Home, Dashboard, Projects, Tasks, Analytics, Workspace, Billing) with forms, filters, redirects, back/forward navigation, query-string grouping, and SPA hash routes. Run it with `npm run test:demo`.
- Publish-ready package metadata: typed exports for `.`, `./reporter`, and `./fixtures`, `LICENSE` (MIT), repository/homepage/bugs links, author, and Node >=18 engine.
- `prepack` build and `prepublishOnly` test lifecycle scripts so packed/published tarballs always contain a fresh `dist/` and pass tests.

### Fixed
- Heatmap report images no longer collapse to the SVG default size; the active heatmap now fills the available report width up to 1440px, with larger timeline thumbnails for easier page identification.
- Track all navigations (link clicks, redirects, back/forward, form submits, SPA history/hash routes) instead of only wrapping `page.goto()`.
- Persist interactions through exposed Node bindings so they survive navigation/unload and are attributed to the actual document URL.
- Propagate reporter config to worker fixtures through `PLAYWRIGHT_HEATMAP_CONFIG`; apply viewport, JPEG quality, element filtering, hover, radius, opacity, and URL normalization consistently.
- Rewrote heatmap generation in pixel space with localized Gaussian hotspots, hover weighting, visibility threshold, and per-cell interaction counts.
- Canonicalize directory index URLs (`/index.html` → `/`) and keep hash-router routes distinct while stripping non-route fragments and query params.
- Aggregate visits in first-seen timestamp order with page titles and correct per-page screenshots.
- Include and clearly mark data from failed tests in the report.
- Deduplicate embedded SVG/screenshot data in the report (removed 3× duplication) and fix SVG/PNG export URL revocation timing.
- Replace live playwright.dev sample test with deterministic local tests; add framework tests for normalization, config propagation, heatmap localization, hover weighting, aggregation, failed marking, and report generation.
- Update example Playwright config to start `node tests/server.js`; fix `test:example` script and ensure `npm test` builds first.

### Changed
- Screenshots are now JPEG honoring `screenshotQuality` (default 80) instead of always PNG.
- `includeHoverEvents` now defaults to `false`; when enabled, hover interactions are weighted at 0.25 vs clicks/focus at 1.
- Report page entries are unique normalized URLs ordered by first visit, with actual page titles and failed-test badges.
- Temp data now uses `session-*.json` records; legacy interaction/screenshot records remain readable.

## [0.1.0] - 2026-06-22

### Added
- Initial release of Playwright Coverage Heatmaps plugin
- Automatic screenshot capture at each URL navigation
- Click, focus, and hover event tracking with coordinate recording
- Gaussian kernel-based heatmap generation with blue→green→red color scale
- Self-contained HTML report with timeline view and zoom capability
- Interactive heatmap visualization with hover effects
- Export functionality (SVG and PNG formats)
- Smart URL aggregation (groups multiple visits to same URL)
- Configurable settings (quality, radius, opacity, element filtering)
- Playwright Reporter integration for seamless test runs
- TypeScript fixtures for easy test integration
- Zero external dependencies (custom SVG rendering)

### Features
- 📸 Automatic page screenshots at each navigation
- 🔥 Interactive heatmap overlays showing interaction density
- 📊 Timeline-based report showing pages in test order
- 🎯 Multi-visit URL aggregation
- 💾 Export heatmaps as SVG or PNG
- ⚙️ Highly configurable via config file
- 🎨 Custom SVG rendering with no external libraries

### Known Limitations
- Desktop viewport only (1280x720 by default) in v1
- Synchronous event tracking only (no async interaction tracking)
- Report generation time scales with dataset size
