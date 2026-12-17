export interface Interaction {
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
  weight?: number;
}

export interface PageData {
  url: string;
  normalizedUrl: string;
  screenshots: string[];
  interactions: Interaction[];
  visitCount: number;
  firstSeenAt: number;
  title?: string;
  failed?: boolean;
  failedTests?: string[];
  screenshotScroll?: {
    x: number;
    y: number;
  };
  viewportWidth?: number;
  viewportHeight?: number;
}

export interface InteractionRecord {
  url: string;
  timestamp: number;
  interactions: Interaction[];
}

export interface ScreenshotRecord {
  url: string;
  timestamp: number;
  base64: string;
  visitIndex: number;
  title?: string;
  scrollX?: number;
  scrollY?: number;
  failed?: boolean;
  testName?: string;
  status?: string;
  viewportWidth?: number;
  viewportHeight?: number;
}

export interface VisitRecord {
  url: string;
  title: string;
  timestamp: number;
  screenshot: string;
  scrollX: number;
  scrollY: number;
  failed: boolean;
  testName: string;
  status: string;
  viewportWidth?: number;
  viewportHeight?: number;
  projectName?: string;
  browserName?: string;
  retry?: number;
  workerIndex?: number;
}

export interface InteractionEventRecord {
  url: string;
  interaction: Interaction;
  failed?: boolean;
  testName?: string;
  projectName?: string;
}

export interface SessionRecord {
  testName: string;
  status: string;
  failed: boolean;
  workerIndex?: number;
  projectName?: string;
  browserName?: string;
  retry?: number;
  visits: VisitRecord[];
  interactions: InteractionEventRecord[];
}

export interface ElementInteractionSummary {
  type: string;
  label: string;
  count: number;
}

export interface RouteSummary {
  route: string;
  url: string;
  normalizedUrl: string;
  title: string;
  visitCount: number;
  clickCount: number;
  focusCount: number;
  hoverCount: number;
  interactionCount: number;
  failed: boolean;
  failedTests: string[];
}

export interface CoverageSummary {
  pagesVisited: number;
  totalVisits: number;
  totalInteractions: number;
  clickCount: number;
  focusCount: number;
  hoverCount: number;
  failedPages: number;
  expectedRoutes: number;
  coveredExpectedRoutes: number;
  unvisitedRoutes: number;
}

export interface CoverageExportData {
  version: 1;
  generatedAt: string;
  summary: CoverageSummary;
  expectedRoutes: string[];
  unvisitedRoutes: string[];
  visitedRoutes: RouteSummary[];
  topElements: ElementInteractionSummary[];
  pages: PageData[];
}
