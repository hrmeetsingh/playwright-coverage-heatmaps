import { Reporter, FullConfig, Suite } from '@playwright/test/reporter';
import * as path from 'path';
import * as fs from 'fs';
import { HeatmapConfig, resolveConfig, setConfigInEnv } from './config';
import { PageTracker } from './page-tracker';
import { ReportGenerator } from './report-generator';

export class HeatmapReporter implements Reporter {
  private config: HeatmapConfig;
  private outputDir: string;
  private tracker: PageTracker | null = null;

  constructor(options?: Partial<HeatmapConfig>) {
    this.config = resolveConfig(options);
    this.outputDir = this.config.outputDir;
    // Workers inherit process.env when Playwright spawns them, so this is the
    // channel through which reporter options reach the fixture.
    setConfigInEnv(this.config);
  }

  onBegin(_config: FullConfig, _suite: Suite): void {
    setConfigInEnv(this.config);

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
      reportGenerator.generate(pageData);

      this.tracker.clean();
    } catch (error) {
      console.error('[Heatmap] Error generating report:', error);
    }
  }
}

export default HeatmapReporter;
