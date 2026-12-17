import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { normalizeUrl } from '../src/utils';
import { HeatmapGenerator } from '../src/heatmap';
import { PageTracker } from '../src/page-tracker';
import { ReportGenerator } from '../src/report-generator';
import { resolveConfig, HEATMAP_CONFIG_ENV } from '../src/config';
import { PageData } from '../src/types';

test.describe('Framework behavior', () => {
  test('normalizes URLs while preserving hash routes', () => {
    expect(normalizeUrl('http://localhost:3000/page?x=1#section', true)).toBe(
      'http://localhost:3000/page'
    );
    expect(normalizeUrl('http://localhost:3000/page?x=1', false)).toBe(
      'http://localhost:3000/page?x=1'
    );
    expect(normalizeUrl('http://localhost:3000/#/dashboard')).toBe(
      'http://localhost:3000/#/dashboard'
    );
    expect(normalizeUrl('http://localhost:3000/#/settings?tab=1')).toBe(
      'http://localhost:3000/#/settings'
    );
    expect(normalizeUrl('http://localhost:3000/#!/settings')).toBe(
      'http://localhost:3000/#!/settings'
    );
    expect(normalizeUrl('http://localhost:3000/index.html')).toBe(
      'http://localhost:3000/'
    );
    expect(normalizeUrl('http://localhost:3000/app/index.html?x=1')).toBe(
      'http://localhost:3000/app/'
    );
    expect(normalizeUrl('/relative/path')).toBe('/relative/path');
  });

  test('reporter options reach fixtures through the environment config channel', () => {
    const raw = process.env[HEATMAP_CONFIG_ENV];
    expect(raw).toBeTruthy();
    const config = JSON.parse(raw as string);
    expect(config.viewportWidth).toBe(1024);
    expect(config.viewportHeight).toBe(768);
    expect(config.screenshotQuality).toBe(70);
    expect(config.heatmapRadius).toBe(24);
    expect(config.heatmapOpacity).toBe(0.5);
    expect(config.includeHoverEvents).toBe(false);
    expect(config.elementFilter).toEqual([]);
  });

  test('heatmap stays localized and carries interaction counts', () => {
    const generator = new HeatmapGenerator(
      resolveConfig({ viewportWidth: 1024, viewportHeight: 768, heatmapRadius: 30 })
    );
    const pageData: PageData = {
      url: 'http://localhost:3000/',
      normalizedUrl: 'http://localhost:3000/',
      screenshots: [''],
      interactions: [{ x: 512, y: 384, type: 'click', timestamp: 1 }],
      visitCount: 1,
      firstSeenAt: 1,
    };

    const overlay = generator.generateOverlaySvg(pageData);
    const circles = overlay.match(/<circle /g) || [];
    expect(circles.length).toBeGreaterThan(20);
    expect(circles.length).toBeLessThan(900);
    expect(overlay).toContain('data-count="1"');

    const coords = Array.from(
      overlay.matchAll(/cx="([\d.]+)" cy="([\d.]+)"/g)
    ).map((match) => ({ x: Number(match[1]), y: Number(match[2]) }));
    expect(coords.length).toBeGreaterThan(0);
    expect(coords.every((point) => Math.hypot(point.x - 512, point.y - 384) < 100)).toBe(
      true
    );
  });

  test('hover interactions are weighted below clicks', () => {
    const generator = new HeatmapGenerator(
      resolveConfig({ viewportWidth: 1024, viewportHeight: 768, heatmapRadius: 30 })
    );
    const pageData: PageData = {
      url: 'http://localhost:3000/',
      normalizedUrl: 'http://localhost:3000/',
      screenshots: [''],
      interactions: [
        { x: 150, y: 150, type: 'click', timestamp: 1 },
        { x: 850, y: 600, type: 'hover', timestamp: 2 },
      ],
      visitCount: 1,
      firstSeenAt: 1,
    };

    const overlay = generator.generateOverlaySvg(pageData);
    const circles = Array.from(
      overlay.matchAll(
        /<circle cx="([\d.]+)" cy="([\d.]+)"[^>]*fill="rgba\((\d+),(\d+),(\d+),([\d.]+)\)"/g
      )
    ).map((match) => ({
      x: Number(match[1]),
      y: Number(match[2]),
      r: Number(match[3]),
    }));

    const nearClick = circles.filter((c) => Math.hypot(c.x - 150, c.y - 150) < 70);
    const nearHover = circles.filter((c) => Math.hypot(c.x - 850, c.y - 600) < 70);

    expect(nearClick.length).toBeGreaterThan(0);
    expect(nearHover.length).toBeGreaterThan(0);
    expect(Math.max(...nearClick.map((c) => c.r))).toBeGreaterThan(100);
    expect(Math.max(...nearHover.map((c) => c.r))).toBeLessThan(20);
  });

  test('aggregates visits in first-seen order and marks failed-test data', () => {
    const dir = fs.mkdtempSync(path.join(process.cwd(), '.tmp-tracker-test-'));
    try {
      const tracker = new PageTracker(dir, resolveConfig());
      const base = Date.now();

      tracker.saveSession({
        testName: 'A > home flow',
        status: 'passed',
        failed: false,
        visits: [
          {
            url: 'http://localhost:3000/',
            title: 'Home',
            timestamp: base,
            screenshot: 'HOME1',
            scrollX: 0,
            scrollY: 0,
            failed: false,
            testName: 'A > home flow',
            status: 'passed',
          },
          {
            url: 'http://localhost:3000/dashboard.html?tab=1',
            title: 'Dashboard',
            timestamp: base + 30,
            screenshot: 'DASH1',
            scrollX: 0,
            scrollY: 0,
            failed: false,
            testName: 'A > home flow',
            status: 'passed',
          },
        ],
        interactions: [
          {
            url: 'http://localhost:3000/',
            interaction: { x: 10, y: 20, type: 'click', timestamp: base + 5 },
            failed: false,
            testName: 'A > home flow',
          },
        ],
      });

      tracker.saveSession({
        testName: 'B > failing flow',
        status: 'failed',
        failed: true,
        visits: [
          {
            url: 'http://localhost:3000/',
            title: 'Home',
            timestamp: base + 50,
            screenshot: 'HOME2',
            scrollX: 0,
            scrollY: 0,
            failed: true,
            testName: 'B > failing flow',
            status: 'failed',
          },
        ],
        interactions: [
          {
            url: 'http://localhost:3000/#/settings',
            interaction: { x: 30, y: 40, type: 'click', timestamp: base + 60 },
            failed: true,
            testName: 'B > failing flow',
          },
        ],
      });

      const pages = tracker.aggregateData();
      expect(pages.map((p) => p.normalizedUrl)).toEqual([
        'http://localhost:3000/',
        'http://localhost:3000/dashboard.html',
        'http://localhost:3000/#/settings',
      ]);

      const home = pages[0];
      expect(home.title).toBe('Home');
      expect(home.visitCount).toBe(2);
      expect(home.screenshots).toEqual(['HOME1', 'HOME2']);
      expect(home.interactions).toHaveLength(1);
      expect(home.failed).toBe(true);
      expect(home.failedTests).toContain('B > failing flow');

      const dashboard = pages[1];
      expect(dashboard.title).toBe('Dashboard');
      expect(dashboard.visitCount).toBe(1);
      expect(dashboard.screenshots).toEqual(['DASH1']);

      const settings = pages[2];
      expect(settings.normalizedUrl).toBe('http://localhost:3000/#/settings');
      expect(settings.interactions).toHaveLength(1);
      expect(settings.failed).toBe(true);
      expect(settings.failedTests).toContain('B > failing flow');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('report embeds page data once and includes failed-test markers', () => {
    const dir = fs.mkdtempSync(path.join(process.cwd(), '.tmp-report-test-'));
    try {
      const generator = new ReportGenerator(
        dir,
        resolveConfig({ viewportWidth: 1024, viewportHeight: 768 })
      );
      generator.generate([
        {
          url: 'http://localhost:3000/',
          normalizedUrl: 'http://localhost:3000/',
          screenshots: [''],
          interactions: [{ x: 100, y: 100, type: 'click', timestamp: 1 }],
          visitCount: 2,
          firstSeenAt: 1,
          title: 'Sample App',
          failed: true,
          failedTests: ['B > failing flow'],
        },
      ]);

      const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
      const dataMatch = html.match(
        /<script id="heatmap-report-data" type="application\/json">([\s\S]*?)<\/script>/
      );
      expect(dataMatch).toBeTruthy();
      const data = JSON.parse(dataMatch![1]);
      expect(data.pages).toHaveLength(1);
      expect(data.pages[0].title).toBe('Sample App');
      expect(data.pages[0].visitCount).toBe(2);
      expect(data.pages[0].failed).toBe(true);
      expect(data.pages[0].failedTests).toEqual(['B > failing flow']);
      expect(html.split('data:image/jpeg;base64,').length - 1).toBe(1);
      expect(data.pages[0].svg).toContain('data-count="1"');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
