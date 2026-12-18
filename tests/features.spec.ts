import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { spawnSync } from 'child_process';
import {
  DEFAULT_CONFIG,
  DOCUMENTED_ENV_VARS,
  HEATMAP_CONFIG_ENV,
  getEnvConfigOverrides,
  resolveConfig,
  resolveConfigWithEnv,
} from '../src/config';
import {
  findUnvisitedRoutes,
  getRouteKey,
  isUrlAllowed,
  loadRouteManifest,
  matchesGlob,
  matchesRoutePattern,
} from '../src/routes';
import { HeatmapGenerator } from '../src/heatmap';
import { ReportGenerator } from '../src/report-generator';
import { PageTracker } from '../src/page-tracker';
import { PageData, SessionRecord } from '../src/types';
import { HeatmapReporter } from '../src/reporter';
import {
  archiveReportDirectory,
  readZipEntries,
  zipDirectory,
} from '../src/zip';
import {
  generateMergedReport,
  mergeCoverageInputs,
  readCoverageData,
} from '../src/merge';
import { runCli } from '../src/cli';

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(process.cwd(), `.tmp-${prefix}-`));
}

function withPatchedEnv<T>(
  overrides: Record<string, string | undefined>,
  fn: () => T
): T {
  const previous = new Map<string, string | undefined>();
  for (const key of Object.keys(overrides)) {
    previous.set(key, process.env[key]);
    const value = overrides[key];
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
  try {
    return fn();
  } finally {
    for (const [key, value] of previous.entries()) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }
}

function makePage(overrides: Partial<PageData>): PageData {
  return {
    url: 'http://localhost:3000/',
    normalizedUrl: 'http://localhost:3000/',
    screenshots: [''],
    interactions: [],
    visitCount: 1,
    firstSeenAt: 1,
    ...overrides,
  };
}

function makeSession(overrides: Partial<SessionRecord> = {}): SessionRecord {
  const base = Date.now();
  return {
    testName: 'coverage.spec.ts > home flow',
    status: 'passed',
    failed: false,
    visits: [
      {
        url: 'http://localhost:3000/',
        title: 'Sample App',
        timestamp: base,
        screenshot: 'BASE64_SCREENSHOT',
        scrollX: 0,
        scrollY: 0,
        failed: false,
        testName: 'coverage.spec.ts > home flow',
        status: 'passed',
        viewportWidth: 800,
        viewportHeight: 600,
      },
    ],
    interactions: [
      {
        url: 'http://localhost:3000/',
        interaction: {
          x: 120,
          y: 80,
          type: 'click',
          timestamp: base + 5,
          viewportWidth: 800,
          viewportHeight: 600,
          elementText: 'Learn More',
        },
        failed: false,
        testName: 'coverage.spec.ts > home flow',
      },
    ],
    ...overrides,
  };
}

test.describe('Config and environment overrides', () => {
  test('applies defaults, options, and env overrides in priority order', () => {
    const defaults = resolveConfig();
    expect(defaults).toEqual(DEFAULT_CONFIG);
    expect(defaults.forceViewport).toBe(false);
    expect(defaults.zip).toBe(false);
    expect(defaults.includeUrls).toEqual([]);
    expect(defaults.excludeUrls).toEqual([]);
    expect(defaults.expectedRoutes).toEqual([]);
    expect(defaults.routeManifest).toBe('');

    const fromOptions = resolveConfig({
      viewportWidth: 800,
      includeUrls: ['/app/*'],
      expectedRoutes: ['/home'],
    });
    expect(fromOptions.viewportWidth).toBe(800);
    expect(fromOptions.includeUrls).toEqual(['/app/*']);
    expect(fromOptions.expectedRoutes).toEqual(['/home']);

    const env: NodeJS.ProcessEnv = {
      [DOCUMENTED_ENV_VARS.outputDir]: './env-report',
      [DOCUMENTED_ENV_VARS.zip]: 'yes',
      [DOCUMENTED_ENV_VARS.zipPath]: './artifacts/coverage.zip',
      [DOCUMENTED_ENV_VARS.routeManifest]: 'routes.json',
      [DOCUMENTED_ENV_VARS.includeUrls]: '["/app/*","/docs/*"]',
      [DOCUMENTED_ENV_VARS.excludeUrls]: '/logout\n/metrics',
      [DOCUMENTED_ENV_VARS.expectedRoutes]: '/home,/settings',
      [DOCUMENTED_ENV_VARS.forceViewport]: 'on',
      [DOCUMENTED_ENV_VARS.includeHoverEvents]: 'true',
      [DOCUMENTED_ENV_VARS.normalizeUrlParams]: 'off',
    };
    const overrides = getEnvConfigOverrides(env);
    expect(overrides).toEqual({
      outputDir: './env-report',
      zip: true,
      zipPath: './artifacts/coverage.zip',
      routeManifest: 'routes.json',
      includeUrls: ['/app/*', '/docs/*'],
      excludeUrls: ['/logout', '/metrics'],
      expectedRoutes: ['/home', '/settings'],
      forceViewport: true,
      includeHoverEvents: true,
      normalizeUrlParams: false,
    });

    const resolved = resolveConfigWithEnv(
      {
        outputDir: './option-report',
        zip: false,
        viewportWidth: 800,
        includeUrls: ['/option'],
      },
      env
    );
    expect(resolved.outputDir).toBe('./env-report');
    expect(resolved.zip).toBe(true);
    expect(resolved.viewportWidth).toBe(800);
    expect(resolved.includeUrls).toEqual(['/app/*', '/docs/*']);
    expect(resolved.excludeUrls).toEqual(['/logout', '/metrics']);
    expect(resolved.forceViewport).toBe(true);
    expect(resolved.includeHoverEvents).toBe(true);
    expect(resolved.normalizeUrlParams).toBe(false);

    // Invalid booleans are ignored and empty values do not overwrite options.
    const ignored = resolveConfigWithEnv(
      { zip: true, outputDir: './option-report' },
      {
        [DOCUMENTED_ENV_VARS.zip]: 'maybe',
        [DOCUMENTED_ENV_VARS.outputDir]: '',
        [DOCUMENTED_ENV_VARS.includeUrls]: '',
      }
    );
    expect(ignored.zip).toBe(true);
    expect(ignored.outputDir).toBe('./option-report');
    expect(ignored.includeUrls).toEqual([]);
  });
});

test.describe('Routes and URL filters', () => {
  test('computes route keys, globs, URL filters, and manifests', () => {
    expect(getRouteKey('http://localhost:3000/users/42?tab=1')).toBe('/users/42');
    expect(getRouteKey('/users/42?tab=1')).toBe('/users/42');
    expect(getRouteKey('http://localhost:3000/#/settings?tab=1')).toBe('/#/settings');
    expect(getRouteKey('http://localhost:3000/index.html')).toBe('/');

    expect(matchesGlob('/users/42', '/users/:id')).toBe(true);
    expect(matchesGlob('/users/42/edit', '/users/:id')).toBe(false);
    expect(matchesGlob('/app/settings/profile', '/app/*')).toBe(true);
    expect(matchesRoutePattern('/users/42', '/users/:id')).toBe(true);
    expect(matchesRoutePattern('/#/billing', '/#/*')).toBe(true);

    expect(
      isUrlAllowed(
        'http://localhost:3000/app/users/42',
        ['/app/*'],
        ['/app/private/*']
      )
    ).toBe(true);
    expect(
      isUrlAllowed(
        'http://localhost:3000/app/private/42',
        ['/app/*'],
        ['/app/private/*']
      )
    ).toBe(false);
    expect(isUrlAllowed('http://localhost:3000/other', ['/app/*'], [])).toBe(
      false
    );
    expect(isUrlAllowed('about:blank')).toBe(false);
    expect(
      isUrlAllowed(
        'http://localhost:3000/dashboard.html?tab=1',
        [],
        ['**/dashboard.html']
      )
    ).toBe(false);

    const dir = makeTempDir('routes');
    try {
      const jsonArray = path.join(dir, 'routes-array.json');
      fs.writeFileSync(jsonArray, JSON.stringify(['/a', '/b']));
      expect(loadRouteManifest(jsonArray)).toEqual(['/a', '/b']);

      const jsonObject = path.join(dir, 'routes-object.json');
      fs.writeFileSync(
        jsonObject,
        JSON.stringify({ routes: ['/home', '/users/:id'] })
      );
      expect(loadRouteManifest(jsonObject)).toEqual(['/home', '/users/:id']);

      const textManifest = path.join(dir, 'routes.txt');
      fs.writeFileSync(textManifest, '# comment\n/admin\n\n/settings\n');
      expect(loadRouteManifest(textManifest)).toEqual(['/admin', '/settings']);

      const visited = [
        makePage({
          url: 'http://localhost:3000/users/42',
          normalizedUrl: 'http://localhost:3000/users/42',
        }),
        makePage({
          url: 'http://localhost:3000/#/settings',
          normalizedUrl: 'http://localhost:3000/#/settings',
        }),
        makePage({
          url: 'http://localhost:3000/admin/users',
          normalizedUrl: 'http://localhost:3000/admin/users',
        }),
      ];
      expect(
        findUnvisitedRoutes(visited, [
          '/users/:id',
          '/#/settings',
          '/admin/*',
          '/missing',
        ])
      ).toEqual(['/missing']);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

test.describe('Heatmap viewport fidelity', () => {
  test('uses page viewport dimensions and ignores mismatched interactions', () => {
    const generator = new HeatmapGenerator(
      resolveConfig({ viewportWidth: 1280, viewportHeight: 720, heatmapRadius: 30 })
    );
    const page = makePage({
      viewportWidth: 390,
      viewportHeight: 844,
      screenshotScroll: { x: 0, y: 0 },
      interactions: [
        {
          x: 100,
          y: 100,
          type: 'click',
          timestamp: 1,
          viewportWidth: 390,
          viewportHeight: 844,
        },
        {
          x: 1000,
          y: 600,
          type: 'click',
          timestamp: 2,
          viewportWidth: 1280,
          viewportHeight: 720,
        },
      ],
    });

    const svg = generator.generate(page);
    expect(svg).toContain('viewBox="0 0 390 844"');

    const overlay = generator.generateOverlaySvg(page);
    expect(overlay).toContain('viewBox="0 0 390 844"');
    expect(overlay).toContain('data-count="1"');
    const coords = Array.from(
      overlay.matchAll(/cx="([\d.]+)" cy="([\d.]+)"/g)
    ).map((match) => ({ x: Number(match[1]), y: Number(match[2]) }));
    expect(coords.length).toBeGreaterThan(0);
    expect(
      coords.every((point) => Math.hypot(point.x - 100, point.y - 100) < 100)
    ).toBe(true);

    const fallbackPage = makePage({
      interactions: [{ x: 100, y: 100, type: 'click', timestamp: 1 }],
    });
    expect(generator.generate(fallbackPage)).toContain(
      'viewBox="0 0 1280 720"'
    );
  });
});

test.describe('Report summaries and JSON export', () => {
  test('writes coverage summary, visited/unvisited routes, top controls, and JSON data', () => {
    const dir = makeTempDir('report-features');
    try {
      const config = resolveConfig({
        viewportWidth: 1280,
        viewportHeight: 720,
        expectedRoutes: ['/users/:id', '/missing'],
      });
      const generator = new ReportGenerator(dir, config);
      generator.generate([
        makePage({
          url: 'http://localhost:3000/users/42',
          normalizedUrl: 'http://localhost:3000/users/42',
          screenshots: ['SHOT'],
          viewportWidth: 390,
          viewportHeight: 844,
          title: 'User Profile',
          visitCount: 2,
          failed: true,
          failedTests: ['failing flow'],
          interactions: [
            {
              x: 10,
              y: 20,
              type: 'click',
              timestamp: 1,
              elementText: 'Save Profile',
              viewportWidth: 390,
              viewportHeight: 844,
            },
            {
              x: 30,
              y: 40,
              type: 'focus',
              timestamp: 2,
              elementId: 'name',
              viewportWidth: 390,
              viewportHeight: 844,
            },
            {
              x: 50,
              y: 60,
              type: 'hover',
              timestamp: 3,
              elementLabel: 'Avatar',
              viewportWidth: 390,
              viewportHeight: 844,
            },
          ],
        }),
      ]);

      const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
      expect(html).toContain('href="coverage-data.json"');
      expect(html).toContain('Download JSON data');
      expect(html).toContain('Visited routes');
      expect(html).toContain('Unvisited routes');
      expect(html).toContain('Interaction summary');
      expect(html).toContain('Top controls');
      expect(html.split('data:image/jpeg;base64,').length - 1).toBe(1);

      const dataMatch = html.match(
        /<script id="heatmap-report-data" type="application\/json">([\s\S]*?)<\/script>/
      );
      expect(dataMatch).toBeTruthy();
      const reportData = JSON.parse(dataMatch![1]);
      expect(reportData.pages).toHaveLength(1);
      expect(reportData.pages[0].route).toBe('/users/42');
      expect(reportData.pages[0].svg).toContain('viewBox="0 0 390 844"');
      expect(reportData.expectedRoutes).toEqual(['/users/:id', '/missing']);
      expect(reportData.unvisitedRoutes).toEqual(['/missing']);
      expect(reportData.summary).toMatchObject({
        pagesVisited: 1,
        totalVisits: 2,
        totalInteractions: 3,
        clickCount: 1,
        focusCount: 1,
        hoverCount: 1,
        failedPages: 1,
        expectedRoutes: 2,
        coveredExpectedRoutes: 1,
        unvisitedRoutes: 1,
      });
      expect(reportData.topElements.map((item: any) => item.label)).toEqual(
        expect.arrayContaining(['Save Profile', '#name', 'Avatar'])
      );

      const exported = JSON.parse(
        fs.readFileSync(path.join(dir, 'coverage-data.json'), 'utf8')
      );
      expect(exported.version).toBe(1);
      expect(exported.summary).toEqual(reportData.summary);
      expect(exported.visitedRoutes).toHaveLength(1);
      expect(exported.visitedRoutes[0]).toMatchObject({
        route: '/users/42',
        title: 'User Profile',
        visitCount: 2,
        failed: true,
      });
      expect(exported.unvisitedRoutes).toEqual(['/missing']);
      expect(exported.topElements).toEqual(reportData.topElements);
      expect(exported.pages).toHaveLength(1);
      expect(exported.pages[0].screenshots).toEqual(['SHOT']);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

test.describe('Zip archival', () => {
  test('round-trips directories, validates paths, and removes the report only after success', () => {
    const root = makeTempDir('zip');
    try {
      const source = path.join(root, 'report');
      fs.mkdirSync(path.join(source, 'nested'), { recursive: true });
      fs.writeFileSync(path.join(source, 'index.html'), '<html>report</html>');
      fs.writeFileSync(
        path.join(source, 'coverage-data.json'),
        JSON.stringify({ pages: [] })
      );
      const binary = Buffer.from(Array.from({ length: 256 }, (_, i) => i));
      fs.writeFileSync(path.join(source, 'nested', 'data.bin'), binary);

      const insideArchive = path.join(source, 'inside.zip');
      expect(() => zipDirectory(source, insideArchive)).toThrow(
        /outside the report directory/
      );
      expect(fs.existsSync(insideArchive)).toBe(false);

      const archive = path.join(root, 'out', 'report.zip');
      zipDirectory(source, archive);
      const raw = fs.readFileSync(archive);
      expect(raw.subarray(0, 4).toString('hex')).toBe('504b0304');
      const entries = readZipEntries(archive);
      expect(Array.from(entries.keys()).sort()).toEqual([
        'coverage-data.json',
        'index.html',
        'nested/data.bin',
      ]);
      expect(entries.get('index.html')!.toString()).toBe('<html>report</html>');
      expect(entries.get('nested/data.bin')!.equals(binary)).toBe(true);

      const customArchive = path.join(root, 'artifacts', 'custom.zip');
      expect(archiveReportDirectory(source, customArchive)).toBe(customArchive);
      expect(fs.existsSync(source)).toBe(false);
      expect(fs.existsSync(customArchive)).toBe(true);

      const source2 = path.join(root, 'report2');
      fs.mkdirSync(source2, { recursive: true });
      fs.writeFileSync(path.join(source2, 'index.html'), 'ok');
      expect(() =>
        archiveReportDirectory(source2, path.join(source2, 'bad.zip'))
      ).toThrow(/outside the report directory/);
      expect(fs.existsSync(path.join(source2, 'index.html'))).toBe(true);

      const defaultArchive = archiveReportDirectory(source2);
      expect(defaultArchive).toBe(`${source2}.zip`);
      expect(fs.existsSync(defaultArchive)).toBe(true);
      expect(fs.existsSync(source2)).toBe(false);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

test.describe('Shard merge and CLI', () => {
  test('merges JSON, directory, and zip inputs and generates a merged report', () => {
    const root = makeTempDir('merge');
    try {
      const reportA = path.join(root, 'a');
      const reportB = path.join(root, 'b');
      fs.mkdirSync(reportA, { recursive: true });
      fs.mkdirSync(reportB, { recursive: true });

      const dataA = {
        version: 1,
        generatedAt: new Date().toISOString(),
        summary: {},
        expectedRoutes: ['/missing', '/users/:id'],
        unvisitedRoutes: [],
        visitedRoutes: [],
        topElements: [],
        pages: [
          makePage({
            url: 'http://localhost:3000/',
            normalizedUrl: 'http://localhost:3000/',
            title: '',
            screenshots: ['A1'],
            visitCount: 1,
            firstSeenAt: 100,
            failed: false,
            failedTests: [],
            interactions: [
              { x: 10, y: 10, type: 'click', timestamp: 100 },
            ],
          }),
          makePage({
            url: 'http://localhost:3000/dashboard.html',
            normalizedUrl: 'http://localhost:3000/dashboard.html',
            title: 'Dashboard',
            screenshots: ['AD'],
            visitCount: 1,
            firstSeenAt: 200,
            failed: false,
            failedTests: [],
          }),
        ],
      };
      const dataB = {
        ...dataA,
        expectedRoutes: ['/missing', '/extra'],
        pages: [
          makePage({
            url: 'http://localhost:3000/',
            normalizedUrl: 'http://localhost:3000/',
            title: 'Home From Shard B',
            screenshots: ['B1'],
            visitCount: 2,
            firstSeenAt: 50,
            failed: true,
            failedTests: ['failing flow'],
            viewportWidth: 800,
            viewportHeight: 600,
            interactions: [
              { x: 20, y: 20, type: 'focus', timestamp: 110 },
            ],
          }),
        ],
      };
      fs.writeFileSync(
        path.join(reportA, 'coverage-data.json'),
        JSON.stringify(dataA)
      );
      fs.writeFileSync(
        path.join(reportB, 'coverage-data.json'),
        JSON.stringify(dataB)
      );

      const zipB = path.join(root, 'b.zip');
      zipDirectory(reportB, zipB);
      expect(readCoverageData(reportA).pages).toHaveLength(2);
      expect(readCoverageData(reportB).pages).toHaveLength(1);
      expect(readCoverageData(zipB).pages[0].screenshots).toEqual(['B1']);

      const merged = mergeCoverageInputs([reportA, zipB]);
      expect(merged.expectedRoutes).toEqual([
        '/missing',
        '/users/:id',
        '/extra',
      ]);
      expect(merged.pages.map((page) => page.normalizedUrl)).toEqual([
        'http://localhost:3000/',
        'http://localhost:3000/dashboard.html',
      ]);
      const home = merged.pages[0];
      expect(home.visitCount).toBe(3);
      expect(home.screenshots).toEqual(['A1', 'B1']);
      expect(home.interactions).toHaveLength(2);
      expect(home.failed).toBe(true);
      expect(home.failedTests).toEqual(['failing flow']);
      expect(home.title).toBe('Home From Shard B');
      expect(home.viewportWidth).toBe(800);

      const outputDir = path.join(root, 'merged-report');
      const generated = generateMergedReport([reportA, zipB], outputDir);
      expect(generated.archivePath).toBeUndefined();
      expect(fs.existsSync(path.join(outputDir, 'index.html'))).toBe(true);
      const mergedData = JSON.parse(
        fs.readFileSync(path.join(outputDir, 'coverage-data.json'), 'utf8')
      );
      expect(mergedData.summary.pagesVisited).toBe(2);
      expect(mergedData.expectedRoutes).toEqual([
        '/missing',
        '/users/:id',
        '/extra',
      ]);
      expect(mergedData.unvisitedRoutes).toEqual([
        '/missing',
        '/users/:id',
        '/extra',
      ]);

      const zippedOut = path.join(root, 'merged-zip');
      const zippedArchive = path.join(root, 'artifacts', 'merged.zip');
      const zipped = generateMergedReport([reportA, zipB], zippedOut, {
        zip: true,
        zipPath: zippedArchive,
      });
      expect(zipped.archivePath).toBe(zippedArchive);
      expect(fs.existsSync(zippedOut)).toBe(false);
      expect(
        Array.from(readZipEntries(zippedArchive).keys()).sort()
      ).toEqual(['coverage-data.json', 'index.html']);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test('CLI merges inputs, supports zip flags, and returns useful exit codes', () => {
    const root = makeTempDir('cli');
    try {
      const inputA = path.join(root, 'a.json');
      const inputB = path.join(root, 'b.json');
      const exportA = {
        version: 1,
        generatedAt: new Date().toISOString(),
        summary: {},
        expectedRoutes: ['/home'],
        unvisitedRoutes: [],
        visitedRoutes: [],
        topElements: [],
        pages: [
          makePage({
            url: 'http://localhost:3000/',
            normalizedUrl: 'http://localhost:3000/',
            title: 'Home',
            screenshots: ['A'],
          }),
        ],
      };
      const exportB = {
        ...exportA,
        pages: [
          makePage({
            url: 'http://localhost:3000/dashboard.html',
            normalizedUrl: 'http://localhost:3000/dashboard.html',
            title: 'Dashboard',
            screenshots: ['B'],
          }),
        ],
      };
      fs.writeFileSync(inputA, JSON.stringify(exportA));
      fs.writeFileSync(inputB, JSON.stringify(exportB));

      const clearEnv = Object.fromEntries(
        Object.values(DOCUMENTED_ENV_VARS).map((key) => [key, undefined])
      );
      const run = (args: string[]) => {
        const logs: string[] = [];
        const errors: string[] = [];
        const originalLog = console.log;
        const originalError = console.error;
        console.log = (...values: any[]) => logs.push(values.join(' '));
        console.error = (...values: any[]) => errors.push(values.join(' '));
        try {
          const code = withPatchedEnv(clearEnv, () => runCli(['node', 'cli', ...args]));
          return { code, logs, errors };
        } finally {
          console.log = originalLog;
          console.error = originalError;
        }
      };

      expect(run(['--help']).code).toBe(0);
      const pkg = require('../package.json');
      expect(run(['--version'])).toMatchObject({ code: 0 });
      expect(run(['--version']).logs[0]).toBe(pkg.version);
      expect(run(['unknown-command']).code).toBe(1);
      expect(run(['merge']).code).toBe(1);
      expect(run(['merge', inputA, '--unknown']).code).toBe(1);

      const outDir = path.join(root, 'report');
      const result = run(['merge', inputA, inputB, '-o', outDir]);
      expect(result.code).toBe(0);
      expect(fs.existsSync(path.join(outDir, 'index.html'))).toBe(true);
      expect(fs.existsSync(path.join(outDir, 'coverage-data.json'))).toBe(true);

      const zipOutDir = path.join(root, 'zip-report');
      const zipPath = path.join(root, 'artifacts', 'cli.zip');
      const zipped = run([
        'merge',
        inputA,
        inputB,
        '--output',
        zipOutDir,
        '--zip',
        '--zip-path',
        zipPath,
      ]);
      expect(zipped.code).toBe(0);
      expect(fs.existsSync(zipOutDir)).toBe(false);
      expect(fs.existsSync(zipPath)).toBe(true);
      const entries = readZipEntries(zipPath);
      const data = JSON.parse(entries.get('coverage-data.json')!.toString());
      expect(data.pages).toHaveLength(2);
      expect(data.summary.pagesVisited).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

test.describe('Reporter integration', () => {
  test('applies env overrides, merges route manifests, and replaces the directory with a zip', () => {
    const root = makeTempDir('reporter');
    const outputDir = path.join(root, 'report');
    const zipPath = path.join(root, 'artifacts', 'coverage.zip');
    const manifestPath = path.join(root, 'routes.json');
    fs.writeFileSync(manifestPath, JSON.stringify({ routes: ['/manifest-route'] }));

    try {
      const envOverrides: Record<string, string | undefined> = {
        [HEATMAP_CONFIG_ENV]: process.env[HEATMAP_CONFIG_ENV],
        [DOCUMENTED_ENV_VARS.outputDir]: outputDir,
        [DOCUMENTED_ENV_VARS.zip]: 'true',
        [DOCUMENTED_ENV_VARS.zipPath]: zipPath,
        [DOCUMENTED_ENV_VARS.routeManifest]: manifestPath,
      };
      withPatchedEnv(envOverrides, () => {
        const reporter = new HeatmapReporter({
          outputDir: path.join(root, 'ignored'),
          expectedRoutes: ['/explicit'],
        });
        reporter.onBegin({} as any, {} as any);

        const sessionOutputDir = path.resolve(process.cwd(), outputDir);
        const tracker = new PageTracker(
          sessionOutputDir,
          resolveConfigWithEnv({
            outputDir: sessionOutputDir,
            expectedRoutes: ['/explicit'],
          })
        );
        tracker.saveSession(makeSession());

        reporter.onEnd();
      });

      expect(fs.existsSync(path.join(root, 'ignored'))).toBe(false);
      expect(fs.existsSync(outputDir)).toBe(false);
      expect(fs.existsSync(zipPath)).toBe(true);

      const entries = readZipEntries(zipPath);
      expect(Array.from(entries.keys()).sort()).toEqual([
        'coverage-data.json',
        'index.html',
      ]);
      const data = JSON.parse(entries.get('coverage-data.json')!.toString());
      expect(data.expectedRoutes).toEqual(['/manifest-route', '/explicit']);
      expect(data.unvisitedRoutes).toEqual(['/manifest-route', '/explicit']);
      expect(data.pages).toHaveLength(1);
      expect(data.pages[0].normalizedUrl).toBe('http://localhost:3000/');
      expect(data.pages[0].viewportWidth).toBe(800);
      expect(data.pages[0].viewportHeight).toBe(600);
      expect(data.summary.clickCount).toBe(1);
      expect(data.topElements[0].label).toBe('Learn More');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test('keeps the report directory when the archive path is invalid', () => {
    const root = makeTempDir('reporter-invalid-zip');
    const outputDir = path.join(root, 'report');
    const badZipPath = path.join(outputDir, 'archive.zip');
    const originalError = console.error;
    const originalConfig = process.env[HEATMAP_CONFIG_ENV];
    console.error = () => {};
    try {
      const reporter = new HeatmapReporter({
        outputDir,
        zip: true,
        zipPath: badZipPath,
      });
      reporter.onBegin({} as any, {} as any);
      const tracker = new PageTracker(outputDir, resolveConfig({ outputDir }));
      tracker.saveSession(makeSession());
      reporter.onEnd();

      expect(fs.existsSync(path.join(outputDir, 'index.html'))).toBe(true);
      expect(
        fs.existsSync(path.join(outputDir, 'coverage-data.json'))
      ).toBe(true);
      expect(fs.existsSync(badZipPath)).toBe(false);
      expect(fs.existsSync(path.join(outputDir, '.tmp'))).toBe(false);
    } finally {
      console.error = originalError;
      if (originalConfig === undefined) {
        delete process.env[HEATMAP_CONFIG_ENV];
      } else {
        process.env[HEATMAP_CONFIG_ENV] = originalConfig;
      }
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

test.describe('Nested fixture integration', () => {
  test('tracks auto page, custom base test, popups, failures, filters, viewport, env, and zip', () => {
    const root = makeTempDir('e2e-fixtures');
    try {
      const testsDir = path.join(root, 'tests');
      fs.mkdirSync(testsDir, { recursive: true });
      const distFixtures = path.join(process.cwd(), 'dist', 'fixtures');
      const distReporter = path.join(process.cwd(), 'dist', 'reporter');
      const manifestPath = path.join(root, 'env-routes.json');
      fs.writeFileSync(manifestPath, JSON.stringify({ routes: ['/env-manifest'] }));

      fs.writeFileSync(
        path.join(root, 'playwright.config.ts'),
        `import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  forbidOnly: false,
  retries: 0,
  workers: 1,
  timeout: 30000,
  reporter: [
    ['list'],
    [
      ${JSON.stringify(distReporter)},
      {
        outputDir: './report',
        screenshotQuality: 60,
        expectedRoutes: ['/missing-route'],
        excludeUrls: ['**/excluded/**'],
      },
    ],
  ],
  use: {
    viewport: { width: 900, height: 600 },
    trace: 'off',
    screenshot: 'off',
  },
  projects: [
    {
      name: 'chromium',
      use: { channel: 'chrome' },
    },
  ],
});
`
      );

      fs.writeFileSync(
        path.join(testsDir, 'coverage.spec.ts'),
        `import { test as base, expect, Page } from '@playwright/test';
import { createTrackedTest } from ${JSON.stringify(distFixtures)};

const test = createTrackedTest(
  base.extend<{ user: string; preparedPage: Page }>({
    user: async ({}, use) => {
      await use('tester');
    },
    preparedPage: async ({ page }, use) => {
      await page.goto('http://localhost:3000/');
      await page.click('text=Explore');
      await use(page);
    },
  })
);

test('auto tracks page with custom fixtures', async ({ page, preparedPage, user }) => {
  expect(user).toBe('tester');
  expect(page.viewportSize()).toEqual({ width: 900, height: 600 });
  expect(await page.title()).toContain('Sample App');
  await page.click('text=Learn More');
  await preparedPage.goto('http://localhost:3000/dashboard.html');
  await preparedPage.click('text=View');
});

test('tracks popup pages', async ({ page }) => {
  await page.goto('http://localhost:3000/');
  const popupPromise = page.waitForEvent('popup');
  await page.evaluate(() => {
    window.open('http://localhost:3000/dashboard.html', '_blank');
  });
  const popup = await popupPromise;
  await popup.waitForLoadState('load');
  await popup.click('text=Edit');
});

test('excludes URLs matching excludeUrls', async ({ page }) => {
  await page.goto('http://localhost:3000/excluded/page');
  await page.click('h1');
});

test('records coverage for failing tests', async ({ page }) => {
  test.fail();
  await page.goto('http://localhost:3000/');
  await page.click('text=Get Started');
  await page.goto('http://localhost:3000/#/settings');
  await page.click('text=Get Started');
  throw new Error('intentional failure to verify coverage retention');
});
`
      );

      const childEnv: NodeJS.ProcessEnv = { ...process.env };
      for (const key of Object.keys(childEnv)) {
        if (key.startsWith('PLAYWRIGHT_HEATMAP_') || key === HEATMAP_CONFIG_ENV) {
          delete childEnv[key];
        }
      }

      const cliPath = path.join(
        process.cwd(),
        'node_modules',
        '@playwright',
        'test',
        'cli.js'
      );
      const runInner = (configName: string, extraArgs: string[], env: NodeJS.ProcessEnv) =>
        spawnSync(
          process.execPath,
          [cliPath, 'test', '--config', path.join(root, configName), ...extraArgs],
          { cwd: root, env, encoding: 'utf8', timeout: 90000 }
        );

      const mainRun = runInner('playwright.config.ts', [], childEnv);
      expect(
        mainRun.status,
        `stdout:\n${mainRun.stdout}\nstderr:\n${mainRun.stderr}`
      ).toBe(0);

      const reportData = JSON.parse(
        fs.readFileSync(path.join(root, 'report', 'coverage-data.json'), 'utf8')
      );
      const pageUrls = reportData.pages.map((page: PageData) => page.normalizedUrl);
      expect(pageUrls).toContain('http://localhost:3000/');
      expect(pageUrls).toContain('http://localhost:3000/dashboard.html');
      expect(pageUrls).toContain('http://localhost:3000/#/settings');
      expect(pageUrls.some((url: string) => url.includes('/excluded/'))).toBe(
        false
      );
      expect(pageUrls).toHaveLength(3);

      for (const page of reportData.pages) {
        expect(page.viewportWidth).toBe(900);
        expect(page.viewportHeight).toBe(600);
      }

      const home = reportData.pages.find(
        (page: PageData) => page.normalizedUrl === 'http://localhost:3000/'
      );
      expect(home.visitCount).toBe(3);
      expect(home.failed).toBe(true);
      expect(
        home.failedTests.some((name: string) =>
          name.includes('records coverage for failing tests')
        )
      ).toBe(true);

      const dashboard = reportData.pages.find(
        (page: PageData) =>
          page.normalizedUrl === 'http://localhost:3000/dashboard.html'
      );
      expect(dashboard.visitCount).toBeGreaterThanOrEqual(2);
      expect(dashboard.failed).toBe(false);
      const dashboardLabels = dashboard.interactions.map(
        (interaction: any) =>
          interaction.elementText || interaction.elementLabel || ''
      );
      expect(dashboardLabels.join(' ')).toContain('View');
      expect(dashboardLabels.join(' ')).toContain('Edit');

      const settings = reportData.pages.find(
        (page: PageData) =>
          page.normalizedUrl === 'http://localhost:3000/#/settings'
      );
      expect(settings.failed).toBe(true);
      expect(reportData.expectedRoutes).toEqual(['/missing-route']);
      expect(reportData.unvisitedRoutes).toEqual(['/missing-route']);
      expect(reportData.summary.failedPages).toBeGreaterThanOrEqual(2);

      const allTopLabels = reportData.topElements
        .map((item: any) => item.label)
        .join(' ');
      expect(allTopLabels).toContain('Get Started');
      expect(allTopLabels).toContain('Learn More');

      // Second nested run: env overrides, forced viewport, route manifest, and zip.
      fs.writeFileSync(
        path.join(root, 'playwright-force.config.ts'),
        `import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './force-tests',
  fullyParallel: false,
  forbidOnly: false,
  retries: 0,
  workers: 1,
  timeout: 30000,
  reporter: [
    ['list'],
    [
      ${JSON.stringify(distReporter)},
      {
        outputDir: './ignored-report',
        viewportWidth: 1280,
        viewportHeight: 720,
        forceViewport: true,
        expectedRoutes: ['/from-config'],
      },
    ],
  ],
  use: {
    viewport: { width: 900, height: 600 },
    trace: 'off',
    screenshot: 'off',
  },
  projects: [
    {
      name: 'chromium',
      use: { channel: 'chrome' },
    },
  ],
});
`
      );
      const forceTestsDir = path.join(root, 'force-tests');
      fs.mkdirSync(forceTestsDir, { recursive: true });
      fs.writeFileSync(
        path.join(forceTestsDir, 'force.spec.ts'),
        `import { test, expect } from ${JSON.stringify(distFixtures)};

test('forces configured viewport when requested', async ({ page }) => {
  await page.goto('http://localhost:3000/');
  expect(page.viewportSize()).toEqual({ width: 1280, height: 720 });
  await page.click('text=Learn More');
  const popupPromise = page.waitForEvent('popup');
  await page.evaluate(() => {
    window.open('http://localhost:3000/dashboard.html', '_blank');
  });
  const popup = await popupPromise;
  await popup.waitForLoadState('load');
  await expect.poll(() => popup.viewportSize()).toEqual({ width: 1280, height: 720 });
  await popup.click('text=Edit');
});
`
      );

      const envReportDir = path.join(root, 'env-report');
      const envZipPath = path.join(root, 'env-artifacts', 'env-report.zip');
      const forceEnv: NodeJS.ProcessEnv = {
        ...childEnv,
        [DOCUMENTED_ENV_VARS.outputDir]: envReportDir,
        [DOCUMENTED_ENV_VARS.zip]: 'true',
        [DOCUMENTED_ENV_VARS.zipPath]: envZipPath,
        [DOCUMENTED_ENV_VARS.forceViewport]: 'true',
        [DOCUMENTED_ENV_VARS.routeManifest]: manifestPath,
      };
      const forceRun = runInner('playwright-force.config.ts', [], forceEnv);
      expect(
        forceRun.status,
        `stdout:\n${forceRun.stdout}\nstderr:\n${forceRun.stderr}`
      ).toBe(0);

      expect(fs.existsSync(path.join(root, 'ignored-report'))).toBe(false);
      expect(fs.existsSync(envReportDir)).toBe(false);
      expect(fs.existsSync(envZipPath)).toBe(true);
      const forceEntries = readZipEntries(envZipPath);
      const forceData = JSON.parse(
        forceEntries.get('coverage-data.json')!.toString()
      );
      expect(forceData.pages).toHaveLength(2);
      expect(
        forceData.pages.map((page: PageData) => [page.viewportWidth, page.viewportHeight])
      ).toEqual([
        [1280, 720],
        [1280, 720],
      ]);
      expect(forceData.expectedRoutes).toEqual(['/env-manifest', '/from-config']);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
