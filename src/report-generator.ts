import * as fs from 'fs';
import * as path from 'path';
import {
  CoverageExportData,
  CoverageSummary,
  ElementInteractionSummary,
  Interaction,
  PageData,
  RouteSummary,
} from './types';
import { HeatmapConfig } from './config';
import { HeatmapGenerator } from './heatmap';
import { findUnvisitedRoutes, getRouteKey } from './routes';

interface ReportPageData {
  title: string;
  url: string;
  normalizedUrl: string;
  route: string;
  visitCount: number;
  failed: boolean;
  failedTests: string[];
  viewportWidth: number;
  viewportHeight: number;
  clickCount: number;
  focusCount: number;
  hoverCount: number;
  interactionCount: number;
  elements: ElementInteractionSummary[];
  svg: string;
}

export interface ReportGenerateOptions {
  expectedRoutes?: string[];
  generatedAt?: string;
}

function describeInteraction(interaction: Interaction): string {
  const label =
    interaction.elementLabel ||
    interaction.elementText ||
    (interaction.elementId ? `#${interaction.elementId}` : '') ||
    interaction.elementTestId ||
    interaction.elementTag ||
    'Unknown';
  const trimmed = String(label).replace(/\s+/g, ' ').trim();
  return trimmed.length > 60 ? `${trimmed.slice(0, 57)}...` : trimmed || 'Unknown';
}

function summarizeElements(interactions: Interaction[]): ElementInteractionSummary[] {
  const map = new Map<string, ElementInteractionSummary>();
  for (const interaction of interactions) {
    const label = describeInteraction(interaction);
    const key = `${interaction.type}:${label}`;
    const existing = map.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      map.set(key, { type: interaction.type, label, count: 1 });
    }
  }
  return Array.from(map.values()).sort((a, b) => {
    if (b.count !== a.count) {
      return b.count - a.count;
    }
    return a.label.localeCompare(b.label);
  });
}

function countByType(interactions: Interaction[]): {
  clickCount: number;
  focusCount: number;
  hoverCount: number;
} {
  let clickCount = 0;
  let focusCount = 0;
  let hoverCount = 0;
  for (const interaction of interactions) {
    if (interaction.type === 'click') {
      clickCount++;
    } else if (interaction.type === 'focus') {
      focusCount++;
    } else if (interaction.type === 'hover') {
      hoverCount++;
    }
  }
  return { clickCount, focusCount, hoverCount };
}

export class ReportGenerator {
  private config: HeatmapConfig;
  private heatmapGenerator: HeatmapGenerator;
  private outputDir: string;

  constructor(outputDir: string, config: HeatmapConfig) {
    this.outputDir = outputDir;
    this.config = config;
    this.heatmapGenerator = new HeatmapGenerator(config);

    if (!fs.existsSync(this.outputDir)) {
      fs.mkdirSync(this.outputDir, { recursive: true });
    }
  }

