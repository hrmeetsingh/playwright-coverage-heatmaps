import * as fs from 'fs';
import * as path from 'path';
import { CoverageExportData, PageData } from './types';
import { HeatmapConfig, resolveConfigWithEnv } from './config';
import { ReportGenerator } from './report-generator';
import { loadRouteManifest } from './routes';
import { archiveReportDirectory, readZipEntries } from './zip';

export interface MergeResult {
  pages: PageData[];
  expectedRoutes: string[];
}

export function readCoverageData(inputPath: string): CoverageExportData {
  const resolved = path.resolve(process.cwd(), inputPath);
  let raw: string;

  if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
    raw = fs.readFileSync(path.join(resolved, 'coverage-data.json'), 'utf-8');
  } else if (resolved.toLowerCase().endsWith('.zip')) {
    const entries = readZipEntries(resolved);
    const dataEntry =
      entries.get('coverage-data.json') ||
      Array.from(entries.entries()).find(([name]) => name.endsWith('coverage-data.json'))?.[1];
    if (!dataEntry) {
      throw new Error(`Zip archive does not contain coverage-data.json: ${resolved}`);
    }
    raw = dataEntry.toString('utf-8');
  } else {
    raw = fs.readFileSync(resolved, 'utf-8');
  }

  const parsed = JSON.parse(raw);
  if (Array.isArray(parsed)) {
    return {
      version: 1,
      generatedAt: new Date().toISOString(),
      summary: {
        pagesVisited: parsed.length,
        totalVisits: 0,
        totalInteractions: 0,
        clickCount: 0,
        focusCount: 0,
        hoverCount: 0,
        failedPages: 0,
        expectedRoutes: 0,
        coveredExpectedRoutes: 0,
        unvisitedRoutes: 0,
      },
      expectedRoutes: [],
      unvisitedRoutes: [],
      visitedRoutes: [],
      topElements: [],
      pages: parsed as PageData[],
    };
  }

  if (!parsed || !Array.isArray(parsed.pages)) {
    throw new Error(`Invalid coverage data file (missing pages array): ${resolved}`);
  }
  return parsed as CoverageExportData;
}

function preferTitle(current: string | undefined, currentUrl: string, candidate: string | undefined, candidateUrl: string): string | undefined {
  const isUseful = (title: string | undefined, url: string) =>
    !!title && title.trim() !== '' && title.trim() !== url;
  if (isUseful(candidate, candidateUrl) && !isUseful(current, currentUrl)) {
    return candidate;
  }
  return current || candidate;
}

export function mergeCoverageInputs(inputs: string[]): MergeResult {
  if (!inputs.length) {
    throw new Error('No coverage inputs provided to merge');
  }

  const pagesByUrl = new Map<string, PageData>();
  const orderByUrl = new Map<string, number>();
  const expectedRoutes: string[] = [];
  const expectedRouteSet = new Set<string>();
  let order = 0;

  for (const input of inputs) {
    const data = readCoverageData(input);
    for (const route of data.expectedRoutes || []) {
      if (!expectedRouteSet.has(route)) {
        expectedRouteSet.add(route);
        expectedRoutes.push(route);
      }
    }

    for (const page of data.pages) {
      const normalizedUrl = page.normalizedUrl || page.url;
      const existing = pagesByUrl.get(normalizedUrl);
      if (!existing) {
        pagesByUrl.set(normalizedUrl, {
          ...page,
          normalizedUrl,
          screenshots: [...(page.screenshots || [])],
          interactions: [...(page.interactions || [])],
          failedTests: [...(page.failedTests || [])],
        });
        orderByUrl.set(normalizedUrl, order++);
        continue;
      }

      existing.visitCount += page.visitCount || 0;
      existing.screenshots.push(...(page.screenshots || []));
      existing.interactions.push(...(page.interactions || []));
      existing.firstSeenAt = Math.min(existing.firstSeenAt, page.firstSeenAt || existing.firstSeenAt);
      existing.title = preferTitle(existing.title, existing.url, page.title, page.url);
      existing.failed = !!existing.failed || !!page.failed;
      const failedTests = new Set([...(existing.failedTests || []), ...(page.failedTests || [])]);
      existing.failedTests = Array.from(failedTests);
      if (!existing.viewportWidth && page.viewportWidth) {
        existing.viewportWidth = page.viewportWidth;
        existing.viewportHeight = page.viewportHeight;
      }
      if (!existing.screenshotScroll && page.screenshotScroll) {
        existing.screenshotScroll = page.screenshotScroll;
      }
      if (!existing.url && page.url) {
        existing.url = page.url;
      }
    }
  }

  const pages = Array.from(pagesByUrl.values()).sort((a, b) => {
    if (a.firstSeenAt !== b.firstSeenAt) {
      return a.firstSeenAt - b.firstSeenAt;
    }
    return (orderByUrl.get(a.normalizedUrl) || 0) - (orderByUrl.get(b.normalizedUrl) || 0);
  });

  return { pages, expectedRoutes };
}

export interface GenerateMergedReportResult {
  outputDir: string;
  archivePath?: string;
  config: HeatmapConfig;
  merge: MergeResult;
}

export function generateMergedReport(
  inputs: string[],
  outputDir: string,
  options: Partial<HeatmapConfig> = {}
): GenerateMergedReportResult {
  const config = resolveConfigWithEnv({ ...options, outputDir });
  // The explicit output directory argument always determines where the merged
  // report is written, even when an environment override is present.
  config.outputDir = outputDir;
  const merge = mergeCoverageInputs(inputs);

  const manifestRoutes: string[] = [];
  if (config.routeManifest) {
    try {
      manifestRoutes.push(...loadRouteManifest(config.routeManifest));
    } catch (error) {
      console.warn(
        `[Heatmap] Could not load route manifest "${config.routeManifest}": ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }
  const expectedRoutes = Array.from(
    new Set([
      ...merge.expectedRoutes,
      ...manifestRoutes,
      ...(config.expectedRoutes || []),
    ])
  );

  const generator = new ReportGenerator(outputDir, config);
  generator.generate(merge.pages, { expectedRoutes });

  let archivePath: string | undefined;
  if (config.zip) {
    archivePath = archiveReportDirectory(outputDir, config.zipPath);
  }
  return { outputDir, archivePath, config, merge };
}
