export interface Interaction {
  x: number;
  y: number;
  type: 'click' | 'focus' | 'hover';
  timestamp: number;
  elementTag?: string;
  elementSelector?: string;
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
}

export interface InteractionEventRecord {
  url: string;
  interaction: Interaction;
  failed?: boolean;
  testName?: string;
}

export interface SessionRecord {
  testName: string;
  status: string;
  failed: boolean;
  workerIndex?: number;
  visits: VisitRecord[];
  interactions: InteractionEventRecord[];
}