  generate(pages: PageData[], options: ReportGenerateOptions = {}): void {
    const generatedAt = options.generatedAt || new Date().toISOString();
    const expectedRoutes = Array.from(
      new Set(
        (options.expectedRoutes ?? this.config.expectedRoutes ?? [])
          .map((route) => String(route || '').trim())
          .filter(Boolean)
      )
    );
    const unvisitedRoutes = findUnvisitedRoutes(pages, expectedRoutes);

    const pageElements = pages.map((page) => summarizeElements(page.interactions));
    const globalElementMap = new Map<string, ElementInteractionSummary>();
    for (const elements of pageElements) {
      for (const element of elements) {
        const key = `${element.type}:${element.label}`;
        const existing = globalElementMap.get(key);
        if (existing) {
          existing.count += element.count;
        } else {
          globalElementMap.set(key, { ...element });
        }
      }
    }
    const topElements = Array.from(globalElementMap.values())
      .sort((a, b) => {
        if (b.count !== a.count) {
          return b.count - a.count;
        }
        return a.label.localeCompare(b.label);
      })
      .slice(0, 12);

    const reportPages: ReportPageData[] = pages.map((page, index) => {
      const counts = countByType(page.interactions);
      return {
        title: this.resolveTitle(page),
        url: page.url,
        normalizedUrl: page.normalizedUrl,
        route: getRouteKey(page.normalizedUrl || page.url),
        visitCount: page.visitCount,
        failed: !!page.failed,
        failedTests: page.failedTests || [],
        viewportWidth: page.viewportWidth || this.config.viewportWidth,
        viewportHeight: page.viewportHeight || this.config.viewportHeight,
        clickCount: counts.clickCount,
        focusCount: counts.focusCount,
        hoverCount: counts.hoverCount,
        interactionCount: counts.clickCount + counts.focusCount + counts.hoverCount,
        elements: pageElements[index].slice(0, 10),
        svg: this.heatmapGenerator.generate(page),
      };
    });

    const clickCount = reportPages.reduce((sum, page) => sum + page.clickCount, 0);
    const focusCount = reportPages.reduce((sum, page) => sum + page.focusCount, 0);
    const hoverCount = reportPages.reduce((sum, page) => sum + page.hoverCount, 0);
    const summary: CoverageSummary = {
      pagesVisited: reportPages.length,
      totalVisits: reportPages.reduce((sum, page) => sum + page.visitCount, 0),
      totalInteractions: clickCount + focusCount + hoverCount,
      clickCount,
      focusCount,
      hoverCount,
      failedPages: reportPages.filter((page) => page.failed).length,
      expectedRoutes: expectedRoutes.length,
      coveredExpectedRoutes: expectedRoutes.length - unvisitedRoutes.length,
      unvisitedRoutes: unvisitedRoutes.length,
    };

    const visitedRoutes: RouteSummary[] = reportPages.map((page) => ({
      route: page.route,
      url: page.url,
      normalizedUrl: page.normalizedUrl,
      title: page.title,
      visitCount: page.visitCount,
      clickCount: page.clickCount,
      focusCount: page.focusCount,
      hoverCount: page.hoverCount,
      interactionCount: page.interactionCount,
      failed: page.failed,
      failedTests: page.failedTests,
    }));

    const reportData = {
      viewportWidth: this.config.viewportWidth,
      viewportHeight: this.config.viewportHeight,
      generatedAt,
      summary,
      expectedRoutes,
      unvisitedRoutes,
      topElements,
      pages: reportPages,
    };

    const exportData: CoverageExportData = {
      version: 1,
      generatedAt,
      summary,
      expectedRoutes,
      unvisitedRoutes,
      visitedRoutes,
      topElements,
      pages: pages.map((page) => ({
        ...page,
        screenshots: [...(page.screenshots || [])],
        interactions: [...(page.interactions || [])],
        failedTests: [...(page.failedTests || [])],
      })),
    };

    const html = this.buildHtml(reportData);

    const reportPath = path.join(this.outputDir, 'index.html');
    fs.writeFileSync(reportPath, html);
    fs.writeFileSync(
      path.join(this.outputDir, 'coverage-data.json'),
      JSON.stringify(exportData, null, 2)
    );

    console.log(`Coverage report generated: ${reportPath}`);
  }

  private resolveTitle(page: PageData): string {
    if (page.title && page.title.trim() && page.title !== page.url) {
      return page.title.trim();
    }
    return this.extractTitle(page.url);
  }

  private extractTitle(url: string): string {
    try {
      const urlObj = new URL(url);
      const lastSegment = urlObj.pathname.split('/').filter(Boolean).pop();
      if (!lastSegment) {
        return urlObj.hostname;
      }
      if (urlObj.hash && /^#!?\//.test(urlObj.hash)) {
        return `${urlObj.hostname}${urlObj.pathname}${urlObj.hash}`;
      }
      return lastSegment;
    } catch {
      return url;
    }
  }

