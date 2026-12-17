import * as fs from 'fs';
import * as path from 'path';
import { PageData } from './types';
import { HeatmapConfig } from './config';
import { HeatmapGenerator } from './heatmap';

interface ReportPageData {
  title: string;
  url: string;
  normalizedUrl: string;
  visitCount: number;
  failed: boolean;
  failedTests: string[];
  svg: string;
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

  generate(pages: PageData[]): void {
    const reportPages: ReportPageData[] = pages.map((page) => ({
      title: this.resolveTitle(page),
      url: page.url,
      normalizedUrl: page.normalizedUrl,
      visitCount: page.visitCount,
      failed: !!page.failed,
      failedTests: page.failedTests || [],
      svg: this.heatmapGenerator.generate(page),
    }));

    const html = this.buildHtml(reportPages);
    const reportPath = path.join(this.outputDir, 'index.html');
    fs.writeFileSync(reportPath, html);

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

  private buildHtml(pages: ReportPageData[]): string {
    const reportData = {
      viewportWidth: this.config.viewportWidth,
      viewportHeight: this.config.viewportHeight,
      pages,
    };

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

    @media (max-width: 768px) {
      .header h1 {
        font-size: 20px;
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
      const width = reportData.viewportWidth;
      const height = reportData.viewportHeight;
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

    if (pages.length > 0) {
      selectPage(0);
    }
  </script>
</body>
</html>`;
  }
}
