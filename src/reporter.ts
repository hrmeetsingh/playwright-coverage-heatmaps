import { Reporter, FullConfig, Suite } from '@playwright/test/reporter';
import * as path from 'path';
import * as fs from 'fs';
import { HeatmapConfig, resolveConfigWithEnv, setConfigInEnv } from './config';
import { PageTracker } from './page-tracker';
import { ReportGenerator } from './report-generator';
import { loadRouteManifest } from './routes';
import { archiveReportDirectory } from './zip';

export class HeatmapReporter implements Reporter {
  private config: HeatmapConfig;
  private outputDir: string;
  private tracker: PageTracker | null = null;
  private expectedRoutes: string[] = [];

  constructor(options?: Partial<HeatmapConfig>) {
    this.config = resolveConfigWithEnv(options);
    this.outputDir = this.config.outputDir;
    // Workers inherit process.env when Playwright spawns them, so this is the
    // channel through which reporter options reach the fixture.
    setConfigInEnv(this.config);
  }

  private resolveExpectedRoutes(): string[] {
    const routes: string[] = [];
    const seen = new Set<string>();
    const addRoute = (route: string) => {
      const trimmed = String(route || '').trim();
      if (!trimmed || seen.has(trimmed)) {
        return;
      }
      seen.add(trimmed);
      routes.push(trimmed);
    };

    if (this.config.routeManifest) {
      try {
        for (const route of loadRouteManifest(this.config.routeManifest)) {
          addRoute(route);
        }
      } catch (error) {
        console.warn(
          `[Heatmap] Could not load route manifest "${this.config.routeManifest}": ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
    }

    for (const route of this.config.expectedRoutes || []) {
      addRoute(route);
    }
    return routes;
  }

  onBegin(_config: FullConfig, _suite: Suite): void {
    setConfigInEnv(this.config);
    this.expectedRoutes = this.resolveExpectedRoutes();

    if (!fs.existsSync(this.outputDir)) {
      fs.mkdirSync(this.outputDir, { recursive: true });
    }

    this.tracker = new PageTracker(this.outputDir, this.config);
    // Always start from a clean slate so stale temp data cannot leak between runs.
    this.tracker.clean();

    console.log(`[Heatmap] Tracking test coverage to: ${path.resolve(this.outputDir)}`);
  }

  onEnd(): void {
    if (!this.tracker) {
      console.error('[Heatmap] Tracker not initialized');
      return;
    }

    try {
      console.log('[Heatmap] Aggregating page data...');
      const pageData = this.tracker.aggregateData();

      if (pageData.length === 0) {
        console.warn('[Heatmap] No page data collected during tests');
        this.tracker.clean();
        return;
      }

      console.log(`[Heatmap] Found ${pageData.length} unique page(s)`);

      const reportGenerator = new ReportGenerator(this.outputDir, this.config);
      reportGenerator.generate(pageData, { expectedRoutes: this.expectedRoutes });

      this.tracker.clean();

      if (this.config.zip) {
        try {
          const archivePath = archiveReportDirectory(
            this.outputDir,
            this.config.zipPath
          );
          console.log(`[Heatmap] Coverage archive created: ${archivePath}`);
        } catch (error) {
          console.error(
            '[Heatmap] Error archiving report:',
            error instanceof Error ? error.message : error
          );
        }
      }
    } catch (error) {
      console.error('[Heatmap] Error generating report:', error);
    }
  }
}

export default HeatmapReporter;