  private buildHtml(reportData: any): string {
    const serialized = JSON.stringify(reportData)
      .replace(/</g, '\\u003c')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Playwright Coverage Heatmap Report</title>
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }

    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif;
      background: #f5f5f5;
      color: #333;
    }

    .header {
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      color: white;
      padding: 20px;
      text-align: center;
      box-shadow: 0 2px 8px rgba(0,0,0,0.1);
      position: relative;
    }

    .header h1 {
      margin: 0;
      font-size: 28px;
    }

    .header p {
      margin-top: 5px;
      opacity: 0.9;
      font-size: 14px;
    }

    .header-link {
      position: absolute;
      right: 20px;
      bottom: 16px;
      padding: 7px 12px;
      border-radius: 6px;
      background: rgba(255,255,255,0.16);
      color: #fff;
      font-size: 12px;
      font-weight: 600;
      text-decoration: none;
    }

    .header-link:hover {
      background: rgba(255,255,255,0.28);
    }

    .coverage-summary {
      background: white;
      border-bottom: 1px solid #e0e0e0;
      padding: 16px 20px;
    }

    .summary-cards {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(145px, 1fr));
      gap: 10px;
    }

    .summary-card {
      border: 1px solid #e5e7eb;
      border-radius: 8px;
      background: #fafafa;
      padding: 10px 12px;
    }

    .summary-card strong {
      display: block;
      font-size: 20px;
      line-height: 1.1;
      color: #4f46e5;
    }

    .summary-card span {
      display: block;
      margin-top: 3px;
      color: #6b7280;
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }

    .summary-card small {
      display: block;
      margin-top: 3px;
      color: #9ca3af;
      font-size: 11px;
    }

    .coverage-details {
      margin-top: 12px;
    }

    .coverage-details > summary {
      cursor: pointer;
      font-size: 13px;
      font-weight: 600;
      color: #374151;
      user-select: none;
    }

    .summary-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr) minmax(0, 1fr);
      gap: 16px;
      margin-top: 10px;
      max-height: 260px;
      overflow: auto;
    }

    .summary-section h3 {
      margin: 0 0 8px;
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #6b7280;
    }

    .summary-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
    }

    .summary-table th,
    .summary-table td {
      padding: 6px 8px;
      border-bottom: 1px solid #eef0f4;
      text-align: left;
      white-space: nowrap;
    }

    .summary-table th {
      color: #6b7280;
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      background: #f9fafb;
    }

    .summary-table tbody tr {
      cursor: pointer;
    }

    .summary-table tbody tr:hover {
      background: #eef2ff;
    }

    .summary-section ul {
      list-style: none;
      font-size: 12px;
    }

    .summary-section li {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      padding: 4px 0;
      border-bottom: 1px solid #eef0f4;
    }

    .summary-section li:last-child {
      border-bottom: none;
    }

    .summary-empty {
      color: #6b7280;
      font-size: 12px;
    }

    .route-code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 11px;
      background: #f3f4f6;
      border-radius: 4px;
      padding: 1px 5px;
      overflow-wrap: anywhere;
    }

    .summary-count {
      color: #6b7280;
      font-weight: 600;
    }

    .timeline {
      background: white;
      border-bottom: 1px solid #e0e0e0;
      overflow-x: auto;
      overflow-y: hidden;
      padding: 20px;
      display: flex;
      gap: 15px;
    }

    .timeline-item {
      flex-shrink: 0;
      cursor: pointer;
      border: 2px solid #e0e0e0;
      border-radius: 8px;
      overflow: hidden;
      transition: all 0.3s ease;
      background: white;
    }

    .timeline-item:hover {
      border-color: #667eea;
      box-shadow: 0 4px 12px rgba(0,0,0,0.1);
      transform: translateY(-2px);
    }

    .timeline-item.active {
      border-color: #667eea;
      box-shadow: 0 4px 12px rgba(102, 126, 234, 0.4);
    }

    .thumbnail {
      width: 260px;
      height: 170px;
      overflow: hidden;
      background: #f9f9f9;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .thumbnail svg {
      width: 100%;
      height: 100%;
      object-fit: contain;
      pointer-events: none;
    }

    .label {
      padding: 8px 10px 2px;
      font-size: 12px;
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      color: #333;
    }

    .visit-count {
      padding: 0 10px 8px;
      font-size: 11px;
      color: #999;
    }

    .badge {
      display: inline-block;
      padding: 2px 7px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.02em;
      vertical-align: middle;
      margin-left: 6px;
    }

    .badge-failed {
      background: #fee2e2;
      color: #b91c1c;
      border: 1px solid #fecaca;
    }

    .timeline-item .badge {
      margin: 0 10px 8px;
    }

    .main {
      display: flex;
      height: calc(100vh - 180px);
    }

    .heatmap-view {
      width: 100%;
      display: flex;
      flex-direction: column;
      background: white;
    }

    .heatmap-header {
      padding: 20px;
      border-bottom: 1px solid #e0e0e0;
      display: flex;
      align-items: center;
      gap: 20px;
    }

    .heatmap-header h2 {
      flex: 1;
      font-size: 18px;
      margin: 0;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .heatmap-url {
      font-size: 12px;
      color: #777;
      font-weight: 400;
      margin-top: 4px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .heatmap-actions {
      display: flex;
      gap: 10px;
    }

    .btn-back, .btn-export {
      padding: 8px 16px;
      border: none;
      border-radius: 4px;
      cursor: pointer;
      font-size: 14px;
      font-weight: 500;
      transition: all 0.2s ease;
    }

    .btn-back {
      background: #f0f0f0;
      color: #333;
      display: none;
    }

    .btn-export {
      background: #667eea;
      color: white;
    }

    .btn-export:hover {
      background: #5568d3;
    }

    .heatmap-container {
      flex: 1;
      overflow: auto;
      display: flex;
      padding: 16px;
      background: #fafafa;
    }

    .heatmap-content {
      width: 100%;
      max-width: 1440px;
      margin: auto;
      background: white;
      border-radius: 8px;
      box-shadow: 0 4px 12px rgba(0,0,0,0.1);
      position: relative;
    }

    .heatmap-content svg {
      width: 100%;
      height: auto;
      display: block;
      border-radius: 8px;
    }

    .heatmap-content svg circle {
      pointer-events: all;
      cursor: crosshair;
    }

    .tooltip {
      position: fixed;
      display: none;
      z-index: 9999;
      background: rgba(17, 24, 39, 0.94);
      color: #fff;
      padding: 6px 10px;
      border-radius: 6px;
      font-size: 12px;
      pointer-events: none;
      white-space: nowrap;
      box-shadow: 0 4px 14px rgba(0,0,0,0.25);
    }

    @media (max-width: 900px) {
      .summary-grid {
        grid-template-columns: 1fr;
        max-height: 320px;
      }
    }

    @media (max-width: 768px) {
      .header {
        padding-bottom: 54px;
      }

      .header h1 {
        font-size: 20px;
      }

      .header-link {
        left: 20px;
        right: 20px;
        bottom: 12px;
        text-align: center;
      }

      .timeline {
        padding: 10px;
        gap: 10px;
      }

      .thumbnail {
        width: 180px;
        height: 120px;
      }

      .heatmap-container {
        padding: 10px;
      }

      .heatmap-header {
        flex-direction: column;
        align-items: flex-start;
        gap: 10px;
      }

      .heatmap-actions {
        width: 100%;
      }

      .btn-export {
        flex: 1;
      }
    }
  </style>
</head>
<body>
  <div class="header">
    <h1>Playwright Coverage Heatmap Report</h1>
    <p>Interactive visualization of test automation coverage across pages</p>
    <a class="header-link" href="coverage-data.json" download>Download JSON data</a>
  </div>

  <div class="coverage-summary" id="coverage-summary">
    <div class="summary-cards" id="summary-cards"></div>
    <details class="coverage-details" open>
      <summary>Coverage details</summary>
      <div class="summary-grid">
        <section class="summary-section">
          <h3>Visited routes</h3>
          <div style="overflow-x:auto;">
            <table class="summary-table">
              <thead>
                <tr><th>Page</th><th>Route</th><th>Visits</th><th>Clicks</th><th>Focus</th><th>Status</th></tr>
              </thead>
              <tbody id="visited-routes-body"></tbody>
            </table>
          </div>
        </section>
        <section class="summary-section">
          <h3>Unvisited routes</h3>
          <div id="unvisited-routes"></div>
        </section>
        <section class="summary-section">
          <h3>Interaction summary</h3>
          <div id="interaction-summary"></div>
        </section>
      </div>
    </details>
  </div>

  <div class="timeline" id="timeline"></div>

  <div class="main" id="main"></div>

  <div class="tooltip" id="tooltip"></div>

  <script id="heatmap-report-data" type="application/json">${serialized}</script>
  <script>
    const reportData = JSON.parse(document.getElementById('heatmap-report-data').textContent);
    const pages = reportData.pages || [];
    let currentIndex = 0;

    const timelineEl = document.getElementById('timeline');
    const mainEl = document.getElementById('main');
    const tooltipEl = document.getElementById('tooltip');

    function createBadge(text) {
      const span = document.createElement('span');
      span.className = 'badge badge-failed';
      span.textContent = text;
      return span;
    }

    function appendSummaryCard(container, value, label, detail) {
      const card = document.createElement('div');
      card.className = 'summary-card';
      const strong = document.createElement('strong');
      strong.textContent = String(value);
      const span = document.createElement('span');
      span.textContent = label;
      card.appendChild(strong);
      card.appendChild(span);
      if (detail) {
        const small = document.createElement('small');
        small.textContent = detail;
        card.appendChild(small);
      }
      container.appendChild(card);
    }

    function renderCoverageSummary() {
      const summary = reportData.summary || {};
      const summaryCards = document.getElementById('summary-cards');
      if (summaryCards) {
        summaryCards.innerHTML = '';
        appendSummaryCard(summaryCards, summary.pagesVisited || pages.length, 'Pages visited');
        appendSummaryCard(summaryCards, summary.totalVisits || 0, 'Total visits');
        appendSummaryCard(
          summaryCards,
          summary.totalInteractions || 0,
          'Interactions',
          (summary.clickCount || 0) + ' clicks · ' + (summary.focusCount || 0) + ' focus'
        );
        appendSummaryCard(summaryCards, summary.failedPages || 0, 'Failed pages');
        if (summary.expectedRoutes > 0) {
          appendSummaryCard(
            summaryCards,
            (summary.coveredExpectedRoutes || 0) + ' / ' + summary.expectedRoutes,
            'Expected routes covered'
          );
          appendSummaryCard(summaryCards, summary.unvisitedRoutes || 0, 'Unvisited routes');
        } else {
          appendSummaryCard(summaryCards, pages.length, 'Visited routes');
        }
      }

      const bodies = document.getElementById('visited-routes-body');
      if (bodies) {
        bodies.innerHTML = '';
        pages.forEach((item, idx) => {
          const row = document.createElement('tr');
          const cells = [
            item.title,
            item.route,
            String(item.visitCount),
            String(item.clickCount || 0),
            String(item.focusCount || 0),
            item.failed ? 'Failed' : 'Passed',
          ];
          cells.forEach((value, cellIndex) => {
            const cell = document.createElement('td');
            if (cellIndex === 1) {
              const code = document.createElement('span');
              code.className = 'route-code';
              code.textContent = value;
              cell.appendChild(code);
            } else {
              cell.textContent = value;
            }
            row.appendChild(cell);
          });
          row.addEventListener('click', () => selectPage(idx));
          bodies.appendChild(row);
        });
      }

      const unvisitedEl = document.getElementById('unvisited-routes');
      if (unvisitedEl) {
        unvisitedEl.innerHTML = '';
        const expectedRoutes = reportData.expectedRoutes || [];
        const unvisitedRoutes = reportData.unvisitedRoutes || [];
        if (expectedRoutes.length === 0) {
          const p = document.createElement('p');
          p.className = 'summary-empty';
          p.textContent = 'No expected routes configured. Use expectedRoutes or routeManifest to track coverage gaps.';
          unvisitedEl.appendChild(p);
        } else if (unvisitedRoutes.length === 0) {
          const p = document.createElement('p');
          p.className = 'summary-empty';
          p.textContent = 'All expected routes were visited.';
          unvisitedEl.appendChild(p);
        } else {
          const list = document.createElement('ul');
          unvisitedRoutes.forEach((route) => {
            const li = document.createElement('li');
            const code = document.createElement('span');
            code.className = 'route-code';
            code.textContent = route;
            li.appendChild(code);
            list.appendChild(li);
          });
          unvisitedEl.appendChild(list);
        }
      }

      const interactionEl = document.getElementById('interaction-summary');
      if (interactionEl) {
        interactionEl.innerHTML = '';
        const overview = document.createElement('ul');
        [
          ['Clicks', summary.clickCount || 0],
          ['Focus events', summary.focusCount || 0],
          ['Hover events', summary.hoverCount || 0],
        ].forEach(([label, count]) => {
          const li = document.createElement('li');
          const span = document.createElement('span');
          span.textContent = String(label);
          const value = document.createElement('span');
          value.className = 'summary-count';
          value.textContent = String(count);
          li.appendChild(span);
          li.appendChild(value);
          overview.appendChild(li);
        });
        interactionEl.appendChild(overview);

        const topElements = reportData.topElements || [];
        if (topElements.length > 0) {
          const heading = document.createElement('h3');
          heading.style.marginTop = '10px';
          heading.textContent = 'Top controls';
          interactionEl.appendChild(heading);
          const list = document.createElement('ul');
          topElements.slice(0, 6).forEach((element) => {
            const li = document.createElement('li');
            const span = document.createElement('span');
            span.textContent = element.label;
            span.title = element.type + ': ' + element.label;
            const value = document.createElement('span');
            value.className = 'summary-count';
            value.textContent = element.type + ' × ' + element.count;
            li.appendChild(span);
            li.appendChild(value);
            list.appendChild(li);
          });
          interactionEl.appendChild(list);
        }
      }
    }

    pages.forEach((item, idx) => {
      const timelineItem = document.createElement('div');
      timelineItem.className = 'timeline-item';
      timelineItem.dataset.index = String(idx);
      timelineItem.addEventListener('click', () => selectPage(idx));

      const thumbnail = document.createElement('div');
      thumbnail.className = 'thumbnail';
      thumbnail.innerHTML = item.svg;

      const label = document.createElement('div');
      label.className = 'label';
      label.textContent = item.title;
      label.title = item.url;

      const visitCount = document.createElement('div');
      visitCount.className = 'visit-count';
      visitCount.textContent = item.visitCount + (item.visitCount === 1 ? ' visit' : ' visits');

      timelineItem.appendChild(thumbnail);
      timelineItem.appendChild(label);
      timelineItem.appendChild(visitCount);
      if (item.failed) {
        const badge = createBadge('failed test data');
        if (item.failedTests && item.failedTests.length) {
          badge.title = item.failedTests.join(', ');
        }
        timelineItem.appendChild(badge);
      }
      timelineEl.appendChild(timelineItem);

      const view = document.createElement('div');
      view.className = 'heatmap-view';
      view.id = 'view-' + idx;
      view.style.display = idx === 0 ? 'flex' : 'none';

      const header = document.createElement('div');
      header.className = 'heatmap-header';

      const titleWrap = document.createElement('div');
      titleWrap.style.flex = '1';
      titleWrap.style.minWidth = '0';

      const heading = document.createElement('h2');
      heading.textContent = item.title;
      titleWrap.appendChild(heading);
      if (item.failed) {
        const badge = createBadge('includes failed test data');
        if (item.failedTests && item.failedTests.length) {
          badge.title = item.failedTests.join(', ');
        }
        heading.appendChild(badge);
      }

      const urlDiv = document.createElement('div');
      urlDiv.className = 'heatmap-url';
      urlDiv.textContent = item.url;
      titleWrap.appendChild(urlDiv);
      header.appendChild(titleWrap);

      const actions = document.createElement('div');
      actions.className = 'heatmap-actions';

      const svgBtn = document.createElement('button');
      svgBtn.className = 'btn-export';
      svgBtn.textContent = 'Download SVG';
      svgBtn.addEventListener('click', () => exportSvg(idx));

      const pngBtn = document.createElement('button');
      pngBtn.className = 'btn-export';
      pngBtn.textContent = 'Download PNG';
      pngBtn.addEventListener('click', () => exportPng(idx));

      actions.appendChild(svgBtn);
      actions.appendChild(pngBtn);
      header.appendChild(actions);

      const container = document.createElement('div');
      container.className = 'heatmap-container';

      const content = document.createElement('div');
      content.className = 'heatmap-content';
      content.id = 'heatmap-' + idx;
      content.innerHTML = item.svg;

      container.appendChild(content);
      view.appendChild(header);
      view.appendChild(container);
      mainEl.appendChild(view);
    });

    function selectPage(index) {
      const items = document.querySelectorAll('.timeline-item');
      items.forEach((item, i) => {
        item.classList.toggle('active', i === index);
      });

      const views = document.querySelectorAll('.heatmap-view');
      views.forEach((view, i) => {
        view.style.display = i === index ? 'flex' : 'none';
      });

      currentIndex = index;
      const activeItem = document.querySelectorAll('.timeline-item')[index];
      if (activeItem) {
        document.getElementById('timeline').scrollLeft = activeItem.offsetLeft - 20;
      }
      hideTooltip();
    }

    function showTooltip(event, count) {
      tooltipEl.textContent = count + (count === 1 ? ' interaction' : ' interactions');
      tooltipEl.style.display = 'block';
      const left = Math.min(window.innerWidth - tooltipEl.offsetWidth - 10, event.clientX + 14);
      const top = Math.min(window.innerHeight - tooltipEl.offsetHeight - 10, event.clientY + 14);
      tooltipEl.style.left = Math.max(8, left) + 'px';
      tooltipEl.style.top = Math.max(8, top) + 'px';
    }

    function hideTooltip() {
      tooltipEl.style.display = 'none';
    }

    mainEl.addEventListener('mousemove', (event) => {
      const target = event.target;
      if (target && target.tagName && target.tagName.toLowerCase() === 'circle') {
        const count = parseInt(target.getAttribute('data-count') || '0', 10);
        if (count > 0) {
          showTooltip(event, count);
          return;
        }
      }
      hideTooltip();
    });

    mainEl.addEventListener('mouseleave', hideTooltip);

    function downloadBlob(blob, filename) {
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function exportSvg(index) {
      const item = pages[index];
      if (!item) return;
      downloadBlob(new Blob([item.svg], { type: 'image/svg+xml' }), 'heatmap-' + (index + 1) + '.svg');
    }

    function exportPng(index) {
      const item = pages[index];
      if (!item) return;
      const width = item.viewportWidth || reportData.viewportWidth;
      const height = item.viewportHeight || reportData.viewportHeight;
      const sizedSvg = item.svg.replace(
        '<svg ',
        '<svg width="' + width + '" height="' + height + '" '
      );
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = width * 2;
        canvas.height = height * 2;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.scale(2, 2);
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob((blob) => {
          if (blob) {
            downloadBlob(blob, 'heatmap-' + (index + 1) + '.png');
          }
        }, 'image/png');
      };
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(sizedSvg);
    }

    renderCoverageSummary();

    if (pages.length > 0) {
      selectPage(0);
    }
  </script>
</body>
</html>`;
  }
}
