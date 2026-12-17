import * as fs from 'fs';
import * as path from 'path';
import {
  PageData,
  InteractionRecord,
  ScreenshotRecord,
  Interaction,
  SessionRecord,
  VisitRecord,
  InteractionEventRecord,
} from './types';
import { normalizeUrl } from './utils';
import { HeatmapConfig } from './config';

interface InternalPageData extends PageData {
  __order: number;
  __firstTimestamp: number;
}

export class PageTracker {
  private tmpDir: string;
  private config: HeatmapConfig;

  constructor(outputDir: string, config: HeatmapConfig) {
    this.tmpDir = path.join(outputDir, '.tmp');
    this.config = config;
    this.ensureTmpDir();
  }

  private ensureTmpDir(): void {
    if (!fs.existsSync(this.tmpDir)) {
      fs.mkdirSync(this.tmpDir, { recursive: true });
    }
  }

  private urlHash(url: string): string {
    return Buffer.from(url).toString('base64').replace(/[^a-z0-9]/gi, '').substring(0, 12);
  }

  private uniquePath(prefix: string): string {
    const suffix = `${Date.now()}-${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
    return path.join(this.tmpDir, `${prefix}-${suffix}.json`);
  }

  saveSession(session: SessionRecord): void {
    this.ensureTmpDir();
    const filepath = this.uniquePath('session');
    fs.writeFileSync(filepath, JSON.stringify(session));
  }

  // Legacy helpers kept for API compatibility.
  saveInteractions(url: string, interactions: Interaction[], timestamp: number): void {
    this.ensureTmpDir();
    const filename = `interactions-${this.urlHash(url)}-${timestamp}-${Math.random()
      .toString(36)
      .slice(2, 6)}.json`;
    const filepath = path.join(this.tmpDir, filename);

    const record: InteractionRecord = {
      url,
      timestamp,
      interactions,
    };

    fs.writeFileSync(filepath, JSON.stringify(record));
  }

  saveScreenshot(url: string, base64: string, timestamp: number, visitIndex: number): void {
    this.ensureTmpDir();
    const filename = `screenshot-${this.urlHash(url)}-${timestamp}-${Math.random()
      .toString(36)
      .slice(2, 6)}.json`;
    const filepath = path.join(this.tmpDir, filename);

    const record: ScreenshotRecord = {
      url,
      timestamp,
      base64,
      visitIndex,
    };

    fs.writeFileSync(filepath, JSON.stringify(record));
  }

  aggregateData(): PageData[] {
    if (!fs.existsSync(this.tmpDir)) {
      return [];
    }

    const files = fs.readdirSync(this.tmpDir).sort();
    const visits: VisitRecord[] = [];
    const interactionEvents: InteractionEventRecord[] = [];

    for (const file of files) {
      const filepath = path.join(this.tmpDir, file);
      let content: string;
      try {
        content = fs.readFileSync(filepath, 'utf-8');
      } catch {
        continue;
      }

      if (file.startsWith('session-')) {
        try {
          const session = JSON.parse(content) as SessionRecord;
          if (Array.isArray(session.visits)) {
            visits.push(...session.visits);
          }
          if (Array.isArray(session.interactions)) {
            interactionEvents.push(...session.interactions);
          }
        } catch {
          // Ignore corrupt temp files.
        }
      } else if (file.startsWith('interactions-')) {
        try {
          const record = JSON.parse(content) as InteractionRecord;
          for (const interaction of record.interactions || []) {
            interactionEvents.push({ url: record.url, interaction });
          }
        } catch {
          // Ignore corrupt temp files.
        }
      } else if (file.startsWith('screenshot-')) {
        try {
          const record = JSON.parse(content) as ScreenshotRecord;
          visits.push({
            url: record.url,
            title: record.title || record.url,
            timestamp: record.timestamp,
            screenshot: record.base64,
            scrollX: record.scrollX || 0,
            scrollY: record.scrollY || 0,
            failed: !!record.failed,
            testName: record.testName || '',
            status: record.status || '',
          });
        } catch {
          // Ignore corrupt temp files.
        }
      }
    }

    visits.sort((a, b) => a.timestamp - b.timestamp);

    const pages = new Map<string, InternalPageData>();
    const failedInteractionsByPage = new Map<string, Set<string>>();
    let order = 0;

    for (const visit of visits) {
      const normalized = normalizeUrl(visit.url, this.config.normalizeUrlParams);
      let page = pages.get(normalized);
      if (!page) {
        page = {
          url: visit.url,
          normalizedUrl: normalized,
          screenshots: [],
          interactions: [],
          visitCount: 0,
          firstSeenAt: visit.timestamp,
          title: visit.title || visit.url,
          failed: false,
          failedTests: [],
          screenshotScroll: { x: visit.scrollX || 0, y: visit.scrollY || 0 },
          viewportWidth: visit.viewportWidth,
          viewportHeight: visit.viewportHeight,
          __order: order++,
          __firstTimestamp: visit.timestamp,
        };
        pages.set(normalized, page);
      }

      if (!page.viewportWidth && visit.viewportWidth) {
        page.viewportWidth = visit.viewportWidth;
        page.viewportHeight = visit.viewportHeight;
      }

      page.screenshots.push(visit.screenshot);
      page.visitCount += 1;
      if (visit.failed) {
        page.failed = true;
        const failedTests = new Set(page.failedTests || []);
        if (visit.testName) {
          failedTests.add(visit.testName);
        }
        page.failedTests = Array.from(failedTests);
      }
    }

    for (const event of interactionEvents) {
      const normalized = normalizeUrl(event.url, this.config.normalizeUrlParams);
      let page = pages.get(normalized);

      if (!page) {
        // Keep interactions even if a screenshot failed to capture.
        const interactionTime = event.interaction.timestamp || Date.now();
        page = {
          url: event.url,
          normalizedUrl: normalized,
          screenshots: [],
          interactions: [],
          visitCount: 0,
          firstSeenAt: interactionTime,
          title: event.url,
          failed: false,
          failedTests: [],
          screenshotScroll: { x: 0, y: 0 },
          viewportWidth: event.interaction.viewportWidth,
          viewportHeight: event.interaction.viewportHeight,
          __order: order++,
          __firstTimestamp: interactionTime,
        };
        pages.set(normalized, page);
      }

      if (!page.viewportWidth && event.interaction.viewportWidth) {
        page.viewportWidth = event.interaction.viewportWidth;
        page.viewportHeight = event.interaction.viewportHeight;
      }

      page.interactions.push(event.interaction);

      if (event.failed) {
        page.failed = true;
        const failedTests = new Set(page.failedTests || []);
        if (event.testName) {
          failedTests.add(event.testName);
        }
        page.failedTests = Array.from(failedTests);
        const set = failedInteractionsByPage.get(normalized) || new Set<string>();
        if (event.testName) {
          set.add(event.testName);
        }
        failedInteractionsByPage.set(normalized, set);
      }
    }

    // Include failed markers from interactions even if the interaction was recorded
    // before the visit's screenshot record was saved.
    for (const [normalized, tests] of failedInteractionsByPage.entries()) {
      const page = pages.get(normalized);
      if (page) {
        page.failed = true;
        page.failedTests = Array.from(new Set([...(page.failedTests || []), ...Array.from(tests)]));
      }
    }

    return Array.from(pages.values())
      .sort((a, b) => {
        if (a.__firstTimestamp !== b.__firstTimestamp) {
          return a.__firstTimestamp - b.__firstTimestamp;
        }
        return a.__order - b.__order;
      })
      .map(({ __order, __firstTimestamp, ...page }) => page);
  }

  clean(): void {
    if (fs.existsSync(this.tmpDir)) {
      fs.rmSync(this.tmpDir, { recursive: true, force: true });
    }
  }
}
