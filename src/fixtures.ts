import {
  test as base,
  Page,
  BrowserContext,
  TestInfo,
  TestType,
} from '@playwright/test';
import { Interaction, SessionRecord, VisitRecord, InteractionEventRecord } from './types';
import { PageTracker } from './page-tracker';
import { getConfigFromEnv, HeatmapConfig } from './config';
import { isUrlAllowed } from './routes';

interface BrowserInteractionPayload {
  url: string;
  x: number;
  y: number;
  type: 'click' | 'focus' | 'hover';
  timestamp: number;
  elementTag?: string;
  elementSelector?: string;
  elementId?: string;
  elementLabel?: string;
  elementTestId?: string;
  elementText?: string;
  viewportWidth?: number;
  viewportHeight?: number;
}

interface InstrumentationArgs {
  includeHover: boolean;
  filters: string[];
}

// This function is serialized and executed inside the browser by both
// `context.addInitScript` (future documents/popups) and `page.evaluate`
// (documents that were already loaded before tracking started).
function installBrowserInstrumentation({ includeHover, filters }: InstrumentationArgs): void {
  const w = window as any;
  // Guard against duplicate listeners on the same document, not just the same
  // window: window.open("...") can reuse a window while replacing its document.
  if ((document as any).__heatmapInstrumented) {
    return;
  }
  (document as any).__heatmapInstrumented = true;

  const matchesFilter = (target: EventTarget | null): boolean => {
    if (!filters || filters.length === 0) {
      return true;
    }
    const element = target as Element | null;
    if (!element || typeof (element as any).closest !== 'function') {
      return false;
    }
    for (const selector of filters) {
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

  const callBinding = (name: string, payload: unknown) => {
    const fn = w[name];
    if (typeof fn !== 'function') {
      return;
    }
    try {
      const result = fn(payload);
      if (result && typeof result.then === 'function') {
        const pending = (w.__heatmapPendingBindings =
          w.__heatmapPendingBindings || []);
        const tracked = Promise.resolve(result)
          .catch(() => {})
          .then(() => {
            const index = pending.indexOf(tracked);
            if (index !== -1) {
              pending.splice(index, 1);
            }
          });
        pending.push(tracked);
      }
    } catch {
      // Binding may be unavailable during teardown.
    }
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
    const rawText =
      typeof element?.innerText === 'string'
        ? element.innerText
        : typeof element?.textContent === 'string'
          ? element.textContent
          : '';

    const payload: BrowserInteractionPayload = {
      url: window.location.href,
      x,
      y,
      type,
      timestamp: Date.now(),
      elementTag: element?.tagName || '',
      elementSelector,
      elementId: element?.id || '',
      elementLabel: element?.getAttribute?.('aria-label') || element?.getAttribute?.('title') || '',
      elementTestId:
        element?.getAttribute?.('data-testid') || element?.getAttribute?.('data-test') || '',
      elementText: rawText.replace(/\s+/g, ' ').trim().slice(0, 80),
      viewportWidth: window.innerWidth || undefined,
      viewportHeight: window.innerHeight || undefined,
    };

    callBinding('__heatmapRecordInteraction', payload);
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

  if (includeHover) {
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
    callBinding('__heatmapRecordNavigation', currentUrl);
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
}

interface TrackedPageState {
  page: Page;
  visits: VisitRecord[];
  interactions: InteractionEventRecord[];
  pendingVisits: Promise<void>[];
  lastNavigation: { url: string; at: number };
  navigationSequence: number;
  dispose: () => void;
}

interface ActiveTracking {
  finish: () => Promise<void>;
}

async function settleWithin(
  promise: Promise<unknown>,
  timeoutMs: number
): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      promise.then(
        () => undefined,
        () => undefined
      ),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

async function startTracking(
  primaryPage: Page,
  context: BrowserContext,
  testInfo: TestInfo
): Promise<ActiveTracking> {
  const config: HeatmapConfig = getConfigFromEnv();
  const tracker = new PageTracker(config.outputDir, config);

  if (config.forceViewport) {
    await primaryPage
      .setViewportSize({ width: config.viewportWidth, height: config.viewportHeight })
      .catch(() => {});
  }

  const pageStates = new Map<Page, TrackedPageState>();
  let closed = false;

  const scheduleNavigation = (
    state: TrackedPageState,
    rawUrl: string,
    source: 'page' | 'spa'
  ) => {
    const page = state.page;
    if (!rawUrl || rawUrl === 'about:blank' || closed) {
      return;
    }
    if (!isUrlAllowed(rawUrl, config.includeUrls, config.excludeUrls)) {
      return;
    }

    const now = Date.now();
    // SPA history changes can be reported by both the injected binding and
    // Playwright's framenavigated event. Collapse those duplicates.
    if (state.lastNavigation.url === rawUrl && now - state.lastNavigation.at < 150) {
      return;
    }
    state.lastNavigation = { url: rawUrl, at: now };

    const navId = ++state.navigationSequence;
    const task = (async () => {
      if (source === 'page') {
        await page.waitForLoadState('load', { timeout: 5000 }).catch(() => {});
        // Retry idempotently in case the commit-time install raced a redirect.
        await page
          .evaluate(installBrowserInstrumentation, initArgs)
          .catch(() => {});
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

      if (navId !== state.navigationSequence || closed) {
        return;
      }

      const actualUrl = page.url();
      if (!actualUrl || actualUrl === 'about:blank') {
        return;
      }
      if (!isUrlAllowed(actualUrl, config.includeUrls, config.excludeUrls)) {
        return;
      }

      const title = await page.title().catch(() => '');
      const viewportInfo = await page
        .evaluate(() => ({
          x: window.scrollX || 0,
          y: window.scrollY || 0,
          width: window.innerWidth || 0,
          height: window.innerHeight || 0,
        }))
        .catch(() => ({ x: 0, y: 0, width: 0, height: 0 }));
      const size = page.viewportSize();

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

      state.visits.push({
        url: actualUrl,
        title,
        timestamp: Date.now(),
        screenshot: screenshot.toString('base64'),
        scrollX: viewportInfo.x,
        scrollY: viewportInfo.y,
        viewportWidth: size?.width || viewportInfo.width || config.viewportWidth,
        viewportHeight: size?.height || viewportInfo.height || config.viewportHeight,
        failed: false,
        testName: '',
        status: '',
      });
    })();

    state.pendingVisits.push(task);
  };

  const trackPage = async (page: Page): Promise<void> => {
    if (pageStates.has(page)) {
      return;
    }

    const state: TrackedPageState = {
      page,
      visits: [],
      interactions: [],
      pendingVisits: [],
      lastNavigation: { url: '', at: 0 },
      navigationSequence: 0,
      dispose: () => {},
    };
    pageStates.set(page, state);

    const args: InstrumentationArgs = {
      includeHover: config.includeHoverEvents,
      filters: config.elementFilter || [],
    };

    const onFrameNavigated = (frame: any) => {
      if (frame === page.mainFrame()) {
        // When a popup opens directly at a URL, the context init script can run
        // against the initial empty document. Install against the committed
        // document as early as possible so early interactions are captured.
        void page.evaluate(installBrowserInstrumentation, args).catch(() => {});
        scheduleNavigation(state, frame.url(), 'page');
      }
    };
    page.on('framenavigated', onFrameNavigated);
    state.dispose = () => {
      try {
        page.off('framenavigated', onFrameNavigated);
      } catch {
        // Page may already be closed.
      }
    };

    await page.addInitScript(installBrowserInstrumentation, args).catch(() => {});

    // Popups and pages opened before tracking inherit the context viewport.
    // When the user asks for a forced viewport, apply it to every tracked page.
    if (config.forceViewport && page !== primaryPage) {
      await page
        .setViewportSize({ width: config.viewportWidth, height: config.viewportHeight })
        .catch(() => {});
    }

    await page.evaluate(installBrowserInstrumentation, args).catch(() => {});

    // If the framework navigated before the auto fixture started, capture the
    // current document as the first visit.
    const currentUrl = page.url();
    if (currentUrl && currentUrl !== 'about:blank') {
      scheduleNavigation(state, currentUrl, 'page');
    }
  };

  const initArgs: InstrumentationArgs = {
    includeHover: config.includeHoverEvents,
    filters: config.elementFilter || [],
  };
  await context.addInitScript(installBrowserInstrumentation, initArgs);

  await context.exposeBinding(
    '__heatmapRecordInteraction',
    (source: any, payload: BrowserInteractionPayload) => {
      if (!payload || typeof payload.x !== 'number' || typeof payload.y !== 'number') {
        return;
      }
      const page = (source?.page as Page | undefined) || primaryPage;
      const state = pageStates.get(page);
      if (!state) {
        return;
      }
      const url = payload.url || page.url();
      if (!isUrlAllowed(url, config.includeUrls, config.excludeUrls)) {
        return;
      }

      const interaction: Interaction = {
        x: payload.x,
        y: payload.y,
        type: payload.type,
        timestamp: payload.timestamp || Date.now(),
        elementTag: payload.elementTag || '',
        elementSelector: payload.elementSelector || '',
        elementId: payload.elementId || '',
        elementLabel: payload.elementLabel || '',
        elementTestId: payload.elementTestId || '',
        elementText: payload.elementText || '',
        viewportWidth: payload.viewportWidth,
        viewportHeight: payload.viewportHeight,
      };
      if (payload.type === 'hover') {
        interaction.weight = 0.25;
      }
      state.interactions.push({
        url,
        interaction,
        failed: false,
        testName: '',
      });
    }
  );

  await context.exposeBinding(
    '__heatmapRecordNavigation',
    (source: any, url: string) => {
      const page = (source?.page as Page | undefined) || primaryPage;
      const state = pageStates.get(page);
      if (state) {
        scheduleNavigation(state, String(url || page.url()), 'spa');
      }
    }
  );

  const onNewPage = (page: Page) => {
    void trackPage(page);
  };
  context.on('page', onNewPage);

  // Track the primary page and any pages that already exist in the context.
  const initialPages = Array.from(new Set<Page>([primaryPage, ...context.pages()]));
  await Promise.all(initialPages.map((page) => trackPage(page)));

  return {
    finish: async () => {
      if (closed) {
        return;
      }
      closed = true;
      try {
        context.off('page', onNewPage);
      } catch {
        // Context may already be closed.
      }
      for (const state of pageStates.values()) {
        state.dispose();
      }

      await Promise.allSettled(
        Array.from(pageStates.values()).flatMap((state) => state.pendingVisits)
      );
      // Wait for browser-side binding calls (interactions/navigation) to
      // finish before collecting the session data. A binding promise can stay
      // pending forever after a back/forward-cache restore, so bound the wait
      // instead of hanging test teardown.
      const pendingBindingTimeoutMs = 1000;
      await Promise.all(
        Array.from(pageStates.values()).map((state) =>
          settleWithin(
            state.page
              .evaluate(async (timeoutMs: number) => {
                const w = window as any;
                if (!Array.isArray(w.__heatmapPendingBindings)) {
                  return;
                }
                await Promise.race([
                  Promise.allSettled(w.__heatmapPendingBindings),
                  new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
                ]);
              }, pendingBindingTimeoutMs)
              .catch(() => {}),
            pendingBindingTimeoutMs
          )
        )
      );
      await new Promise<void>((resolve) => setImmediate(resolve));

      const status = testInfo.status || 'unknown';
      const failed =
        status === 'failed' ||
        status === 'timedOut' ||
        status === 'interrupted' ||
        (status !== 'skipped' && (testInfo.errors?.length || 0) > 0);

      const testName = testInfo.titlePath.filter(Boolean).join(' > ') || testInfo.title;
      const projectName = testInfo.project?.name || '';
      const browserName = String((testInfo.project?.use as any)?.browserName || '');
      const retry = testInfo.retry ?? 0;

      const allVisits = Array.from(pageStates.values()).flatMap((state) => state.visits);
      const allInteractions = Array.from(pageStates.values()).flatMap(
        (state) => state.interactions
      );

      const session: SessionRecord = {
        testName,
        status,
        failed,
        workerIndex: testInfo.workerIndex,
        projectName,
        browserName,
        retry,
        visits: allVisits.map((visit) => ({
          ...visit,
          failed,
          testName,
          status,
          projectName,
          browserName,
          retry,
          workerIndex: testInfo.workerIndex,
        })),
        interactions: allInteractions.map((event) => ({
          ...event,
          failed,
          testName,
          projectName,
        })),
      };

      if (session.visits.length > 0 || session.interactions.length > 0) {
        tracker.saveSession(session);
      }
    },
  };
}

export function createTrackedTest<T extends TestType<any, any>>(
  baseTest: T
): TestType<
  (T extends TestType<infer A, any> ? A : {}) & { trackedPage: Page },
  T extends TestType<any, infer W> ? W : {}
> {
  const extended = baseTest.extend<{ trackedPage: Page; _heatmapAutoTrack: void }>({
    _heatmapAutoTrack: [
      async (
        { page, context }: { page: Page; context: BrowserContext },
        use: (value: void) => Promise<void>,
        testInfo: TestInfo
      ) => {
        const tracking = await startTracking(page, context, testInfo);
        try {
          await use(undefined);
        } finally {
          await tracking.finish();
        }
      },
      { auto: true },
    ],
    trackedPage: async (
      { page }: { page: Page },
      use: (value: Page) => Promise<void>
    ) => {
      await use(page);
    },
  });
  return extended as any;
}

export const test = createTrackedTest(base);

export { expect } from '@playwright/test';
