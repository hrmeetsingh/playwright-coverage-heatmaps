export interface HeatmapConfig {
  screenshotQuality: number;
  elementFilter: string[];
  outputDir: string;
  viewportWidth: number;
  viewportHeight: number;
  heatmapRadius: number;
  heatmapOpacity: number;
  includeHoverEvents: boolean;
  normalizeUrlParams: boolean;
}

export const DEFAULT_CONFIG: HeatmapConfig = {
  screenshotQuality: 80,
  elementFilter: [],
  outputDir: './heatmap-report',
  viewportWidth: 1280,
  viewportHeight: 720,
  heatmapRadius: 30,
  heatmapOpacity: 0.6,
  includeHoverEvents: false,
  normalizeUrlParams: true,
};

export const HEATMAP_CONFIG_ENV = 'PLAYWRIGHT_HEATMAP_CONFIG';

export function resolveConfig(partial?: Partial<HeatmapConfig>): HeatmapConfig {
  return { ...DEFAULT_CONFIG, ...(partial || {}) };
}

export function getConfigFromEnv(): HeatmapConfig {
  const raw = process.env[HEATMAP_CONFIG_ENV];
  if (!raw) {
    return resolveConfig();
  }
  try {
    const parsed = JSON.parse(raw) as Partial<HeatmapConfig>;
    return resolveConfig(parsed);
  } catch {
    return resolveConfig();
  }
}

export function setConfigInEnv(config: HeatmapConfig): void {
  process.env[HEATMAP_CONFIG_ENV] = JSON.stringify(config);
}
