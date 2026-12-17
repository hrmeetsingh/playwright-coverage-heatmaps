import { test as base, Page } from '@playwright/test';
import { Interaction, SessionRecord, VisitRecord, InteractionEventRecord } from './types';
import { PageTracker } from './page-tracker';
import { getConfigFromEnv, HeatmapConfig } from './config';

interface BrowserInteractionPayload {
  url: string;
  x: number;
  y: number;
  type: 'click' | 'focus' | 'hover';
  timestamp: number;
  elementTag?: string;
  elementSelector?: string;
}

function loadConfig(): HeatmapConfig {
  return getConfigFromEnv();
}

export const test = base.extend<{ trackedPage: Page }>({
  trackedPage: async ({ page }, use, testInfo) => {
    const config = loadConfig();
    const tracker = new PageTracker(config.outputDir, config);

    await page.setViewportSize({
      width: config.viewportWidth,
      height: config.viewportHeight,
    });

    const interactions: InteractionEventRecord[] = [];
    const visits: VisitRecord[] = [];
    const pendingVisits: Promise<void>[] = [];

    let lastNavigation = { url: '', at: 0 };
    let navigationSequence = 0;

    const scheduleNavigation = (rawUrl: string, source: 'page' | 'spa') => {
      if (!rawUrl || rawUrl === 'about:blank') {
        return;
      }

      const now = Date.now();
      // SPA history changes can be reported by both the injected binding and
      // Playwright's framenavigated event. Collapse those duplicates.
      if (lastNavigation.url === rawUrl && now - lastNavigation.at < 150) {
        return;
      }
      lastNavigation = { url: rawUrl, at: now };

      const navId = ++navigationSequence;
      const task = (async () => {
        if (source === 'page') {
          await page.waitForLoadState('load', { timeout: 5000 }).catch(() => {});
        } else {
          // Let SPA route rendering flush before taking the screenshot.
          await page
            .evaluate(
              () =>
                new Promise<void>((resolve) => {
                  requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
                })
            )
            .catch(() => {});
        }

        if (navId !== navigationSequence) {
          return;
        }

        const actualUrl = page.url();
        if (!actualUrl || actualUrl === 'about:blank') {
          return;
        }

        const title = await page.title().catch(() => '');
        const scroll = await page
          .evaluate(() => ({ x: window.scrollX || 0, y: window.scrollY || 0 }))
          .catch(() => ({ x: 0, y: 0 }));

        const screenshot = await page
          .screenshot({
            type: 'jpeg',
            quality: config.screenshotQuality,
            fullPage: false,
          })
          .catch(() => null);

        if (!screenshot) {
          return;
        }

        visits.push({
          url: actualUrl,
          title,
          timestamp: Date.now(),
          screenshot: screenshot.toString('base64'),
          scrollX: scroll.x,
          scrollY: scroll.y,
          failed: false,
          testName: '',
          status: '',
        });
      })();

      pendingVisits.push(task);
    };

    await page.exposeBinding(
      '__heatmapRecordInteraction',
      (_source, payload: BrowserInteractionPayload) => {
        if (!payload || typeof payload.x !== 'number' || typeof payload.y !== 'number') {
          return;
        }
        const interaction: Interaction = {
          x: payload.x,
          y: payload.y,
          type: payload.type,
          timestamp: payload.timestamp || Date.now(),
          elementTag: payload.elementTag || '',
          elementSelector: payload.elementSelector || '',
        };
        if (payload.type === 'hover') {
          interaction.weight = 0.25;
        }
        interactions.push({
          url: payload.url || page.url(),
          interaction,
        });
      }
    );

    await page.exposeBinding('__heatmapRecordNavigation', (_source, url: string) => {
      scheduleNavigation(String(url || page.url()), 'spa');
    });

    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) {
        scheduleNavigation(frame.url(), 'page');
      }
    });

    const includeHover = config.includeHoverEvents;
    const filters = config.elementFilter || [];

    await page.addInitScript(
      ({ includeHover: hoverEnabled, filters: selectors }) => {
        const w = window as any;

        const matchesFilter = (target: EventTarget | null): boolean => {
          if (!selectors || selectors.length === 0) {
            return true;
          }
          const element = target as Element | null;
          if (!element || typeof (element as any).closest !== 'function') {
            return false;
          }
          for (const selector of selectors) {
            try {
              if (element.closest(selector)) {
                return true;
              }
            } catch {
              // Ignore invalid selector and continue.
            }
          }
          return false;
        };

        const recordInteraction = (
          x: number,
          y: number,
          type: 'click' | 'focus' | 'hover',
          target: EventTarget | null
        ) => {
          if (!matchesFilter(target)) {
            return;
          }
          const element = target as any;
          const classValue = element?.className;
          const elementSelector =
            typeof classValue === 'string'
              ? classValue
              : typeof classValue?.baseVal === 'string'
                ? classValue.baseVal
                : '';

          const payload = {
            url: window.location.href,
            x,
            y,
            type,
            timestamp: Date.now(),
            elementTag: element?.tagName || '',
            elementSelector,
          };

          if (typeof w.__heatmapRecordInteraction === 'function') {
            w.__heatmapRecordInteraction(payload);
          }
        };

        document.addEventListener(
          'click',
          (evt: Event) => {
            const mouseEvent = evt as MouseEvent;
            recordInteraction(
              mouseEvent.clientX + window.scrollX,
              mouseEvent.clientY + window.scrollY,
              'click',
              evt.target
            );
          },
          true
        );

        document.addEventListener(
          'focus',
          (evt: Event) => {
            const target = evt.target as any;
            const rect = target?.getBoundingClientRect?.();
            if (rect) {
              recordInteraction(
                rect.left + rect.width / 2 + window.scrollX,
                rect.top + rect.height / 2 + window.scrollY,
                'focus',
                evt.target
              );
            }
          },
          true
        );

        if (hoverEnabled) {
          let lastTime = 0;
          document.addEventListener(
            'mousemove',
            (evt: Event) => {
              const now = Date.now();
              if (now - lastTime > 100) {
                const mouseEvent = evt as MouseEvent;
                recordInteraction(
                  mouseEvent.clientX + window.scrollX,
                  mouseEvent.clientY + window.scrollY,
                  'hover',
                  evt.target
                );
                lastTime = now;
              }
            },
            { capture: true, passive: true }
          );
        }

        let lastKnownUrl = window.location.href;
        let notifyTimer: number | undefined;
        const notifyNavigation = () => {
          const currentUrl = window.location.href;
          if (currentUrl === lastKnownUrl) {
            return;
          }
          lastKnownUrl = currentUrl;
          if (typeof w.__heatmapRecordNavigation === 'function') {
            w.__heatmapRecordNavigation(currentUrl);
          }
        };

        const scheduleNotify = () => {
          if (notifyTimer !== undefined) {
            window.clearTimeout(notifyTimer);
          }
          notifyTimer = window.setTimeout(notifyNavigation, 0);
        };

        for (const method of ['pushState', 'replaceState'] as const) {
          const original = (history as any)[method];
          if (typeof original === 'function') {
            (history as any)[method] = function (this: History, ...args: any[]) {
              const result = original.apply(this, args);
              scheduleNotify();
              return result;
            };
          }
        }

        window.addEventListener('popstate', scheduleNotify);
        window.addEventListener('hashchange', scheduleNotify);
      },
      { includeHover, filters }
    );

    try {
      await use(page);
    } finally {
      await Promise.allSettled(pendingVisits);
      // Allow queued binding callbacks to finish.
      await new Promise<void>((resolve) => setImmediate(resolve));

      const status = testInfo.status || 'unknown';
      const failed =
        status === 'failed' ||
        status === 'timedOut' ||
        status === 'interrupted' ||
        (status !== 'skipped' && (testInfo.errors?.length || 0) > 0);

      const testName = testInfo.titlePath.filter(Boolean).join(' > ') || testInfo.title;

      const session: SessionRecord = {
        testName,
        status,
        failed,
        workerIndex: testInfo.workerIndex,
        visits: visits.map((visit) => ({
          ...visit,
          failed,
          testName,
          status,
        })),
        interactions: interactions.map((event) => ({
          ...event,
          failed,
          testName,
        })),
      };

      if (session.visits.length > 0 || session.interactions.length > 0) {
        tracker.saveSession(session);
      }
    }
  },
});

export { expect } from '@playwright/test';
