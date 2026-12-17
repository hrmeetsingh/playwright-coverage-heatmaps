# Orbit Demo — Multi-Screen Plugin Demo

A standalone Playwright project that automates a local multi-screen app ("Orbit") and generates a coverage heatmap report using **`playwright-coverage-heatmaps` installed from npm** — not the local source tree.

## Screens covered (7 unique pages)

| Screen | URL | What it demonstrates |
| --- | --- | --- |
| Home | `/` | CTA clicks, form focus, form submit + redirect |
| Dashboard | `/dashboard.html` | Link navigation, stat/bar/quick-action clicks |
| Projects | `/projects.html` | Query-string grouping (`/projects.html?view=active`), filters, create form |
| Tasks | `/tasks.html` | Tabs, board actions, list-view actions |
| Analytics | `/analytics.html` | Range tabs, metric cards, channel bars, export action |
| Workspace | `/#/workspace` | SPA route via `history.pushState` (hash-router screen) |
| Billing | `/#/workspace/billing` | Nested SPA hash route tracked as its own screen |

The suite also exercises redirects (`/welcome`, `/redirect/dashboard`), browser back/forward navigation, query-param normalization (`?utm_source=newsletter` grouped with home), page titles, visit counts, and localized heatmaps.

## Requirements

- Node.js 18+
- Chrome installed (the project uses Playwright's `channel: 'chrome'`). If you don't have Chrome, remove `use: { channel: 'chrome' }` from `projects` in `playwright.config.ts` and run `npx playwright install chromium`.

## Run

```bash
cd demo
npm install
npm test
open heatmap-report/index.html
```

`package.json` depends on the published package:

```json
"playwright-coverage-heatmaps": "^0.1.1"
```

No local `file:` dependency or symlink is used, so `npm install` pulls the plugin from the npm registry.

## Report

The tests write the self-contained report to `demo/heatmap-report/index.html`. It should list the 7 screens above in first-seen order with actual page titles, visit counts, screenshots, and heatmap overlays. Hover a hotspot in the report to see its interaction count, switch pages in the timeline, and use "Download SVG" / "Download PNG".

## Files

```
demo/
├── app/
│   ├── assets/styles.css  # Shared Orbit styles
│   ├── index.html         # Home + Workspace/Billing SPA views
│   ├── dashboard.html
│   ├── projects.html
│   ├── tasks.html
│   ├── analytics.html
│   └── server.js          # Static server + redirects on port 3200
├── tests/
│   └── coverage-demo.spec.ts
├── playwright.config.ts   # Reporter from npm package + webServer
└── package.json
```
